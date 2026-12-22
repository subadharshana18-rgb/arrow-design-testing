export type ArrowHeadShape =
    | 'diamond'
    | 'spear'
    | 'chevron'
    | 'fin'
    | 'bolt'
    | 'crest'
    | 'haloTip'
    | 'dart';

export type ArrowTailShape =
    | 'dot'
    | 'bar'
    | 'diamond'
    | 'finTail'
    | 'notch'
    | 'ring'
    | 'spark'
    | 'flush';

export type ArrowShaftMode =
    | 'ribbon'
    | 'neonTube'
    | 'neonOutline'
    | 'carvedRail'
    | 'obsidianEdge'
    | 'liquidGlow'
    | 'segmented'
    | 'beaded'
    | 'hollowFrame';

export type GlowLayer = {
    color: string;
    widthAdd: number;
    opacity: number;
};

export type ArrowVisualStyle = {
    id: string;
    shaftMode: ArrowShaftMode;
    strokeCap: 'round' | 'square' | 'butt';
    strokeJoin: 'round' | 'miter' | 'bevel';
    shaftScale: number;
    headShape: ArrowHeadShape;
    tailShape: ArrowTailShape;
    headSizeScale: number;
    tailSizeScale: number;
    dashArray?: string;
    outline?: {
        color: string;
        widthAdd: number;
        opacity: number;
    };
    glowLayers?: GlowLayer[];
    coreColor?: string;
    coreWidthRatio?: number;
    coreOpacity?: number;
    trenchColor?: string;
    trenchWidthRatio?: number;
    accentColor?: string;
    innerFillColor?: string;
    gapColor?: string;
};

export const DEFAULT_ARROW_STYLE: ArrowVisualStyle = {
    id: 'default',
    shaftMode: 'ribbon',
    strokeCap: 'round',
    strokeJoin: 'round',
    shaftScale: 0.92,
    headShape: 'diamond',
    tailShape: 'dot',
    headSizeScale: 1.0,
    tailSizeScale: 1.0,
};

export const THEME_ARROW_STYLES: readonly [
    ArrowVisualStyle,
    ArrowVisualStyle,
    ArrowVisualStyle,
    ArrowVisualStyle,
    ArrowVisualStyle,
    ArrowVisualStyle,
    ArrowVisualStyle,
] = [
        // Slot 0: Festival — Warm rounded ribbon + ornate diamond gem + oversized bead tail
        {
            id: 'festival',
            shaftMode: 'ribbon',
            strokeCap: 'round',
            strokeJoin: 'round',
            shaftScale: 0.92,
            headShape: 'diamond',
            tailShape: 'dot',
            headSizeScale: 1.15,
            tailSizeScale: 1.1,
            glowLayers: [
                { color: '#FFB703', widthAdd: 12, opacity: 0.22 },
                { color: '#FFE066', widthAdd: 5, opacity: 0.38 },
            ],
            accentColor: '#FFF3B0',
        },

        // Slot 1: Stranger Things — Hollow double-line crimson outline + soft misty red aura
        {
            id: 'stranger-things',
            shaftMode: 'neonOutline',
            strokeCap: 'butt',
            strokeJoin: 'miter',
            shaftScale: 0.92,
            headShape: 'dart',
            tailShape: 'flush',
            headSizeScale: 1.0,
            tailSizeScale: 1.0,
            glowLayers: [
                { color: '#B91C1C', widthAdd: 26, opacity: 0.06 },
                { color: '#DC2626', widthAdd: 18, opacity: 0.09 },
                { color: '#EF233C', widthAdd: 12, opacity: 0.13 },
                { color: '#FF1F33', widthAdd: 7, opacity: 0.19 },
                { color: '#FF3B4E', widthAdd: 3.5, opacity: 0.28 },
            ],
            innerFillColor: '#120306',
            gapColor: '#160407',
        },

        // Slot 2: Egypt Vault — Chunky carved double-rail + obsidian border + wide boomerang chevron + diamond eye
        {
            id: 'egypt-vault',
            shaftMode: 'carvedRail',
            strokeCap: 'butt',
            strokeJoin: 'miter',
            shaftScale: 1.08,
            headShape: 'chevron',
            tailShape: 'diamond',
            headSizeScale: 1.22,
            tailSizeScale: 1.16,
            outline: { color: '#1C0F06', widthAdd: 5.5, opacity: 0.96 },
            trenchColor: '#2A1708',
            trenchWidthRatio: 0.34,
            accentColor: '#FEF08A',
        },

        // Slot 3: Night Beach — Smooth bioluminescent liquid tube + swept fin + open bubble ring
        {
            id: 'night-beach',
            shaftMode: 'liquidGlow',
            strokeCap: 'round',
            strokeJoin: 'round',
            shaftScale: 0.72,
            headShape: 'fin',
            tailShape: 'ring',
            headSizeScale: 1.16,
            tailSizeScale: 1.12,
            glowLayers: [
                { color: '#0891B2', widthAdd: 16, opacity: 0.22 },
                { color: '#22D3EE', widthAdd: 7, opacity: 0.4 },
            ],
            accentColor: '#ECFEFF',
        },

        // Slot 4: Black Flag Rigging (Knot Lock) — Braided rigging segments + brass crest + ring tail
        {
            id: 'knot-lock',
            shaftMode: 'segmented',
            strokeCap: 'round',
            strokeJoin: 'round',
            shaftScale: 0.88,
            headShape: 'crest',
            tailShape: 'ring',
            headSizeScale: 1.12,
            tailSizeScale: 1.14,
            dashArray: '10 4',
            outline: { color: '#16110E', widthAdd: 4.5, opacity: 0.92 },
            glowLayers: [
                { color: '#D97706', widthAdd: 12, opacity: 0.2 },
                { color: '#FBBF24', widthAdd: 5, opacity: 0.34 },
            ],
            accentColor: '#FEF3C7',
        },

        // Slot 5: Pending Theme 6 — Thin beaded spine + shield crest + split fishtail
        {
            id: 'slot-6-pending',
            shaftMode: 'beaded',
            strokeCap: 'round',
            strokeJoin: 'bevel',
            shaftScale: 0.48,
            headShape: 'crest',
            tailShape: 'finTail',
            headSizeScale: 1.14,
            tailSizeScale: 1.15,
            glowLayers: [
                { color: '#059669', widthAdd: 13, opacity: 0.22 },
                { color: '#34D399', widthAdd: 5, opacity: 0.36 },
            ],
            accentColor: '#D1FAE5',
        },

        // Slot 6: Pending Theme 7 — Hollow wireframe frame + target reticle halo tip + starburst spark tail
        {
            id: 'slot-7-pending',
            shaftMode: 'hollowFrame',
            strokeCap: 'square',
            strokeJoin: 'miter',
            shaftScale: 1.04,
            headShape: 'haloTip',
            tailShape: 'spark',
            headSizeScale: 1.18,
            tailSizeScale: 1.16,
            glowLayers: [
                { color: '#EA580C', widthAdd: 14, opacity: 0.22 },
                { color: '#FB923C', widthAdd: 6, opacity: 0.38 },
            ],
            trenchColor: '#1E1B18',
            trenchWidthRatio: 0.48,
        },
    ];

export function getArrowStyleBySlot(slotIndex: number): ArrowVisualStyle {
    const len = THEME_ARROW_STYLES.length;
    const safeIndex = ((slotIndex % len) + len) % len;
    return THEME_ARROW_STYLES[safeIndex];
}
export const CLASSIC_ARROW_STYLE = {
    shaftColor: '#17161b',
    shaftWidth: 0.08,
    shaftJoin: 'round' as const,
    tailFill: '#fffdf8',
    tailRadius: 0.11,
    tailStrokeWidth: 0.05,
    headPath: 'M0.26 0 L-0.12 -0.16 L-0.12 0.16 Z',
    headScale: 1.12,
    headGradient: {
        id: 'head-shade',
        gradientUnits: 'userSpaceOnUse' as const,
        cx: 0.06,
        cy: 0,
        r: 0.28,
        stops: [
            { offset: '0%', color: '#ff9b7a' },
            { offset: '45%', color: '#ff6847' },
            { offset: '85%', color: '#c93218' },
            { offset: '100%', color: '#9e210c' },
        ],
    },
};
