import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';

const nativeDriver = Platform.OS !== 'web';

interface PirateBackdropProps {
    source: number;
    active: boolean;
    width?: number;
    height?: number;
}

export const PirateBackdrop: React.FC<PirateBackdropProps> = ({ source, active, width, height }) => {
    const [driftX] = useState(() => new Animated.Value(0));
    const [lanternPulse] = useState(() => new Animated.Value(0.76));
    const [reduceMotion, setReduceMotion] = useState(false);

    useEffect(() => {
        let mounted = true;
        AccessibilityInfo.isReduceMotionEnabled()
            .then((enabled) => {
                if (mounted) setReduceMotion(enabled);
            })
            .catch(() => {});
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
        return () => {
            mounted = false;
            sub.remove();
        };
    }, []);

    useEffect(() => {
        if (!active || reduceMotion) {
            driftX.setValue(0);
            lanternPulse.setValue(0.8);
            return;
        }

        const driftLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(driftX, {
                    toValue: -20,
                    duration: 9000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(driftX, {
                    toValue: 20,
                    duration: 9000,
                    easing: Easing.inOut(Easing.sin),
                    useNativeDriver: nativeDriver,
                }),
            ])
        );

        const pulseLoop = Animated.loop(
            Animated.sequence([
                Animated.timing(lanternPulse, {
                    toValue: 1,
                    duration: 2400,
                    easing: Easing.inOut(Easing.quad),
                    useNativeDriver: nativeDriver,
                }),
                Animated.timing(lanternPulse, {
                    toValue: 0.7,
                    duration: 2400,
                    easing: Easing.inOut(Easing.quad),
                    useNativeDriver: nativeDriver,
                }),
            ])
        );

        driftLoop.start();
        pulseLoop.start();

        return () => {
            driftLoop.stop();
            pulseLoop.stop();
        };
    }, [active, driftX, lanternPulse, reduceMotion]);

    if (!active) return null;

    const frameStyle =
        width != null && height != null
            ? { position: 'absolute' as const, left: 0, top: 0, width, height, overflow: 'hidden' as const }
            : [StyleSheet.absoluteFill, styles.clipped];

    return (
        <View pointerEvents="none" style={frameStyle}>
            <Image
                source={source}
                resizeMode="cover"
                style={[styles.image, width != null && height != null ? { width, height } : null]}
            />
            <Animated.View
                style={[
                    styles.smokeLayer,
                    {
                        opacity: lanternPulse,
                        transform: [{ translateX: driftX }],
                    },
                ]}
            />
            <View style={styles.vignette} />
        </View>
    );
};

const styles = StyleSheet.create({
    clipped: {
        overflow: 'hidden',
    },
    image: {
        width: '100%',
        height: '100%',
        transform: [{ scale: 1.03 }],
    },
    smokeLayer: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: -32,
        right: -32,
        backgroundColor: 'rgba(24, 30, 38, 0.22)',
    },
    vignette: {
        ...StyleSheet.absoluteFill,
        backgroundColor: 'rgba(10, 12, 16, 0.42)',
    },
});
