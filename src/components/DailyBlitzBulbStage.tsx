import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, {
    Circle,
    Defs,
    Ellipse,
    LinearGradient,
    Path,
    Polygon,
    Line,
    RadialGradient,
    Stop,
} from 'react-native-svg';

// --- Section 1: Assets & Types ---
const nativeDriver = Platform.OS !== 'web';

const STAGE_BG_SOURCE: ImageSourcePropType = require('../../assets/themes/stranger things/bg.png');
const STAGE_BULB_SOURCE: ImageSourcePropType = require('../../assets/themes/stranger things/bulb.png');

export type CrackerTarget = {
    id: number;
    x: number;
    y: number;
    vanished: boolean;
    isFinale: boolean;
};

export type StrikeBeam = {
    id: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    angleDeg: number;
    color: string;
};

export type CrackerExplosion = {
    id: number;
    x: number;
    y: number;
    c1: string;
    c2: string;
    c3: string;
    isFinale: boolean;
};

// --- Section 2: Drifting Mist & Spores ---
const SPORES = Array.from({ length: 26 }, (_, id) => ({
    id,
    xRatio: ((id * 41 + 9) % 94) / 100,
    yStartRatio: 0.22 + ((id * 29) % 72) / 100,
    size: 2.5 + (id % 3) * 1.5,
    drift: 16 + (id % 4) * 8,
    speed: 6200 + (id % 5) * 1350,
    delay: (id * 250) % 2400,
}));

const MIST_BANDS = [
    { yRatio: 0.22, height: 100, drift: 36, speed: 10800, opacity: 0.17 },
    { yRatio: 0.52, height: 122, drift: -44, speed: 13200, opacity: 0.2 },
    { yRatio: 0.78, height: 136, drift: 40, speed: 9800, opacity: 0.25 },
];

function FloatingSpore({
    spore,
    width,
    height,
}: {
    spore: (typeof SPORES)[number];
    width: number;
    height: number;
}) {
    const rise = useRef(new Animated.Value(0)).current;
    const sway = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const riseLoop = Animated.loop(
            Animated.sequence([
                Animated.delay(spore.delay),
                Animated.timing(rise, {
                    toValue: 1,
                    duration: spore.speed,
                    easing: Easing.linear,
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        const swayLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(sway, {
                    toValue: 1,
                    duration: 2100 + (spore.id % 4) * 350,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(sway, {
                    toValue: 0,
                    duration: 2100 + (spore.id % 4) * 350,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        riseLoop.start();
        swayLoop.start();
        return () => {
            riseLoop.stop();
            swayLoop.stop();
        };
    }, [rise, spore.delay, spore.id, spore.speed, sway]);

    const startY = height * spore.yStartRatio;
    const translateY = rise.interpolate({
        inputRange: [0, 1],
        outputRange: [startY, -24],
    });
    const translateX = sway.interpolate({
        inputRange: [0, 1],
        outputRange: [width * spore.xRatio - spore.drift * 0.5, width * spore.xRatio + spore.drift * 0.5],
    });
    const opacity = rise.interpolate({
        inputRange: [0, 0.15, 0.82, 1],
        outputRange: [0, 0.75, 0.55, 0],
    });

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: spore.size * 2,
                height: spore.size * 2,
                borderRadius: spore.size,
                backgroundColor: spore.id % 3 === 0 ? '#FCA5A5' : '#E2E8F0',
                opacity,
                transform: [{ translateX }, { translateY }],
            }}
        />
    );
}

function DriftingMistBand({
    band,
    width,
    height,
}: {
    band: (typeof MIST_BANDS)[number];
    width: number;
    height: number;
}) {
    const driftAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(driftAnim, {
                    toValue: 1,
                    duration: band.speed,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(driftAnim, {
                    toValue: 0,
                    duration: band.speed,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [band.speed, driftAnim]);

    const translateX = driftAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [-band.drift, band.drift],
    });
    const mistW = width + Math.abs(band.drift) * 2 + 120;
    const gradId = `mistGrad-${Math.round(band.yRatio * 100)}`;

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: -(Math.abs(band.drift) + 60),
                top: Math.round(height * band.yRatio),
                width: mistW,
                height: band.height,
                opacity: band.opacity,
                transform: [{ translateX }],
            }}
        >
            <Svg width={mistW} height={band.height} viewBox={`0 0 ${mistW} ${band.height}`}>
                <Defs>
                    <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#94A3B8" stopOpacity="0" />
                        <Stop offset="0.5" stopColor="#CBD5E1" stopOpacity="0.65" />
                        <Stop offset="1" stopColor="#475569" stopOpacity="0" />
                    </LinearGradient>
                </Defs>
                <Ellipse
                    cx={mistW * 0.28}
                    cy={band.height * 0.5}
                    rx={mistW * 0.34}
                    ry={band.height * 0.45}
                    fill={`url(#${gradId})`}
                />
                <Ellipse
                    cx={mistW * 0.72}
                    cy={band.height * 0.52}
                    rx={mistW * 0.36}
                    ry={band.height * 0.48}
                    fill={`url(#${gradId})`}
                />
            </Svg>
        </Animated.View>
    );
}

// --- Section 3: Background & Flickering Bulbs ---
export function AnimatedCartoonFestivalBg({
    width,
    height,
    celebrating,
    backgroundSource = STAGE_BG_SOURCE,
}: {
    width: number;
    height: number;
    celebrating: boolean;
    backgroundSource?: ImageSourcePropType;
}) {
    const flicker = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const flickerLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(flicker, { toValue: 1, duration: 85, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 0.2, duration: 70, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 0.95, duration: 120, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 0.35, duration: 550, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 1, duration: 100, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 0.3, duration: 900, useNativeDriver: nativeDriver }),
            ]),
        );
        flickerLoop.start();
        return () => flickerLoop.stop();
    }, [flicker]);

    const w = Math.max(width, 320);
    const h = Math.max(height, 480);
    const pulseOpacity = flicker.interpolate({
        inputRange: [0, 1],
        outputRange: [celebrating ? 0.24 : 0.06, celebrating ? 0.52 : 0.22],
    });

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image
                source={backgroundSource}
                resizeMode="cover"
                fadeDuration={0}
                style={{ width: w, height: h }}
            />

            {/* Subtle dark veil so UI text & board arrows stay high-contrast */}
            <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8, 10, 20, 0.34)' }]}
            />

            {/* Flickering light pulse */}
            <Animated.View
                pointerEvents="none"
                style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: '#EF4444', opacity: pulseOpacity },
                ]}
            />

            {MIST_BANDS.map((band, idx) => (
                <DriftingMistBand key={idx} band={band} width={w} height={h} />
            ))}

            {SPORES.map((spore) => (
                <FloatingSpore key={spore.id} spore={spore} width={w} height={h} />
            ))}
        </View>
    );
}

function FlickeringBulbSpot({
    spot,
    bulbSource,
    drained,
}: {
    spot: CrackerTarget;
    bulbSource: ImageSourcePropType;
    drained: boolean;
}) {
    const flicker = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (drained) {
            flicker.setValue(0.28);
            return;
        }
        const loop = Animated.loop(
            Animated.sequence([
                Animated.delay((spot.id * 190) % 700),
                Animated.timing(flicker, { toValue: 0.3, duration: 70, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 1, duration: 85, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 0.45, duration: 65, useNativeDriver: nativeDriver }),
                Animated.timing(flicker, { toValue: 1, duration: 850, useNativeDriver: nativeDriver }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [drained, flicker, spot.id]);

    const size = spot.isFinale ? 68 : 60;

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: spot.x - size / 2,
                top: spot.y - size / 2,
                width: size,
                height: size,
                zIndex: 18,
                opacity: flicker,
            }}
        >
            <Image
                source={bulbSource}
                resizeMode="contain"
                style={{
                    width: size,
                    height: size,
                    tintColor: drained ? '#1E1B4B' : undefined,
                }}
            />
        </Animated.View>
    );
}

export function StationaryCrackersGroup({
    targets,
    bulbSource = STAGE_BULB_SOURCE,
    drainedIds,
}: {
    targets: CrackerTarget[];
    bulbSource?: ImageSourcePropType;
    drainedIds?: ReadonlySet<number>;
}) {
    // Keep bulbs intact after clear when drainedIds is provided; otherwise preserve legacy filter.
    const visible = drainedIds ? targets : targets.filter((t) => !t.vanished);
    if (visible.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {visible.map((spot) => (
                <FlickeringBulbSpot
                    key={spot.id}
                    spot={spot}
                    bulbSource={bulbSource}
                    drained={Boolean(drainedIds?.has(spot.id) || spot.vanished)}
                />
            ))}
        </View>
    );
}

// --- Section 4: Strike Beams & Localized Rift Pull ---
function SingleStrikeBeam({
    beam,
    onDone,
}: {
    beam: StrikeBeam;
    onDone: (id: number) => void;
}) {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: 110,
            easing: Easing.linear,
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(beam.id);
        });
        return () => anim.stop();
    }, [beam.id, onDone, progress]);

    const translateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [beam.fromX - 42, beam.toX - 42],
    });
    const translateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [beam.fromY - 22, beam.toY - 22],
    });

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 84,
                height: 44,
                zIndex: 28,
                transform: [{ translateX }, { translateY }, { rotate: `${beam.angleDeg}deg` }],
            }}
        >
            <Svg width={84} height={44} viewBox="0 0 84 44">
                <Line x1="6" y1="22" x2="58" y2="22" stroke={beam.color} strokeWidth="6" strokeLinecap="round" />
                <Polygon points="80,22 56,11 60,22 56,33" fill="#F8FAFC" stroke="#090B14" strokeWidth="1.4" />
            </Svg>
        </Animated.View>
    );
}

export function StrikeBeamsLayer({
    beams,
    onBeamDone,
}: {
    beams: StrikeBeam[];
    onBeamDone: (id: number) => void;
}) {
    if (beams.length === 0) return null;
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {beams.map((beam) => (
                <SingleStrikeBeam key={beam.id} beam={beam} onDone={onBeamDone} />
            ))}
        </View>
    );
}

function SingleExplosion({
    burst,
    onDone,
}: {
    burst: CrackerExplosion;
    onDone: (id: number) => void;
}) {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: burst.isFinale ? 620 : 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(burst.id);
        });
        return () => anim.stop();
    }, [burst.id, burst.isFinale, onDone, progress]);

    const boxSize = burst.isFinale ? 156 : 120;
    const riftColor = burst.c1 || '#E11D48';

    // 1. Pull ring contracts inward toward the bulb's center
    const pullScale = progress.interpolate({
        inputRange: [0, 0.68, 1],
        outputRange: [1.15, 0.25, 0],
    });
    const pullOpacity = progress.interpolate({
        inputRange: [0, 0.2, 0.72, 1],
        outputRange: [0, 0.85, 0.45, 0],
    });

    // 2. Rift slit opens quickly, holds during pull, then snaps shut
    const riftScaleX = progress.interpolate({
        inputRange: [0, 0.25, 0.72, 1],
        outputRange: [0.08, 1.15, 1.0, 0.04],
    });
    const riftOpacity = progress.interpolate({
        inputRange: [0, 0.15, 0.8, 1],
        outputRange: [0, 0.96, 0.85, 0],
    });

    // 3. Short localized implosion spark (no full-screen glow)
    const snapOpacity = progress.interpolate({
        inputRange: [0, 0.65, 0.78, 1],
        outputRange: [0, 0, 0.9, 0],
    });
    const snapScale = progress.interpolate({
        inputRange: [0, 0.72, 1],
        outputRange: [0.35, 1.25, 0.1],
    });

    return (
        <View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: burst.x - boxSize / 2,
                top: burst.y - boxSize / 2,
                width: boxSize,
                height: boxSize,
                zIndex: 38,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {/* Inward light-pull aura */}
            <Animated.View
                pointerEvents="none"
                style={{
                    position: 'absolute',
                    width: boxSize * 0.82,
                    height: boxSize * 0.82,
                    borderRadius: boxSize * 0.41,
                    opacity: pullOpacity,
                    transform: [{ scale: pullScale }],
                }}
            >
                <Svg width={boxSize * 0.82} height={boxSize * 0.82} viewBox="0 0 100 100">
                    <Defs>
                        <RadialGradient id={`riftPull-${burst.id}`} cx="50%" cy="50%" r="50%">
                            <Stop offset="0%" stopColor="#090B14" stopOpacity="0.9" />
                            <Stop offset="65%" stopColor={riftColor} stopOpacity="0.45" />
                            <Stop offset="100%" stopColor="#4C1D95" stopOpacity="0" />
                        </RadialGradient>
                    </Defs>
                    <Circle cx="50" cy="50" r="48" fill={`url(#riftPull-${burst.id})`} />
                </Svg>
            </Animated.View>

            {/* Jagged Upside Down rift slit */}
            <Animated.View
                pointerEvents="none"
                style={{
                    position: 'absolute',
                    width: boxSize * 0.9,
                    height: boxSize * 0.9,
                    opacity: riftOpacity,
                    transform: [{ scaleX: riftScaleX }],
                }}
            >
                <Svg width={boxSize * 0.9} height={boxSize * 0.9} viewBox="0 0 100 100">
                    <Path
                        d="M50 10 L58 28 L44 42 L61 56 L47 72 L53 90 L42 72 L54 55 L37 41 L50 27 Z"
                        fill="#090B14"
                        stroke="#FDA4AF"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                    />
                </Svg>
            </Animated.View>

            {/* Localized snap core */}
            <Animated.View
                pointerEvents="none"
                style={{
                    position: 'absolute',
                    width: boxSize * 0.28,
                    height: boxSize * 0.28,
                    borderRadius: boxSize * 0.14,
                    backgroundColor: '#FFF1F2',
                    opacity: snapOpacity,
                    transform: [{ scale: snapScale }],
                }}
            />
        </View>
    );
}

export function ExplosionsLayer({
    bursts,
    width,
    height,
    onBurstDone,
}: {
    bursts: CrackerExplosion[];
    width: number;
    height: number;
    onBurstDone: (id: number) => void;
}) {
    if (bursts.length === 0) return null;
    const w = Math.max(width, 320);
    const h = Math.max(height, 480);

    return (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
            {bursts.map((burst) => (
                <SingleExplosion key={burst.id} burst={burst} onDone={onBurstDone} />
            ))}
        </View>
    );
}