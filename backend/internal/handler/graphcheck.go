package handler

import (
	"context"
	"slices"
	"time"
)

// Whether the kept graph lacks a distill merge (epic #444, story #449; D5). An opening and a build
// beside a kept graph ask the same. The check saves nothing.

type mergeCandidate struct {
	distillMerge
	// The newest commit lacked it at the last build, so the question is whether it has it now.
	marked bool
}

// candidates gives the merges to compare, latest first: each listed one that the record has no
// mark for, and for 24 hours after the build each one marked as missing.
func candidates(record currentRecord, listedAt time.Time, merges []distillMerge) []mergeCandidate {
	marked := map[string]bool{}
	var out []mergeCandidate
	recent := time.Since(listedAt) < mergeWindow
	for _, m := range record.marks {
		marked[m.SHA] = true
		if recent && !m.Contained {
			out = append(out, mergeCandidate{distillMerge{SHA: m.SHA, MergedAt: m.MergedAt}, true})
		}
	}
	for _, m := range merges {
		if !marked[m.SHA] {
			out = append(out, mergeCandidate{distillMerge: m})
		}
	}
	slices.SortStableFunc(out, func(a, b mergeCandidate) int { return b.MergedAt.Compare(a.MergedAt) })
	return out
}

// check says whether a build is due beside the kept graph, and gives the distill merges it listed.
// The first merge that makes a build due ends it. A search that failed is a failed check only when
// the list alone shows no build to be due.
func (b *graphBuild) check(ctx context.Context, record currentRecord) (bool, []distillMerge, *syncError) {
	// A time that does not parse lists from the start.
	listedAt, _ := time.Parse(time.RFC3339, record.marksAt)
	merges, searchFail, fail := listDistillMerges(ctx, b.gh, b.owner, b.name, b.branch, listedAt.Add(-mergeWindow))
	if fail != nil {
		return false, nil, fail
	}
	newest := ""
	for _, c := range candidates(record, listedAt, merges) {
		base := record.commit
		if c.marked {
			if newest == "" {
				if newest, fail = readNewestCommit(ctx, b.gh, b.owner, b.name, b.branch); fail != nil {
					return false, nil, fail
				}
			}
			base = newest
		}
		held, fail := b.contains(ctx, base, c.SHA)
		if fail != nil {
			return false, nil, fail
		}
		// A new merge is due when the kept commit lacks it, a marked one when the newest has it.
		if held == c.marked {
			return true, merges, nil
		}
	}
	return false, merges, searchFail
}
