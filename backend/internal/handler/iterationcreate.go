package handler

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/raiden/raiden/backend/internal/store"
)

// The iteration create (epic #214, D4-D7). GitHub adds an iteration only by replacing the field's
// whole list. The backend reads the list with the caller's token, sends it back unchanged with one
// new iteration, and checks that every earlier one survived. The field comes from the recorded
// sync source, never from the page (G6).

// errIterationsChanged is the fixed cause of a failed preservation check (D6, G15).
var errIterationsChanged = &syncError{http.StatusBadGateway, "iterations-changed"}

const sprintFieldQuery = `query SprintField($field: ID!) {
  node(id: $field) {
    ... on ProjectV2IterationField {
      id
      configuration {
        duration
        iterations { id title startDate duration }
        completedIterations { id title startDate duration }
      }
    }
  }
}`

const addIterationMutation = `mutation AddIteration($field: ID!, $config: ProjectV2IterationFieldConfigurationInput!) {
  updateProjectV2Field(input: { fieldId: $field, iterationConfiguration: $config }) {
    projectV2Field {
      ... on ProjectV2IterationField {
        id
        configuration {
          iterations { id title startDate duration }
          completedIterations { id title startDate duration }
        }
      }
    }
  }
}`

// iterationField is an iteration field as GitHub answers it.
type iterationField struct {
	ID            string `json:"id"`
	Configuration struct {
		Duration            int         `json:"duration"`
		Iterations          []iteration `json:"iterations"`
		CompletedIterations []iteration `json:"completedIterations"`
	} `json:"configuration"`
}

// all is the full iteration list: every iteration, completed and current.
func (f iterationField) all() []iteration {
	return append(append([]iteration{}, f.Configuration.CompletedIterations...), f.Configuration.Iterations...)
}

// iterationInput is one entry of a field's replacement list. The new iteration has no identity.
type iterationInput struct {
	ID        string `json:"id,omitempty"`
	Title     string `json:"title"`
	StartDate string `json:"startDate"`
	Duration  int    `json:"duration"`
}

// days is the length of a sprint whose end is its last day. Both dates are checked already.
func days(start, end string) int {
	from, _ := time.Parse("2006-01-02", start)
	to, _ := time.Parse("2006-01-02", end)
	return int(to.Sub(from).Hours()/24) + 1
}

// readIterationField reads the field fresh, so a change made in GitHub since the last sync is
// carried forward instead of reverted (D5).
func readIterationField(ctx context.Context, gh *graphClient, field string) (*iterationField, *syncError) {
	var data struct {
		Node *iterationField `json:"node"`
	}
	errs, fail := gh.query(ctx, sprintFieldQuery, map[string]any{"field": field}, &data)
	switch {
	case fail == errCannotRead:
		return nil, errProjectWrite
	case fail != nil:
		return nil, fail
	case len(errs) > 0 && data.Node == nil && onlyNotFoundAt(errs, "node"):
		// A lead who cannot reach the project cannot write it either (D8).
		return nil, errProjectWrite
	case len(errs) > 0 || data.Node == nil || data.Node.ID != field:
		return nil, errGitHub
	}
	for _, it := range data.Node.all() {
		if it.ID == "" {
			return nil, errGitHub
		}
	}
	return data.Node, nil
}

// replacement is the field's new settings: every existing iteration unchanged, then the new one.
// GitHub reports no first start date, so it is the earliest iteration's (D5).
func replacement(current *iterationField, added iterationInput) map[string]any {
	list := []iterationInput{}
	first, duration := "", current.Configuration.Duration
	earliestDuration := 0
	for _, it := range current.all() {
		list = append(list, iterationInput{ID: it.ID, Title: it.Title, StartDate: it.StartDate, Duration: it.Duration})
		if first == "" || it.StartDate < first {
			first, earliestDuration = it.StartDate, it.Duration
		}
	}
	if first == "" {
		first, earliestDuration = added.StartDate, added.Duration
	}
	if duration <= 0 {
		duration = earliestDuration
	}
	return map[string]any{"startDate": first, "duration": duration, "iterations": append(list, added)}
}

// preserved is the preservation check (D6). It returns the one new iteration when every earlier
// identity came back with the same name, start and length and exactly one identity is new.
func preserved(before, after []iteration) (iteration, bool) {
	returned := map[string]iteration{}
	for _, it := range after {
		returned[it.ID] = it
	}
	known := map[string]bool{}
	for _, it := range before {
		if returned[it.ID] != it {
			return iteration{}, false
		}
		known[it.ID] = true
	}
	var added []iteration
	for _, it := range after {
		if !known[it.ID] {
			added = append(added, it)
		}
	}
	if len(added) != 1 || added[0].ID == "" {
		return iteration{}, false
	}
	return added[0], true
}

// createIteration adds one iteration to the sync source's field as the lead, then writes the
// record the next sync would write (D7). Once GitHub accepted a list that passes the check, the
// answer is success even if that write fails. No lock is held (D6).
func createIteration(ctx context.Context, gh *graphClient, records store.Records, pk string, source syncSource, f sprintFields) (map[string]string, *syncError) {
	current, fail := readIterationField(ctx, gh, source.Field)
	if fail != nil {
		return nil, fail
	}
	added := iterationInput{Title: f.name, StartDate: f.start, Duration: days(f.start, f.end)}
	var out struct {
		Update *struct {
			Field *iterationField `json:"projectV2Field"`
		} `json:"updateProjectV2Field"`
	}
	write := &iterationWrite{gh: gh, project: source.Project, field: source.Field}
	vars := map[string]any{"field": source.Field, "config": replacement(current, added)}
	if fail := write.mutate(ctx, addIterationMutation, vars, &out); fail != nil {
		return nil, fail
	}
	var after []iteration
	if out.Update != nil && out.Update.Field != nil {
		after = out.Update.Field.all()
	}
	created, ok := preserved(current.all(), after)
	var end string
	if ok {
		end, ok = lastDay(created.StartDate, created.Duration)
	}
	if !ok {
		slog.ErrorContext(ctx, "an iteration create did not preserve the field's iterations")
		return nil, errIterationsChanged
	}
	record := iterationRecord(source.Field, created, end)
	if err := records.Put(ctx, pk, record); err != nil {
		slog.ErrorContext(ctx, "failed to write synced sprint record")
	}
	return sprintAnswerOf(record), nil
}
