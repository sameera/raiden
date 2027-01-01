package handler

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/raiden/raiden/backend/internal/store"
)

// A repository's kept feature graph (epic #444, story #446; D1, D2). It has a partition of its own,
// which no planning request or daily update reads. It holds one current record and the parts of the
// kept graph and of the one before it. A graph is compressed, written as text, split into parts
// under its build's own name, and served only after one guarded save of the current record names
// that build.

const (
	graphPartition = "graph#"
	currentKey     = "current"
	partPrefix     = "part#"
	graphFormat    = "1"
	// One part, below the 400 KB one record holds.
	partSize = 350_000
	// The most text one answer carries, below the 6 MB a Lambda answer holds.
	maxAnswer = 5_500_000
)

// mergeMark is one distill merge of the 24 hours before a build, and whether the build's commit
// contains it.
type mergeMark struct {
	SHA       string    `json:"sha"`
	MergedAt  time.Time `json:"mergedAt"`
	Contained bool      `json:"contained"`
}

// currentRecord names the kept graph, the one before it and the claim of a running build.
type currentRecord struct {
	rev        string // empty when no record is stored
	format     string
	build      string
	prevBuild  string
	commit     string
	builtAt    string
	parts      int
	checksum   string
	claimBy    string
	claimUntil time.Time
	marksAt    string
	marks      []mergeMark
}

// claimedByOther says another build than build holds a claim that has not expired.
func (r currentRecord) claimedByOther(build string) bool {
	return r.claimBy != "" && r.claimBy != build && time.Now().Before(r.claimUntil)
}

type graphStore struct {
	records store.Records
	pk      string
}

func (s graphStore) current(ctx context.Context) (currentRecord, error) {
	var r currentRecord
	items, err := s.records.QueryConsistent(ctx, s.pk, currentKey)
	if err != nil {
		return r, err
	}
	for _, it := range items {
		if it.SK != currentKey {
			continue
		}
		a := it.Attrs
		r = currentRecord{rev: a[store.RevAttr], format: a["format"], build: a["build"], prevBuild: a["prevBuild"], commit: a["commit"],
			builtAt: a["builtAt"], checksum: a["checksum"], claimBy: a["claimBy"], marksAt: a["marksAt"]}
		// A value that does not parse leaves the zero value, which reads as no parts, no claim or
		// no marks.
		r.parts, _ = strconv.Atoi(a["parts"])
		r.claimUntil, _ = time.Parse(time.RFC3339, a["claimUntil"])
		_ = json.Unmarshal([]byte(a["marks"]), &r.marks)
	}
	return r, nil
}

// save stores the record only when the stored one still has the revision r was read with.
func (s graphStore) save(ctx context.Context, r currentRecord) error {
	attrs := map[string]string{store.RevAttr: rand.Text(), "format": r.format, "build": r.build, "prevBuild": r.prevBuild,
		"commit": r.commit, "builtAt": r.builtAt, "parts": strconv.Itoa(r.parts), "checksum": r.checksum, "marksAt": r.marksAt}
	if r.claimBy != "" {
		attrs["claimBy"], attrs["claimUntil"] = r.claimBy, r.claimUntil.UTC().Format(time.RFC3339)
	}
	if r.marks != nil {
		marks, err := json.Marshal(r.marks)
		if err != nil {
			return err
		}
		attrs["marks"] = string(marks)
	}
	return s.records.PutGuarded(ctx, s.pk, store.Item{SK: currentKey, Attrs: attrs}, r.rev)
}

func partKey(build string, n int) string { return partPrefix + build + "#" + strconv.Itoa(n) }

func splitParts(text string) []string {
	var out []string
	for len(text) > 0 {
		n := min(partSize, len(text))
		out, text = append(out, text[:n]), text[n:]
	}
	return out
}

func checksum(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// compressed gives the text compressed and written as base64.
func compressed(text []byte) (string, error) {
	var buf bytes.Buffer
	z := gzip.NewWriter(&buf)
	if _, err := z.Write(text); err != nil {
		return "", err
	}
	if err := z.Close(); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}

// load gives the graph the record names. It gives nil for a graph that is damaged, incomplete or in
// an unknown format, which counts as no kept graph.
func (s graphStore) load(ctx context.Context, r currentRecord) (json.RawMessage, error) {
	if r.build == "" || r.format != graphFormat || r.parts <= 0 {
		return nil, nil
	}
	items, err := s.records.QueryConsistent(ctx, s.pk, partPrefix+r.build+"#")
	if err != nil || r.parts > len(items) {
		return nil, err
	}
	data := map[string]string{}
	for _, it := range items {
		data[it.SK] = it.Attrs["data"]
	}
	var text strings.Builder
	for i := range r.parts {
		text.WriteString(data[partKey(r.build, i)])
	}
	if checksum(text.String()) != r.checksum {
		return nil, nil
	}
	raw, err := base64.StdEncoding.DecodeString(text.String())
	if err != nil {
		return nil, nil
	}
	z, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, nil
	}
	graph, err := io.ReadAll(z)
	if err != nil || !json.Valid(graph) {
		return nil, nil
	}
	return graph, nil
}

func (s graphStore) writeParts(ctx context.Context, build string, parts []string) error {
	for i, part := range parts {
		if err := s.records.Put(ctx, s.pk, store.Item{SK: partKey(build, i), Attrs: map[string]string{"data": part}}); err != nil {
			return err
		}
	}
	return nil
}

// storedBuilds names the builds that have parts stored.
func (s graphStore) storedBuilds(ctx context.Context) (map[string][]string, error) {
	items, err := s.records.QueryConsistent(ctx, s.pk, partPrefix)
	if err != nil {
		return nil, err
	}
	out := map[string][]string{}
	for _, it := range items {
		build, _, _ := strings.Cut(strings.TrimPrefix(it.SK, partPrefix), "#")
		out[build] = append(out[build], it.SK)
	}
	return out, nil
}

func (s graphStore) delete(ctx context.Context, keys []string) error {
	for _, sk := range keys {
		if err := s.records.Delete(ctx, s.pk, sk); err != nil {
			return err
		}
	}
	return nil
}
