import { useEffect, useState } from "preact/hooks";

export const NARROW_BELOW = 760;

export function useNarrow(): boolean {
    const [narrow, setNarrow] = useState<boolean>(window.innerWidth < NARROW_BELOW);
    useEffect(() => {
        const update = (): void => setNarrow(window.innerWidth < NARROW_BELOW);
        update();
        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);
    }, []);
    return narrow;
}
