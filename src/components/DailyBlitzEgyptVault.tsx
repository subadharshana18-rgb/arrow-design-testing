import { useEffect, useRef } from 'react';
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
    Ellipse,
    Line,
    LinearGradient,
    Polygon,
    RadialGradient,
    Stop,
} from 'react-native-svg';

const nativeDriver = Platform.OS !== 'web';

const EGYPT_BG_SOURCE: ImageSourcePropType = require('../../assets/themes/egypt vault/Egyptbg.png');
const AMULET_LOCKED_SOURCE: ImageSourcePropType = require('../../assets/themes/egypt vault/amulet_locked.png');
const AMULET_UNLOCK_SOURCE: ImageSourcePropType = require('../../assets/themes/egypt vault/amulet_unlock.png');
const SUNDIAL_SOURCE: ImageSourcePropType = require('../../assets/themes/egypt vault/sundial.png');

// Oxidised copper green (patina) palette for strikes and unlocked sundial glow
const PATINA_BRIGHT = '#5EEAD4';
const PATINA_MID = '#2DD4BF';
const PATINA_DEEP = '#0F766E';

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

const SMOKE_BANDS = [
    { id: 0, yRatio: 0.24, height: 92, drift: 34, speed: 9200, opacity: 0.16 },
    { id: 1, yRatio: 0.52, height: 112, drift: -42, speed: 11400, opacity: 0.18 },
    { id: 2, yRatio: 0.76, height: 96, drift: 28, speed: 10200, opacity: 0.14 },
];

function SmokyVaultBand({
    band,
    width,
    height,
}: {
    band: (typeof SMOKE_BANDS)[number];
    width: number;
    height: number;
}) {
    const drift = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(drift, {
                    toValue: 1,
                    duration: band.speed,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(drift, {
                    toValue: 0,
                    duration: band.speed,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [band.speed, drift]);

    const translateX = drift.interpolate({
        inputRange: [0, 1],
        outputRange: [-band.drift, band.drift],
    });
    const smokeW = width + Math.abs(band.drift) * 2 + 120;
    const gradId = `vaultSmoke-${band.id}`;

    return (
        <Animated.View
            pointerEvents="none"
            style={{
                position: 'absolute',
                left: -(Math.abs(band.drift) + 60),
                top: Math.round(height * band.yRatio),
                width: smokeW,
                height: band.height,
                opacity: band.opacity,
                transform: [{ translateX }],
            }}
        >
            <Svg width={smokeW} height={band.height} viewBox={`0 0 ${smokeW} ${band.height}`}>
                <Defs>
                    <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#D6D3D1" stopOpacity="0" />
                        <Stop offset="0.5" stopColor="#E7E5E4" stopOpacity="0.45" />
                        <Stop offset="1" stopColor="#A8A29E" stopOpacity="0" />
                    </LinearGradient>
                </Defs>
                <Ellipse
                    cx={smokeW * 0.28}
                    cy={band.height * 0.5}
                    rx={smokeW * 0.34}
                    ry={band.height * 0.44}
                    fill={`url(#${gradId})`}
                />
                <Ellipse
                    cx={smokeW * 0.68}
                    cy={band.height * 0.52}
                    rx={smokeW * 0.38}
                    ry={band.height * 0.46}
                    fill={`url(#${gradId})`}
                />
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
    const w = Math.max(width, 320);
    const h = Math.max(height, 480);

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={EGYPT_BG_SOURCE} resizeMode="cover" fadeDuration={0} style={{ width: w, height: h }} />

            {SMOKE_BANDS.map((band) => (
                <SmokyVaultBand key={band.id} band={band} width={w} height={h} />
            ))}
        </View>
    );
}

function VaultAmuletSpot({ spot }: { spot: CrackerTarget }) {
    const reveal = useRef(new Animated.Value(spot.vanished ? 1 : 0)).current;
    const softGlow = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (!spot.vanished) {
            reveal.setValue(0);
            softGlow.setValue(0);
            return;
        }

        Animated.spring(reveal, {
            toValue: 1,
            useNativeDriver: nativeDriver,
            speed: 12,
            bounciness: 8,
        }).start();

        const glowLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(softGlow, {
                    toValue: 1,
                    duration: 1200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(softGlow, {
                    toValue: 0,
                    duration: 1200,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ]),
        );
        glowLoop.start();
        return () => glowLoop.stop();
    }, [reveal, softGlow, spot.vanished]);

    const amuletSize = spot.isFinale ? 58 : 52;
    const sundialSize = spot.isFinale ? 66 : 58;
    const boxSize = Math.max(amuletSize, sundialSize) + 24;

    const amuletScale = reveal.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1, 1.12, 0.96],
    });
    const sundialScale = reveal.interpolate({
        inputRange: [0, 1],
        outputRange: [0.45, 1],
    });
    const sundialOpacity = reveal.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.75, 0.95],
    });
    const haloOpacity = softGlow.interpolate({
        inputRange: [0, 1],
        outputRange: [0.16, 0.42],
    });
    const haloScale = softGlow.interpolate({
        inputRange: [0, 1],
        outputRange: [0.96, 1.08],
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
            {/* Sundial + gentle oxidised copper-green glow appear only after the amulet is unlocked */}
            {spot.vanished ? (
                <>
                    <Animated.View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            width: sundialSize * 1.15,
                            height: sundialSize * 1.15,
                            borderRadius: sundialSize * 0.575,
                            backgroundColor: PATINA_MID,
                            opacity: haloOpacity,
                            transform: [{ scale: haloScale }],
                        }}
                    />
                    <Animated.View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            width: sundialSize,
                            height: sundialSize,
                            opacity: sundialOpacity,
                            transform: [{ scale: sundialScale }],
                        }}
                    >
                        <Image
                            source={SUNDIAL_SOURCE}
                            resizeMode="contain"
                            style={{ width: sundialSize, height: sundialSize }}
                        />
                    </Animated.View>
                </>
            ) : null}

            {/* Locked amulet stays plain until struck, then turns into unlocked amulet */}
            <Animated.View
                style={{
                    width: amuletSize,
                    height: amuletSize,
                    transform: [{ scale: amuletScale }],
                }}
            >
                <Image
                    source={spot.vanished ? AMULET_UNLOCK_SOURCE : AMULET_LOCKED_SOURCE}
                    resizeMode="contain"
                    style={{ width: amuletSize, height: amuletSize }}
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
                <VaultAmuletSpot key={spot.id} spot={spot} />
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
        return () => anim.stop();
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
                    stroke={PATINA_MID}
                    strokeWidth="2.5"
                    strokeDasharray="4,3"
                    strokeLinecap="round"
                />
                <Polygon
                    points="46,28 28,19 32,28 28,37"
                    fill={PATINA_BRIGHT}
                    stroke={PATINA_DEEP}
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
            duration: burst.isFinale ? 720 : 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
        });
        anim.start(({ finished }) => {
            if (finished) onDone(burst.id);
        });
        return () => anim.stop();
    }, [burst.id, burst.isFinale, onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0.15, 0.72, 0],
    });
    const scale = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.65, 1.32],
    });
    const ringRadius = burst.isFinale ? 58 : 44;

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
                    <RadialGradient id={`patinaSeal-${burst.id}`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor={PATINA_BRIGHT} stopOpacity="0.45" />
                        <Stop offset="0.65" stopColor={PATINA_MID} stopOpacity="0.18" />
                        <Stop offset="1" stopColor={PATINA_DEEP} stopOpacity="0" />
                    </RadialGradient>
                </Defs>

                <Circle cx={burst.x} cy={burst.y} r={ringRadius * 0.9} fill={`url(#patinaSeal-${burst.id})`} />
                <Circle
                    cx={burst.x}
                    cy={burst.y}
                    r={ringRadius * 0.72}
                    stroke={PATINA_BRIGHT}
                    strokeWidth={2}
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