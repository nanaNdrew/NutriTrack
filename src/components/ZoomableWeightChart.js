import React, { useState, useMemo, useRef, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Modal, SafeAreaView } from 'react-native';
import { getLocalTodayStr, addLocalDaysStr, toLocalDateStr } from '../utils/dateUtils';
import { useAppTheme } from '../theme/useAppTheme';

const RANGE_OPTIONS = [
  { key: '7d', label: '7D', days: 7 },
  { key: '30d', label: '30D', days: 30 },
  { key: '90d', label: '90D', days: 90 },
  { key: 'all', label: 'All', days: null }
];

const BASE_COL_WIDTH = 44;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const today = getLocalTodayStr();
  if (dateStr === today) return 'Today';
  if (dateStr === addLocalDaysStr(today, -1)) return 'Yesterday';
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getPinchDistance(touches) {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

function clampZoom(val) {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, val)) * 10) / 10;
}

function ChartCanvas({
  points,
  goalWeight,
  zoom,
  onChangeZoom,
  selectedId,
  onSelectId,
  plotHeight,
  containerWidth,
  theme
}) {
  const scrollRef = useRef(null);
  const pinchStateRef = useRef({ active: false, startDist: 0, startZoom: 1 });
  const [isPinching, setIsPinching] = useState(false);

  const values = points.map(p => Number(p.weight));
  if (points.length > 0) values.push(goalWeight);
  const rawMin = values.length > 0 ? Math.min(...values) : goalWeight - 5;
  const rawMax = values.length > 0 ? Math.max(...values) : goalWeight + 5;
  const chartMin = Math.floor(rawMin - 1.5);
  const chartMax = Math.ceil(rawMax + 1.5);
  const chartSpan = Math.max(2, chartMax - chartMin);
  const chartMid = Math.round(((chartMin + chartMax) / 2) * 10) / 10;

  const colWidth = Math.max(20, Math.round(BASE_COL_WIDTH * zoom));
  const minViewportWidth = Math.max(220, (containerWidth || 280) - 44);
  const canvasWidth = Math.max(minViewportWidth, points.length * colWidth);
  const effectiveColWidth = points.length > 0 ? canvasWidth / points.length : colWidth;

  const padTop = 20;
  const padBottom = 18;
  const innerHeight = plotHeight - padTop - padBottom;

  const toY = (weight) => {
    const ratio = Math.min(1, Math.max(0, (Number(weight) - chartMin) / chartSpan));
    return padTop + (1 - ratio) * innerHeight;
  };

  const coords = useMemo(() => (
    points.map((pt, idx) => ({
      pt,
      x: idx * effectiveColWidth + effectiveColWidth / 2,
      y: toY(pt.weight)
    }))
  ), [points, effectiveColWidth, chartMin, chartSpan, innerHeight]);

  const goalY = toY(goalWeight);

  useEffect(() => {
    if (scrollRef.current && canvasWidth > minViewportWidth) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      }, 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [points.length, canvasWidth, minViewportWidth]);

  const handleTouchStart = (e) => {
    const touches = e.nativeEvent.touches;
    if (touches && touches.length === 2) {
      pinchStateRef.current = {
        active: true,
        startDist: getPinchDistance(touches),
        startZoom: zoom
      };
      setIsPinching(true);
    }
  };

  const handleTouchMove = (e) => {
    const touches = e.nativeEvent.touches;
    if (pinchStateRef.current.active && touches && touches.length === 2 && pinchStateRef.current.startDist > 0) {
      const dist = getPinchDistance(touches);
      const scale = dist / pinchStateRef.current.startDist;
      onChangeZoom(clampZoom(pinchStateRef.current.startZoom * scale));
    }
  };

  const handleTouchEnd = (e) => {
    const touches = e.nativeEvent.touches;
    if (!touches || touches.length < 2) {
      pinchStateRef.current.active = false;
      setIsPinching(false);
    }
  };

  return (
    <View
      style={[styles.chartShell, { height: plotHeight + 24 }]}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* Fixed Left Y-Axis */}
      <View style={[styles.yAxis, { height: plotHeight }]}>
        <Text style={styles.yAxisLabel}>{chartMax}</Text>
        <Text style={styles.yAxisLabel}>{chartMid}</Text>
        <Text style={styles.yAxisLabel}>{chartMin}</Text>
      </View>

      {/* Scrollable & Zoomable Plot */}
      <ScrollView
        ref={scrollRef}
        horizontal
        scrollEnabled={!isPinching}
        showsHorizontalScrollIndicator={canvasWidth > minViewportWidth}
        contentContainerStyle={{ width: canvasWidth }}
        style={{ flex: 1 }}
      >
        <View style={{ width: canvasWidth }}>
          <View style={[styles.plotBox, { width: canvasWidth, height: plotHeight }]}>
            {/* Horizontal Gridlines */}
            <View style={[styles.gridLine, { top: padTop, borderBottomColor: theme.cardSoft }]} />
            <View style={[styles.gridLine, { top: padTop + innerHeight / 2, borderBottomColor: theme.cardSoft }]} />
            <View style={[styles.gridLine, { top: padTop + innerHeight, borderBottomColor: theme.cardSoft }]} />

            {/* Goal Target Reference Line */}
            <View style={[styles.goalLine, { top: goalY, borderColor: theme.accentBright }]}>
              <Text style={[styles.goalTag, { backgroundColor: theme.accentTint, color: theme.accent }]}>Goal {goalWeight}</Text>
            </View>

            {/* Connecting Trend Line Segments */}
            {coords.map((cur, idx) => {
              if (idx === coords.length - 1) return null;
              const next = coords[idx + 1];
              const dx = next.x - cur.x;
              const dy = next.y - cur.y;
              const length = Math.hypot(dx, dy);
              const angle = Math.atan2(dy, dx);
              const midX = (cur.x + next.x) / 2;
              const midY = (cur.y + next.y) / 2;
              return (
                <View
                  key={`seg_${cur.pt.id || idx}`}
                  style={[
                    styles.lineSegment,
                    {
                      width: length,
                      left: midX - length / 2,
                      top: midY - 1.5,
                      transform: [{ rotate: `${angle}rad` }]
                    }
                  ]}
                />
              );
            })}

            {/* Data Columns, Bars, Value Labels, and Tappable Nodes */}
            {coords.map(({ pt, x, y }, idx) => {
              const isSelected = selectedId === pt.id;
              const showValueLabel = isSelected || effectiveColWidth >= 42 || idx === 0 || idx === coords.length - 1;
              return (
                <TouchableOpacity
                  key={pt.id || pt.date}
                  activeOpacity={0.75}
                  onPress={() => onSelectId(pt.id)}
                  style={[
                    styles.hitColumn,
                    {
                      left: idx * effectiveColWidth,
                      width: effectiveColWidth,
                      height: plotHeight
                    }
                  ]}
                >
                  {/* Soft Vertical Fill Under Point */}
                  <View
                    style={[
                      styles.underBar,
                      {
                        top: y,
                        height: Math.max(0, plotHeight - padBottom - y),
                        backgroundColor: isSelected ? 'rgba(5, 150, 105, 0.22)' : 'rgba(148, 163, 184, 0.14)'
                      }
                    ]}
                  />

                  {showValueLabel && (
                    <Text
                      style={[
                        styles.pointLabel,
                        { top: Math.max(2, y - 16), color: theme.textMuted },
                        isSelected && { color: theme.accent, fontWeight: '800', fontSize: 10 }
                      ]}
                    >
                      {pt.weight}
                    </Text>
                  )}

                  <View
                    style={[
                      styles.dot,
                      {
                        left: effectiveColWidth / 2 - (isSelected ? 6 : 4.5),
                        top: y - (isSelected ? 6 : 4.5),
                        backgroundColor: theme.card,
                        borderColor: theme.accent
                      },
                      isSelected && {
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: theme.accent,
                        borderColor: theme.card,
                        borderWidth: 2
                      }
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* X-Axis Dates */}
          <View style={[styles.xAxisRow, { width: canvasWidth }]}>
            {coords.map(({ pt }, idx) => {
              const showDate =
                selectedId === pt.id ||
                effectiveColWidth >= 40 ||
                idx % Math.max(1, Math.ceil(40 / effectiveColWidth)) === 0 ||
                idx === coords.length - 1;
              return (
                <View key={`lbl_${pt.id || pt.date}`} style={{ width: effectiveColWidth, alignItems: 'center' }}>
                  {showDate && (
                    <Text style={[styles.xAxisText, { color: theme.textSubtle }, selectedId === pt.id && { color: theme.text, fontWeight: '800' }]}>
                      {pt.date.slice(5)}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export default function ZoomableWeightChart({ sortedAsc, goalWeight }) {
  const theme = useAppTheme();
  const [chartRange, setChartRange] = useState('all');
  const [zoom, setZoom] = useState(1);
  const [selectedPointId, setSelectedPointId] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [containerWidth, setContainerWidth] = useState(310);

  const chartPoints = useMemo(() => {
    const rangeObj = RANGE_OPTIONS.find(r => r.key === chartRange);
    if (!rangeObj?.days) return sortedAsc;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - rangeObj.days);
    const cutoffStr = toLocalDateStr(cutoff);
    const filtered = sortedAsc.filter(item => item.date >= cutoffStr);
    return filtered.length > 0 ? filtered : sortedAsc.slice(-3);
  }, [sortedAsc, chartRange]);

  const selectedPoint = chartPoints.find(p => p.id === selectedPointId) || chartPoints[chartPoints.length - 1];
  const selectedIdx = chartPoints.findIndex(p => p.id === selectedPoint?.id);
  const prevPoint = selectedIdx > 0 ? chartPoints[selectedIdx - 1] : null;
  const pointDiff = selectedPoint && prevPoint
    ? Math.round((Number(selectedPoint.weight) - Number(prevPoint.weight)) * 10) / 10
    : null;

  const handleFitZoom = () => {
    if (chartPoints.length <= 1) {
      setZoom(1);
      return;
    }
    const available = Math.max(220, containerWidth - 44);
    const fitZoom = clampZoom(available / (chartPoints.length * BASE_COL_WIDTH));
    setZoom(fitZoom);
  };

  const renderControls = (isModal = false) => (
    <View>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Weight Trend</Text>
          {selectedPoint ? (
            <Text style={[styles.subtext, { color: theme.textMuted }]}>
              {formatShortDate(selectedPoint.date)} ({selectedPoint.date}):{' '}
              <Text style={[styles.subtextBold, { color: theme.text }]}>{selectedPoint.weight} lbs</Text>
              {pointDiff !== null ? (
                <Text style={{ color: pointDiff <= 0 ? theme.accent : theme.danger, fontWeight: '700' }}>
                  {' '}({pointDiff > 0 ? `+${pointDiff}` : pointDiff})
                </Text>
              ) : null}
            </Text>
          ) : (
            <Text style={[styles.subtext, { color: theme.textMuted }]}>Pinch graph or use +/- to zoom</Text>
          )}
        </View>

        <TouchableOpacity
          style={[styles.expandBtn, { backgroundColor: theme.cardSoft }]}
          onPress={() => setExpanded(!isModal)}
        >
          <Text style={[styles.expandBtnText, { color: theme.textSecondary }]}>{isModal ? '✕ Close' : '⤢ Expand'}</Text>
        </TouchableOpacity>
      </View>

      {/* Range Pills + Zoom Toolbar */}
      <View style={styles.toolbarRow}>
        <View style={[styles.rangePills, { backgroundColor: theme.cardSoft }]}>
          {RANGE_OPTIONS.map(opt => {
            const active = chartRange === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.rangePill, active && { backgroundColor: theme.selectedPill }]}
                onPress={() => setChartRange(opt.key)}
              >
                <Text style={[styles.rangePillText, { color: theme.textMuted }, active && styles.rangePillTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.zoomBar, { backgroundColor: theme.cardAlt, borderColor: theme.border }]}>
          <TouchableOpacity style={styles.zoomBtn} onPress={() => setZoom(clampZoom(zoom - 0.5))}>
            <Text style={[styles.zoomBtnText, { color: theme.text }]}>−</Text>
          </TouchableOpacity>
          <Text style={[styles.zoomValue, { color: theme.textSecondary }]}>{zoom.toFixed(1)}x</Text>
          <TouchableOpacity style={styles.zoomBtn} onPress={() => setZoom(clampZoom(zoom + 0.5))}>
            <Text style={[styles.zoomBtnText, { color: theme.text }]}>+</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.fitBtn, { backgroundColor: theme.accentTint }]} onPress={handleFitZoom}>
            <Text style={[styles.fitBtnText, { color: theme.accent }]}>Fit</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <View
      style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width - 32)}
    >
      {renderControls(false)}

      {chartPoints.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.textSubtle }]}>Log at least one weigh-in to plot your trend.</Text>
      ) : (
        <>
          <ChartCanvas
            points={chartPoints}
            goalWeight={goalWeight}
            zoom={zoom}
            onChangeZoom={setZoom}
            selectedId={selectedPoint?.id}
            onSelectId={setSelectedPointId}
            plotHeight={175}
            containerWidth={containerWidth}
            theme={theme}
          />
          <Text style={[styles.hintText, { color: theme.textSubtle }]}>
            Pinch to zoom • Swipe left/right to pan ({chartPoints.length} points)
          </Text>
        </>
      )}

      {/* Fullscreen Expanded Graph Modal */}
      <Modal visible={expanded} animationType="slide" onRequestClose={() => setExpanded(false)}>
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: theme.bg }]}>
          <View style={styles.modalBody}>
            {renderControls(true)}
            {chartPoints.length > 0 && (
              <View style={{ marginTop: 12, flex: 1, justifyContent: 'center' }}>
                <ChartCanvas
                  points={chartPoints}
                  goalWeight={goalWeight}
                  zoom={zoom}
                  onChangeZoom={setZoom}
                  selectedId={selectedPoint?.id}
                  onSelectId={setSelectedPointId}
                  plotHeight={320}
                  containerWidth={containerWidth + 24}
                  theme={theme}
                />
                <Text style={[styles.hintText, { color: theme.textSubtle }]}>
                  Pinch with two fingers to zoom • Drag horizontally to inspect history
                </Text>
              </View>
            )}
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  title: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  subtext: { fontSize: 12, color: '#64748b', marginTop: 2 },
  subtextBold: { fontWeight: '800', color: '#0f172a' },
  expandBtn: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10
  },
  expandBtnText: { fontSize: 11, fontWeight: '700', color: '#334155' },

  toolbarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
    flexWrap: 'wrap'
  },
  rangePills: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 10, padding: 2 },
  rangePill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  rangePillActive: { backgroundColor: '#0f172a' },
  rangePillText: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  rangePillTextActive: { color: '#ffffff' },

  zoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 4
  },
  zoomBtn: { paddingHorizontal: 7, paddingVertical: 2 },
  zoomBtnText: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  zoomValue: { fontSize: 11, fontWeight: '700', color: '#475569', minWidth: 28, textAlign: 'center' },
  fitBtn: { backgroundColor: '#ecfdf5', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  fitBtnText: { fontSize: 10, fontWeight: '800', color: '#059669' },

  chartShell: { flexDirection: 'row', alignItems: 'flex-start' },
  yAxis: {
    width: 38,
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingRight: 6,
    alignItems: 'flex-end'
  },
  yAxisLabel: { fontSize: 10, fontWeight: '700', color: '#94a3b8' },

  plotBox: { position: 'relative', overflow: 'hidden' },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9'
  },
  goalLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#10b981',
    zIndex: 2
  },
  goalTag: {
    alignSelf: 'flex-start',
    backgroundColor: '#ecfdf5',
    color: '#059669',
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginBottom: 2
  },
  lineSegment: {
    position: 'absolute',
    height: 2.5,
    backgroundColor: '#059669',
    borderRadius: 2,
    zIndex: 3
  },
  hitColumn: { position: 'absolute', top: 0, zIndex: 4 },
  underBar: {
    position: 'absolute',
    left: '28%',
    right: '28%',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4
  },
  pointLabel: {
    position: 'absolute',
    left: -6,
    right: -6,
    textAlign: 'center',
    fontSize: 9,
    fontWeight: '700',
    color: '#64748b'
  },
  pointLabelActive: { color: '#059669', fontWeight: '800', fontSize: 10 },
  dot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#ffffff',
    borderWidth: 2.5,
    borderColor: '#059669'
  },
  dotActive: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#059669',
    borderColor: '#ffffff',
    borderWidth: 2
  },

  xAxisRow: { flexDirection: 'row', alignItems: 'center', height: 20, marginTop: 2 },
  xAxisText: { fontSize: 9, fontWeight: '600', color: '#94a3b8' },
  xAxisTextActive: { color: '#0f172a', fontWeight: '800' },

  hintText: { fontSize: 10, color: '#94a3b8', textAlign: 'center', marginTop: 6, fontWeight: '600' },
  emptyText: { fontSize: 12, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 8 },

  modalSafe: { flex: 1, backgroundColor: '#f8fafc' },
  modalBody: { flex: 1, padding: 16, justifyContent: 'space-between' }
});
