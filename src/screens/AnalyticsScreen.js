import React, { useState, useEffect, useRef, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Modal, SafeAreaView, ActivityIndicator, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { connectAppleHealth, syncFromAppleHealth, mergeAppleHealthData } from '../services/appleHealth';
import { computeBiologicalAge } from '../services/bioAge';
import { computeDeficitAnalysis } from '../services/deficitAnalysis';
import { computeDietQuality } from '../services/dietQuality';
import { computeSleepRecovery } from '../services/sleepRecovery';
import { toLocalDateStr, useLocalTodayStr } from '../utils/dateUtils';
import { useAppTheme } from '../theme/useAppTheme';
import { fetchAICoachReply } from '../services/aiCoach';

const STEP_GOAL_PRESETS = [8000, 10000, 12000];
const DEFICIT_WINDOWS = [7, 14, 30];

function getWeekdayShort(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
}

function buildFallbackWeek(todayStr, todaySteps) {
  const anchor = new Date(`${todayStr}T12:00:00`);
  const list = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    const key = toLocalDateStr(d);
    list.push({ date: key, steps: i === 0 ? todaySteps : 0 });
  }
  return list;
}

export default function AnalyticsScreen({ appState, saveState }) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const todayStr = useLocalTodayStr();
  const today = appState?.days?.[todayStr] || { meals: {}, exercises: [] };
  const userProfile = appState?.userProfile || {};

  const isHealthConnected = Boolean(userProfile.appleHealth?.connected);
  const [syncingSteps, setSyncingSteps] = useState(false);
  const [selectedStepDate, setSelectedStepDate] = useState(todayStr);
  const [stepNotice, setStepNotice] = useState('');
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const [aiBioPlan, setAiBioPlan] = useState('');
  const [loadingBioAi, setLoadingBioAi] = useState(false);
  const [deficitWindow, setDeficitWindow] = useState(7);
  const [selectedDeficitDate, setSelectedDeficitDate] = useState(todayStr);
  const [deficitModalOpen, setDeficitModalOpen] = useState(false);
  const [tdeeInput, setTdeeInput] = useState(userProfile.maintenanceTdee ? String(userProfile.maintenanceTdee) : '');
  const [aiDeficitPlan, setAiDeficitPlan] = useState('');
  const [loadingDeficitAi, setLoadingDeficitAi] = useState(false);
  const [dietMode, setDietMode] = useState('today');
  const [dietModalOpen, setDietModalOpen] = useState(false);
  const [aiDietPlan, setAiDietPlan] = useState('');
  const [loadingDietAi, setLoadingDietAi] = useState(false);
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [sleepHoursInput, setSleepHoursInput] = useState(today.sleep?.hours ? String(today.sleep.hours) : '7.5');
  const [sleepQualityInput, setSleepQualityInput] = useState(today.sleep?.quality || 4);
  const [aiSleepPlan, setAiSleepPlan] = useState('');
  const [loadingSleepAi, setLoadingSleepAi] = useState(false);
  const latestStateRef = useRef(appState);
  latestStateRef.current = appState;

  useEffect(() => {
    if (!isHealthConnected || !saveState) return undefined;
    let active = true;
    syncFromAppleHealth(todayStr).then((healthData) => {
      if (active && healthData) {
        saveState(mergeAppleHealthData(latestStateRef.current, todayStr, healthData));
      }
    });
    return () => { active = false; };
  }, [isHealthConnected, todayStr]);

  const handleSyncSteps = async () => {
    if (syncingSteps || !saveState) return;
    setSyncingSteps(true);
    setStepNotice('');
    try {
      if (!isHealthConnected) {
        const auth = await connectAppleHealth();
        if (!auth.connected) {
          setStepNotice(auth.error || 'Apple Health requires an iOS Development Build.');
          return;
        }
      }
      const healthData = await syncFromAppleHealth(todayStr);
      if (healthData) {
        saveState(mergeAppleHealthData(appState, todayStr, healthData));
        setStepNotice(`Synced ${(healthData.steps || 0).toLocaleString()} steps today`);
      } else {
        setStepNotice('Apple Health is unavailable on this device.');
      }
    } finally {
      setSyncingSteps(false);
    }
  };

  const handleSetStepGoal = (goal) => {
    if (!saveState) return;
    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        stepGoal: goal
      }
    });
  };

  // Nutrition totals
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
  const proteinTargetGrams = Math.round((calorieBudget * ((userProfile.macroRatios?.protein || 30) / 100)) / 4);

  const dietQuality = useMemo(() => computeDietQuality({ appState, todayStr }), [appState, todayStr]);
  const activeDiet = dietMode === '7d' ? dietQuality.weekly : dietQuality.today;
  const totalScore = dietQuality.today.hasData
    ? dietQuality.today.score
    : (dietQuality.weekly.score ?? 70);

  const fiberPct = Math.min(100, Math.round((totalFiber / fiberTarget) * 100));
  const sodiumPct = Math.min(100, Math.round((totalSodium / sodiumLimit) * 100));
  const proteinPct = Math.min(100, Math.round((totalProtein / proteinTargetGrams) * 100));

  // Steps Analytics Calculations
  const healthToday = today.appleHealth || {};
  const todaySteps = healthToday.steps || 0;
  const stepGoal = userProfile.stepGoal || 10000;
  const stepsPct = Math.min(100, Math.round((todaySteps / stepGoal) * 100));

  const weeklySteps = useMemo(() => {
    const stored = userProfile.appleHealth?.weeklySteps;
    if (Array.isArray(stored) && stored.length > 0) {
      return stored.map(entry => (entry.date === todayStr && todaySteps > entry.steps ? { ...entry, steps: todaySteps } : entry));
    }
    return buildFallbackWeek(todayStr, todaySteps);
  }, [userProfile.appleHealth?.weeklySteps, todayStr, todaySteps]);

  const { weekTotal, weekAvg, bestDaySteps, goalsHit, chartMaxSteps } = useMemo(() => {
    const counts = weeklySteps.map(d => d.steps || 0);
    const total = counts.reduce((s, n) => s + n, 0);
    const avg = weeklySteps.length > 0 ? Math.round(total / weeklySteps.length) : 0;
    const best = counts.length > 0 ? Math.max(...counts) : 0;
    const hit = counts.filter(n => n >= stepGoal).length;
    return {
      weekTotal: total,
      weekAvg: avg,
      bestDaySteps: best,
      goalsHit: hit,
      chartMaxSteps: Math.max(stepGoal, best, 1000)
    };
  }, [weeklySteps, stepGoal]);

  const selectedDayObj = weeklySteps.find(d => d.date === selectedStepDate) || weeklySteps[weeklySteps.length - 1];
  const goalLineBottomPct = Math.min(92, Math.max(12, Math.round((stepGoal / chartMaxSteps) * 100)));

  // Biological Age calculation
  const bodyMetrics = userProfile.appleHealth?.bodyMetrics || {};
  const currentWeight = Number(userProfile.weight || 174.5);
  const effectiveBmi = bodyMetrics.bmi || (
    bodyMetrics.heightInches
      ? Math.round(((currentWeight / (bodyMetrics.heightInches * bodyMetrics.heightInches)) * 703) * 10) / 10
      : null
  );

  const bioAgeResult = useMemo(() => computeBiologicalAge({
    chronologicalAge: userProfile.age || 28,
    stepsAvg: weekAvg,
    todaySteps,
    activeCalories: healthToday.activeCalories || 0,
    bmi: effectiveBmi,
    bodyFatPct: bodyMetrics.bodyFatPct || null,
    restingHr: bodyMetrics.restingHr || null,
    hrvMs: bodyMetrics.hrvMs || null,
    vo2Max: bodyMetrics.vo2Max || null,
    dietScore: totalScore,
    waterMl: today.water || 0,
    waterTarget: userProfile.waterTarget || 2500,
    hasHealthConnected: isHealthConnected
  }), [
    userProfile.age,
    weekAvg,
    todaySteps,
    healthToday.activeCalories,
    effectiveBmi,
    bodyMetrics.bodyFatPct,
    bodyMetrics.restingHr,
    bodyMetrics.hrvMs,
    bodyMetrics.vo2Max,
    totalScore,
    today.water,
    userProfile.waterTarget,
    isHealthConnected
  ]);

  const handleAdjustAge = (delta) => {
    if (!saveState) return;
    const nextAge = Math.min(110, Math.max(13, (Number(userProfile.age) || 28) + delta));
    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        age: nextAge
      }
    });
  };

  // Calorie Deficit Analysis
  const deficitAnalysis = useMemo(() => computeDeficitAnalysis({
    appState,
    todayStr,
    windowDays: deficitWindow
  }), [appState, todayStr, deficitWindow]);

  const sleepRecovery = useMemo(() => computeSleepRecovery({
    appState,
    todayStr,
    sleepGoalHours: userProfile.sleepGoal || 7.5,
    dietScore: dietQuality.today.hasData ? dietQuality.today.score : dietQuality.weekly.score,
    avgDailyDeficit: deficitAnalysis.avgDailyDeficit
  }), [appState, todayStr, userProfile.sleepGoal, dietQuality, deficitAnalysis.avgDailyDeficit]);

  useEffect(() => {
    const curHours = today.sleep?.hours || sleepRecovery.lastNight.hours;
    if (curHours > 0) setSleepHoursInput(String(curHours));
    if (today.sleep?.quality) setSleepQualityInput(today.sleep.quality);
  }, [today.sleep?.hours, today.sleep?.quality, sleepRecovery.lastNight.hours]);

  const handleSaveManualSleep = () => {
    if (!saveState) return;
    const hrs = Math.round(Math.min(16, Math.max(1, parseFloat(sleepHoursInput) || 7.5)) * 10) / 10;
    const base = latestStateRef.current || appState || {};
    const days = { ...(base.days || {}) };
    const baseDay = days[todayStr] || {
      water: 0,
      meals: { breakfast: [], lunch: [], dinner: [], snacks: [] },
      exercises: []
    };
    days[todayStr] = {
      ...baseDay,
      sleep: {
        hours: hrs,
        quality: sleepQualityInput,
        loggedAt: new Date().toISOString()
      }
    };
    saveState({ ...base, days });
  };

  const handleGenerateSleepAiPlan = async () => {
    if (loadingSleepAi) return;
    setLoadingSleepAi(true);
    try {
      const factorLines = sleepRecovery.recoveryFactors
        .map(f => `- ${f.label}: ${f.score ?? 'N/A'}/100 (${f.detail})`)
        .join('\n');
      const context = `You are Dr. Nutri, a sleep & metabolic recovery specialist.
Sleep & Recovery Summary:
- Last Night Sleep: ${sleepRecovery.lastNight.hours > 0 ? `${sleepRecovery.lastNight.hours} hrs` : 'Not logged'} (Sleep Score: ${sleepRecovery.sleepScore ?? 'N/A'}/100)
- 7-Day Sleep Avg: ${sleepRecovery.avgHours > 0 ? `${sleepRecovery.avgHours} hrs` : 'N/A'}
- Recovery Readiness: ${sleepRecovery.recoveryScore}% (${sleepRecovery.recoveryStatus})
- HRV: ${sleepRecovery.hrvMs ? `${sleepRecovery.hrvMs} ms` : 'N/A'} | Resting HR: ${sleepRecovery.restingHr ? `${sleepRecovery.restingHr} bpm` : 'N/A'}
- Avg Calorie Deficit: ${deficitAnalysis.avgDailyDeficit} kcal/day
Factors:
${factorLines}`;
      const reply = await fetchAICoachReply({
        aiConfig: userProfile.aiConfig,
        systemContext: context,
        messages: [],
        query: 'Give me 3 specific recovery & sleep optimization actions (training intensity today, evening nutrition, and sleep hygiene).'
      });
      setAiSleepPlan(reply || sleepRecovery.recoveryAdvice);
    } catch (err) {
      setAiSleepPlan(`${sleepRecovery.recoveryAdvice} (${err.message})`);
    } finally {
      setLoadingSleepAi(false);
    }
  };

  const selectedDeficitDay = useMemo(() => {
    const found = deficitAnalysis.dailySeries.find(d => d.date === selectedDeficitDate);
    if (found) return found;
    const lastLogged = [...deficitAnalysis.dailySeries].reverse().find(d => d.hasFoodLog);
    return lastLogged || deficitAnalysis.today;
  }, [deficitAnalysis, selectedDeficitDate]);

  useEffect(() => {
    setTdeeInput(userProfile.maintenanceTdee ? String(userProfile.maintenanceTdee) : '');
  }, [userProfile.maintenanceTdee]);

  const handleSaveMaintenanceTdee = (val) => {
    if (!saveState) return;
    const parsed = parseInt(String(val || '').trim(), 10);
    const nextTdee = parsed >= 1000 && parsed <= 8000 ? parsed : 0;
    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        maintenanceTdee: nextTdee
      }
    });
  };

  const handleGenerateDeficitAiPlan = async () => {
    if (loadingDeficitAi) return;
    setLoadingDeficitAi(true);
    try {
      const context = `You are Dr. Nutri, a clinical weight-loss & energy-balance specialist.
Calorie Deficit Analysis (${deficitWindow}-Day Window):
- Today: Intake ${deficitAnalysis.today.intake} kcal | Burn ${deficitAnalysis.today.burn} kcal (${deficitAnalysis.today.burnSource}) | Net ${deficitAnalysis.today.deficit ?? 'N/A'} kcal
- ${deficitWindow}D Logged Days: ${deficitAnalysis.loggedDaysCount}/${deficitWindow}
- Avg Intake: ${deficitAnalysis.avgIntake} kcal/day | Avg Burn: ${deficitAnalysis.avgBurn} kcal/day
- Avg Daily Deficit: ${deficitAnalysis.avgDailyDeficit} kcal/day | Cumulative: ${deficitAnalysis.cumulativeDeficit} kcal (~${deficitAnalysis.projectedFatLossLbs} lbs)
- Consistency: ${deficitAnalysis.deficitConsistencyPct}% deficit days | Budget adherence: ${deficitAnalysis.budgetAdherencePct}%
- Weekday Avg Deficit: ${deficitAnalysis.weekdayAvgDeficit ?? 'N/A'} kcal vs Weekend Avg Deficit: ${deficitAnalysis.weekendAvgDeficit ?? 'N/A'} kcal
- Avg Protein: ${deficitAnalysis.avgProtein}g/day (${deficitAnalysis.proteinPerLb} g/lb; target min ${deficitAnalysis.proteinTargetMin}g)
- Scale Trend: ${deficitAnalysis.scaleWeeklyPace ?? 'N/A'} lb/wk | Adaptive TDEE: ${deficitAnalysis.adaptiveTdee ?? 'N/A'} kcal
- Weight Goal: ${currentWeight} lbs -> ${userProfile.goalWeight || 165} lbs (ETA: ${deficitAnalysis.etaLabel})`;
      const reply = await fetchAICoachReply({
        aiConfig: userProfile.aiConfig,
        systemContext: context,
        messages: [],
        query: 'Give me 3 concise clinical bullets: assess whether my current deficit rate is sustainable, flag any weekend/protein gap, and give one concrete calorie/activity tweak for this week.'
      });
      setAiDeficitPlan(reply || 'Aim for a steady 350–600 kcal/day deficit with consistent weekend intake and 0.8g protein per lb of goal weight.');
    } catch (err) {
      setAiDeficitPlan(`Maintain a consistent 400–600 kcal daily deficit while keeping protein above ${deficitAnalysis.proteinTargetMin}g/day. (${err.message})`);
    } finally {
      setLoadingDeficitAi(false);
    }
  };

  const handleGenerateBioAiPlan = async () => {
    if (loadingBioAi) return;
    setLoadingBioAi(true);
    try {
      const factorLines = bioAgeResult.factors.map(f => `- ${f.label}: ${f.delta > 0 ? `+${f.delta}` : f.delta} yrs (${f.detail})`).join('\n');
      const context = `You are Dr. Nutri, a longevity & preventive clinical nutritionist.
User Biological Age Summary:
- Chronological Age: ${bioAgeResult.chronologicalAge} yrs
- Estimated Biological Age: ${bioAgeResult.bioAge} yrs (${bioAgeResult.ageDiff > 0 ? `+${bioAgeResult.ageDiff}` : bioAgeResult.ageDiff} yrs)
- Diet Quality Score: ${totalScore}/100
Factor Breakdown:
${factorLines}`;
      const reply = await fetchAICoachReply({
        aiConfig: userProfile.aiConfig,
        systemContext: context,
        messages: [],
        query: 'Give me 3 concise, high-impact longevity actions based on my weakest bio age factors.'
      });
      setAiBioPlan(reply || 'Prioritize hitting 8,000+ daily steps, 30g+ fiber, and 85%+ hydration consistency.');
    } catch (err) {
      setAiBioPlan(`Prioritize daily step volume, strength training, and hitting protein/fiber targets. (${err.message})`);
    } finally {
      setLoadingBioAi(false);
    }
  };

  const handleGenerateDietAiPlan = async () => {
    if (loadingDietAi) return;
    setLoadingDietAi(true);
    try {
      const targetView = activeDiet.hasData ? activeDiet : dietQuality.weekly;
      const pillarSummary = (targetView.pillars || [])
        .map(p => `- ${p.label}: ${p.score}/${p.maxScore} pts (${p.detail})`)
        .join('\n');
      const context = `You are Dr. Nutri, a registered clinical dietitian.
Diet Quality Evaluation (${dietMode === '7d' || !activeDiet.hasData ? '7-Day Average' : 'Today'}):
- Score: ${targetView.score ?? 'N/A'}/100 (${targetView.grade})
${pillarSummary || 'No meals logged yet'}`;
      const reply = await fetchAICoachReply({
        aiConfig: userProfile.aiConfig,
        systemContext: context,
        messages: [],
        query: 'Give me 3 concrete food swaps or additions to boost my lowest diet quality pillars toward Grade A+.'
      });
      setAiDietPlan(reply || (targetView.topBoosters || []).join('\n'));
    } catch (err) {
      setAiDietPlan(`Focus on high-fiber sides, lean protein servings, and keeping sodium below ${sodiumLimit} mg. (${err.message})`);
    } finally {
      setLoadingDietAi(false);
    }
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Biological Age Card */}
      <View style={styles.bioCard}>
        <View style={styles.bioTopRow}>
          <View>
            <Text style={styles.bioEyebrow}>BIOLOGICAL AGE</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
              <Text style={styles.bioBigAge}>{bioAgeResult.bioAge}</Text>
              <Text style={styles.bioAgeUnit}>yrs</Text>
            </View>
            <View style={[styles.bioGapBadge, { backgroundColor: bioAgeResult.ageDiff <= 0 ? t.accentTint : t.warnTint }]}>
              <Text style={[styles.bioGapText, { color: bioAgeResult.ageDiff <= 0 ? t.accent : t.warn }]}>
                {bioAgeResult.ageDiff < 0
                  ? `${Math.abs(bioAgeResult.ageDiff)} yrs younger`
                  : (bioAgeResult.ageDiff > 0 ? `+${bioAgeResult.ageDiff} yrs older` : 'Matches age')}{' '}
                • {bioAgeResult.statusLabel}
              </Text>
            </View>
          </View>

          <View style={styles.chronoBox}>
            <Text style={styles.chronoLabel}>ACTUAL AGE</Text>
            <Text style={styles.chronoVal}>{bioAgeResult.chronologicalAge}</Text>
            <View style={styles.ageStepRow}>
              <TouchableOpacity style={styles.ageStepBtn} onPress={() => handleAdjustAge(-1)}>
                <Text style={styles.ageStepBtnText}>−</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ageStepBtn} onPress={() => handleAdjustAge(1)}>
                <Text style={styles.ageStepBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.bioMiniChips}>
          {bioAgeResult.factors.slice(0, 3).map(f => (
            <View key={f.key} style={styles.bioMiniChip}>
              <Text style={styles.bioMiniLabel}>{f.label}</Text>
              <Text style={[styles.bioMiniDelta, { color: f.delta <= 0 ? '#059669' : '#dc2626' }]}>
                {f.delta > 0 ? `+${f.delta}` : f.delta}y
              </Text>
            </View>
          ))}
        </View>

        <TouchableOpacity style={styles.bioBtn} onPress={() => setBioModalOpen(true)}>
          <Text style={styles.bioBtnText}>🧬 View Bio Age Breakdown & Action Plan →</Text>
        </TouchableOpacity>
      </View>

      {/* Sleep Score & Recovery Card */}
      <View style={styles.sleepHeroCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.stepsEyebrow}>SLEEP SCORE & RECOVERY</Text>
            <Text style={[styles.sleepSubtitle, { color: t.heroSub }]}>
              {sleepRecovery.recoveryAdvice}
            </Text>
          </View>
        </View>

        <View style={styles.sleepDualRow}>
          <View style={[styles.sleepDualBox, { backgroundColor: t.cardAlt, borderColor: t.border }]}>
            <Text style={[styles.sleepBoxEyebrow, { color: t.textMuted }]}>SLEEP SCORE</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5, marginTop: 2 }}>
              <Text style={[styles.sleepBigNum, { color: sleepRecovery.sleepScore !== null ? sleepRecovery.sleepColor : t.textSubtle }]}>
                {sleepRecovery.sleepScore !== null ? sleepRecovery.sleepScore : '—'}
              </Text>
              <Text style={[styles.sleepUnit, { color: t.textMuted }]}>/ 100</Text>
            </View>
            <Text style={[styles.sleepBoxSub, { color: t.textSecondary }]}>
              {sleepRecovery.lastNight.hours > 0
                ? `${sleepRecovery.lastNight.hours}h • ${sleepRecovery.sleepLabel}`
                : 'No sleep logged yet'}
            </Text>
          </View>

          <View style={[styles.sleepDualBox, { backgroundColor: t.cardAlt, borderColor: t.border }]}>
            <Text style={[styles.sleepBoxEyebrow, { color: t.textMuted }]}>RECOVERY READINESS</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5, marginTop: 2 }}>
              <Text
                style={[
                  styles.sleepBigNum,
                  {
                    color: sleepRecovery.recoveryTone === 'green' || sleepRecovery.recoveryTone === 'teal'
                      ? t.accent
                      : (sleepRecovery.recoveryTone === 'amber' ? t.warn : t.danger)
                  }
                ]}
              >
                {sleepRecovery.recoveryScore}%
              </Text>
            </View>
            <Text style={[styles.sleepBoxSub, { color: t.textSecondary }]}>
              {sleepRecovery.recoveryStatus}
            </Text>
          </View>
        </View>

        <View style={styles.activityPillStrip}>
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>7D AVG SLEEP</Text>
            <Text style={styles.activityVal}>{sleepRecovery.avgHours > 0 ? `${sleepRecovery.avgHours}h` : '—'}</Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>HRV</Text>
            <Text style={styles.activityVal}>{sleepRecovery.hrvMs ? `${sleepRecovery.hrvMs} ms` : '—'}</Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>RESTING HR</Text>
            <Text style={styles.activityVal}>{sleepRecovery.restingHr ? `${sleepRecovery.restingHr} bpm` : '—'}</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.bioBtn} onPress={() => setSleepModalOpen(true)}>
          <Text style={styles.bioBtnText}>😴 Log Sleep, View 7D Trend & Recovery Coach →</Text>
        </TouchableOpacity>
      </View>

      {/* Calorie Deficit Analysis Card */}
      <View style={styles.deficitHeroCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.deficitEyebrow}>CALORIE DEFICIT ANALYSIS</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
              <Text
                style={[
                  styles.deficitBigVal,
                  deficitAnalysis.avgDailyDeficit < 0 && { color: t.danger }
                ]}
              >
                {deficitAnalysis.loggedDaysCount > 0
                  ? `${deficitAnalysis.avgDailyDeficit >= 0 ? '' : '+'}${Math.abs(deficitAnalysis.avgDailyDeficit).toLocaleString()}`
                  : '--'}
              </Text>
              <Text style={styles.deficitUnit}>
                {deficitAnalysis.avgDailyDeficit >= 0 ? 'kcal/day deficit' : 'kcal/day surplus'}
              </Text>
            </View>
          </View>
          <View style={styles.windowSwitchRow}>
            {DEFICIT_WINDOWS.map(w => (
              <TouchableOpacity
                key={w}
                style={[styles.windowChip, deficitWindow === w && styles.windowChipActive]}
                onPress={() => setDeficitWindow(w)}
              >
                <Text style={[styles.windowChipText, deficitWindow === w && styles.windowChipTextActive]}>
                  {w}D
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.deficitKpiRow}>
          <View style={styles.deficitKpiCell}>
            <Text style={styles.deficitKpiLabel}>TODAY NET</Text>
            <Text
              style={[
                styles.deficitKpiVal,
                deficitAnalysis.today.deficit !== null && deficitAnalysis.today.deficit < 0 && { color: t.danger }
              ]}
            >
              {deficitAnalysis.today.deficit === null
                ? 'No logs'
                : (deficitAnalysis.today.deficit >= 0
                  ? `-${deficitAnalysis.today.deficit} kcal`
                  : `+${Math.abs(deficitAnalysis.today.deficit)} kcal`)}
            </Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.deficitKpiCell}>
            <Text style={styles.deficitKpiLabel}>EST. WEIGHT LOSS</Text>
            <Text style={[styles.deficitKpiVal, { color: t.accent }]}>
              {deficitAnalysis.projectedFatLossLbs >= 0
                ? `-${deficitAnalysis.projectedFatLossLbs} lbs`
                : `+${Math.abs(deficitAnalysis.projectedFatLossLbs)} lbs`}
            </Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.deficitKpiCell}>
            <Text style={styles.deficitKpiLabel}>ACTUAL (WEIGH-INS)</Text>
            <Text style={[styles.deficitKpiVal, { color: (deficitAnalysis.actualWeightLossLbs ?? 0) >= 0 ? t.info : t.danger }]}>
              {deficitAnalysis.actualWeightLossLbs === null
                ? 'Need 2+'
                : `${deficitAnalysis.actualWeightLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitAnalysis.actualWeightLossLbs)} lbs`}
            </Text>
          </View>
        </View>

        <View style={styles.deficitSubBanner}>
          <Text style={styles.deficitSubText}>
            Consistency <Text style={{ color: t.heroText, fontWeight: '800' }}>{deficitAnalysis.deficitConsistencyPct}%</Text> ({deficitAnalysis.deficitDaysCount}/{deficitAnalysis.loggedDaysCount} days) • Pace{' '}
            <Text style={{ color: t.info, fontWeight: '800' }}>
              {deficitAnalysis.projectedWeeklyLossLbs >= 0 ? '-' : '+'}{Math.abs(deficitAnalysis.projectedWeeklyLossLbs)} lb/wk
            </Text>
            {deficitAnalysis.actualStartWeight !== null && (
              <Text> • Weigh-ins {deficitAnalysis.actualStartWeight}→{deficitAnalysis.actualEndWeight} lbs</Text>
            )}
          </Text>
        </View>

        <TouchableOpacity style={styles.deficitCtaBtn} onPress={() => setDeficitModalOpen(true)}>
          <Text style={styles.deficitCtaText}>🔥 View Deficit Chart, Scale Reality Check & AI Audit →</Text>
        </TouchableOpacity>
      </View>

      {/* Daily Deficit vs Surplus Chart Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.kpiTitle}>{deficitWindow}-Day Daily Energy Balance</Text>
            {selectedDeficitDay && (
              <Text style={styles.selectedStepSub}>
                {selectedDeficitDay.date === todayStr ? 'Today' : selectedDeficitDay.label}:{' '}
                {selectedDeficitDay.hasFoodLog ? (
                  <Text style={{ fontWeight: '800', color: selectedDeficitDay.deficit >= 0 ? '#059669' : '#dc2626' }}>
                    {selectedDeficitDay.intake} in / {selectedDeficitDay.burn} burn ({selectedDeficitDay.deficit >= 0 ? `${selectedDeficitDay.deficit} deficit` : `${Math.abs(selectedDeficitDay.deficit)} surplus`})
                  </Text>
                ) : (
                  <Text style={{ color: '#94a3b8', fontWeight: '700' }}>No food logged</Text>
                )}
              </Text>
            )}
          </View>
          <Text style={styles.goalsHitBadge}>{deficitAnalysis.etaLabel}</Text>
        </View>

        <View style={styles.deficitChartBox}>
          <View style={styles.deficitZeroLine} />
          <View style={styles.deficitBarsRow}>
            {deficitAnalysis.dailySeries.map((d) => {
              const isSelected = selectedDeficitDay?.date === d.date;
              const isPos = (d.deficit || 0) >= 0;
              const barPct = d.hasFoodLog
                ? Math.min(48, Math.max(6, Math.round((Math.abs(d.deficit) / deficitAnalysis.chartMaxAbs) * 48)))
                : 0;
              return (
                <TouchableOpacity
                  key={d.date}
                  style={styles.deficitBarCol}
                  onPress={() => setSelectedDeficitDate(d.date)}
                  activeOpacity={0.75}
                >
                  <View style={styles.deficitBarArea}>
                    {d.hasFoodLog ? (
                      <View
                        style={[
                          styles.deficitBar,
                          isPos ? styles.deficitBarPos : styles.deficitBarNeg,
                          isSelected && { opacity: 1, borderWidth: 1.5, borderColor: '#0f172a' },
                          {
                            height: `${barPct}%`,
                            bottom: isPos ? '50%' : undefined,
                            top: !isPos ? '50%' : undefined
                          }
                        ]}
                      />
                    ) : (
                      <View style={styles.deficitEmptyDot} />
                    )}
                  </View>
                  {deficitWindow <= 14 && (
                    <Text style={[styles.stepBarDay, isSelected && { color: '#0f172a', fontWeight: '800' }]}>
                      {d.date === todayStr ? 'Tod' : d.short2}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.deficitLegendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#10b981' }]} />
            <Text style={styles.legendText}>Above center = Deficit (fat loss)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#ef4444' }]} />
            <Text style={styles.legendText}>Below = Surplus</Text>
          </View>
        </View>
      </View>

      {/* Upgraded Diet Quality Score Card */}
      <View style={styles.dietCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.bioEyebrow}>DIET QUALITY SCORE</Text>
            <Text style={styles.dietTitle}>
              {activeDiet.hasData ? activeDiet.summary : 'No meals logged today yet'}
            </Text>
          </View>
          <View style={styles.dietModeRow}>
            <TouchableOpacity
              style={[styles.dietModeChip, dietMode === 'today' && styles.dietModeChipActive]}
              onPress={() => setDietMode('today')}
            >
              <Text style={[styles.dietModeText, dietMode === 'today' && styles.dietModeTextActive]}>Today</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dietModeChip, dietMode === '7d' && styles.dietModeChipActive]}
              onPress={() => setDietMode('7d')}
            >
              <Text style={[styles.dietModeText, dietMode === '7d' && styles.dietModeTextActive]}>7D Avg</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.dietHeroRow}>
          <View style={[styles.badge, { backgroundColor: activeDiet.badgeColor, marginBottom: 0 }]}>
            <Text style={styles.badgeScore}>{activeDiet.hasData ? activeDiet.score : '—'}</Text>
            <Text style={styles.badgeGrade}>{activeDiet.grade}</Text>
          </View>

          {activeDiet.hasData ? (
            <View style={{ flex: 1, gap: 6 }}>
              {activeDiet.pillars.map(p => (
                <View key={p.key} style={styles.dietMiniPillarRow}>
                  <Text style={styles.dietMiniPillarLabel}>{p.label}</Text>
                  <View style={styles.dietMiniBarBg}>
                    <View
                      style={[
                        styles.dietMiniBarFill,
                        {
                          width: `${p.pct}%`,
                          backgroundColor: p.pct >= 80 ? '#10b981' : (p.pct >= 55 ? '#0284c7' : '#f59e0b')
                        }
                      ]}
                    />
                  </View>
                  <Text style={styles.dietMiniPillarPts}>{p.score}/{p.maxScore}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, color: '#64748b', lineHeight: 18 }}>
                Log meals in Diary to score today, or inspect your 7-day average score
                {dietQuality.weekly.hasData ? ` (${dietQuality.weekly.score}/100, ${dietQuality.weekly.grade})` : ''}.
              </Text>
              {dietQuality.weekly.hasData && (
                <TouchableOpacity
                  style={[styles.bioAiBtn, { alignSelf: 'flex-start', marginTop: 8 }]}
                  onPress={() => setDietMode('7d')}
                >
                  <Text style={styles.bioAiBtnText}>View 7D Avg ({dietQuality.weekly.score}/100)</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <TouchableOpacity style={styles.dietModalBtn} onPress={() => setDietModalOpen(true)}>
          <Text style={styles.dietModalBtnText}>🥗 View 5-Pillar Diet Breakdown & Score Boosters →</Text>
        </TouchableOpacity>
      </View>

      {/* Steps Analytics Card */}
      <View style={styles.stepsHeroCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.stepsEyebrow}>APPLE HEALTH STEPS</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
              <Text style={styles.stepsBigVal}>{todaySteps.toLocaleString()}</Text>
              <Text style={styles.stepsGoalUnit}>/ {stepGoal.toLocaleString()}</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.syncPill} onPress={handleSyncSteps} disabled={syncingSteps}>
            <Text style={styles.syncPillText}>
              {syncingSteps ? 'Syncing...' : (isHealthConnected ? '🍎 Sync' : '🍎 Connect')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.darkTrackBg}>
          <View style={[styles.darkTrackFill, { width: `${stepsPct}%` }]} />
        </View>

        <View style={styles.stepsMetaRow}>
          <Text style={styles.stepsMetaText}>
            {stepsPct}% of daily goal • {Math.max(0, stepGoal - todaySteps).toLocaleString()} left
          </Text>
          <View style={styles.goalPresetRow}>
            {STEP_GOAL_PRESETS.map(g => (
              <TouchableOpacity
                key={g}
                style={[styles.goalChip, stepGoal === g && styles.goalChipActive]}
                onPress={() => handleSetStepGoal(g)}
              >
                <Text style={[styles.goalChipText, stepGoal === g && styles.goalChipTextActive]}>
                  {g / 1000}k
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.activityPillStrip}>
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>DISTANCE</Text>
            <Text style={styles.activityVal}>{healthToday.distanceMiles || 0} mi</Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>ACTIVE BURN</Text>
            <Text style={styles.activityVal}>{healthToday.activeCalories || 0} kcal</Text>
          </View>
          <View style={styles.activityDivider} />
          <View style={styles.activityCell}>
            <Text style={styles.activityLabel}>EXERCISE</Text>
            <Text style={styles.activityVal}>{healthToday.exerciseMinutes || 0} min</Text>
          </View>
        </View>

        {!!stepNotice && <Text style={styles.stepNoticeText}>{stepNotice}</Text>}
      </View>

      {/* 7-Day Steps Trend & Stats */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View>
            <Text style={styles.kpiTitle}>7-Day Steps Trend</Text>
            {selectedDayObj && (
              <Text style={styles.selectedStepSub}>
                {selectedDayObj.date === todayStr ? 'Today' : selectedDayObj.date}:{' '}
                <Text style={{ fontWeight: '800', color: '#0f172a' }}>
                  {(selectedDayObj.steps || 0).toLocaleString()} steps
                </Text>
              </Text>
            )}
          </View>
          <Text style={styles.goalsHitBadge}>{goalsHit}/7 goals</Text>
        </View>

        <View style={styles.stepChartArea}>
          <View style={[styles.stepGoalLine, { bottom: `${goalLineBottomPct}%` }]}>
            <Text style={styles.stepGoalTag}>{(stepGoal / 1000).toFixed(0)}k goal</Text>
          </View>

          <View style={styles.stepBarsRow}>
            {weeklySteps.map((d) => {
              const s = d.steps || 0;
              const hPct = Math.min(96, Math.max(6, Math.round((s / chartMaxSteps) * 100)));
              const isSelected = selectedDayObj?.date === d.date;
              const hitGoal = s >= stepGoal;
              return (
                <TouchableOpacity
                  key={d.date}
                  style={styles.stepBarCol}
                  onPress={() => setSelectedStepDate(d.date)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.stepBarTopVal, isSelected && { color: '#0f172a', fontWeight: '800' }]}>
                    {s >= 1000 ? `${(s / 1000).toFixed(1)}k` : s}
                  </Text>
                  <View style={styles.stepBarTrack}>
                    <View
                      style={[
                        styles.stepBarFill,
                        { height: `${hPct}%` },
                        hitGoal && { backgroundColor: '#10b981' },
                        isSelected && { backgroundColor: hitGoal ? '#059669' : '#0284c7' }
                      ]}
                    />
                  </View>
                  <Text style={[styles.stepBarDay, isSelected && { color: '#0f172a', fontWeight: '800' }]}>
                    {d.date === todayStr ? 'Tod' : getWeekdayShort(d.date)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.macroSplitRow}>
          <View style={styles.macroCol}>
            <Text style={styles.macroColVal}>{weekTotal.toLocaleString()}</Text>
            <Text style={styles.macroColLabel}>7-Day Total</Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={[styles.macroColVal, { color: '#0284c7' }]}>{weekAvg.toLocaleString()}</Text>
            <Text style={styles.macroColLabel}>Daily Avg</Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={[styles.macroColVal, { color: '#059669' }]}>{bestDaySteps.toLocaleString()}</Text>
            <Text style={styles.macroColLabel}>Best Day</Text>
          </View>
        </View>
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

      {/* Biological Age Breakdown Modal */}
      <Modal visible={bioModalOpen} animationType="slide" onRequestClose={() => setBioModalOpen(false)}>
        <SafeAreaView style={styles.bioModalSafe}>
          <ScrollView style={{ flex: 1, padding: 16 }}>
            <View style={styles.bioModalHeader}>
              <View>
                <Text style={styles.bioModalTitle}>Biological Age Breakdown</Text>
                <Text style={styles.bioModalSub}>
                  Estimated {bioAgeResult.bioAge} yrs vs {bioAgeResult.chronologicalAge} yrs actual
                </Text>
              </View>
              <TouchableOpacity style={styles.bioModalClose} onPress={() => setBioModalOpen(false)}>
                <Text style={styles.bioModalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>5 Longevity Pillars</Text>
              {bioAgeResult.factors.map((f, idx) => (
                <View key={f.key} style={[styles.bioFactorRow, idx === bioAgeResult.factors.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.bioFactorName}>{f.label}</Text>
                    <Text style={styles.bioFactorDetail}>{f.detail}</Text>
                  </View>
                  <View style={[styles.bioFactorBadge, { backgroundColor: f.delta <= 0 ? '#ecfdf5' : '#fef2f2' }]}>
                    <Text style={[styles.bioFactorDelta, { color: f.delta <= 0 ? '#059669' : '#dc2626' }]}>
                      {f.delta > 0 ? `+${f.delta}` : f.delta} yrs
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>Dr. Nutri Bio-Age Action Plan</Text>
                <TouchableOpacity style={styles.bioAiBtn} onPress={handleGenerateBioAiPlan} disabled={loadingBioAi}>
                  <Text style={styles.bioAiBtnText}>{loadingBioAi ? 'Analyzing...' : (aiBioPlan ? '↻ Refresh' : '✨ Analyze')}</Text>
                </TouchableOpacity>
              </View>
              {loadingBioAi ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
                  <ActivityIndicator size="small" color="#059669" />
                  <Text style={{ fontSize: 12, color: '#64748b' }}>Evaluating your biomarkers...</Text>
                </View>
              ) : aiBioPlan ? (
                <Text style={{ fontSize: 13, color: '#334155', lineHeight: 20, marginTop: 8 }}>{aiBioPlan}</Text>
              ) : (
                <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, fontStyle: 'italic' }}>
                  Tap "✨ Analyze" for personalized guidance based on your steps, heart metrics, BMI, and nutrition score.
                </Text>
              )}
            </View>

            <Text style={styles.bioDisclaimer}>
              Note: Biological Age is a wellness estimate combining Apple Health biomarkers and nutrition logs — not a medical diagnosis.
            </Text>
            <View style={{ height: 30 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Calorie Deficit Deep-Dive Modal */}
      <Modal visible={deficitModalOpen} animationType="slide" onRequestClose={() => setDeficitModalOpen(false)}>
        <SafeAreaView style={styles.bioModalSafe}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
          <ScrollView style={{ flex: 1, padding: 16 }} keyboardShouldPersistTaps="handled">
            <View style={styles.bioModalHeader}>
              <View>
                <Text style={styles.bioModalTitle}>Calorie Deficit Breakdown</Text>
                <Text style={styles.bioModalSub}>
                  {deficitWindow}-Day Energy Balance • {deficitAnalysis.loggedDaysCount} logged days
                </Text>
              </View>
              <TouchableOpacity style={styles.bioModalClose} onPress={() => setDeficitModalOpen(false)}>
                <Text style={styles.bioModalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Energy Balance Summary</Text>
              <View style={styles.bioFactorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Average Daily Intake</Text>
                  <Text style={styles.bioFactorDetail}>Across days with logged meals ({deficitAnalysis.budgetAdherencePct}% on budget)</Text>
                </View>
                <Text style={styles.deficitStatRight}>{deficitAnalysis.avgIntake.toLocaleString()} kcal</Text>
              </View>
              <View style={styles.bioFactorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Average Daily Burn (TDEE)</Text>
                  <Text style={styles.bioFactorDetail}>
                    {deficitAnalysis.today.burnSource === 'apple_health'
                      ? 'Using Apple Health Basal + Active Energy'
                      : (userProfile.maintenanceTdee
                        ? 'Using your custom Maintenance TDEE + Workouts'
                        : `Estimated from BMR (${deficitAnalysis.bmr} kcal) × 1.35 + Workouts`)}
                  </Text>
                </View>
                <Text style={styles.deficitStatRight}>{deficitAnalysis.avgBurn.toLocaleString()} kcal</Text>
              </View>
              <View style={[styles.bioFactorRow, { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Cumulative Net Deficit</Text>
                  <Text style={styles.bioFactorDetail}>3,500 kcal ≈ 1 lb of body tissue</Text>
                </View>
                <Text style={[styles.deficitStatRight, { color: deficitAnalysis.cumulativeDeficit >= 0 ? '#059669' : '#dc2626' }]}>
                  {deficitAnalysis.cumulativeDeficit >= 0 ? '' : '+'}{Math.abs(deficitAnalysis.cumulativeDeficit).toLocaleString()} kcal ({deficitAnalysis.projectedFatLossLbs} lbs)
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Estimated vs. Actual Weight Loss (Weigh-Ins)</Text>
              <View style={styles.wlCompareRow}>
                <View style={styles.wlCompareBox}>
                  <Text style={styles.wlCompareEyebrow}>ESTIMATED LOSS</Text>
                  <Text style={[styles.wlCompareVal, { color: t.accent }]}>
                    {deficitAnalysis.spanEstimatedLossLbs !== null
                      ? `${deficitAnalysis.spanEstimatedLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitAnalysis.spanEstimatedLossLbs)} lbs`
                      : `${deficitAnalysis.projectedFatLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitAnalysis.projectedFatLossLbs)} lbs`}
                  </Text>
                  <Text style={styles.wlCompareSub}>
                    {deficitAnalysis.spanEstimatedLossLbs !== null
                      ? `From calorie deficit (${deficitAnalysis.actualStartDate}→${deficitAnalysis.actualEndDate})`
                      : `From ${deficitWindow}D calorie deficit`}
                  </Text>
                </View>

                <View style={[styles.wlCompareBox, { backgroundColor: t.infoTint, borderColor: t.infoBorder }]}>
                  <Text style={styles.wlCompareEyebrow}>ACTUAL (WEIGH-INS)</Text>
                  <Text style={[styles.wlCompareVal, { color: t.info }]}>
                    {deficitAnalysis.actualWeightLossLbs === null
                      ? '--'
                      : `${deficitAnalysis.actualWeightLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitAnalysis.actualWeightLossLbs)} lbs`}
                  </Text>
                  <Text style={styles.wlCompareSub}>
                    {deficitAnalysis.actualStartWeight !== null
                      ? `${deficitAnalysis.actualStartWeight} → ${deficitAnalysis.actualEndWeight} lbs (${deficitAnalysis.actualSpanDays}d)`
                      : 'Need 2+ weigh-ins'}
                  </Text>
                </View>
              </View>

              {deficitAnalysis.weightLossVarianceLbs !== null && (
                <Text style={[styles.kpiDesc, { marginTop: 10 }]}>
                  {Math.abs(deficitAnalysis.weightLossVarianceLbs) <= 0.4
                    ? `Scale matches calorie math closely (within ${Math.abs(deficitAnalysis.weightLossVarianceLbs)} lbs).`
                    : (deficitAnalysis.weightLossVarianceLbs > 0
                      ? `Lost ${deficitAnalysis.weightLossVarianceLbs} lbs faster than calorie math predicted (higher NEAT/TDEE or water drop).`
                      : `Scale shows ${Math.abs(deficitAnalysis.weightLossVarianceLbs)} lbs slower loss than calorie math predicted (often water retention or under-logged bites).`)}
                </Text>
              )}

              <View style={styles.macroSplitRow}>
                <View style={styles.macroCol}>
                  <Text style={styles.macroColVal}>
                    {deficitAnalysis.scaleWeeklyPace === null
                      ? '--'
                      : `${deficitAnalysis.scaleWeeklyPace > 0 ? '+' : ''}${deficitAnalysis.scaleWeeklyPace} lb/wk`}
                  </Text>
                  <Text style={styles.macroColLabel}>Actual Scale Pace</Text>
                </View>
                <View style={styles.macroCol}>
                  <Text style={[styles.macroColVal, { color: '#0284c7' }]}>
                    {deficitAnalysis.adaptiveTdee ? `${deficitAnalysis.adaptiveTdee}` : `${deficitAnalysis.estimatedTdee}`}
                  </Text>
                  <Text style={styles.macroColLabel}>
                    {deficitAnalysis.adaptiveTdee ? 'Adaptive TDEE' : 'Est. TDEE'}
                  </Text>
                </View>
                <View style={styles.macroCol}>
                  <Text style={[styles.macroColVal, { color: '#059669' }]}>{deficitAnalysis.etaLabel}</Text>
                  <Text style={styles.macroColLabel}>
                    {deficitAnalysis.etaWeeks ? `${deficitAnalysis.etaWeeks} wks to ${userProfile.goalWeight || 165}` : 'Goal ETA'}
                  </Text>
                </View>
              </View>
              {deficitAnalysis.adaptiveTdee && (
                <TouchableOpacity
                  style={[styles.bioAiBtn, { alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#0284c7' }]}
                  onPress={() => {
                    setTdeeInput(String(deficitAnalysis.adaptiveTdee));
                    handleSaveMaintenanceTdee(deficitAnalysis.adaptiveTdee);
                  }}
                >
                  <Text style={styles.bioAiBtnText}>Use {deficitAnalysis.adaptiveTdee} kcal as Maintenance TDEE</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Weekday vs. Weekend & Muscle Retention</Text>
              <View style={styles.bioFactorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Mon–Fri Avg Deficit</Text>
                  <Text style={styles.bioFactorDetail}>Weekday consistency</Text>
                </View>
                <Text style={[styles.deficitStatRight, { color: (deficitAnalysis.weekdayAvgDeficit || 0) >= 0 ? '#059669' : '#dc2626' }]}>
                  {deficitAnalysis.weekdayAvgDeficit === null ? '--' : `${deficitAnalysis.weekdayAvgDeficit} kcal`}
                </Text>
              </View>
              <View style={styles.bioFactorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Sat–Sun Avg Deficit</Text>
                  <Text style={styles.bioFactorDetail}>Weekend variance check</Text>
                </View>
                <Text style={[styles.deficitStatRight, { color: (deficitAnalysis.weekendAvgDeficit || 0) >= 0 ? '#059669' : '#dc2626' }]}>
                  {deficitAnalysis.weekendAvgDeficit === null ? '--' : `${deficitAnalysis.weekendAvgDeficit} kcal`}
                </Text>
              </View>
              <View style={[styles.bioFactorRow, { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bioFactorName}>Lean Muscle Protection (Protein)</Text>
                  <Text style={styles.bioFactorDetail}>
                    Target ≥ {deficitAnalysis.proteinTargetMin}g/day while in a deficit
                  </Text>
                </View>
                <Text style={[styles.deficitStatRight, { color: deficitAnalysis.avgProtein >= deficitAnalysis.proteinTargetMin ? '#059669' : '#d97706' }]}>
                  {deficitAnalysis.avgProtein}g ({deficitAnalysis.proteinPerLb} g/lb)
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Custom Maintenance TDEE (Optional)</Text>
              <Text style={[styles.kpiDesc, { marginTop: 2, marginBottom: 8 }]}>
                Overrides the fallback estimate on days without Apple Health Basal Energy. Leave blank for auto BMR × 1.35.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  style={styles.tdeeInput}
                  keyboardType="number-pad"
                  placeholder={`${deficitAnalysis.estimatedTdee}`}
                  value={tdeeInput}
                  onChangeText={setTdeeInput}
                />
                <TouchableOpacity style={styles.bioAiBtn} onPress={() => handleSaveMaintenanceTdee(tdeeInput)}>
                  <Text style={styles.bioAiBtnText}>Save</Text>
                </TouchableOpacity>
                {!!userProfile.maintenanceTdee && (
                  <TouchableOpacity
                    style={[styles.bioAiBtn, { backgroundColor: '#64748b' }]}
                    onPress={() => {
                      setTdeeInput('');
                      handleSaveMaintenanceTdee('');
                    }}
                  >
                    <Text style={styles.bioAiBtnText}>Auto</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>Dr. Nutri Deficit Audit</Text>
                <TouchableOpacity style={styles.bioAiBtn} onPress={handleGenerateDeficitAiPlan} disabled={loadingDeficitAi}>
                  <Text style={styles.bioAiBtnText}>{loadingDeficitAi ? 'Auditing...' : (aiDeficitPlan ? '↻ Refresh' : '✨ Audit Deficit')}</Text>
                </TouchableOpacity>
              </View>
              {loadingDeficitAi ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
                  <ActivityIndicator size="small" color="#059669" />
                  <Text style={{ fontSize: 12, color: '#64748b' }}>Auditing your intake, burn & weight trend...</Text>
                </View>
              ) : aiDeficitPlan ? (
                <Text style={{ fontSize: 13, color: '#334155', lineHeight: 20, marginTop: 8 }}>{aiDeficitPlan}</Text>
              ) : (
                <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, fontStyle: 'italic' }}>
                  Tap "✨ Audit Deficit" for AI guidance on your pace, protein retention, and weekend consistency.
                </Text>
              )}
            </View>

            <View style={{ height: 30 }} />
          </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* Diet Quality Breakdown Modal */}
      <Modal visible={dietModalOpen} animationType="slide" onRequestClose={() => setDietModalOpen(false)}>
        <SafeAreaView style={styles.bioModalSafe}>
          <ScrollView style={{ flex: 1, padding: 16 }}>
            <View style={styles.bioModalHeader}>
              <View>
                <Text style={styles.bioModalTitle}>Diet Quality Breakdown</Text>
                <Text style={styles.bioModalSub}>
                  {dietMode === '7d' ? `7-Day Avg (${dietQuality.weekly.loggedDaysCount} logged days)` : 'Today'} •{' '}
                  {activeDiet.hasData ? `${activeDiet.score}/100 (${activeDiet.grade})` : 'No meals logged yet'}
                </Text>
              </View>
              <TouchableOpacity style={styles.bioModalClose} onPress={() => setDietModalOpen(false)}>
                <Text style={styles.bioModalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>5 Nutrition Pillars</Text>
                <View style={styles.dietModeRow}>
                  <TouchableOpacity
                    style={[styles.dietModeChip, dietMode === 'today' && styles.dietModeChipActive]}
                    onPress={() => setDietMode('today')}
                  >
                    <Text style={[styles.dietModeText, dietMode === 'today' && styles.dietModeTextActive]}>Today</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dietModeChip, dietMode === '7d' && styles.dietModeChipActive]}
                    onPress={() => setDietMode('7d')}
                  >
                    <Text style={[styles.dietModeText, dietMode === '7d' && styles.dietModeTextActive]}>7D Avg</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {activeDiet.hasData ? (
                activeDiet.pillars.map((p, idx) => (
                  <View key={p.key} style={[styles.bioFactorRow, idx === activeDiet.pillars.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={styles.bioFactorName}>{p.label} • {p.status}</Text>
                      <Text style={styles.bioFactorDetail}>{p.detail}</Text>
                      <View style={[styles.progressBarBg, { marginVertical: 5 }]}>
                        <View
                          style={[
                            styles.progressBarFill,
                            {
                              width: `${p.pct}%`,
                              backgroundColor: p.pct >= 80 ? '#10b981' : (p.pct >= 55 ? '#0284c7' : '#f59e0b')
                            }
                          ]}
                        />
                      </View>
                    </View>
                    <View style={[styles.bioFactorBadge, { backgroundColor: p.pct >= 80 ? '#ecfdf5' : '#fffbeb' }]}>
                      <Text style={[styles.bioFactorDelta, { color: p.pct >= 80 ? '#059669' : '#b45309' }]}>
                        {p.score}/{p.maxScore}
                      </Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={[styles.kpiDesc, { marginTop: 10 }]}>
                  Log meals in Diary for today or switch to 7D Avg to view pillar scores.
                </Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Next Points to Unlock A+</Text>
              {(activeDiet.topBoosters || []).map((tip, i) => (
                <Text key={i} style={[styles.kpiDesc, { marginTop: 6, lineHeight: 18 }]}>• {tip}</Text>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.kpiTitle}>7-Day Daily Grades</Text>
              <View style={styles.dietWeekStrip}>
                {dietQuality.dailyHistory.map(day => (
                  <View key={day.date} style={styles.dietWeekCol}>
                    <View style={[styles.dietWeekPill, { backgroundColor: day.hasData ? day.badgeColor : '#e2e8f0' }]}>
                      <Text style={[styles.dietWeekGrade, !day.hasData && { color: '#64748b' }]}>
                        {day.shortGrade}
                      </Text>
                    </View>
                    <Text style={styles.dietWeekScore}>{day.hasData ? day.score : '—'}</Text>
                    <Text style={styles.dietWeekDay}>{day.shortDay}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>Dr. Nutri Meal Quality Audit</Text>
                <TouchableOpacity style={styles.bioAiBtn} onPress={handleGenerateDietAiPlan} disabled={loadingDietAi}>
                  <Text style={styles.bioAiBtnText}>{loadingDietAi ? 'Analyzing...' : (aiDietPlan ? '↻ Refresh' : '✨ Optimize Diet')}</Text>
                </TouchableOpacity>
              </View>
              {loadingDietAi ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
                  <ActivityIndicator size="small" color="#059669" />
                  <Text style={{ fontSize: 12, color: '#64748b' }}>Reviewing macro & micronutrient density...</Text>
                </View>
              ) : aiDietPlan ? (
                <Text style={{ fontSize: 13, color: '#334155', lineHeight: 20, marginTop: 8 }}>{aiDietPlan}</Text>
              ) : (
                <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, fontStyle: 'italic' }}>
                  Tap "✨ Optimize Diet" for specific meal upgrades to raise your lowest pillars.
                </Text>
              )}
            </View>

            <View style={{ height: 30 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Sleep Score & Recovery Breakdown Modal */}
      <Modal visible={sleepModalOpen} animationType="slide" onRequestClose={() => setSleepModalOpen(false)}>
        <SafeAreaView style={styles.bioModalSafe}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={{ flex: 1, padding: 16 }} keyboardShouldPersistTaps="handled">
            <View style={styles.bioModalHeader}>
              <View>
                <Text style={styles.bioModalTitle}>Sleep Score & Recovery</Text>
                <Text style={styles.bioModalSub}>
                  Sleep {sleepRecovery.sleepScore ?? '—'}/100 • Recovery {sleepRecovery.recoveryScore}% ({sleepRecovery.recoveryStatus})
                </Text>
              </View>
              <TouchableOpacity style={styles.bioModalClose} onPress={() => setSleepModalOpen(false)}>
                <Text style={styles.bioModalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>

            {/* Quick Sleep Logger */}
            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Log Last Night's Sleep</Text>
              <Text style={[styles.kpiDesc, { marginTop: 2, marginBottom: 10 }]}>
                Auto-syncs with Apple Watch Sleep Stages when connected, or log manually anytime.
              </Text>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <TouchableOpacity
                  style={styles.sleepStepBtn}
                  onPress={() => {
                    const next = Math.max(1, Math.round(((parseFloat(sleepHoursInput) || 7.5) - 0.5) * 10) / 10);
                    setSleepHoursInput(String(next));
                  }}
                >
                  <Text style={styles.sleepStepText}>−0.5h</Text>
                </TouchableOpacity>
                <View style={styles.sleepHoursBox}>
                  <TextInput
                    style={styles.sleepHoursInput}
                    keyboardType="decimal-pad"
                    value={sleepHoursInput}
                    onChangeText={setSleepHoursInput}
                  />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: t.textMuted }}>hrs</Text>
                </View>
                <TouchableOpacity
                  style={styles.sleepStepBtn}
                  onPress={() => {
                    const next = Math.min(16, Math.round(((parseFloat(sleepHoursInput) || 7.5) + 0.5) * 10) / 10);
                    setSleepHoursInput(String(next));
                  }}
                >
                  <Text style={styles.sleepStepText}>+0.5h</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: t.textSecondary }}>Restfulness:</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[1, 2, 3, 4, 5].map(star => (
                    <TouchableOpacity
                      key={star}
                      style={[
                        styles.sleepStarChip,
                        sleepQualityInput === star && { backgroundColor: t.accent, borderColor: t.accent }
                      ]}
                      onPress={() => setSleepQualityInput(star)}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: sleepQualityInput === star ? '#fff' : t.textMuted }}>
                        {star}★
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <TouchableOpacity style={styles.bioAiBtn} onPress={handleSaveManualSleep}>
                <Text style={[styles.bioAiBtnText, { textAlign: 'center', paddingVertical: 4 }]}>Save Sleep Entry</Text>
              </TouchableOpacity>
            </View>

            {/* 7-Day Sleep Duration Bars */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>7-Day Sleep Duration</Text>
                <Text style={styles.goalsHitBadge}>{sleepRecovery.targetHitCount}/7 nights</Text>
              </View>
              <View style={styles.stepChartArea}>
                <View style={[styles.stepGoalLine, { bottom: `${Math.round((sleepRecovery.sleepGoalHours / 10) * 100)}%` }]}>
                  <Text style={styles.stepGoalTag}>{sleepRecovery.sleepGoalHours}h goal</Text>
                </View>
                <View style={styles.stepBarsRow}>
                  {sleepRecovery.weeklyHistory.map(night => {
                    const hPct = night.hours > 0 ? Math.min(96, Math.max(8, Math.round((night.hours / 10) * 100))) : 4;
                    const hit = night.hours >= sleepRecovery.sleepGoalHours - 0.5;
                    return (
                      <View key={night.date} style={styles.stepBarCol}>
                        <Text style={styles.stepBarTopVal}>{night.hours > 0 ? `${night.hours}h` : '—'}</Text>
                        <View style={styles.stepBarTrack}>
                          <View
                            style={[
                              styles.stepBarFill,
                              { height: `${hPct}%` },
                              night.hours > 0 && { backgroundColor: hit ? t.accentBright : t.warn }
                            ]}
                          />
                        </View>
                        <Text style={styles.stepBarDay}>{night.shortDay}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {sleepRecovery.lastNight.stagesAvailable && (
                <View style={styles.macroSplitRow}>
                  <View style={styles.macroCol}>
                    <Text style={[styles.macroColVal, { color: t.info }]}>{sleepRecovery.lastNight.deepMins}m</Text>
                    <Text style={styles.macroColLabel}>Deep</Text>
                  </View>
                  <View style={styles.macroCol}>
                    <Text style={[styles.macroColVal, { color: t.accent }]}>{sleepRecovery.lastNight.remMins}m</Text>
                    <Text style={styles.macroColLabel}>REM</Text>
                  </View>
                  <View style={styles.macroCol}>
                    <Text style={styles.macroColVal}>{sleepRecovery.lastNight.coreMins}m</Text>
                    <Text style={styles.macroColLabel}>Core</Text>
                  </View>
                  <View style={styles.macroCol}>
                    <Text style={[styles.macroColVal, { color: t.warn }]}>{sleepRecovery.lastNight.efficiencyPct}%</Text>
                    <Text style={styles.macroColLabel}>Efficiency</Text>
                  </View>
                </View>
              )}
            </View>

            {/* Recovery Factors Breakdown */}
            <View style={styles.card}>
              <Text style={styles.kpiTitle}>Recovery Readiness Factors</Text>
              {sleepRecovery.recoveryFactors.map((f, idx) => (
                <View key={f.key} style={[styles.bioFactorRow, idx === sleepRecovery.recoveryFactors.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.bioFactorName}>{f.label}</Text>
                    <Text style={styles.bioFactorDetail}>{f.detail}</Text>
                  </View>
                  <View style={[styles.bioFactorBadge, { backgroundColor: (f.score ?? 0) >= 75 ? t.accentTint : t.warnTint }]}>
                    <Text style={[styles.bioFactorDelta, { color: (f.score ?? 0) >= 75 ? t.accent : t.warn }]}>
                      {f.score !== null ? `${f.score}/100` : 'No data'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            {/* Dr. Nutri Sleep & Recovery Coach */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.kpiTitle}>Dr. Nutri Recovery Coach</Text>
                <TouchableOpacity style={styles.bioAiBtn} onPress={handleGenerateSleepAiPlan} disabled={loadingSleepAi}>
                  <Text style={styles.bioAiBtnText}>{loadingSleepAi ? 'Analyzing...' : (aiSleepPlan ? '↻ Refresh' : '✨ Recovery Plan')}</Text>
                </TouchableOpacity>
              </View>
              {loadingSleepAi ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
                  <ActivityIndicator size="small" color={t.accent} />
                  <Text style={{ fontSize: 12, color: t.textMuted }}>Evaluating sleep, HRV, and deficit strain...</Text>
                </View>
              ) : aiSleepPlan ? (
                <Text style={{ fontSize: 13, color: t.textSecondary, lineHeight: 20, marginTop: 8 }}>{aiSleepPlan}</Text>
              ) : (
                <Text style={{ fontSize: 12, color: t.textSubtle, marginTop: 6, fontStyle: 'italic' }}>
                  Tap "✨ Recovery Plan" for training and nutrition adjustments matched to your recovery score.
                </Text>
              )}
            </View>

            <View style={{ height: 30 }} />
          </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const createStyles = (t) => StyleSheet.create({
  container: { flex: 1, backgroundColor: t.bg, padding: 16 },

  bioCard: { backgroundColor: t.card, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.border },
  bioTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bioEyebrow: { fontSize: 10, fontWeight: '800', color: t.textMuted, letterSpacing: 1 },
  bioBigAge: { fontSize: 34, fontWeight: '800', color: t.text },
  bioAgeUnit: { fontSize: 14, fontWeight: '700', color: t.textMuted },
  bioGapBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 16, marginTop: 4 },
  bioGapText: { fontSize: 11, fontWeight: '800' },
  chronoBox: { alignItems: 'center', backgroundColor: t.cardAlt, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: t.border },
  chronoLabel: { fontSize: 9, fontWeight: '800', color: t.textMuted },
  chronoVal: { fontSize: 20, fontWeight: '800', color: t.text, marginVertical: 2 },
  ageStepRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  ageStepBtn: { backgroundColor: t.cardSoft, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 6 },
  ageStepBtnText: { fontSize: 13, fontWeight: '800', color: t.text },
  bioMiniChips: { flexDirection: 'row', gap: 8, marginTop: 14 },
  bioMiniChip: { flex: 1, backgroundColor: t.cardAlt, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: t.border },
  bioMiniLabel: { fontSize: 10, fontWeight: '700', color: t.textMuted },
  bioMiniDelta: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  bioBtn: { marginTop: 12, backgroundColor: t.primaryBtn, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  bioBtnText: { color: t.primaryBtnText, fontSize: 12, fontWeight: '800' },

  bioModalSafe: { flex: 1, backgroundColor: t.bg },
  bioModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  bioModalTitle: { fontSize: 20, fontWeight: '800', color: t.text },
  bioModalSub: { fontSize: 12, color: t.textMuted, marginTop: 2 },
  bioModalClose: { backgroundColor: t.cardSoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  bioModalCloseText: { fontSize: 12, fontWeight: '800', color: t.text },
  bioFactorRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: t.border },
  bioFactorName: { fontSize: 13, fontWeight: '700', color: t.text },
  bioFactorDetail: { fontSize: 11, color: t.textMuted, marginTop: 2 },
  bioFactorBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  bioFactorDelta: { fontSize: 12, fontWeight: '800' },
  bioAiBtn: { backgroundColor: t.accent, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  bioAiBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  bioDisclaimer: { fontSize: 11, color: t.textSubtle, textAlign: 'center', marginTop: 6, lineHeight: 16 },
  scoreCard: { backgroundColor: t.card, borderRadius: 18, padding: 20, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: t.border },
  badge: { width: 74, height: 74, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  badgeScore: { fontSize: 26, fontWeight: '800', color: '#fff' },
  badgeGrade: { fontSize: 9, fontWeight: '800', color: '#fff', letterSpacing: 0.5, marginTop: 1 },
  title: { fontSize: 18, fontWeight: '800', color: t.text },
  sub: { fontSize: 12, color: t.textMuted, textAlign: 'center', marginTop: 4, lineHeight: 18 },

  stepsHeroCard: { backgroundColor: t.heroCard, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.heroBorder },
  stepsEyebrow: { fontSize: 10, fontWeight: '800', color: t.heroMuted, letterSpacing: 1 },
  stepsBigVal: { fontSize: 30, fontWeight: '800', color: t.heroText },
  stepsGoalUnit: { fontSize: 14, fontWeight: '700', color: t.heroMuted },
  syncPill: { backgroundColor: t.roseTint, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20 },
  syncPillText: { fontSize: 11, fontWeight: '800', color: t.roseText },
  darkTrackBg: { height: 9, backgroundColor: t.heroTrack, borderRadius: 5, overflow: 'hidden', marginTop: 12 },
  darkTrackFill: { height: '100%', backgroundColor: t.info, borderRadius: 5 },
  stepsMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  stepsMetaText: { fontSize: 11, color: t.heroSub, fontWeight: '600' },
  goalPresetRow: { flexDirection: 'row', gap: 4 },
  goalChip: { backgroundColor: t.heroChipBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  goalChipActive: { backgroundColor: t.info },
  goalChipText: { fontSize: 10, fontWeight: '700', color: t.heroMuted },
  goalChipTextActive: { color: '#ffffff' },
  activityPillStrip: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border },
  activityCell: { flex: 1, alignItems: 'center' },
  activityDivider: { width: 1, height: 22, backgroundColor: t.border },
  activityLabel: { fontSize: 9, fontWeight: '700', color: t.heroMuted, letterSpacing: 0.5 },
  activityVal: { fontSize: 13, fontWeight: '800', color: t.heroText, marginTop: 2 },
  stepNoticeText: { fontSize: 11, color: t.accent, marginTop: 8, fontWeight: '600', textAlign: 'center' },

  selectedStepSub: { fontSize: 12, color: t.textMuted, marginTop: 2 },
  goalsHitBadge: { backgroundColor: t.accentTint, color: t.accent, fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  stepChartArea: { height: 140, position: 'relative', justifyContent: 'flex-end', marginTop: 12 },
  stepGoalLine: { position: 'absolute', left: 0, right: 0, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: t.accentBright, zIndex: 1 },
  stepGoalTag: { alignSelf: 'flex-end', fontSize: 9, fontWeight: '800', color: t.accent, backgroundColor: t.accentTint, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, marginBottom: 2 },
  stepBarsRow: { flexDirection: 'row', alignItems: 'flex-end', height: 122, gap: 6, zIndex: 2 },
  stepBarCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  stepBarTopVal: { fontSize: 9, fontWeight: '700', color: t.textMuted, marginBottom: 4 },
  stepBarTrack: { width: '68%', maxWidth: 24, height: 84, backgroundColor: t.cardSoft, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  stepBarFill: { width: '100%', backgroundColor: t.textSubtle, borderRadius: 6 },
  stepBarDay: { fontSize: 10, fontWeight: '600', color: t.textSubtle, marginTop: 4 },

  card: { backgroundColor: t.card, borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: t.border },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kpiTitle: { fontSize: 14, fontWeight: '700', color: t.text },
  kpiValue: { fontSize: 12, fontWeight: '700', color: t.textMuted },
  progressBarBg: { height: 8, backgroundColor: t.cardSoft, borderRadius: 4, marginVertical: 8, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 4 },
  kpiDesc: { fontSize: 12, color: t.textMuted },
  macroSplitRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border },
  macroCol: { alignItems: 'center' },
  macroColVal: { fontSize: 16, fontWeight: '800', color: t.text },
  macroColLabel: { fontSize: 11, color: t.textMuted, marginTop: 2 },

  deficitHeroCard: { backgroundColor: t.heroCard, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.heroBorder },
  deficitEyebrow: { fontSize: 10, fontWeight: '800', color: t.heroMuted, letterSpacing: 1 },
  deficitBigVal: { fontSize: 32, fontWeight: '800', color: t.accent },
  deficitUnit: { fontSize: 13, fontWeight: '700', color: t.heroSub },
  windowSwitchRow: { flexDirection: 'row', gap: 4 },
  windowChip: { backgroundColor: t.heroChipBg, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  windowChipActive: { backgroundColor: t.accent },
  windowChipText: { fontSize: 10, fontWeight: '800', color: t.heroMuted },
  windowChipTextActive: { color: '#ffffff' },
  deficitKpiRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border },
  deficitKpiCell: { flex: 1, alignItems: 'center' },
  deficitKpiLabel: { fontSize: 9, fontWeight: '700', color: t.heroMuted, letterSpacing: 0.4 },
  deficitKpiVal: { fontSize: 12, fontWeight: '800', color: t.heroText, marginTop: 3 },
  deficitSubBanner: { backgroundColor: t.heroChipBg, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 10, marginTop: 12, alignItems: 'center' },
  deficitSubText: { fontSize: 11, color: t.heroSub, fontWeight: '600' },
  deficitCtaBtn: { marginTop: 12, backgroundColor: t.accent, borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  deficitCtaText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },

  deficitChartBox: { height: 140, position: 'relative', justifyContent: 'center', marginTop: 12 },
  deficitZeroLine: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: t.borderStrong, zIndex: 1 },
  deficitBarsRow: { flexDirection: 'row', alignItems: 'center', height: 124, gap: 3, zIndex: 2 },
  deficitBarCol: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  deficitBarArea: { width: '100%', flex: 1, position: 'relative', alignItems: 'center', justifyContent: 'center' },
  deficitBar: { position: 'absolute', width: '76%', maxWidth: 20, borderRadius: 4, opacity: 0.9 },
  deficitBarPos: { backgroundColor: t.accentBright },
  deficitBarNeg: { backgroundColor: t.danger },
  deficitEmptyDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: t.borderStrong },
  deficitLegendRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.border },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: t.textMuted, fontWeight: '600' },
  deficitStatRight: { fontSize: 13, fontWeight: '800', color: t.text },
  tdeeInput: { flex: 1, backgroundColor: t.inputBg, borderWidth: 1, borderColor: t.borderStrong, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, fontWeight: '700', color: t.inputText },

  wlCompareRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  wlCompareBox: { flex: 1, backgroundColor: t.accentTint, borderWidth: 1, borderColor: t.accentBorder, borderRadius: 12, padding: 12 },
  wlCompareEyebrow: { fontSize: 9, fontWeight: '800', color: t.textMuted, letterSpacing: 0.5 },
  wlCompareVal: { fontSize: 20, fontWeight: '800', marginTop: 3 },
  wlCompareSub: { fontSize: 10, fontWeight: '600', color: t.textSecondary, marginTop: 2 },

  dietCard: { backgroundColor: t.card, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.border },
  dietTitle: { fontSize: 15, fontWeight: '800', color: t.text, marginTop: 2 },
  dietModeRow: { flexDirection: 'row', gap: 4, backgroundColor: t.cardSoft, borderRadius: 10, padding: 3 },
  dietModeChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  dietModeChipActive: { backgroundColor: t.card },
  dietModeText: { fontSize: 11, fontWeight: '700', color: t.textMuted },
  dietModeTextActive: { color: t.accent, fontWeight: '800' },
  dietHeroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  dietMiniPillarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dietMiniPillarLabel: { width: 66, fontSize: 11, fontWeight: '700', color: t.textSecondary },
  dietMiniBarBg: { flex: 1, height: 7, backgroundColor: t.cardSoft, borderRadius: 4, overflow: 'hidden' },
  dietMiniBarFill: { height: '100%', borderRadius: 4 },
  dietMiniPillarPts: { width: 34, textAlign: 'right', fontSize: 11, fontWeight: '800', color: t.text },
  dietModalBtn: { marginTop: 14, backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  dietModalBtnText: { fontSize: 12, fontWeight: '800', color: t.text },
  dietWeekStrip: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  dietWeekCol: { alignItems: 'center', flex: 1 },
  dietWeekPill: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  dietWeekGrade: { fontSize: 12, fontWeight: '800', color: '#ffffff' },
  dietWeekScore: { fontSize: 10, fontWeight: '800', color: t.text, marginTop: 4 },
  dietWeekDay: { fontSize: 10, fontWeight: '600', color: t.textSubtle, marginTop: 1 },

  sleepHeroCard: { backgroundColor: t.heroCard, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.heroBorder },
  sleepSubtitle: { fontSize: 12, marginTop: 4, lineHeight: 17 },
  sleepDualRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  sleepDualBox: { flex: 1, borderRadius: 14, padding: 12, borderWidth: 1 },
  sleepBoxEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  sleepBigNum: { fontSize: 28, fontWeight: '800' },
  sleepUnit: { fontSize: 12, fontWeight: '700' },
  sleepBoxSub: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  sleepStepBtn: { backgroundColor: t.cardSoft, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  sleepStepText: { fontSize: 13, fontWeight: '800', color: t.text },
  sleepHoursBox: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: t.inputBg, borderRadius: 10, borderWidth: 1, borderColor: t.borderStrong, paddingVertical: 8, paddingHorizontal: 10, gap: 4 },
  sleepHoursInput: { fontSize: 18, fontWeight: '800', color: t.inputText, textAlign: 'center', minWidth: 48 },
  sleepStarChip: { backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }
});
