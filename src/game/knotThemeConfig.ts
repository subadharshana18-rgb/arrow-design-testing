import { freeArrows } from './engine';
import type { KnotBinding } from './knotLock';
import type { Level } from './types';

export interface KnotArrowPalette {
    fill: string;
    stroke: string;
    body: string;
    accent: string;
}

export interface KnotThemeConfig {
    id: 'knot-lock';
    slot: 4;
    name: string;
    subtitle: string;
    palette: {
        background: string;
        surface: string;
        border: string;
        knotLocked: string;
        knotBlocked: string;
        knotSnap: string;
        mist: string;
        textPrimary: string;
        textMuted: string;
    };
    arrowPalette: KnotArrowPalette;
}

export const KNOT_LOCK_THEME: KnotThemeConfig = {
    id: 'knot-lock',
    slot: 4,
    name: 'Black Flag Rigging',
    subtitle: 'Clear the prerequisite arrow to snap the knot free',
    palette: {
        background: '#070912',
        surface: '#0E1224',
        border: '#312E81',
        knotLocked: '#818CF8',
        knotBlocked: '#F43F5E',
        knotSnap: '#F8FAFC',
        mist: 'rgba(226, 232, 240, 0.18)',
        textPrimary: '#F8FAFC',
        textMuted: '#CBD5E1',
    },
    arrowPalette: {
        fill: '#312E81',
        stroke: '#090B14',
        body: '#1E1B4B',
        accent: '#818CF8',
    },
};

export function createSampleKnotBindings(arrowIds: string[]): KnotBinding[] {
    if (arrowIds.length < 2) return [];
    const prerequisiteArrowId = arrowIds[0];
    const lockedArrowId = arrowIds.find((id) => id !== prerequisiteArrowId);
    if (!lockedArrowId) return [];
    return [
        {
            id: 'knot-1',
            prerequisiteArrowId,
            lockedArrowIds: [lockedArrowId],
            anchorCell: { row: 2, col: 2 },
        },
    ];
}

export function createLevelKnotBindings(
    level: Pick<Level, 'rows' | 'cols' | 'arrows'>,
): KnotBinding[] {
    if (level.arrows.length < 2) return [];
    const clearableNow = freeArrows(level);
    const prerequisite = clearableNow[0];
    if (!prerequisite) return [];

    // Prefer another currently clearable arrow so the knot can be snapped early;
    // fall back to any other arrow on the board that is not the prerequisite.
    const locked =
        clearableNow.find((arrow) => arrow.id !== prerequisite.id) ??
        level.arrows.find((arrow) => arrow.id !== prerequisite.id);
    if (!locked || locked.cells.length === 0 || locked.id === prerequisite.id) return [];

    const anchor = locked.cells[Math.floor(locked.cells.length / 2)];
    return [
        {
            id: 'knot-1',
            prerequisiteArrowId: prerequisite.id,
            lockedArrowIds: [locked.id],
            anchorCell: { row: anchor.r, col: anchor.c },
        },
    ];
}