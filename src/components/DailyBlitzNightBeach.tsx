import { useEffect, useMemo, useRef } from 'react';
import {
    Animated,
    Easing,
    Image,
    Platform,
    StyleSheet,
    View,
    type ImageSourcePropType,
} from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';

const nativeDriver = Platform.OS !== 'web';

const BEACH_BG_SOURCE: ImageSourcePropType = require('../../assets/themes/nightbeach/beachnightbg.png');
const BEACH_RIPPLE_SOURCE: ImageSourcePropType = require('../../assets/themes/nightbeach/DailyBlitz_Beach_ripple_ring.png');
const PEARL_CLOSED_SOURCE: ImageSourcePropType = require('../../assets/themes/nightbeach/DailyBlitz_Beach_coral_closed.png');
const PEARL_OPEN_SOURCE: ImageSourcePropType = require('../../assets/themes/nightbeach/DailyBlitz_Beach_coral_pearl.png');

const SEAFOAM_BRIGHT = '#67E8F9';
const SEAFOAM_MID = '#22D3EE';
const SEAFOAM_DEEP = '#0E7490';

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

const FIREFLIES = Array.from({ length: 20 }, (_, id) => ({
    id,
    xRatio: ((id * 29 + 13) % 92) / 100,
    yRatio: 0.14 + ((id * 23 + 7) % 68) / 100,
    radius: 1.8 + (id % 3) * 0.9,
    driftX: 14 + (id % 3) * 9,
    driftY: 11 + ((id + 1) % 3) * 8,
    cycleMs: 2500 + (id % 5) * 650,
    delayMs: (id * 250) % 2200,
}));

const SHOOTING_STARS = [
    { id: 0, startXRatio: 0.18, startYRatio: 0.12, dx: 110, dy: 42, durationMs: 1400, pauseMs: 5200 },
    { id: 1, startXRatio: 0.68, startYRatio: 0.09, dx: 125, dy: 48, durationMs: 1500, pauseMs: 7400 },
];

function NightFirefly({
    fly,
    width,
    height,
}: {
    fly: (typeof FIREFLIES)[number];
    width: number;
    height: number;
}) {
    const glow = useRef(new Animated.Value(0)).current;
    const wander = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const glowLoop = Animated.loop(
            Animated.sequence([
                Animated.delay(fly.delayMs),
                Animated.timing(glow, {
                    toValue: 1,
                    duration: fly.cycleMs * 0.5,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(glow, {
                    toValue: 0,
                    duration: fly.cycleMs * 0.5,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );

        const wanderLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(wander, {
                    toValue: 1,
                    duration: fly.cycleMs * 1.15,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(wander, {
                    toValue: 0,
                    duration: fly.cycleMs * 1.15,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );

        glowLoop.start();
        wanderLoop.start();

        return () => {
            glowLoop.stop();
            wanderLoop.stop();
            glow.stopAnimation();
            wander.stopAnimation();
        };
    }, [fly.cycleMs, fly.delayMs, glow, wander]);

    const baseX = width * fly.xRatio;
    const baseY = height * fly.yRatio;
    const haloSize = fly.radius * 7.5;

    const style = useMemo(
        () => ({
            position: 'absolute' as const,
            left: baseX - haloSize / 2,
            top: baseY - haloSize / 2,
            width: haloSize,
            height: haloSize,
            borderRadius: haloSize / 2,
            backgroundColor: fly.id % 4 === 0 ? '#A7F3D0' : '#FEF08A',
            opacity: glow.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0.08, 0.65, 0.14],
            }),
            transform: [
                {
                    translateX: wander.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-fly.driftX, fly.driftX],
                    }),
                },
                {
                    translateY: wander.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-fly.driftY, fly.driftY],
                    }),
                },
                {
                    scale: glow.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.65, 1.3],
                    }),
                },
            ],
        }),
        [baseX, baseY, fly.driftX, fly.driftY, fly.id, glow, haloSize, wander],
    );

    return <Animated.View pointerEvents="none" style={style} />;
}

function NightShootingStar({
    star,
    width,
    height,
}: {
    star: (typeof SHOOTING_STARS)[number];
    width: number;
    height: number;
}) {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.delay(star.id * 2600 + 1200),
                Animated.timing(progress, {
                    toValue: 1,
                    duration: star.durationMs,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(progress, {
                    toValue: 0,
                    duration: 0,
                    useNativeDriver: nativeDriver,
                }),
                Animated.delay(star.pauseMs),
            ]),
        );

        loop.start();
        return () => {
            loop.stop();
            progress.stopAnimation();
        };
    }, [progress, star.durationMs, star.id, star.pauseMs]);

    const startX = width * star.startXRatio;
    const startY = height * star.startYRatio;
    const angleDeg = (Math.atan2(star.dy, star.dx) * 180) / Math.PI;

    const style = useMemo(
        () => ({
            position: 'absolute' as const,
            left: 0,
            top: 0,
            width: 54,
            height: 12,
            opacity: progress.interpolate({
                inputRange: [0, 0.15, 0.75, 1],
                outputRange: [0, 0.85, 0.55, 0],
            }),
            transform: [
                {
                    translateX: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [startX, startX + star.dx],
                    }),
                },
                {
                    translateY: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [startY, startY + star.dy],
                    }),
                },
                { rotate: `${angleDeg}deg` },
            ],
        }),
        [angleDeg, progress, star.dx, star.dy, startX, startY],
    );

    return (
        <Animated.View pointerEvents="none" style={style}>
            <Svg width={54} height={12} viewBox="0 0 54 12">
                <Line x1="4" y1="6" x2="46" y2="6" stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" />
                <Circle cx="48" cy="6" r="2.4" fill="#FFFFFF" />
            </Svg>
        </Animated.View>
    );
}

export function AnimatedCartoonFestivalBg({
    width,
    height,
}: {
    width: number;
    height: number;
    celebrating?: boolean;
}) {
    const moonGlow = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(moonGlow, {
                    toValue: 1,
                    duration: 3200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(moonGlow, {
                    toValue: 0,
                    duration: 3200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        loop.start();
        return () => {
            loop.stop();
            moonGlow.stopAnimation();
        };
    }, [moonGlow]);

    const w = Math.max(width, 320);
    const h = Math.max(height, 480);
    const moonHaloSize = Math.min(w, h) * 0.24;

    const moonHaloStyle = useMemo(
        () => ({
            position: 'absolute' as const,
            left: w * 0.5 - moonHaloSize / 2,
            top: h * 0.14 - moonHaloSize / 2,
            width: moonHaloSize,
            height: moonHaloSize,
            borderRadius: moonHaloSize / 2,
            backgroundColor: '#BAE6FD',
            opacity: moonGlow.interpolate({
                inputRange: [0, 1],
                outputRange: [0.05, 0.16],
            }),
            transform: [
                {
                    scale: moonGlow.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.92, 1.12],
                    }),
                },
            ],
        }),
        [h, moonGlow, moonHaloSize, w],
    );

    return (
        <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { width: w, height: h, overflow: 'hidden' }]}
        >
            <Image source={BEACH_BG_SOURCE} resizeMode="cover" fadeDuration={0} style={{ width: w, height: h }} />

            <Animated.View pointerEvents="none" style={moonHaloStyle} />

            {SHOOTING_STARS.map((star) => (
                <NightShootingStar key={star.id} star={star} width={w} height={h} />
            ))}

            {FIREFLIES.map((fly) => (
                <NightFirefly key={fly.id} fly={fly} width={w} height={h} />
            ))}
        </View>
    );
}

function NightBeachPearlSpot({ spot }: { spot: CrackerTarget }) {
    const reveal = useRef(new Animated.Value(spot.vanished ? 1 : 0)).current;
    const ripplePulse = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (!spot.vanished) {
            reveal.setValue(0);
            ripplePulse.setValue(0);
            return;
        }

        const revealAnim = Animated.spring(reveal, {
            toValue: 1,
            useNativeDriver: nativeDriver,
            speed: 12,
            bounciness: 8,
        });
        revealAnim.start();

        const rippleLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(ripplePulse, {
                    toValue: 1,
                    duration: 1250,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(ripplePulse, {
                    toValue: 0,
                    duration: 0,
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        rippleLoop.start();

        return () => {
            revealAnim.stop();
            rippleLoop.stop();
            reveal.stopAnimation();
            ripplePulse.stopAnimation();
        };
    }, [reveal, ripplePulse, spot.vanished]);

    const shellSize = spot.isFinale ? 62 : 56;
    const rippleSize = spot.isFinale ? 80 : 72;
    const boxSize = rippleSize + 24;

    const shellScale = reveal.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1, 1.14, 1],
    });
    const rippleScale = ripplePulse.interpolate({
        inputRange: [0, 1],
        outputRange: [0.78, 1.24],
    });
    const rippleOpacity = ripplePulse.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0.15, 0.72, 0],
    });

    return (
        <View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: spot.x - boxSize / 2,
                top: spot.y - boxSize / 2,
                width: boxSize,
                height: boxSize,
                zIndex: 18,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {spot.vanished ? (
                <Animated.View
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        width: rippleSize,
                        height: rippleSize,
                        opacity: rippleOpacity,
                        transform: [{ scale: rippleScale }],
                    }}
                >
                    <Image
                        source={BEACH_RIPPLE_SOURCE}
                        resizeMode="contain"
                        style={{ width: rippleSize, height: rippleSize }}
                    />
                </Animated.View>
            ) : null}

            <Animated.View
                style={{
                    width: shellSize,
                    height: shellSize,
                    transform: [{ scale: shellScale }],
                }}
            >
                <Image
                    source={spot.vanished ? PEARL_OPEN_SOURCE : PEARL_CLOSED_SOURCE}
                    resizeMode="contain"
                    style={{ width: shellSize, height: shellSize }}
                />
            </Animated.View>
        </View>
    );
}

export function StationaryCrackersGroup({ targets }: { targets: CrackerTarget[] }) {
    if (targets.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {targets.map((spot) => (
                <NightBeachPearlSpot key={spot.id} spot={spot} />
            ))}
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
            duration: 135,
            easing: Easing.out(Easing.quad),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(beam.id);
        });
        return () => {
            anim.stop();
            progress.stopAnimation();
        };
    }, [beam.id, onDone, progress]);

    const translateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [beam.fromX - 28, beam.toX - 28],
    });
    const translateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [beam.fromY - 28, beam.toY - 28],
    });
    const scale = progress.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0.7, 1.15, 0.85],
    });

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 56,
                height: 56,
                zIndex: 28,
                transform: [{ translateX }, { translateY }, { rotate: `${beam.angleDeg}deg` }, { scale }],
            }}
        >
            <Svg width={56} height={56} viewBox="0 0 56 56">
                <Line
                    x1="8"
                    y1="28"
                    x2="26"
                    y2="28"
                    stroke={SEAFOAM_MID}
                    strokeWidth="2.5"
                    strokeDasharray="4,3"
                    strokeLinecap="round"
                />
                <Polygon
                    points="46,28 28,19 32,28 28,37"
                    fill={SEAFOAM_BRIGHT}
                    stroke={SEAFOAM_DEEP}
                    strokeWidth="1.4"
                />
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
            duration: burst.isFinale ? 720 : 480,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(burst.id);
        });
        return () => {
            anim.stop();
            progress.stopAnimation();
        };
    }, [burst.id, burst.isFinale, onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0.15, 0.75, 0],
    });
    const scale = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.6, 1.35],
    });
    const ringRadius = burst.isFinale ? 56 : 42;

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
                <Circle
                    cx={burst.x}
                    cy={burst.y}
                    r={ringRadius * 0.78}
                    stroke={SEAFOAM_BRIGHT}
                    strokeWidth={2.2}
                    fill="none"
                />
                <Circle
                    cx={burst.x}
                    cy={burst.y}
                    r={ringRadius * 0.52}
                    stroke={SEAFOAM_MID}
                    strokeWidth={1.5}
                    strokeDasharray="5,4"
                    fill="none"
                />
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
