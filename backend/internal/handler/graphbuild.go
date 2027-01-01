package handler

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/raiden/raiden/backend/internal/featuregraph"
)

// A build of a repository's feature graph (epic #444, story #446; D3, D4, D6, D10). It runs on the
// backend as the person who asked, inside one request, and one build of a repository runs at a
// time.

const (
	// The build stops itself before the backend's 30 second limit does.
	buildLimit = 25 * time.Second
	// The claim outlasts the backend's time limit by 30 seconds.
	claimLife = 60 * time.Second
	// A build checks the distill merges of this long before it.
	mergeWindow = 24 * time.Hour
	// A younger merge that the newest commit lacks fails the build.
	freshMerge = 10 * time.Minute
	// Time to release a claim after the build stopped.
	releaseLimit = 4 * time.Second
	claimTries   = 3
)

var (
	errGraphTooLarge = &syncError{http.StatusInternalServerError, "graph-too-large"}
	errBuildTimeout  = &syncError{http.StatusGatewayTimeout, "build-timeout"}
	errMergeMissing  = &syncError{http.StatusBadGateway, "merge-not-in-commit"}
)

// keptGraph is the graph as it is stored and answered.
type keptGraph struct {
	Commit string `json:"commit"`
	// When the read of the issues started.
	BuiltAt string `json:"builtAt"`
	featuregraph.Graph
}

type graphBuild struct {
	gh                  *graphClient
	store               graphStore
	owner, name, branch string
	id                  string
	kept                bool // this build's graph was kept
}

func newGraphBuild(gh *graphClient, s graphStore, owner, name, branch string) *graphBuild {
	return &graphBuild{gh: gh, store: s, owner: owner, name: name, branch: branch, id: rand.Text()}
}

func (b *graphBuild) read(ctx context.Context) (currentRecord, json.RawMessage, *syncError) {
	record, err := b.store.current(ctx)
	if err == nil {
		var graph json.RawMessage
		if graph, err = b.store.load(ctx, record); err == nil {
			return record, graph, nil
		}
	}
	slog.ErrorContext(ctx, "failed to read the kept feature graph")
	return currentRecord{}, nil, errStore
}

// run builds a graph unless a usable one is kept and holds every distill merge. A person without
// access to what a build reads is told before any claim is taken.
func (b *graphBuild) run(ctx context.Context) (graphAnswer, *syncError) {
	first, graph, fail := b.read(ctx)
	switch {
	case fail != nil:
		return graphAnswer{}, fail
	case first.claimedByOther(b.id):
		return graphAnswer{State: stateBuilding, Graph: graph}, nil
	}

	now := time.Now()
	var merges []distillMerge
	var searchFail *syncError
	if graph == nil {
		merges, searchFail, fail = listDistillMerges(ctx, b.gh, b.owner, b.name, b.branch, now.Add(-mergeWindow))
		if fail == nil {
			fail = searchFail
		}
	} else {
		var due bool
		due, merges, fail = b.check(ctx, first)
		switch {
		case fail == errFileAccess:
			return accessAnswer(graph, true, false), nil
		case fail == nil && !due:
			return graphAnswer{State: stateCurrent, Graph: graph}, nil
		}
	}
	refusedList := fail == errPullAccess
	if fail != nil && !refusedList {
		return graphAnswer{}, fail
	}
	// The newest commit already contains the older merges.
	merges = slices.DeleteFunc(merges, func(m distillMerge) bool { return m.MergedAt.Before(now.Add(-mergeWindow)) })
	// The commit is read even when the list was refused, so the answer can name both.
	commit, fail := readNewestCommit(ctx, b.gh, b.owner, b.name, b.branch)
	switch {
	case fail == errFileAccess:
		return accessAnswer(graph, true, refusedList), nil
	case fail != nil && fail != errNoCommit:
		return graphAnswer{}, fail
	case refusedList:
		return accessAnswer(graph, false, true), nil
	case fail == errNoCommit:
		return graphAnswer{State: stateNothing}, nil
	}
	commit, marks, fail := b.commitWithMerges(ctx, commit, merges)
	switch {
	case fail == errFileAccess:
		return accessAnswer(graph, true, false), nil
	case fail != nil:
		return graphAnswer{}, fail
	}

	record, claimed, fail := b.claim(ctx, first)
	if fail != nil {
		b.abandon(ctx)
		return graphAnswer{}, fail
	}
	if !claimed {
		_, graph, fail := b.read(ctx)
		return graphAnswer{State: stateBuilding, Graph: graph}, fail
	}
	answer, fail := b.claimed(ctx, first.build, record, commit, now, marks)
	if fail != nil {
		// The answer comes last, because Lambda can freeze the process after it.
		b.abandon(ctx)
	}
	if fail == errFileAccess {
		// A kept graph still shows beside missing file access.
		_, graph, fail := b.read(ctx)
		return accessAnswer(graph, true, false), fail
	}
	return answer, fail
}

// contains says whether commit holds the merge. A commit GitHub does not know, or two commits with
// no common history, count as not holding it once the newest commit can be read.
func (b *graphBuild) contains(ctx context.Context, commit, merge string) (bool, *syncError) {
	held, fail := commitContains(ctx, b.gh, b.owner, b.name, commit, merge)
	if fail != errUnknownCommit {
		return held, fail
	}
	_, fail = readNewestCommit(ctx, b.gh, b.owner, b.name, b.branch)
	return false, fail
}

func (b *graphBuild) marks(ctx context.Context, commit string, merges []distillMerge) ([]mergeMark, *syncError) {
	marks := []mergeMark{}
	for _, m := range merges {
		held, fail := b.contains(ctx, commit, m.SHA)
		if fail != nil {
			return nil, fail
		}
		marks = append(marks, mergeMark{SHA: m.SHA, MergedAt: m.MergedAt, Contained: held})
	}
	return marks, nil
}

// commitWithMerges checks that the commit holds each distill merge. When it lacks one, the newest
// commit is read once more and replaces it. A fresh merge still missing fails the build.
func (b *graphBuild) commitWithMerges(ctx context.Context, commit string, merges []distillMerge) (string, []mergeMark, *syncError) {
	marks, fail := b.marks(ctx, commit, merges)
	if fail != nil || allContained(marks) {
		return commit, marks, fail
	}
	again, fail := readNewestCommit(ctx, b.gh, b.owner, b.name, b.branch)
	if fail != nil {
		return "", nil, fail
	}
	if again != commit {
		commit = again
		if marks, fail = b.marks(ctx, commit, merges); fail != nil {
			return "", nil, fail
		}
	}
	for _, m := range marks {
		if !m.Contained && time.Since(m.MergedAt) < freshMerge {
			return "", nil, errMergeMissing
		}
	}
	return commit, marks, nil
}

func allContained(marks []mergeMark) bool {
	for _, m := range marks {
		if !m.Contained {
			return false
		}
	}
	return true
}

// claim takes the turn to build, with a guarded save of the record as it was read. It answers false
// when another build holds the turn. A save whose answer was lost is settled by reading again.
func (b *graphBuild) claim(ctx context.Context, record currentRecord) (currentRecord, bool, *syncError) {
	for range claimTries {
		if record.claimedByOther(b.id) {
			return record, false, nil
		}
		next := record
		next.claimBy, next.claimUntil = b.id, time.Now().Add(claimLife)
		saveErr := b.store.save(ctx, next)
		read, err := b.store.current(ctx)
		if err != nil {
			slog.ErrorContext(ctx, "failed to read the kept feature graph")
			return record, false, errStore
		}
		if read.claimBy == b.id {
			return read, true, nil
		}
		if saveErr == nil {
			// Saved, and another build has taken over since.
			return read, false, nil
		}
		record = read
	}
	slog.ErrorContext(ctx, "failed to claim the feature graph build")
	return record, false, errStore
}

// claimed does the work of a build that holds the turn. was names the graph kept when the build
// started, record is the current record as read after the claim was saved, and marks are the merges
// the build's commit was checked against.
func (b *graphBuild) claimed(ctx context.Context, was string, record currentRecord, commit string, listedAt time.Time, marks []mergeMark) (graphAnswer, *syncError) {
	// Another build may have kept a graph since this one first read the record. The graph this
	// build found due is not one.
	var other json.RawMessage
	var fail *syncError
	if record.build != was {
		other, fail = b.keptSince(ctx, record, marks)
	}
	if fail != nil {
		return graphAnswer{}, fail
	}
	if other != nil {
		b.abandon(ctx)
		return graphAnswer{State: stateCurrent, Graph: other}, nil
	}
	noted, err := b.store.storedBuilds(ctx)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read the kept feature graph")
		return graphAnswer{}, errStore
	}

	graph, fail := b.readGraph(ctx, commit)
	if fail != nil {
		return graphAnswer{}, fail
	}
	text, err := json.Marshal(graph)
	if err != nil {
		return graphAnswer{}, errStore
	}
	answer := graphAnswer{State: stateCurrent, Graph: text}
	stored, err := compressed(text)
	if err != nil {
		return graphAnswer{}, errStore
	}
	if whole, err := answer.compressed(); err != nil || len(whole) > maxAnswer {
		return graphAnswer{}, errGraphTooLarge
	}
	parts := splitParts(stored)
	if err := b.store.writeParts(ctx, b.id, parts); err != nil {
		slog.ErrorContext(ctx, "failed to write the feature graph")
		return graphAnswer{}, errStore
	}

	next := currentRecord{rev: record.rev, format: graphFormat, build: b.id, prevBuild: record.build, commit: commit,
		builtAt: graph.BuiltAt, parts: len(parts), checksum: checksum(stored), marksAt: listedAt.UTC().Format(time.RFC3339), marks: marks}
	for try := 0; ; try++ {
		if b.store.save(ctx, next) == nil {
			break
		}
		// The record decides whether the save worked.
		read, err := b.store.current(ctx)
		if err != nil {
			slog.ErrorContext(ctx, "failed to switch to the new feature graph")
			return graphAnswer{}, errStore
		}
		if read.build == b.id || read.prevBuild == b.id {
			break
		}
		if read.claimBy == b.id && try == 0 {
			next.rev = read.rev
			continue
		}
		slog.WarnContext(ctx, "the new feature graph was not kept")
		if read.claimedByOther(b.id) {
			b.abandon(ctx)
			_, graph, fail := b.read(ctx)
			return graphAnswer{State: stateBuilding, Graph: graph}, fail
		}
		return graphAnswer{}, errStore
	}
	b.kept = true
	// The graph kept until now stays for the readers that hold the earlier record.
	for build, keys := range noted {
		if build == record.build || build == b.id {
			continue
		}
		if err := b.store.delete(ctx, keys); err != nil {
			slog.WarnContext(ctx, "failed to delete an old feature graph")
		}
	}
	return answer, nil
}

// keptSince gives the graph another build kept since this one started, when it holds every distill
// merge this build's commit holds.
func (b *graphBuild) keptSince(ctx context.Context, record currentRecord, marks []mergeMark) (json.RawMessage, *syncError) {
	graph, err := b.store.load(ctx, record)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read the kept feature graph")
		return nil, errStore
	}
	if graph == nil {
		return nil, nil
	}
	theirs := map[string]bool{}
	for _, m := range record.marks {
		theirs[m.SHA] = m.Contained
	}
	for _, m := range marks {
		if !m.Contained || theirs[m.SHA] {
			continue
		}
		held, fail := b.contains(ctx, record.commit, m.SHA)
		if fail != nil || !held {
			return nil, fail
		}
	}
	return graph, nil
}

// abandon releases this build's claim and then deletes its own parts. It deletes them only when a
// strongly consistent read shows that the record names neither this build nor its claim.
func (b *graphBuild) abandon(ctx context.Context) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), releaseLimit)
	defer cancel()
	record, err := b.store.current(ctx)
	if err != nil {
		return
	}
	if record.claimBy == b.id {
		record.claimBy = ""
		if err := b.store.save(ctx, record); err != nil {
			slog.WarnContext(ctx, "the release of the feature graph build was not answered")
		}
		if record, err = b.store.current(ctx); err != nil {
			return
		}
	}
	if record.claimBy == b.id || record.build == b.id || record.prevBuild == b.id {
		return
	}
	stored, err := b.store.storedBuilds(ctx)
	if err == nil {
		err = b.store.delete(ctx, stored[b.id])
	}
	if err != nil {
		slog.WarnContext(ctx, "failed to delete the parts of a feature graph build")
	}
}

// readGraph reads the concept pages at the commit and the feature and epic issues.
func (b *graphBuild) readGraph(ctx context.Context, commit string) (keptGraph, *syncError) {
	names, fail := listConceptPages(ctx, b.gh, b.owner, b.name, commit)
	if fail != nil {
		return keptGraph{}, fail
	}
	pages, fail := readConceptPages(ctx, b.gh, b.owner, b.name, commit, conceptFiles(names))
	if fail != nil {
		return keptGraph{}, fail
	}
	builtAt := time.Now().UTC().Format(time.RFC3339)
	features, fail := readLabelled(ctx, b.gh, b.owner, b.name, "feature")
	if fail != nil {
		return keptGraph{}, fail
	}
	epics, fail := readLabelled(ctx, b.gh, b.owner, b.name, "epic")
	if fail != nil {
		return keptGraph{}, fail
	}
	return keptGraph{Commit: commit, BuiltAt: builtAt, Graph: featuregraph.Build(features, epics, pages)}, nil
}
