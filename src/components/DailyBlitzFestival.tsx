import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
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
    Rect,
    Stop,
} from 'react-native-svg';

const nativeDriver = Platform.OS !== 'web';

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

const STARS = [
    { x: 0.06, y: 0.08, r: 2.0 },
    { x: 0.15, y: 0.18, r: 1.3 },
    { x: 0.24, y: 0.06, r: 2.3 },
    { x: 0.34, y: 0.15, r: 1.4 },
    { x: 0.45, y: 0.07, r: 2.0 },
    { x: 0.56, y: 0.13, r: 1.3 },
    { x: 0.67, y: 0.08, r: 2.2 },
    { x: 0.78, y: 0.17, r: 1.5 },
    { x: 0.88, y: 0.09, r: 2.4 },
    { x: 0.95, y: 0.21, r: 1.4 },
    { x: 0.1, y: 0.29, r: 1.5 },
    { x: 0.9, y: 0.31, r: 1.6 },
    { x: 0.21, y: 0.36, r: 1.2 },
    { x: 0.72, y: 0.34, r: 1.4 },
];

const FLOATING_LANTERNS = [
    { bx: 0.08, by: 0.78, scale: 0.55, drift: 14, speed: 9200, phase: 0.1 },
    { bx: 0.16, by: 0.56, scale: 0.85, drift: 22, speed: 7800, phase: 0.45 },
    { bx: 0.24, by: 0.86, scale: 0.45, drift: 10, speed: 10400, phase: 0.75 },
    { bx: 0.33, by: 0.42, scale: 0.65, drift: 18, speed: 8600, phase: 0.25 },
    { bx: 0.41, by: 0.72, scale: 0.95, drift: 24, speed: 7400, phase: 0.6 },
    { bx: 0.51, by: 0.34, scale: 0.48, drift: 12, speed: 9900, phase: 0.85 },
    { bx: 0.59, by: 0.64, scale: 1.12, drift: 28, speed: 6900, phase: 0.15 },
    { bx: 0.68, by: 0.84, scale: 0.58, drift: 15, speed: 8900, phase: 0.52 },
    { bx: 0.77, by: 0.48, scale: 0.78, drift: 20, speed: 7600, phase: 0.32 },
    { bx: 0.85, by: 0.74, scale: 1.0, drift: 25, speed: 7200, phase: 0.68 },
    { bx: 0.93, by: 0.58, scale: 0.62, drift: 16, speed: 8400, phase: 0.9 },
    { bx: 0.46, by: 0.88, scale: 0.52, drift: 12, speed: 9600, phase: 0.38 },
];

const VILLAGE_HOUSES = [
    { xRatio: 0.08, yOffset: -72, scale: 0.82, litWindows: 2 },
    { xRatio: 0.17, yOffset: -60, scale: 1.0, litWindows: 3 },
    { xRatio: 0.29, yOffset: -84, scale: 0.74, litWindows: 2 },
    { xRatio: 0.41, yOffset: -56, scale: 1.08, litWindows: 3 },
    { xRatio: 0.53, yOffset: -68, scale: 0.92, litWindows: 2 },
    { xRatio: 0.65, yOffset: -80, scale: 0.78, litWindows: 2 },
    { xRatio: 0.76, yOffset: -58, scale: 1.04, litWindows: 3 },
    { xRatio: 0.88, yOffset: -66, scale: 0.88, litWindows: 2 },
];

function SkyLanternItem({
    lantern,
    width,
    height,
}: {
    lantern: (typeof FLOATING_LANTERNS)[number];
    width: number;
    height: number;
}) {
    const climb = useRef(new Animated.Value(lantern.phase)).current;
    const sway = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        let active = true;
        const runClimb = () => {
            if (!active) return;
            climb.setValue(0);
            Animated.timing(climb, {
                toValue: 1,
                duration: lantern.speed,
                easing: Easing.linear,
                useNativeDriver: nativeDriver,
            }).start(({ finished }) => {
                if (finished && active) runClimb();
            });
        };

        const startDelay = setTimeout(runClimb, Math.round(lantern.phase * 1200));

        const swayLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(sway, {
                    toValue: 1,
                    duration: 2400,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(sway, {
                    toValue: 0,
                    duration: 2400,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        swayLoop.start();

        return () => {
            active = false;
            clearTimeout(startDelay);
            swayLoop.stop();
        };
    }, [climb, lantern.phase, lantern.speed, sway]);

    const startY = height * lantern.by;
    const endY = -70;
    const translateY = climb.interpolate({
        inputRange: [0, 1],
        outputRange: [startY, endY],
    });
    const fadeOpacity = climb.interpolate({
        inputRange: [0, 0.12, 0.85, 1],
        outputRange: [0, 0.95, 0.9, 0],
    });
    const translateX = sway.interpolate({
        inputRange: [0, 1],
        outputRange: [width * lantern.bx - lantern.drift * 0.5, width * lantern.bx + lantern.drift * 0.5],
    });
    const rotate = sway.interpolate({
        inputRange: [0, 1],
        outputRange: ['-6deg', '6deg'],
    });

    const w = 28 * lantern.scale;
    const h = 36 * lantern.scale;
    const gradId = `lanternShell-${Math.round(lantern.bx * 100)}-${Math.round(lantern.by * 100)}`;
    const auraId = `lanternAura-${Math.round(lantern.bx * 100)}-${Math.round(lantern.by * 100)}`;

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: w * 2.2,
                height: h * 2.2,
                opacity: fadeOpacity,
                transform: [{ translateX }, { translateY }, { rotate }],
            }}
        >
            <Svg width={w * 2.2} height={h * 2.2} viewBox="0 0 64 80">
                <Defs>
                    <RadialGradient id={auraId} cx="50%" cy="55%" r="50%">
                        <Stop offset="0" stopColor="#FFD166" stopOpacity="0.65" />
                        <Stop offset="0.55" stopColor="#FF9E00" stopOpacity="0.22" />
                        <Stop offset="1" stopColor="#FF5400" stopOpacity="0" />
                    </RadialGradient>
                    <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#FF7B00" />
                        <Stop offset="0.5" stopColor="#FFB703" />
                        <Stop offset="1" stopColor="#FFF8D6" />
                    </LinearGradient>
                </Defs>
                <Circle cx="32" cy="40" r="30" fill={`url(#${auraId})`} />
                <Path
                    d="M 22 22 Q 32 17 42 22 L 46 48 Q 32 54 18 48 Z"
                    fill={`url(#${gradId})`}
                    stroke="#FFE89E"
                    strokeWidth="1.2"
                />
                <Path
                    d="M 26 21 Q 25 35 24 49 M 38 21 Q 39 35 40 49"
                    stroke="#B54700"
                    strokeWidth="0.9"
                    strokeOpacity="0.45"
                    fill="none"
                />
                <Rect x="25" y="48" width="14" height="3" rx="1.2" fill="#8C3B00" />
                <Circle cx="32" cy="44" r="4.5" fill="#FFFDF5" opacity="0.9" />
            </Svg>
        </Animated.View>
    );
}

function VillageCottage({
    x,
    y,
    scale,
    litWindows,
}: {
    x: number;
    y: number;
    scale: number;
    litWindows: number;
}) {
    return (
        <G transform={`translate(${x}, ${y}) scale(${scale})`}>
            {/* Soft warm ground & porch glow */}
            <Ellipse cx={0} cy={22} rx={36} ry={9} fill="#FF9E00" opacity={0.22} />

            {/* Main cottage body */}
            <Path d="M -22 -4 L 22 -4 L 22 20 L -22 20 Z" fill="#181129" />
            <Path d="M 4 -4 L 22 -4 L 22 20 L 4 20 Z" fill="#100B1D" />

            {/* Sloped pitched roof with warm amber rim highlight */}
            <Path
                d="M -28 -2 Q 0 -24 28 -2 L 23 -8 Q 0 -28 -23 -8 Z"
                fill="#2B1C42"
            />
            <Path
                d="M -26 -2 Q 0 -22 26 -2"
                stroke="#FFB703"
                strokeWidth="1.3"
                strokeOpacity="0.55"
                fill="none"
            />

            {/* Side extension / chimney */}
            <Rect x={11} y={-20} width={6} height={11} rx={1} fill="#140E22" />

            {/* Warm glowing cottage windows */}
            <Rect x={-14} y={4} width={8} height={8} rx={1.5} fill="#FFD166" opacity={0.92} />
            <Circle cx={-10} cy={8} r={11} fill="#FF9E00" opacity={0.22} />

            {litWindows >= 2 && (
                <>
                    <Rect x={5} y={4} width={8} height={8} rx={1.5} fill="#FFBE3B" opacity={0.85} />
                    <Circle cx={9} cy={8} r={10} fill="#FF9E00" opacity={0.18} />
                </>
            )}

            {litWindows >= 3 && (
                <Rect x={-4} y={12} width={7} height={8} rx={1.2} fill="#FFF3B0" opacity={0.78} />
            )}
        </G>
    );
}

export function AnimatedCartoonFestivalBg({
    width,
    height,
    celebrating,
}: {
    width: number;
    height: number;
    celebrating: boolean;
}) {
    const cloudDrift = useRef(new Animated.Value(0)).current;
    const nearCloudDrift = useRef(new Animated.Value(0)).current;
    const horizonGlow = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const farClouds = Animated.loop(
            Animated.sequence([
                Animated.timing(cloudDrift, {
                    toValue: 1,
                    duration: 14000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(cloudDrift, {
                    toValue: 0,
                    duration: 14000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        const nearClouds = Animated.loop(
            Animated.sequence([
                Animated.timing(nearCloudDrift, {
                    toValue: 1,
                    duration: 9500,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(nearCloudDrift, {
                    toValue: 0,
                    duration: 9500,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        const glow = Animated.loop(
            Animated.sequence([
                Animated.timing(horizonGlow, {
                    toValue: 1,
                    duration: 3200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(horizonGlow, {
                    toValue: 0,
                    duration: 3200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        farClouds.start();
        nearClouds.start();
        glow.start();
        return () => {
            farClouds.stop();
            nearClouds.stop();
            glow.stop();
        };
    }, [cloudDrift, horizonGlow, nearCloudDrift]);

    const w = Math.max(width, 320);
    const h = Math.max(height, 480);
    const farCloudShift = cloudDrift.interpolate({ inputRange: [0, 1], outputRange: [-24, 24] });
    const nearCloudShift = nearCloudDrift.interpolate({ inputRange: [0, 1], outputRange: [30, -30] });
    const glowPulse = horizonGlow.interpolate({
        inputRange: [0, 1],
        outputRange: [celebrating ? 0.55 : 0.34, celebrating ? 0.78 : 0.52],
    });

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                <Defs>
                    <LinearGradient id="customTwilightSky" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#05091A" />
                        <Stop offset="0.34" stopColor="#0E1B3D" />
                        <Stop offset="0.68" stopColor="#1D2954" />
                        <Stop offset="0.88" stopColor="#6E2C3E" />
                        <Stop offset="1" stopColor="#E86A24" />
                    </LinearGradient>
                    <RadialGradient id="customHorizonFire" cx="0.5" cy="0.95" r="0.75">
                        <Stop offset="0" stopColor="#FFBE3B" stopOpacity="0.68" />
                        <Stop offset="0.48" stopColor="#FF5E1A" stopOpacity="0.28" />
                        <Stop offset="1" stopColor="#FF5E1A" stopOpacity="0" />
                    </RadialGradient>
                    <LinearGradient id="mountainDistantGrad" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#3B2554" />
                        <Stop offset="1" stopColor="#1D1330" />
                    </LinearGradient>
                    <LinearGradient id="mountainMidGrad" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#26193B" />
                        <Stop offset="1" stopColor="#130C21" />
                    </LinearGradient>
                    <LinearGradient id="foothillVillageGrad" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#171026" />
                        <Stop offset="1" stopColor="#090612" />
                    </LinearGradient>
                </Defs>

                <Rect x={0} y={0} width={w} height={h} fill="url(#customTwilightSky)" />
                <Rect x={0} y={0} width={w} height={h} fill="url(#customHorizonFire)" />

                {STARS.map((s, idx) => (
                    <Circle
                        key={idx}
                        cx={s.x * w}
                        cy={s.y * h * 0.85}
                        r={s.r}
                        fill="#FFFDF5"
                        opacity={idx % 2 === 0 ? 0.85 : 0.45}
                    />
                ))}

                {/* Layered mountain ranges framing the village */}
                <Path
                    d={`M 0 ${h - 155} L ${w * 0.14} ${h - 225} L ${w * 0.27} ${h - 178} L ${w * 0.46} ${h - 248} L ${w * 0.64} ${h - 186} L ${w * 0.82} ${h - 232} L ${w} ${h - 190} L ${w} ${h} L 0 ${h} Z`}
                    fill="url(#mountainDistantGrad)"
                />
                <Path
                    d={`M 0 ${h - 118} Q ${w * 0.19} ${h - 176} ${w * 0.38} ${h - 134} Q ${w * 0.58} ${h - 188} ${w * 0.78} ${h - 142} L ${w} ${h - 158} L ${w} ${h} L 0 ${h} Z`}
                    fill="url(#mountainMidGrad)"
                />
                <Path
                    d={`M 0 ${h - 84} Q ${w * 0.25} ${h - 114} ${w * 0.5} ${h - 88} T ${w} ${h - 102} L ${w} ${h} L 0 ${h} Z`}
                    fill="url(#foothillVillageGrad)"
                />

                {/* Village cottages nestled along the mountain foothills */}
                <G transform={`translate(0, ${h})`}>
                    {VILLAGE_HOUSES.map((house, idx) => (
                        <VillageCottage
                            key={idx}
                            x={house.xRatio * w}
                            y={house.yOffset}
                            scale={house.scale}
                            litWindows={house.litWindows}
                        />
                    ))}
                </G>

                <Ellipse
                    cx={w * 0.5}
                    cy={h - 76}
                    rx={w * 0.48}
                    ry={34}
                    fill="#FF9E00"
                    opacity={0.2}
                />
            </Svg>

            <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { opacity: glowPulse }]}
            >
                <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
                    <Ellipse cx={w * 0.34} cy={h - 86} rx={w * 0.24} ry={22} fill="#FF7B00" opacity={0.35} />
                    <Ellipse cx={w * 0.68} cy={h - 90} rx={w * 0.24} ry={24} fill="#FFB703" opacity={0.3} />
                </Svg>
            </Animated.View>

            {/* Back & front moving cloud layers */}
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: farCloudShift }] }]}>
                <Svg width={w} height={h * 0.55} viewBox={`0 0 ${w} ${h * 0.55}`}>
                    <G opacity={0.22} fill="#2A4C7E">
                        <Ellipse cx={w * 0.16} cy={h * 0.19} rx={84} ry={18} />
                        <Ellipse cx={w * 0.22} cy={h * 0.17} rx={52} ry={15} />
                        <Ellipse cx={w * 0.58} cy={h * 0.24} rx={102} ry={20} />
                        <Ellipse cx={w * 0.64} cy={h * 0.21} rx={56} ry={16} />
                        <Ellipse cx={w * 0.88} cy={h * 0.17} rx={76} ry={16} />
                    </G>
                </Svg>
            </Animated.View>

            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: nearCloudShift }] }]}>
                <Svg width={w} height={h * 0.55} viewBox={`0 0 ${w} ${h * 0.55}`}>
                    <G opacity={0.18} fill="#466DA6">
                        <Ellipse cx={w * 0.32} cy={h * 0.28} rx={74} ry={14} />
                        <Ellipse cx={w * 0.76} cy={h * 0.26} rx={88} ry={15} />
                    </G>
                </Svg>
            </Animated.View>

            {/* Floating lanterns rising with gentle sway */}
            {FLOATING_LANTERNS.map((lantern, idx) => (
                <SkyLanternItem key={idx} lantern={lantern} width={w} height={h} />
            ))}
        </View>
    );
}

export function StationaryCrackersGroup({ targets }: { targets: CrackerTarget[] }) {
    const active = targets.filter((t) => !t.vanished);
    if (active.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {active.map((spot) => {
                const size = spot.isFinale ? 72 : 64;
                return (
                    <View
                        key={spot.id}
                        style={{
                            position: 'absolute',
                            left: spot.x - size / 2,
                            top: spot.y - size / 2,
                            width: size,
                            height: size,
                            zIndex: 18,
                        }}
                    >
                        <Svg width={size} height={size} viewBox="0 0 88 88">
                            <Defs>
                                <RadialGradient id={`spotGlow-${spot.id}`} cx="50%" cy="50%" r="50%">
                                    <Stop offset="0" stopColor="#FFD166" stopOpacity="0.65" />
                                    <Stop offset="0.55" stopColor="#FF595E" stopOpacity="0.28" />
                                    <Stop offset="1" stopColor="#FF595E" stopOpacity="0" />
                                </RadialGradient>
                                <LinearGradient id={`spotBarrel-${spot.id}`} x1="0" y1="0" x2="1" y2="0">
                                    <Stop offset="0" stopColor={spot.isFinale ? '#FFE066' : '#FF595E'} />
                                    <Stop offset="0.55" stopColor={spot.isFinale ? '#F4A200' : '#D90429'} />
                                    <Stop offset="1" stopColor={spot.isFinale ? '#9E5B00' : '#800F2F'} />
                                </LinearGradient>
                            </Defs>

                            <Circle cx="44" cy="44" r="42" fill={`url(#spotGlow-${spot.id})`} />
                            <G transform="rotate(24 44 44)">
                                <Rect x="42" y="54" width="4" height="24" rx="2" fill="#E9C46A" stroke="#5C3D00" strokeWidth="1" />
                                <Polygon points="31,48 24,57 32,55" fill="#FFB703" stroke="#2B0900" strokeWidth="1.2" />
                                <Polygon points="57,48 64,57 56,55" fill="#FFB703" stroke="#2B0900" strokeWidth="1.2" />
                                <Rect
                                    x="31"
                                    y="24"
                                    width="26"
                                    height="32"
                                    rx="4"
                                    fill={`url(#spotBarrel-${spot.id})`}
                                    stroke="#2B0900"
                                    strokeWidth="1.6"
                                />
                                <Rect x="32" y="30" width="24" height="4.5" fill="#FFD166" />
                                <Rect x="32" y="46" width="24" height="4.5" fill="#FFD166" />
                                <Circle cx="44" cy="40" r="4" fill="#FFFDF5" />
                                <Polygon
                                    points="44,8 28,25 60,25"
                                    fill="#FFD166"
                                    stroke="#2B0900"
                                    strokeWidth="1.6"
                                    strokeLinejoin="round"
                                />
                                <Path d="M 44 56 Q 38 64 33 65" stroke="#FFF3B0" strokeWidth="2.2" fill="none" strokeLinecap="round" />
                                <Circle cx="32" cy="65" r="5.5" fill="#FF9E00" opacity={0.6} />
                                <Circle cx="32" cy="65" r="2.8" fill="#FFFDF5" />
                            </G>
                        </Svg>
                    </View>
                );
            })}
        </View>
    );
}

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
                <Line x1="6" y1="22" x2="58" y2="22" stroke={beam.color} strokeWidth="6.5" strokeLinecap="round" />
                <Polygon points="80,22 56,10 60,22 56,34" fill={beam.color} stroke="#1B1438" strokeWidth="1.4" />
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
            duration: burst.isFinale ? 1150 : 520,
            easing: Easing.out(Easing.exp),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(burst.id);
        });
        return () => anim.stop();
    }, [burst.id, burst.isFinale, onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.06, 0.74, 1],
        outputRange: [0.85, 1, 0.92, 0],
    });
    const scale = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.28, 1.15],
    });
    const radius = burst.isFinale ? 158 : 128;
    const count = burst.isFinale ? 26 : 22;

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
                    <RadialGradient id={`expCore-${burst.id}`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                        <Stop offset="0.3" stopColor={burst.c1} stopOpacity="0.68" />
                        <Stop offset="0.65" stopColor={burst.c2} stopOpacity="0.28" />
                        <Stop offset="1" stopColor={burst.c3} stopOpacity="0" />
                    </RadialGradient>
                </Defs>

                <Circle cx={burst.x} cy={burst.y} r={radius * 0.75} fill={`url(#expCore-${burst.id})`} />
                <Circle
                    cx={burst.x}
                    cy={burst.y}
                    r={radius * 0.44}
                    stroke={burst.c1}
                    strokeWidth={2}
                    strokeDasharray="6,6"
                    fill="none"
                    opacity={0.85}
                />

                {Array.from({ length: count }, (_, rIdx) => {
                    const angle = (rIdx / count) * Math.PI * 2;
                    const dist = radius * (rIdx % 2 === 0 ? 1.05 : 0.78);
                    const startR = radius * 0.14;
                    const midR = dist * 0.62;
                    const x0 = burst.x + Math.cos(angle) * startR;
                    const y0 = burst.y + Math.sin(angle) * startR;
                    const x1 = burst.x + Math.cos(angle + 0.05) * midR;
                    const y1 = burst.y + Math.sin(angle + 0.05) * midR;
                    const x2 = burst.x + Math.cos(angle + 0.1) * dist;
                    const y2 = burst.y + Math.sin(angle + 0.1) * dist + 12;
                    const color = rIdx % 3 === 0 ? burst.c1 : rIdx % 3 === 1 ? burst.c2 : burst.c3;

                    return (
                        <G key={rIdx}>
                            <Path
                                d={`M ${x0} ${y0} Q ${x1} ${y1} ${x2} ${y2}`}
                                stroke={color}
                                strokeWidth={burst.isFinale ? 3.6 : 3}
                                strokeLinecap="round"
                                fill="none"
                            />
                            <Circle cx={x2} cy={y2} r={burst.isFinale ? 4 : 3.2} fill="#FFFDF5" />
                            <Circle
                                cx={burst.x + Math.cos(angle - 0.16) * (dist * 0.56)}
                                cy={burst.y + Math.sin(angle - 0.16) * (dist * 0.56)}
                                r={2}
                                fill={burst.c1}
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