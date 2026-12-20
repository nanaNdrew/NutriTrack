import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Modal } from 'react-native';
import { useAppTheme } from '../theme/useAppTheme';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseDateParts(dateStr) {
  const [y, m, d] = String(dateStr || '').split('-').map(n => parseInt(n, 10));
  if (!y || !m || !d) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }
  return { year: y, month: m - 1, day: d };
}

function formatDateKey(year, monthZeroIndexed, day) {
  const mm = String(monthZeroIndexed + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export default function CalendarPickerModal({
  visible,
  selectedDate,
  todayStr,
  loggedDatesMap = {},
  onSelectDate,
  onClose
}) {
  const theme = useAppTheme();
  const initialParts = parseDateParts(selectedDate || todayStr);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  useEffect(() => {
    if (visible) {
      const p = parseDateParts(selectedDate || todayStr);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [visible, selectedDate, todayStr]);

  const shiftMonth = (delta) => {
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    setViewMonth(nextM);
    setViewYear(nextY);
  };

  const monthLabel = useMemo(() => {
    const d = new Date(viewYear, viewMonth, 1);
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewYear, viewMonth]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const items = [];
    for (let i = 0; i < firstWeekday; i++) {
      items.push({ key: `blank_${i}`, empty: true });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = formatDateKey(viewYear, viewMonth, d);
      const dayEntry = loggedDatesMap[dateKey];
      const hasFoods = Boolean(
        dayEntry && Object.values(dayEntry.meals || {}).some(arr => (arr || []).length > 0)
      );
      items.push({
        key: dateKey,
        day: d,
        dateKey,
        hasFoods
      });
    }
    while (items.length % 7 !== 0) {
      items.push({ key: `trail_${items.length}`, empty: true });
    }
    return items;
  }, [viewYear, viewMonth, loggedDatesMap]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: theme.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Select Date</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.todayBtn, { backgroundColor: theme.accentTint }]}
                onPress={() => {
                  onSelectDate(todayStr);
                  onClose();
                }}
              >
                <Text style={[styles.todayBtnText, { color: theme.accent }]}>Today</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.closeBtn, { backgroundColor: theme.cardSoft }]} onPress={onClose}>
                <Text style={[styles.closeBtnText, { color: theme.textSecondary }]}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.monthBar, { backgroundColor: theme.cardAlt }]}>
            <TouchableOpacity style={[styles.navBtn, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => shiftMonth(-1)}>
              <Text style={[styles.navBtnText, { color: theme.accent }]}>◀</Text>
            </TouchableOpacity>
            <Text style={[styles.monthTitle, { color: theme.text }]}>{monthLabel}</Text>
            <TouchableOpacity style={[styles.navBtn, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => shiftMonth(1)}>
              <Text style={[styles.navBtnText, { color: theme.accent }]}>▶</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAYS.map(w => (
              <Text key={w} style={[styles.weekdayText, { color: theme.textSubtle }]}>{w}</Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map(cell => {
              if (cell.empty) {
                return <View key={cell.key} style={styles.cell} />;
              }
              const isSelected = cell.dateKey === selectedDate;
              const isToday = cell.dateKey === todayStr;
              return (
                <TouchableOpacity
                  key={cell.key}
                  style={[
                    styles.cell,
                    isToday && !isSelected && [styles.cellToday, { borderColor: theme.accentBright }],
                    isSelected && { backgroundColor: theme.selectedPill }
                  ]}
                  onPress={() => {
                    onSelectDate(cell.dateKey);
                    onClose();
                  }}
                >
                  <Text
                    style={[
                      styles.cellText,
                      { color: theme.text },
                      isToday && !isSelected && { color: theme.accent, fontWeight: '800' },
                      isSelected && styles.cellTextSelected
                    ]}
                  >
                    {cell.day}
                  </Text>
                  <View
                    style={[
                      styles.cellDot,
                      cell.hasFoods && { backgroundColor: isSelected ? '#ffffff' : theme.accentBright }
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.legendRow, { borderTopColor: theme.border }]}>
            <View style={[styles.legendDot, { backgroundColor: theme.accentBright }]} />
            <Text style={[styles.legendText, { color: theme.textMuted }]}>Green dot indicates days with logged food</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 16
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a'
  },
  todayBtn: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 10
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669'
  },
  closeBtn: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#475569'
  },
  monthBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 6
  },
  navBtn: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669'
  },
  monthTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a'
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 6
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: '#94a3b8'
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  cell: {
    width: '14.2857%',
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12
  },
  cellToday: {
    borderWidth: 1.5,
    borderColor: '#10b981'
  },
  cellSelected: {
    backgroundColor: '#0c1d31'
  },
  cellText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1e293b'
  },
  cellTextSelected: {
    color: '#ffffff',
    fontWeight: '800'
  },
  cellDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
    backgroundColor: 'transparent'
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9'
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981'
  },
  legendText: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '600'
  }
});
