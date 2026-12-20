import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, TouchableOpacity, FlatList } from 'react-native';

export default function WeightScreen({ appState, saveState }) {
  const userProfile = appState?.userProfile || {};
  const [weightInput, setWeightInput] = useState(String(userProfile.weight || '174.5'));

  const currentWeight = Number(userProfile.weight || 174.5);
  const startWeight = Number(userProfile.startWeight || 182.0);
  const goalWeight = Number(userProfile.goalWeight || 165.0);

  const totalChange = Math.round((currentWeight - startWeight) * 10) / 10;
  const remainingToGoal = Math.round(Math.abs(currentWeight - goalWeight) * 10) / 10;

  // Progress towards goal
  const totalTargetLoss = startWeight - goalWeight;
  const actualLoss = startWeight - currentWeight;
  const progressPct = totalTargetLoss > 0 ? Math.min(100, Math.max(0, Math.round((actualLoss / totalTargetLoss) * 100))) : 0;

  const history = userProfile.weightHistory || [];

  const handleSaveWeight = () => {
    const val = parseFloat(weightInput);
    if (!val || isNaN(val)) return;

    const todayStr = new Date().toISOString().split('T')[0];
    const newEntry = {
      id: 'w_' + Date.now(),
      date: todayStr,
      weight: val
    };

    const updatedHistory = [newEntry, ...history.filter(h => h.date !== todayStr)];

    const updated = {
      ...appState,
      userProfile: {
        ...userProfile,
        weight: val,
        weightHistory: updatedHistory
      }
    };

    saveState(updated);
  };

  return (
    <ScrollView style={styles.container}>
      {/* Overview Stat Cards */}
      <View style={styles.grid}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Current</Text>
          <Text style={styles.statVal}>{currentWeight} lbs</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Goal</Text>
          <Text style={styles.statVal}>{goalWeight} lbs</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Total Change</Text>
          <Text style={[styles.statVal, { color: totalChange <= 0 ? '#059669' : '#dc2626' }]}>
            {totalChange <= 0 ? `${totalChange} lbs` : `+${totalChange} lbs`}
          </Text>
        </View>
      </View>

      {/* Goal Progress Bar */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.cardTitle}>Goal Progress</Text>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#059669' }}>{progressPct}% ({remainingToGoal} lbs to go)</Text>
        </View>
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${progressPct}%` }]} />
        </View>
        <Text style={styles.subText}>
          Starting weight: {startWeight} lbs • Target: {goalWeight} lbs
        </Text>
      </View>

      {/* Log Weigh-In Form */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Log Weigh-In</Text>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TextInput
            style={[styles.input, { flex: 1, marginBottom: 0 }]}
            keyboardType="decimal-pad"
            value={weightInput}
            onChangeText={setWeightInput}
            placeholder="Weight in lbs"
          />
          <TouchableOpacity style={styles.btn} onPress={handleSaveWeight}>
            <Text style={styles.btnText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Weigh-In History */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Weigh-In History</Text>
        {history.length === 0 ? (
          <Text style={styles.emptyText}>No weigh-ins recorded yet.</Text>
        ) : (
          history.map((item, idx) => (
            <View key={item.id || idx} style={styles.historyRow}>
              <View>
                <Text style={styles.historyDate}>{item.date}</Text>
              </View>
              <Text style={styles.historyWeight}>{item.weight} lbs</Text>
            </View>
          ))
        )}
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  grid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  statBox: { flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' },
  statLabel: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  statVal: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginTop: 4 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  subText: { fontSize: 12, color: '#64748b', marginTop: 6 },
  progressBarBg: { height: 8, backgroundColor: '#f1f5f9', borderRadius: 4, marginVertical: 6, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: '#059669', borderRadius: 4 },
  input: { backgroundColor: '#f1f5f9', padding: 12, borderRadius: 10, fontSize: 16 },
  btn: { backgroundColor: '#059669', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  emptyText: { fontSize: 12, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 6 },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  historyDate: { fontSize: 13, fontWeight: '600', color: '#475569' },
  historyWeight: { fontSize: 14, fontWeight: '800', color: '#0f172a' }
});
