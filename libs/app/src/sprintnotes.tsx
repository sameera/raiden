// The sprint goal field above the ranked objectives on a sprint card (epic #263, story #268, D2, D6,
// D8). The goal and the objectives are two records, saved apart, but one card sends one save at a
// time for both (G24).
import type { VNode } from "preact";
import { useRef } from "preact/hooks";
import { CardQueue } from "./cardqueue.ts";
import { SprintGoal, type SprintGoalProps } from "./goalcard.tsx";
import { SprintObjectives, type SprintObjectivesProps } from "./objectivecard.tsx";

interface SprintNotesProps {
    goal: Omit<SprintGoalProps, "queue">;
    objectives: Omit<SprintObjectivesProps, "queue">;
}

export function SprintGoalAndObjectives({ goal, objectives }: SprintNotesProps): VNode {
    // The card's queue lives as long as the card; the caller keys this component by repository and sprint.
    const queue = useRef<CardQueue>(new CardQueue());
    return (
        <>
            <SprintGoal {...goal} queue={queue.current} />
            <SprintObjectives {...objectives} queue={queue.current} />
        </>
    );
}
