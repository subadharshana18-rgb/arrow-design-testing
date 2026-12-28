import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
    Animated,
    Easing,
    Image,
    Platform,
    StyleSheet,
    View,
    type ImageSourcePropType,
} from 'react-native';
import Svg, {
    Circle,
    Defs,
    Line,
    Polygon,
    RadialGradient,
    Stop,
} from 'react-native-svg';

export interface SpaceTarget {
    id: number;
    x: number;
    y: number;
    vanished?: boolean;
    isFinale?: boolean;
}

export interface StrikeBeam {
    id: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    angleDeg: number;
    color: string;
}

export interface SpaceExplosion {
    id: number;
    x: number;
    y: number;
    isFinale?: boolean;
}

export interface BoardStageBounds {
    x: number;
    y: number;
    w: number;
    h: number;
}

const useNativeDriver = Platform.OS !== 'web';

const SPACE_BG_SOURCE: ImageSourcePropType = require('../../assets/themes/space/spacebg.png');
const SPACE_BEACON_SOURCE: ImageSourcePropType = require('../../assets/themes/space/beacon.png');
const SPACE_REVEAL_SOURCE: ImageSourcePropType = require('../../assets/themes/space/orrery-reveal.png');

export interface DeepSpaceBgProps {
    width: number;
    height: number;
    celebrating?: boolean;
    completed?: boolean;
    /** Optional puzzle stage bounds (relative to the same container as DeepSpaceBg). */
    boardBox?: BoardStageBounds;
    /** Optional explicit center X override (relative to container). */
    boardCenterX?: number;
    /** Optional explicit center Y override (relative to container). */
    boardCenterY?: number;
    /** Optional explicit puzzle span size used to scale the reveal emblem. */
    boardSize?: number;
}

export function DeepSpaceBg({
    width,
    height,
    celebrating = false,
    completed = false,
    boardBox,
    boardCenterX,
    boardCenterY,
    boardSize,
}: DeepSpaceBgProps) {
    // Intentionally ignore `celebrating` (bursts) for the reveal so it only triggers on completion.
    void celebrating;
    const isRevealed = completed;

    const revealProgress = useRef(new Animated.Value(0)).current;
    const spinProgress = useRef(new Animated.Value(0)).current;
    const pulseProgress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (!isRevealed) {
            revealProgress.setValue(0);
            spinProgress.setValue(0);
            pulseProgress.setValue(0);
            return;
        }

        const entrance = Animated.sequence([
            Animated.timing(revealProgress, {
                toValue: 1,
                duration: 950,
                easing: Easing.out(Easing.exp),
                useNativeDriver,
            }),
        ]);

        const spin = Animated.loop(
            Animated.timing(spinProgress, {
                toValue: 1,
                duration: 22000,
                easing: Easing.linear,
                useNativeDriver,
            }),
        );

        const pulse = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseProgress, {
                    toValue: 1,
                    duration: 1600,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver,
                }),
                Animated.timing(pulseProgress, {
                    toValue: 0,
                    duration: 1600,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver,
                }),
            ]),
        );

        entrance.start();
        spin.start();
        pulse.start();

        return () => {
            entrance.stop();
            spin.stop();
            pulse.stop();
        };
    }, [isRevealed, pulseProgress, revealProgress, spinProgress]);

    const w = Math.max(width, 320);
    const h = Math.max(height, 480);

    const hasValidBox = Boolean(boardBox && boardBox.w > 20 && boardBox.h > 20);
    const centerX =
        boardCenterX ?? (hasValidBox && boardBox ? boardBox.x + boardBox.w / 2 : w / 2);
    const centerY =
        boardCenterY ?? (hasValidBox && boardBox ? boardBox.y + boardBox.h / 2 : h / 2);

    const stageSpan =
        boardSize ??
        (hasValidBox && boardBox ? Math.min(boardBox.w, boardBox.h) : Math.min(w, h) * 0.78);
    const emblemSize = Math.max(180, Math.min(stageSpan * 0.92, Math.min(w, h) * 0.76));
    const ringSize = emblemSize * 1.24;

    const emblemScale = useMemo(
        () =>
            revealProgress.interpolate({
                inputRange: [0, 0.55, 0.82, 1],
                outputRange: [0.22, 1.14, 0.97, 1],
            }),
        [revealProgress],
    );

    const emblemOpacity = useMemo(
        () =>
            revealProgress.interpolate({
                inputRange: [0, 0.25, 1],
                outputRange: [0, 1, 1],
            }),
        [revealProgress],
    );

    const spinDeg = useMemo(
        () =>
            spinProgress.interpolate({
                inputRange: [0, 1],
                outputRange: ['0deg', '360deg'],
            }),
        [spinProgress],
    );

    const counterSpinDeg = useMemo(
        () =>
            spinProgress.interpolate({
                inputRange: [0, 1],
                outputRange: ['360deg', '0deg'],
            }),
        [spinProgress],
    );

    const shockwaveScale = useMemo(
        () =>
            revealProgress.interpolate({
                inputRange: [0, 0.75, 1],
                outputRange: [0.35, 1.25, 1.4],
            }),
        [revealProgress],
    );

    const shockwaveOpacity = useMemo(
        () =>
            revealProgress.interpolate({
                inputRange: [0, 0.2, 0.85, 1],
                outputRange: [0, 0.85, 0.25, 0],
            }),
        [revealProgress],
    );

    const auraOpacity = useMemo(
        () =>
            pulseProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 0.85],
            }),
        [pulseProgress],
    );

    const auraScale = useMemo(
        () =>
            pulseProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.96, 1.06],
            }),
        [pulseProgress],
    );

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={SPACE_BG_SOURCE} resizeMode="cover" fadeDuration={0} style={{ width: w, height: h }} />
            <View style={[StyleSheet.absoluteFill, styles.scrim]} />

            {isRevealed ? (
                <>
                    {/* Expanding completion shockwave */}
                    <Animated.View
                        style={[
                            styles.revealLayer,
                            {
                                left: centerX - ringSize / 2,
                                top: centerY - ringSize / 2,
                                width: ringSize,
                                height: ringSize,
                                opacity: shockwaveOpacity,
                                transform: [{ scale: shockwaveScale }],
                            },
                        ]}
                    >
                        <Svg width={ringSize} height={ringSize} viewBox="0 0 120 120">
                            <Circle
                                cx="60"
                                cy="60"
                                r="54"
                                fill="none"
                                stroke="#7DD3FC"
                                strokeWidth="2.5"
                                strokeDasharray="10 6"
                            />
                        </Svg>
                    </Animated.View>

                    {/* Counter-rotating celestial halo */}
                    <Animated.View
                        style={[
                            styles.revealLayer,
                            {
                                left: centerX - ringSize / 2,
                                top: centerY - ringSize / 2,
                                width: ringSize,
                                height: ringSize,
                                opacity: Animated.multiply(revealProgress, auraOpacity),
                                transform: [{ rotate: counterSpinDeg }, { scale: auraScale }],
                            },
                        ]}
                    >
                        <Svg width={ringSize} height={ringSize} viewBox="0 0 120 120">
                            <Defs>
                                <RadialGradient id="orreryAura" cx="50%" cy="50%" r="50%">
                                    <Stop offset="45%" stopColor="#38BDF8" stopOpacity="0" />
                                    <Stop offset="82%" stopColor="#38BDF8" stopOpacity="0.28" />
                                    <Stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
                                </RadialGradient>
                            </Defs>
                            <Circle cx="60" cy="60" r="56" fill="url(#orreryAura)" />
                            <Circle
                                cx="60"
                                cy="60"
                                r="49"
                                fill="none"
                                stroke="#BAE6FD"
                                strokeWidth="1.2"
                                strokeOpacity="0.55"
                                strokeDasharray="3 9"
                            />
                        </Svg>
                    </Animated.View>

                    {/* Orrery emblem centered on the puzzle stage */}
                    <Animated.View
                        style={[
                            styles.revealContainer,
                            styles.revealGlow,
                            {
                                left: centerX - emblemSize / 2,
                                top: centerY - emblemSize / 2,
                                width: emblemSize,
                                height: emblemSize,
                                opacity: emblemOpacity,
                                transform: [{ scale: emblemScale }, { rotate: spinDeg }],
                            },
                        ]}
                    >
                        <Image
                            source={SPACE_REVEAL_SOURCE}
                            resizeMode="contain"
                            style={{ width: emblemSize, height: emblemSize }}
                        />
                    </Animated.View>
                </>
            ) : null}
        </View>
    );
}

interface BeaconSpotProps {
    spot: SpaceTarget;
    drained: boolean;
}

function BeaconSpot({ spot, drained }: BeaconSpotProps) {
    const pulse = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (drained) {
            pulse.setValue(0.35);
            return;
        }

        const loop = Animated.loop(
            Animated.sequence([
                Animated.delay((spot.id * 150) % 600),
                Animated.timing(pulse, { toValue: 0.65, duration: 900, useNativeDriver }),
                Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [drained, pulse, spot.id]);

    const size = spot.isFinale ? 68 : 60;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.beacon,
                {
                    left: spot.x - size / 2,
                    top: spot.y - size / 2,
                    width: size,
                    height: size,
                    opacity: pulse,
                },
            ]}
        >
            <Image
                source={SPACE_BEACON_SOURCE}
                resizeMode="contain"
                style={[
                    { width: size, height: size },
                    drained ? styles.beaconDrained : undefined,
                ]}
            />
        </Animated.View>
    );
}

export interface DeepSpaceTargetsProps {
    targets: SpaceTarget[];
    drainedIds?: ReadonlySet<number>;
}

export function DeepSpaceTargets({ targets, drainedIds }: DeepSpaceTargetsProps) {
    const visible = useMemo(
        () => (drainedIds ? targets : targets.filter((t) => !t.vanished)),
        [drainedIds, targets],
    );

    if (visible.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {visible.map((spot) => (
                <BeaconSpot
                    key={spot.id}
                    spot={spot}
                    drained={Boolean(drainedIds?.has(spot.id) || spot.vanished)}
                />
            ))}
        </View>
    );
}

interface SingleSpaceBeamProps {
    beam: StrikeBeam;
    onDone: (id: number) => void;
}

function SingleSpaceBeam({ beam, onDone }: SingleSpaceBeamProps) {
    const progress = useRef(new Animated.Value(0)).current;

    const handleDone = useCallback(() => {
        onDone(beam.id);
    }, [beam.id, onDone]);

    useEffect(() => {
        progress.setValue(0);
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: 110,
            easing: Easing.linear,
            useNativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) handleDone();
        });
        return () => anim.stop();
    }, [handleDone, progress]);

    const translateX = useMemo(
        () =>
            progress.interpolate({
                inputRange: [0, 1],
                outputRange: [beam.fromX - 42, beam.toX - 42],
            }),
        [beam.fromX, beam.toX, progress],
    );

    const translateY = useMemo(
        () =>
            progress.interpolate({
                inputRange: [0, 1],
                outputRange: [beam.fromY - 22, beam.toY - 22],
            }),
        [beam.fromY, beam.toY, progress],
    );

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.beam,
                {
                    transform: [
                        { translateX },
                        { translateY },
                        { rotate: `${beam.angleDeg}deg` },
                    ],
                },
            ]}
        >
            <Svg width={84} height={44} viewBox="0 0 84 44">
                <Line
                    x1="6"
                    y1="22"
                    x2="58"
                    y2="22"
                    stroke={beam.color}
                    strokeWidth="5"
                    strokeLinecap="round"
                />
                <Polygon
                    points="80,22 56,12 60,22 56,32"
                    fill="#E0F2FE"
                    stroke="#0F172A"
                    strokeWidth="1.2"
                />
            </Svg>
        </Animated.View>
    );
}

export interface DeepSpaceBeamsProps {
    beams: StrikeBeam[];
    onBeamDone: (id: number) => void;
}

export function DeepSpaceBeams({ beams, onBeamDone }: DeepSpaceBeamsProps) {
    if (beams.length === 0) return null;
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {beams.map((beam) => (
                <SingleSpaceBeam key={beam.id} beam={beam} onDone={onBeamDone} />
            ))}
        </View>
    );
}

interface SingleGravityPulseProps {
    burst: SpaceExplosion;
    onDone: (id: number) => void;
}

function SingleGravityPulse({ burst, onDone }: SingleGravityPulseProps) {
    const progress = useRef(new Animated.Value(0)).current;

    const handleDone = useCallback(() => {
        onDone(burst.id);
    }, [burst.id, onDone]);

    useEffect(() => {
        progress.setValue(0);
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: burst.isFinale ? 600 : 400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) handleDone();
        });
        return () => anim.stop();
    }, [burst.isFinale, handleDone, progress]);

    const boxSize = burst.isFinale ? 156 : 120;

    const scale = useMemo(
        () =>
            progress.interpolate({
                inputRange: [0, 0.7, 1],
                outputRange: [1.25, 0.35, 0],
            }),
        [progress],
    );

    const opacity = useMemo(
        () =>
            progress.interpolate({
                inputRange: [0, 0.2, 0.8, 1],
                outputRange: [0, 0.9, 0.4, 0],
            }),
        [progress],
    );

    const gradientId = `spacePulse-${burst.id}`;

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.burst,
                {
                    left: burst.x - boxSize / 2,
                    top: burst.y - boxSize / 2,
                    width: boxSize,
                    height: boxSize,
                    opacity,
                    transform: [{ scale }],
                },
            ]}
        >
            <Svg width={boxSize} height={boxSize} viewBox="0 0 100 100">
                <Defs>
                    <RadialGradient id={gradientId} cx="50%" cy="50%" r="50%">
                        <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
                        <Stop offset="65%" stopColor="#818CF8" stopOpacity="0.35" />
                        <Stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
                    </RadialGradient>
                </Defs>
                <Circle cx="50" cy="50" r="46" fill={`url(#${gradientId})`} />
                <Circle
                    cx="50"
                    cy="50"
                    r="34"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="2"
                    strokeDasharray="8 6"
                />
            </Svg>
        </Animated.View>
    );
}

export interface DeepSpaceExplosionsProps {
    bursts: SpaceExplosion[];
    width: number;
    height: number;
    onBurstDone: (id: number) => void;
}

export function DeepSpaceExplosions({
    bursts,
    width,
    height,
    onBurstDone,
}: DeepSpaceExplosionsProps) {
    if (bursts.length === 0) return null;
    return (
        <View pointerEvents="none" style={{ width, height, position: 'absolute', left: 0, top: 0 }}>
            {bursts.map((burst) => (
                <SingleGravityPulse key={burst.id} burst={burst} onDone={onBurstDone} />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    scrim: {
        backgroundColor: 'rgba(6, 10, 24, 0.36)',
    },
    revealLayer: {
        position: 'absolute',
        zIndex: 9,
    },
    revealContainer: {
        position: 'absolute',
        zIndex: 10,
    },
    revealGlow: {
        shadowColor: '#38BDF8',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.9,
        shadowRadius: 26,
        elevation: 14,
    },
    beacon: {
        position: 'absolute',
        zIndex: 18,
    },
    beaconDrained: {
        tintColor: '#1E3A5F',
    },
    beam: {
        position: 'absolute',
        left: 0,
        top: 0,
        width: 84,
        height: 44,
        zIndex: 28,
    },
    burst: {
        position: 'absolute',
        zIndex: 38,
    },
});