package handler

import (
	"context"
	"log/slog"
	"net/http"
)

// The iteration write (epic #149, D1, D2). Its only GitHub writes are: add the issue to the sync
// source's project, set its iteration on the sync source's field, and clear it. The project,
// field and item come from Raiden's records and GitHub, never from the page (G1, G2).

// errProjectWrite is the one fixed cause of a refused project write (D5, G14).
var errProjectWrite = &syncError{http.StatusForbidden, "project-write-refused"}

const moveItemQuery = `query MoveItem($issue: ID!) {
  node(id: $issue) { ... on Issue { projectItems(first: 100, includeArchived: true) { nodes { id project { id } } } } }
}`

const addItemMutation = `mutation AddItem($project: ID!, $content: ID!) {
  addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
}`

const setIterationMutation = `mutation SetIteration($project: ID!, $item: ID!, $field: ID!, $iteration: String!) {
  updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: { iterationId: $iteration } }) { projectV2Item { id } }
}`

const clearIterationMutation = `mutation ClearIteration($project: ID!, $item: ID!, $field: ID!) {
  clearProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field }) { projectV2Item { id } }
}`

type iterationWrite struct {
	gh      *graphClient
	project string
	field   string
	issue   string
}

// item is the issue's item in the project, or "" when it is not one.
func (w *iterationWrite) item(ctx context.Context) (string, *syncError) {
	var data struct {
		Node *struct {
			ProjectItems struct {
				Nodes []struct {
					ID      string `json:"id"`
					Project struct {
						ID string `json:"id"`
					} `json:"project"`
				} `json:"nodes"`
			} `json:"projectItems"`
		} `json:"node"`
	}
	errs, fail := w.gh.query(ctx, moveItemQuery, map[string]any{"issue": w.issue}, &data)
	if fail != nil {
		return "", fail
	}
	if len(errs) > 0 || data.Node == nil {
		return "", errGitHub
	}
	for _, n := range data.Node.ProjectItems.Nodes {
		if n.Project.ID == w.project && n.ID != "" {
			return n.ID, nil
		}
	}
	return "", nil
}

// mutate sends one write. A refusal, of any kind GitHub gives, is the one fixed cause; GitHub's
// text never leaves this function (D5).
func (w *iterationWrite) mutate(ctx context.Context, query string, vars map[string]any, out any) *syncError {
	errs, fail := w.gh.query(ctx, query, vars, out)
	switch {
	case fail == errCannotRead:
		return errProjectWrite
	case fail != nil:
		return fail
	case len(errs) > 0:
		slog.InfoContext(ctx, "GitHub refused a project write")
		return errProjectWrite
	}
	return nil
}

// set puts the issue in the iteration, adding it to the project first when needed.
func (w *iterationWrite) set(ctx context.Context, iteration string) *syncError {
	item, fail := w.item(ctx)
	if fail != nil {
		return fail
	}
	if item == "" {
		var added struct {
			Add *struct {
				Item *struct {
					ID string `json:"id"`
				} `json:"item"`
			} `json:"addProjectV2ItemById"`
		}
		if fail := w.mutate(ctx, addItemMutation, map[string]any{"project": w.project, "content": w.issue}, &added); fail != nil {
			return fail
		}
		if added.Add == nil || added.Add.Item == nil || added.Add.Item.ID == "" {
			return errProjectWrite
		}
		item = added.Add.Item.ID
	}
	var out map[string]any
	return w.mutate(ctx, setIterationMutation, map[string]any{"project": w.project, "item": item, "field": w.field, "iteration": iteration}, &out)
}

// clear removes the issue's iteration when it is an item. It never adds or removes the item (G3).
func (w *iterationWrite) clear(ctx context.Context) *syncError {
	item, fail := w.item(ctx)
	if fail != nil || item == "" {
		return fail
	}
	var out map[string]any
	return w.mutate(ctx, clearIterationMutation, map[string]any{"project": w.project, "item": item, "field": w.field}, &out)
}
