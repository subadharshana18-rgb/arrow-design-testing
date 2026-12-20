import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { isKnotUnlocked, type KnotBinding } from '../game/knotLock';

const nativeDriver = Platform.OS !== 'web';

interface KnotOverlayProps {
    bindings: KnotBinding[];
    clearedArrowIds: Set<string>;
    blockedKnotIds: Set<string>;
    snappingKnotIds: Set<string>;
    cellSize: number;
    offsetX?: number;
    offsetY?: number;
}

interface KnotBadgeProps {
    binding: KnotBinding;
    unlocked: boolean;
    blocked: boolean;
    snapping: boolean;
    cellSize: number;
    offsetX: number;
    offsetY: number;
}

const KnotBadge: React.FC<KnotBadgeProps> = ({
    binding,
    unlocked,
    blocked,
    snapping,
    cellSize,
    offsetX,
    offsetY,
}) => {
    const [scale] = useState(() => new Animated.Value(1));
    const [opacity] = useState(() => new Animated.Value(unlocked ? 0 : 0.96));
    const [shakeX] = useState(() => new Animated.Value(0));
    const [spin] = useState(() => new Animated.Value(0));
    const [ringOpacity] = useState(() => new Animated.Value(0));

    useEffect(() => {
        if (snapping) {
            scale.setValue(1);
            opacity.setValue(1);
            spin.setValue(0);
            ringOpacity.setValue(0.95);
            const snapAnim = Animated.parallel([
                Animated.timing(scale, {
                    toValue: 1.65,
                    duration: 240,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(spin, {
                    toValue: 1,
                    duration: 240,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(opacity, {
                    toValue: 0,
                    duration: 240,
                    easing: Easing.in(Easing.quad),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(ringOpacity, {
                    toValue: 0,
                    duration: 240,
                    useNativeDriver: nativeDriver,
                }),
            ]);
            snapAnim.start();
            return () => snapAnim.stop();
        }

        spin.setValue(0);
        ringOpacity.setValue(0);
        scale.setValue(1);
        opacity.setValue(unlocked ? 0 : 0.96);
    }, [snapping, unlocked, scale, opacity, spin, ringOpacity]);

    useEffect(() => {
        if (unlocked || snapping || blocked) return;
        const idleLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(scale, {
                    toValue: 1.07,
                    duration: 1100,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(scale, {
                    toValue: 0.98,
                    duration: 1100,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ])
        );
        idleLoop.start();
        return () => idleLoop.stop();
    }, [unlocked, snapping, blocked, scale]);

    useEffect(() => {
        if (!blocked) return;
        shakeX.setValue(0);
        scale.setValue(1);
        ringOpacity.setValue(0.95);
        const blockAnim = Animated.parallel([
            Animated.sequence([
                Animated.timing(shakeX, { toValue: -6, duration: 38, useNativeDriver: nativeDriver }),
                Animated.timing(shakeX, { toValue: 6, duration: 38, useNativeDriver: nativeDriver }),
                Animated.timing(shakeX, { toValue: -4, duration: 38, useNativeDriver: nativeDriver }),
                Animated.timing(shakeX, { toValue: 3, duration: 38, useNativeDriver: nativeDriver }),
                Animated.timing(shakeX, { toValue: 0, duration: 38, useNativeDriver: nativeDriver }),
            ]),
            Animated.sequence([
                Animated.timing(scale, { toValue: 1.22, duration: 75, useNativeDriver: nativeDriver }),
                Animated.timing(scale, { toValue: 1, duration: 120, useNativeDriver: nativeDriver }),
            ]),
            Animated.timing(ringOpacity, { toValue: 0, duration: 210, useNativeDriver: nativeDriver }),
        ]);
        blockAnim.start();
        return () => blockAnim.stop();
    }, [blocked, shakeX, scale, ringOpacity]);

    if (unlocked && !snapping) return null;

    const size = Math.max(24, cellSize * 0.94);
    const left = offsetX + binding.anchorCell.col * cellSize + (cellSize - size) / 2;
    const top = offsetY + binding.anchorCell.row * cellSize + (cellSize - size) / 2;
    const strokeColor = snapping ? '#FDE68A' : blocked ? '#FB7185' : '#F59E0B';
    const rotate = spin.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '22deg'],
    });

    return (
        <Animated.View
            pointerEvents="none"
            style={[
                styles.badge,
                {
                    width: size,
                    height: size,
                    left,
                    top,
                    opacity,
                    transform: [{ translateX: shakeX }, { scale }, { rotate }],
                },
            ]}
        >
            <Animated.View
                pointerEvents="none"
                style={[
                    styles.flashRing,
                    {
                        borderColor: snapping ? '#FDE68A' : '#FB7185',
                        borderRadius: size / 2,
                        opacity: ringOpacity,
                    },
                ]}
            />
            <Svg width={size} height={size} viewBox="0 0 48 48">
                <Circle
                    cx="24"
                    cy="24"
                    r="19"
                    fill="#16110E"
                    fillOpacity={0.9}
                    stroke={strokeColor}
                    strokeWidth={2.6}
                />
                <Path
                    d="M15 24c0-5 4-9 9-9 3.2 0 6 1.6 7.6 4M33 24c0 5-4 9-9 9-3.2 0-6-1.6-7.6-4"
                    fill="none"
                    stroke="#FDE68A"
                    strokeWidth={3}
                    strokeLinecap="round"
                />
                <Path
                    d="M18 30L30 18M18 18l5 5M25 25l5 5"
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                />
            </Svg>
        </Animated.View>
    );
};

export const KnotOverlay: React.FC<KnotOverlayProps> = ({
    bindings,
    clearedArrowIds,
    blockedKnotIds,
    snappingKnotIds,
    cellSize,
    offsetX = 0,
    offsetY = 0,
}) => {
    if (bindings.length === 0) return null;

    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {bindings.map((binding) => (
                <KnotBadge
                    key={binding.id}
                    binding={binding}
                    unlocked={isKnotUnlocked(binding, clearedArrowIds)}
                    blocked={blockedKnotIds.has(binding.id)}
                    snapping={snappingKnotIds.has(binding.id)}
                    cellSize={cellSize}
                    offsetX={offsetX}
                    offsetY={offsetY}
                />
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    badge: {
        position: 'absolute',
        zIndex: 25,
    },
    flashRing: {
        ...StyleSheet.absoluteFill,
        borderWidth: 3,
    },
});
