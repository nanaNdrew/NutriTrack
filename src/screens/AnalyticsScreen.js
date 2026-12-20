import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';

export default function AnalyticsScreen({ appState }) {
  const todayStr = new Date().toISOString().split('T')[0];
  const today = appState?.days?.[todayStr] || appState?.days?.['today'] || { meals: {}, exercises: [] };
  const userProfile = appState?.userProfile || {};

  let totalCalories = 0;
  let totalCarbs = 0;
  let totalProtein = 0;
  let totalFat = 0;
  let totalFiber = 0;
  let totalSodium = 0;

  Object.keys(today.meals || {}).forEach(meal => {
    (today.meals[meal] || []).forEach(item => {
      totalCalories += item.calories || 0;
      totalCarbs += item.carbs || 0;
      totalProtein += item.protein || 0;
      totalFat += item.fat || 0;
      totalFiber += item.fiber || 0;
      totalSodium += item.sodium || 0;
    });
  });

  const calorieBudget = userProfile.calorieBudget || 2000;
  const fiberTarget = userProfile.fiberTarget || 28;
  const sodiumLimit = userProfile.sodiumLimit || 2300;

  // Recommended protein target based on weight or ratio (default ~1g per lb of target weight or 30% of calories)
  const proteinTargetGrams = Math.round((calorieBudget * ((userProfile.macroRatios?.protein || 30) / 100)) / 4);

  // Dynamic Diet Score Calculation (0-100)
  // 1. Calorie adherence (35 pts max)
  const calRatio = totalCalories > 0 ? totalCalories / calorieBudget : 0;
  let calorieScore = 0;
  if (calRatio >= 0.85 && calRatio <= 1.05) calorieScore = 35;
  else if (calRatio > 0.7 && calRatio <= 1.15) calorieScore = 28;
  else if (calRatio > 0.5) calorieScore = 20;
  else calorieScore = 10;

  // 2. Protein adequacy (25 pts max)
  const proteinRatio = proteinTargetGrams > 0 ? Math.min(1, totalProtein / proteinTargetGrams) : 0;
  const proteinScore = Math.round(proteinRatio * 25);

  // 3. Fiber compliance (20 pts max)
  const fiberRatio = Math.min(1, totalFiber / fiberTarget);
  const fiberScore = Math.round(fiberRatio * 20);

  // 4. Sodium moderation (20 pts max)
  let sodiumScore = 20;
  if (totalSodium > sodiumLimit * 1.3) sodiumScore = 5;
  else if (totalSodium > sodiumLimit) sodiumScore = 12;
  else if (totalSodium > 0) sodiumScore = 20;

  const totalScore = Math.min(100, Math.max(0, calorieScore + proteinScore + fiberScore + sodiumScore));

  let grade = 'A';
  let badgeColor = '#10b981';
  if (totalScore >= 93) { grade = 'GRADE A+'; badgeColor = '#059669'; }
  else if (totalScore >= 85) { grade = 'GRADE A'; badgeColor = '#10b981'; }
  else if (totalScore >= 78) { grade = 'GRADE B+'; badgeColor = '#0284c7'; }
  else if (totalScore >= 70) { grade = 'GRADE B'; badgeColor = '#3b82f6'; }
  else if (totalScore >= 60) { grade = 'GRADE C'; badgeColor = '#d97706'; }
  else { grade = 'GRADE D'; badgeColor = '#dc2626'; }

  const fiberPct = Math.min(100, Math.round((totalFiber / fiberTarget) * 100));
  const sodiumPct = Math.min(100, Math.round((totalSodium / sodiumLimit) * 100));
  const proteinPct = Math.min(100, Math.round((totalProtein / proteinTargetGrams) * 100));

  return (
    <ScrollView style={styles.container}>
      {/* Diet Score Card */}
      <View style={styles.scoreCard}>
        <View style={[styles.badge, { backgroundColor: badgeColor }]}>
          <Text style={styles.badgeScore}>{totalScore}</Text>
          <Text style={styles.badgeGrade}>{grade}</Text>
        </View>
        <Text style={styles.title}>Diet Quality Score</Text>
        <Text style={styles.sub}>
          Evaluated dynamically from logged food: fiber density, sodium limits, and protein adequacy.
        </Text>
      </View>

      {/* Protein Adequacy */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.kpiTitle}>Protein Target</Text>
          <Text style={styles.kpiValue}>{Math.round(totalProtein)}g / {proteinTargetGrams}g ({proteinPct}%)</Text>
        </View>
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${proteinPct}%`, backgroundColor: '#059669' }]} />
        </View>
        <Text style={styles.kpiDesc}>Vital for lean muscle preservation and metabolic support.</Text>
      </View>

      {/* Dietary Fiber */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.kpiTitle}>Dietary Fiber Target</Text>
          <Text style={styles.kpiValue}>{Math.round(totalFiber)}g / {fiberTarget}g ({fiberPct}%)</Text>
        </View>
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${fiberPct}%`, backgroundColor: '#0284c7' }]} />
        </View>
        <Text style={styles.kpiDesc}>Supports glycemic control, digestion, and prolonged satiety.</Text>
      </View>

      {/* Sodium Intake */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.kpiTitle}>Sodium Intake</Text>
          <Text style={[styles.kpiValue, totalSodium > sodiumLimit ? { color: '#dc2626' } : null]}>
            {Math.round(totalSodium)} mg / {sodiumLimit} mg ({sodiumPct}%)
          </Text>
        </View>
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${sodiumPct}%`, backgroundColor: totalSodium > sodiumLimit ? '#dc2626' : '#f59e0b' }]} />
        </View>
        <Text style={styles.kpiDesc}>
          {totalSodium <= sodiumLimit ? 'Within healthy cardiovascular guidelines.' : 'Above recommended daily threshold.'}
        </Text>
      </View>

      {/* Macronutrient Calories Distribution */}
      <View style={styles.card}>
        <Text style={styles.kpiTitle}>Macronutrient Calories Split</Text>
        <View style={styles.macroSplitRow}>
          <View style={styles.macroCol}>
            <Text style={styles.macroColVal}>{Math.round(totalCarbs)}g</Text>
            <Text style={styles.macroColLabel}>Carbs ({Math.round(totalCalories > 0 ? (totalCarbs * 4 / totalCalories) * 100 : 0)}%)</Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={[styles.macroColVal, { color: '#059669' }]}>{Math.round(totalProtein)}g</Text>
            <Text style={styles.macroColLabel}>Protein ({Math.round(totalCalories > 0 ? (totalProtein * 4 / totalCalories) * 100 : 0)}%)</Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={styles.macroColVal}>{Math.round(totalFat)}g</Text>
            <Text style={styles.macroColLabel}>Fat ({Math.round(totalCalories > 0 ? (totalFat * 9 / totalCalories) * 100 : 0)}%)</Text>
          </View>
        </View>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  scoreCard: { backgroundColor: '#ffffff', borderRadius: 18, padding: 20, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  badge: { width: 74, height: 74, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  badgeScore: { fontSize: 26, fontWeight: '800', color: '#fff' },
  badgeGrade: { fontSize: 9, fontWeight: '800', color: '#fff', letterSpacing: 0.5, marginTop: 1 },
  title: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  sub: { fontSize: 12, color: '#64748b', textAlign: 'center', marginTop: 4, lineHeight: 18 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kpiTitle: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  kpiValue: { fontSize: 12, fontWeight: '700', color: '#475569' },
  progressBarBg: { height: 8, backgroundColor: '#f1f5f9', borderRadius: 4, marginVertical: 8, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 4 },
  kpiDesc: { fontSize: 12, color: '#64748b' },
  macroSplitRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  macroCol: { alignItems: 'center' },
  macroColVal: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  macroColLabel: { fontSize: 11, color: '#64748b', marginTop: 2 }
});
