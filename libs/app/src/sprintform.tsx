// The sprint form (story #122, D6, D7). It holds a name, a start date and an end date. It checks
// them before it sends anything and names the field to fix. Save sends one sprint write and stays
// disabled until the answer comes; a failure keeps the lead's values (G14, G17, G18).
import type { VNode } from "preact";
import { useId, useRef, useState } from "preact/hooks";
import type { Sprint } from "./groomingsync.ts";
import { checkSprint, SPRINT_CAUSE_TEXT, SPRINT_NAME_CAP, type SprintField, type SprintInput, type SprintSave } from "./sprints.ts";

interface SprintFormProps {
    // The form's heading, for example "New sprint".
    title: string;
    initial: SprintInput;
    // Sends the sprint write for checked input.
    save: (input: SprintInput) => Promise<SprintSave>;
    onSaved: (sprint: Sprint) => void;
    onCancel: () => void;
}

type FormError = { field: SprintField | null; message: string };

const LABELS: Record<SprintField, string> = { name: "Name", start: "Start date", end: "End date" };

export function SprintForm({ title, initial, save, onSaved, onCancel }: SprintFormProps): VNode {
    const [values, setValues] = useState<SprintInput>(initial);
    const [error, setError] = useState<FormError | null>(null);
    const [saving, setSaving] = useState<boolean>(false);
    // Set before the first render after a click, so a second submit in the same moment is dropped.
    const inFlight = useRef<boolean>(false);
    const id: string = useId();
    const errorId: string = `${id}-error`;

    const submit = (e: Event): void => {
        e.preventDefault();
        if (inFlight.current) {
            return;
        }
        const problem = checkSprint(values);
        if (problem !== null) {
            setError(problem);
            return;
        }
        inFlight.current = true;
        setSaving(true);
        setError(null);
        void save(values).then((result: SprintSave) => {
            inFlight.current = false;
            setSaving(false);
            if (result.ok) {
                onSaved(result.sprint);
            } else {
                setError({ field: null, message: `Not saved. ${SPRINT_CAUSE_TEXT[result.cause]}` });
            }
        });
    };

    const field = (name: SprintField): VNode => {
        const shared = {
            class: "rd-input",
            name,
            value: values[name],
            "aria-invalid": error?.field === name ? ("true" as const) : undefined,
            "aria-describedby": error?.field === name ? errorId : undefined,
            onInput: (e: Event) => {
                const value: string = (e.currentTarget as HTMLInputElement).value;
                setValues((v: SprintInput) => ({ ...v, [name]: value }));
            },
        };
        return (
            <label class="rd-sprint-form__field">
                <span class="rd-sprint-form__label rd-text-small">{LABELS[name]}</span>
                {name === "name" ? <input {...shared} type="text" maxLength={SPRINT_NAME_CAP} /> : <input {...shared} type="date" />}
            </label>
        );
    };

    return (
        <form class="rd-sprint-form" aria-label={title} noValidate onSubmit={submit}>
            <h2 class="rd-sprint-form__title rd-text-axis">{title}</h2>
            <div class="rd-sprint-form__fields">
                {field("name")}
                {field("start")}
                {field("end")}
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
