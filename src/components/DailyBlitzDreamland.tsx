import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

export type CrackerTarget = {
    id: number;
    x: number;
    y: number;
    vanished: boolean;
    isFinale?: boolean;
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
    isFinale?: boolean;
};

type BgProps = {
    width: number;
    height: number;
    celebrating: boolean;
    completed?: boolean;
    boardBox?: { x: number; y: number; w: number; h: number };
    boardSize?: number;
};

const DREAMLAND_BG = require('../../assets/themes/dreamland/dreamland-bg.png');
const DUST_PALETTE = ['#FFF7D6', '#F9A8D4', '#A5F3FC', '#E9D5FF', '#FDE68A'];

export function DreamlandBg({ celebrating, completed }: BgProps) {
    const drift = useRef(new Animated.Value(0)).current;
    const veil = useRef(new Animated.Value(0.28)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(drift, {
                    toValue: 1,
                    duration: 9000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
                Animated.timing(drift, {
                    toValue: 0,
                    duration: 9000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: true,
                }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [drift]);

    useEffect(() => {
        Animated.timing(veil, {
            toValue: completed ? 0.08 : celebrating ? 0.16 : 0.28,
            duration: 350,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
        }).start();
    }, [celebrating, completed, veil]);

    const shiftX = drift.interpolate({
        inputRange: [0, 1],
        outputRange: [-14, 14],
    });

    return (
        <View pointerEvents="none" style={styles.fullBleed}>
            <Animated.View style={[styles.bgMotionWrap, { transform: [{ translateX: shiftX }, { scale: 1.06 }] }]}>
                <Image source={DREAMLAND_BG} resizeMode="cover" fadeDuration={0} style={styles.bgImage} />
            </Animated.View>
            <Animated.View style={[styles.contrastVeil, { opacity: veil }]} />
            {completed ? <View style={styles.finaleGlow} /> : null}
        </View>
    );
}

export function DreamlandTargets({
    targets,
    drainedIds,
}: {
    targets: CrackerTarget[];
    drainedIds?: ReadonlySet<number>;
}) {
    return (
        <View pointerEvents="none" style={styles.fullBleed}>
            {targets.map((target) => {
                if (target.vanished || drainedIds?.has(target.id)) return null;
                return (
                    <View
                        key={target.id}
                        style={[
                            styles.lantern,
                            {
                                left: target.x - 16,
                                top: target.y - 16,
                                borderColor: target.isFinale ? '#FFE66D' : '#F9A8D4',
                            },
                        ]}
                    >
                        <View style={styles.lanternCore} />
                    </View>
                );
            })}
        </View>
    );
}

export function DreamlandBeams({
    beams,
    onBeamDone,
}: {
    beams: StrikeBeam[];
    onBeamDone: (id: number) => void;
}) {
    return (
        <View pointerEvents="none" style={styles.fullBleed}>
            {beams.map((beam) => (
                <BeamItem key={beam.id} beam={beam} onDone={() => onBeamDone(beam.id)} />
            ))}
        </View>
    );
}

function BeamItem({ beam, onDone }: { beam: StrikeBeam; onDone: () => void }) {
    const progress = useRef(new Animated.Value(0)).current;
    const dx = beam.toX - beam.fromX;
    const dy = beam.toY - beam.fromY;
    const length = Math.max(12, Math.hypot(dx, dy));
    const midX = (beam.fromX + beam.toX) / 2;
    const midY = (beam.fromY + beam.toY) / 2;

    useEffect(() => {
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        });
        anim.start(({ finished }) => {
            if (finished) onDone();
        });
        return () => anim.stop();
    }, [onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.25, 1],
        outputRange: [0.35, 1, 0],
    });

    return (
        <Animated.View
            style={{
                position: 'absolute',
                left: midX - length / 2,
                top: midY - 2,
                width: length,
                height: 4,
                borderRadius: 999,
                backgroundColor: beam.color,
                opacity,
                transform: [{ rotate: `${beam.angleDeg}deg` }],
            }}
        />
    );
}

export function DreamlandExplosions({
    bursts,
    onBurstDone,
}: {
    bursts: CrackerExplosion[];
    width: number;
    height: number;
    onBurstDone: (id: number) => void;
}) {
    return (
        <View pointerEvents="none" style={styles.fullBleed}>
            {bursts.map((burst) => (
                <FairyDustBurstItem key={burst.id} burst={burst} onDone={() => onBurstDone(burst.id)} />
            ))}
        </View>
    );
}

function FairyDustBurstItem({ burst, onDone }: { burst: CrackerExplosion; onDone: () => void }) {
    const progress = useRef(new Animated.Value(0)).current;

    const motes = useMemo(() => {
        const count = burst.isFinale ? 32 : 18;
        const palette = [burst.c1, burst.c2, burst.c3, ...DUST_PALETTE];
        return Array.from({ length: count }, (_, i) => {
            const angle = (Math.PI * 2 * i) / count + (i % 5) * 0.12;
            const dist = (burst.isFinale ? 96 : 58) + (i % 4) * 14;
            const size = i % 3 === 0 ? 10 : i % 2 === 0 ? 7 : 5;
            return {
                key: i,
                dx: Math.cos(angle) * dist,
                dy: Math.sin(angle) * dist - 18,
                size,
                color: palette[i % palette.length],
                peakScale: i % 4 === 0 ? 1.55 : 1.25,
            };
        });
    }, [burst.c1, burst.c2, burst.c3, burst.isFinale]);

    useEffect(() => {
        const anim = Animated.timing(progress, {
            toValue: 1,
            duration: burst.isFinale ? 920 : 680,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        });
        anim.start(({ finished }) => {
            if (finished) onDone();
        });
        return () => anim.stop();
    }, [burst.isFinale, onDone, progress]);

    const opacity = progress.interpolate({
        inputRange: [0, 0.2, 0.75, 1],
        outputRange: [0.2, 1, 0.85, 0],
    });

    return (
        <View pointerEvents="none" style={styles.fullBleed}>
            {motes.map((m) => {
                const tx = progress.interpolate({ inputRange: [0, 1], outputRange: [0, m.dx] });
                const ty = progress.interpolate({ inputRange: [0, 1], outputRange: [0, m.dy + 22] });
                const scale = progress.interpolate({
                    inputRange: [0, 0.35, 1],
                    outputRange: [0.3, m.peakScale, 0.1],
                });
                return (
                    <Animated.View
                        key={m.key}
                        style={{
                            position: 'absolute',
                            left: burst.x - m.size / 2,
                            top: burst.y - m.size / 2,
                            width: m.size,
                            height: m.size,
                            borderRadius: m.size / 2,
                            backgroundColor: m.color,
                            shadowColor: m.color,
                            shadowOpacity: 0.9,
                            shadowRadius: 6,
                            elevation: 4,
                            opacity,
                            transform: [{ translateX: tx }, { translateY: ty }, { scale }],
                        }}
                    />
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    fullBleed: {
        ...StyleSheet.absoluteFill,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
    },
    bgMotionWrap: {
        ...StyleSheet.absoluteFill,
        left: '-4%',
        right: '-4%',
        top: '-4%',
        bottom: '-4%',
    },
    bgImage: {
        width: '100%',
        height: '100%',
    },
    contrastVeil: {
        ...StyleSheet.absoluteFill,
        backgroundColor: '#241136',
    },
    finaleGlow: {
        ...StyleSheet.absoluteFill,
        backgroundColor: 'rgba(255, 230, 109, 0.16)',
    },
    lantern: {
        position: 'absolute',
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 2,
        backgroundColor: 'rgba(244, 114, 182, 0.25)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    lanternCore: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: '#FEF08A',
    },
});