// The milestone form (story #216, D9). It follows the sprint form's rules: it checks its fields and
// names the one to fix, Save sends one create and stays disabled until the answer comes, and a
// failure keeps the lead's values (G13, G16).
import type { VNode } from "preact";
import { useId, useRef, useState } from "preact/hooks";
import type { Milestone } from "./groomingsync.ts";
import { checkMilestone, MILESTONE_CAUSE_TEXT, type MilestoneField, type MilestoneInput, type MilestoneSave } from "./milestones.ts";

interface MilestoneFormProps {
    // Sends the create for checked input.
    save: (input: MilestoneInput) => Promise<MilestoneSave>;
    onSaved: (milestone: Milestone | null) => void;
    onCancel: () => void;
}

type FormError = { field: MilestoneField | null; message: string };

const EMPTY: MilestoneInput = { title: "", due: "", description: "" };

export function MilestoneForm({ save, onSaved, onCancel }: MilestoneFormProps): VNode {
    const [values, setValues] = useState<MilestoneInput>(EMPTY);
    const [error, setError] = useState<FormError | null>(null);
    const [saving, setSaving] = useState<boolean>(false);
    // Set before the first render after a click, so a second submit in the same moment is dropped.
    const inFlight = useRef<boolean>(false);
    // A half-typed date reads as "", which would create the milestone with no due date.
    const dueInput = useRef<HTMLInputElement>(null);
    const id: string = useId();
    const errorId: string = `${id}-error`;

    const submit = (e: Event): void => {
        e.preventDefault();
        if (inFlight.current) {
            return;
        }
        const problem = checkMilestone(dueInput.current?.validity.badInput ? { ...values, due: "incomplete" } : values);
        if (problem !== null) {
            setError(problem);
            return;
        }
        inFlight.current = true;
        setSaving(true);
        setError(null);
        void save(values).then((result: MilestoneSave) => {
            inFlight.current = false;
            setSaving(false);
            if (result.ok) {
                onSaved(result.milestone);
            } else {
                setError({ field: null, message: `Not saved. ${MILESTONE_CAUSE_TEXT[result.cause]}` });
            }
        });
    };

    const shared = (name: MilestoneField) => ({
        class: "rd-input",
        name,
        value: values[name],
        "aria-invalid": error?.field === name ? ("true" as const) : undefined,
        "aria-describedby": error?.field === name ? errorId : undefined,
        onInput: (e: Event) => {
            const value: string = (e.currentTarget as HTMLInputElement).value;
            setValues((v: MilestoneInput) => ({ ...v, [name]: value }));
        },
    });

    return (
        <form class="rd-sprint-form rd-milestone-form" aria-label="New milestone" noValidate onSubmit={submit}>
            <h2 class="rd-sprint-form__title rd-text-axis">New milestone</h2>
            <div class="rd-sprint-form__fields">
                <label class="rd-sprint-form__field">
                    <span class="rd-sprint-form__label rd-text-small">Title</span>
                    <input {...shared("title")} type="text" />
                </label>
                <label class="rd-sprint-form__field">
                    <span class="rd-sprint-form__label rd-text-small">Due date (optional)</span>
                    <input {...shared("due")} ref={dueInput} type="date" />
                </label>
                <label class="rd-sprint-form__field rd-milestone-form__description">
                    <span class="rd-sprint-form__label rd-text-small">Description (optional)</span>
                    <textarea {...shared("description")} rows={3} />
                </label>
            </div>
            {error !== null && (
                <p class="rd-sprint-form__error rd-text-small" id={errorId} role="alert" data-field={error.field ?? ""}>
                    {error.message}
                </p>
            )}
            <div class="rd-sprint-form__actions">
                <button type="submit" class="rd-btn rd-btn--primary rd-btn--sm" disabled={saving}>
                    {saving ? "Saving" : "Save"}
                </button>
                <button type="button" class="rd-btn rd-btn--sm" onClick={onCancel}>
                    Cancel
                </button>
            </div>
        </form>
    );
}
