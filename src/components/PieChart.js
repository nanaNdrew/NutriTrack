import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme/useAppTheme';

/**
 * Pure React Native Pie / Donut Chart using clipped half-circle layers (no SVG dependency).
 * Renders segments clockwise starting from 12 o'clock.
 */
function AtomicPieWedge({ startDeg, sweepDeg, size, color }) {
  const half = size / 2;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: size,
        height: size,
        transform: [{ rotate: `${startDeg}deg` }]
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: half,
          top: 0,
          width: half,
          height: size,
          overflow: 'hidden'
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: -half,
            top: 0,
            width: size,
            height: size,
            transform: [{ rotate: `${sweepDeg}deg` }]
          }}
        >
          <View
            style={{
              width: half,
              height: size,
              borderTopLeftRadius: half,
              borderBottomLeftRadius: half,
              backgroundColor: color
            }}
          />
        </View>
      </View>
    </View>
  );
}

function PieSlice({ startDeg, sweepDeg, size, color }) {
  // Split >180 deg arcs into two <=180 deg atomic wedges without recursion
  if (sweepDeg > 180) {
    return (
      <>
        <AtomicPieWedge startDeg={startDeg} sweepDeg={180} size={size} color={color} />
        <AtomicPieWedge startDeg={startDeg + 180} sweepDeg={Math.min(180, sweepDeg - 180)} size={size} color={color} />
      </>
    );
  }

  return <AtomicPieWedge startDeg={startDeg} sweepDeg={sweepDeg} size={size} color={color} />;
}

export default function PieChart({
  data = [],
  size = 112,
  donutHoleRatio = 0,
  centerTitle = '',
  centerSub = '',
  emptyColor
}) {
  const theme = useAppTheme();
  const resolvedEmpty = emptyColor || theme.emptyPie;
  const positive = data.filter(item => (Number(item?.value) || 0) > 0);
  const total = positive.reduce((sum, item) => sum + Number(item.value), 0);

  let cumulativeDeg = 0;
  const segments = positive.map((item, idx) => {
    const val = Number(item.value);
    const isLast = idx === positive.length - 1;
    const sweepDeg = isLast
      ? Math.max(0.1, 360 - cumulativeDeg)
      : (val / total) * 360;
    const seg = {
      key: item.key || `${idx}`,
      color: item.color || '#10b981',
      startDeg: cumulativeDeg,
      sweepDeg
    };
    cumulativeDeg += sweepDeg;
    return seg;
  });

  const holeSize = donutHoleRatio > 0 ? Math.round(size * donutHoleRatio) : 0;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: positive.length === 1 ? positive[0].color : resolvedEmpty
          }
        ]}
      >
        {total > 0 && positive.length > 1 && segments.map(seg => (
          <PieSlice
            key={seg.key}
            startDeg={seg.startDeg}
            sweepDeg={seg.sweepDeg}
            size={size}
            color={seg.color}
          />
        ))}
      </View>

      {holeSize > 0 && (
        <View
          style={[
            styles.hole,
            {
              width: holeSize,
              height: holeSize,
              borderRadius: holeSize / 2,
              backgroundColor: theme.donutHole
            }
          ]}
        >
          {!!centerTitle && <Text style={[styles.centerTitle, { color: theme.text }]}>{centerTitle}</Text>}
          {!!centerSub && <Text style={[styles.centerSub, { color: theme.textMuted }]}>{centerSub}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative'
  },
  circle: {
    overflow: 'hidden',
    position: 'relative'
  },
  hole: {
    position: 'absolute',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center'
  },
  centerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a'
  },
  centerSub: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748b'
  }
});
