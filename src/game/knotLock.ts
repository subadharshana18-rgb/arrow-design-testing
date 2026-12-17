export interface CellPoint {
    row: number;
    col: number;
}

export interface KnotBinding {
    id: string;
    /** Arrow that must be cleared before this knot releases */
    prerequisiteArrowId: string;
    /** Arrow(s) held by this knot */
    lockedArrowIds: string[];
    /** Optional anchor cell for drawing the knot badge */
    anchorCell: CellPoint;
}

export interface KnotRuntimeState {
    bindings: KnotBinding[];
    clearedArrowIds: Set<string>;
    justUntiedIds: Set<string>;
}

export function isKnotUnlocked(
    binding: KnotBinding,
    clearedArrowIds: Set<string>,
    activeArrowIds?: Set<string>
): boolean {
    if (clearedArrowIds.has(binding.prerequisiteArrowId)) return true;
    if (binding.lockedArrowIds.includes(binding.prerequisiteArrowId)) return true;
    if (activeArrowIds && !activeArrowIds.has(binding.prerequisiteArrowId)) return true;
    return false;
}

export function pruneInvalidKnotBindings(
    bindings: KnotBinding[],
    activeArrowIds: Set<string>
): KnotBinding[] {
    return bindings.filter((binding) => {
        if (!activeArrowIds.has(binding.prerequisiteArrowId)) return false;
        const validLocked = binding.lockedArrowIds.filter(
            (id) => id !== binding.prerequisiteArrowId && activeArrowIds.has(id)
        );
        return validLocked.length > 0;
    });
}

export function getLockedArrowSet(
    bindings: KnotBinding[],
    clearedArrowIds: Set<string>,
    activeArrowIds?: Set<string>
): Set<string> {
    const locked = new Set<string>();
    for (const binding of bindings) {
        if (!isKnotUnlocked(binding, clearedArrowIds, activeArrowIds)) {
            for (const arrowId of binding.lockedArrowIds) {
                if (arrowId !== binding.prerequisiteArrowId) {
                    locked.add(arrowId);
                }
            }
        }
    }
    return locked;
}

export function findBlockingBinding(
    arrowId: string,
    bindings: KnotBinding[],
    clearedArrowIds: Set<string>,
    activeArrowIds?: Set<string>
): KnotBinding | undefined {
    return bindings.find(
        (b) => !isKnotUnlocked(b, clearedArrowIds, activeArrowIds) && b.lockedArrowIds.includes(arrowId)
    );
}

export function getNewlyUnlockedKnots(
    bindings: KnotBinding[],
    prevCleared: Set<string>,
    nextCleared: Set<string>,
    activeArrowIds?: Set<string>
): KnotBinding[] {
    return bindings.filter(
        (b) =>
            !isKnotUnlocked(b, prevCleared) &&
            isKnotUnlocked(b, nextCleared, activeArrowIds)
    );
}
