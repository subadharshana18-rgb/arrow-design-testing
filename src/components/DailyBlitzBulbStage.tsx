import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, {
    Circle,
    Defs,
    Ellipse,
    G,
    Line,
    LinearGradient,
    Path,
    Polygon,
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

const GLASS_SHARDS = Array.from({ length: 16 }, (_, id) => ({
    id,
    angle: (id / 16) * Math.PI * 2 + (id % 2 === 0 ? 0.08 : -0.08),
    dist: 68 + (id % 4) * 28,
}));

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
}: {
    spot: CrackerTarget;
    bulbSource: ImageSourcePropType;
}) {
    const flicker = useRef(new Animated.Value(1)).current;

    useEffect(() => {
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
    }, [flicker, spot.id]);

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
                style={{ width: size, height: size }}
            />
        </Animated.View>
    );
}

export function StationaryCrackersGroup({
    targets,
    bulbSource = STAGE_BULB_SOURCE,
}: {
    targets: CrackerTarget[];
    bulbSource?: ImageSourcePropType;
}) {
    const active = targets.filter((t) => !t.vanished);
    if (active.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {active.map((spot) => (
                <FlickeringBulbSpot key={spot.id} spot={spot} bulbSource={bulbSource} />
            ))}
        </View>
    );
}

// --- Section 4: Strike Beams & Glass/Electric Shatter ---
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
                <Polygon points="80,22 56,11 60,22 56,33" fill="#FDE047" stroke="#090D16" strokeWidth="1.4" />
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
    width,
    height,
    onDone,
}: {
    burst: CrackerExplosion;
    width: number;
    height: number;
    onDone: (id: number) => void;
}) {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: burst.isFinale ? 900 : 480,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(burst.id);
        });
        return () => anim.stop();
    }, [burst.id, burst.isFinale, onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.12, 0.72, 1],
        outputRange: [0.9, 1, 0.75, 0],
    });
    const scale = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.3, 1.18],
    });

    const maxR = burst.isFinale ? 140 : 108;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                StyleSheet.absoluteFill,
                {
                    zIndex: 38,
                    opacity,
                    transform: [{ scale }],
                },
            ]}
        >
            <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
                <Defs>
                    <RadialGradient id={`fuseFlash-${burst.id}`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
                        <Stop offset="0.4" stopColor="#FACC15" stopOpacity="0.55" />
                        <Stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
                    </RadialGradient>
                </Defs>

                <Circle cx={burst.x} cy={burst.y} r={maxR * 0.65} fill={`url(#fuseFlash-${burst.id})`} />

                <Path
                    d={`M ${burst.x - 42} ${burst.y - 10} L ${burst.x - 16} ${burst.y - 26} L ${burst.x + 4} ${burst.y - 4} L ${burst.x + 28} ${burst.y - 22} L ${burst.x + 46} ${burst.y + 6}`}
                    stroke="#FDE047"
                    strokeWidth="3"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />

                {GLASS_SHARDS.map((shard) => {
                    const sx = burst.x + Math.cos(shard.angle) * (shard.dist * (burst.isFinale ? 1.2 : 1));
                    const sy = burst.y + Math.sin(shard.angle) * (shard.dist * (burst.isFinale ? 1.2 : 1));
                    const shardColor = shard.id % 2 === 0 ? '#E0F2FE' : '#BAE6FD';
                    return (
                        <G key={shard.id}>
                            <Polygon
                                points={`${sx},${sy - 7} ${sx + 5},${sy + 4} ${sx - 5},${sy + 3}`}
                                fill={shardColor}
                                opacity={0.9}
                            />
                        </G>
                    );
                })}
            </Svg>
        </Animated.View>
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
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {bursts.map((burst) => (
                <SingleExplosion key={burst.id} burst={burst} width={w} height={h} onDone={onBurstDone} />
            ))}
        </View>
    );
}