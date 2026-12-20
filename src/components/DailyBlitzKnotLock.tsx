import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';

import type { CrackerExplosion, CrackerTarget, StrikeBeam } from './DailyBlitzFestival';
import { PirateBackdrop } from './PirateBackdrop';

const nativeDriver = Platform.OS !== 'web';

const KNOT_BG_SOURCE: number = require('../../assets/themes/knot_lock/knotbg.png');

const BRASS_BRIGHT = '#FDE68A';
const BRASS_MID = '#F59E0B';
const BRASS_DEEP = '#78350F';
const RIGGING_DARK = '#16110E';

export function PirateRiggingBg({
  width,
  height,
  celebrating,
}: {
  width: number;
  height: number;
  celebrating: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        overflow: 'hidden',
      }}
    >
      <PirateBackdrop source={KNOT_BG_SOURCE} active width={width} height={height} />
      {celebrating ? <View style={styles.celebrateWash} /> : null}
    </View>
  );
}

function RiggingKnotSpot({ spot }: { spot: CrackerTarget }) {
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!spot.vanished) {
      pulse.setValue(0);
      return;
    }
    const anim = Animated.sequence([
      Animated.timing(pulse, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.back(1.4)),
        useNativeDriver: nativeDriver,
      }),
      Animated.timing(pulse, {
        toValue: 0.75,
        duration: 320,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: nativeDriver,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [pulse, spot.vanished]);

  const size = spot.isFinale ? 46 : 40;
  const scale = spot.vanished
    ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] })
    : 1;
  const ringStroke = spot.vanished ? BRASS_BRIGHT : BRASS_MID;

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
        alignItems: 'center',
        justifyContent: 'center',
        opacity: spot.vanished ? 0.52 : 0.96,
        transform: [{ scale }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 44 44">
        <Circle
          cx="22"
          cy="22"
          r="17"
          fill={RIGGING_DARK}
          fillOpacity={0.88}
          stroke={ringStroke}
          strokeWidth={2.2}
        />
        <Circle
          cx="22"
          cy="22"
          r="12"
          fill="none"
          stroke={BRASS_DEEP}
          strokeWidth={1.6}
          strokeDasharray={spot.vanished ? '4,3' : undefined}
        />
        {spot.vanished ? (
          <Path
            d="M14 22c2.5-4.5 6-6.5 8-6.5M30 22c-2.5 4.5-6 6.5-8 6.5"
            fill="none"
            stroke={BRASS_BRIGHT}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        ) : (
          <>
            <Path
              d="M14 22c0-4.4 3.6-8 8-8 2.8 0 5.3 1.4 6.8 3.6M30 22c0 4.4-3.6 8-8 8-2.8 0-5.3-1.4-6.8-3.6"
              fill="none"
              stroke={BRASS_BRIGHT}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <Path
              d="M17 27L27 17M17 17l4 4M23 23l4 4"
              fill="none"
              stroke={BRASS_MID}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </>
        )}
      </Svg>
    </Animated.View>
  );
}

export function PirateTargetsGroup({ targets }: { targets: CrackerTarget[] }) {
  if (targets.length === 0) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {targets.map((spot) => (
        <RiggingKnotSpot key={spot.id} spot={spot} />
      ))}
    </View>
  );
}

function SingleRiggingBeam({
  beam,
  onDone,
}: {
  beam: StrikeBeam;
  onDone: (id: number) => void;
}) {
  const [progress] = useState(() => new Animated.Value(0));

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
    outputRange: [0.72, 1.15, 0.88],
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
          x2="27"
          y2="28"
          stroke={BRASS_MID}
          strokeWidth="2.8"
          strokeDasharray="5,3"
          strokeLinecap="round"
        />
        <Polygon
          points="47,28 28,19 32,28 28,37"
          fill={BRASS_BRIGHT}
          stroke={BRASS_DEEP}
          strokeWidth="1.6"
        />
      </Svg>
    </Animated.View>
  );
}

export function PirateBeamsLayer({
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
        <SingleRiggingBeam key={beam.id} beam={beam} onDone={onBeamDone} />
      ))}
    </View>
  );
}

function SingleRiggingBurst({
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
  const [progress] = useState(() => new Animated.Value(0));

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
    return () => {
      anim.stop();
      progress.stopAnimation();
    };
  }, [burst.id, burst.isFinale, onDone, progress]);

  const opacity = progress.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0.18, 0.8, 0],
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
          <RadialGradient id={`riggingSnap-${burst.id}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={BRASS_BRIGHT} stopOpacity="0.48" />
            <Stop offset="0.65" stopColor={BRASS_MID} stopOpacity="0.2" />
            <Stop offset="1" stopColor={BRASS_DEEP} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        <Circle cx={burst.x} cy={burst.y} r={ringRadius * 0.9} fill={`url(#riggingSnap-${burst.id})`} />
        <Circle
          cx={burst.x}
          cy={burst.y}
          r={ringRadius * 0.72}
          stroke={BRASS_BRIGHT}
          strokeWidth={2.2}
          fill="none"
        />
        <Circle
          cx={burst.x}
          cy={burst.y}
          r={ringRadius * 0.48}
          stroke={BRASS_MID}
          strokeWidth={1.6}
          strokeDasharray="6,4"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}

export function PirateExplosionsLayer({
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
        <SingleRiggingBurst key={burst.id} burst={burst} width={w} height={h} onDone={onBurstDone} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  celebrateWash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
});
