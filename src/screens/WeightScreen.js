import React, { useState, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, TouchableOpacity, Modal, ActivityIndicator, SafeAreaView, KeyboardAvoidingView, Platform } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { connectAppleHealth, syncFromAppleHealth, syncWeightToAppleHealth, mergeAppleHealthData } from '../services/appleHealth';
import { computeDeficitAnalysis } from '../services/deficitAnalysis';
import { fetchAICoachReply } from '../services/aiCoach';
import { getLocalTodayStr, toLocalDateStr, addLocalDaysStr } from '../utils/dateUtils';
import { useAppTheme } from '../theme/useAppTheme';
import ZoomableWeightChart from '../components/ZoomableWeightChart';

function getTodayStr() {
  return getLocalTodayStr();
}

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const today = getTodayStr();
  if (dateStr === today) return 'Today';
  if (dateStr === addLocalDaysStr(today, -1)) return 'Yesterday';
  void toLocalDateStr;
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export default function WeightScreen({ appState, saveState }) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const userProfile = appState?.userProfile || {};
  const currentWeight = Number(userProfile.weight || 174.5);
  const startWeight = Number(userProfile.startWeight || 182.0);
  const goalWeight = Number(userProfile.goalWeight || 165.0);

  const [weightInput, setWeightInput] = useState(String(currentWeight));
  const [editingTargets, setEditingTargets] = useState(false);
  const [startInput, setStartInput] = useState(String(startWeight));
  const [goalInput, setGoalInput] = useState(String(goalWeight));
  const [statusBanner, setStatusBanner] = useState('');
  const [syncingHealth, setSyncingHealth] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [aiInsightText, setAiInsightText] = useState('');
  const [loadingAiInsight, setLoadingAiInsight] = useState(false);
  const headerHeight = useHeaderHeight();

  const isHealthConnected = Boolean(userProfile.appleHealth?.connected);
  const latestStateRef = useRef(appState);
  latestStateRef.current = appState;

  useEffect(() => {
    if (!isHealthConnected) return undefined;
    let active = true;
    const todayStr = getTodayStr();
    syncFromAppleHealth(todayStr).then((healthData) => {
      if (active && healthData) {
        saveState(mergeAppleHealthData(latestStateRef.current, todayStr, healthData));
      }
    });
    return () => { active = false; };
  }, [isHealthConnected]);

  useEffect(() => {
    setWeightInput(String(currentWeight));
  }, [currentWeight]);

  useEffect(() => {
    setStartInput(String(startWeight));
    setGoalInput(String(goalWeight));
  }, [startWeight, goalWeight]);

  const sortedDesc = useMemo(() => {
    const raw = userProfile.weightHistory || [];
    return [...raw].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [userProfile.weightHistory]);

  const sortedAsc = useMemo(() => [...sortedDesc].reverse(), [sortedDesc]);

  const deficitSummary = useMemo(() => computeDeficitAnalysis({
    appState,
    todayStr: getTodayStr(),
    windowDays: 30
  }), [appState]);

  const totalSpan = goalWeight - startWeight;
  const isGainGoal = totalSpan > 0;
  const totalChange = round1(currentWeight - startWeight);
  const remainingToGoal = round1(Math.abs(goalWeight - currentWeight));
  const goalReached = isGainGoal ? currentWeight >= goalWeight : currentWeight <= goalWeight;

  const progressPct = totalSpan !== 0
    ? Math.min(100, Math.max(0, Math.round(((currentWeight - startWeight) / totalSpan) * 100)))
    : 100;

  // Weekly pace, moving averages & trend metrics computed from logged history
  const { recentAvg, avg30, minWeight, maxWeight, weeklyPace, impliedDailyDelta, etaLabel } = useMemo(() => {
    if (sortedAsc.length === 0) {
      return {
        recentAvg: currentWeight,
        avg30: currentWeight,
        minWeight: currentWeight,
        maxWeight: currentWeight,
        weeklyPace: null,
        impliedDailyDelta: null,
        etaLabel: 'Log 2+ days'
      };
    }

    const recentSlice = sortedDesc.slice(0, 7);
    const slice30 = sortedDesc.slice(0, 30);
    const avg = round1(recentSlice.reduce((s, item) => s + Number(item.weight || 0), 0) / recentSlice.length);
    const m30 = round1(slice30.reduce((s, item) => s + Number(item.weight || 0), 0) / slice30.length);
    const allWeights = sortedAsc.map(w => Number(w.weight));
    const low = round1(Math.min(...allWeights));
    const high = round1(Math.max(...allWeights));

    if (sortedAsc.length < 2) {
      return {
        recentAvg: avg,
        avg30: m30,
        minWeight: low,
        maxWeight: high,
        weeklyPace: null,
        impliedDailyDelta: null,
        etaLabel: 'Log 2+ days'
      };
    }

    const first = sortedAsc[0];
    const last = sortedAsc[sortedAsc.length - 1];
    const msDiff = new Date(`${last.date}T12:00:00`) - new Date(`${first.date}T12:00:00`);
    const days = Math.max(1, msDiff / (1000 * 60 * 60 * 24));
    const pace = round1(((last.weight - first.weight) / days) * 7);
    const dailyKcalDelta = Math.round((pace * 3500) / 7);

    if (goalReached) {
      return {
        recentAvg: avg,
        avg30: m30,
        minWeight: low,
        maxWeight: high,
        weeklyPace: pace,
        impliedDailyDelta: dailyKcalDelta,
        etaLabel: 'Reached!'
      };
    }

    const movingTowardGoal = isGainGoal ? pace > 0.05 : pace < -0.05;
    if (!movingTowardGoal) {
      return {
        recentAvg: avg,
        avg30: m30,
        minWeight: low,
        maxWeight: high,
        weeklyPace: pace,
        impliedDailyDelta: dailyKcalDelta,
        etaLabel: 'Steady'
      };
    }

    const weeksLeft = Math.ceil(remainingToGoal / Math.abs(pace));
    if (weeksLeft > 104) {
      return {
        recentAvg: avg,
        avg30: m30,
        minWeight: low,
        maxWeight: high,
        weeklyPace: pace,
        impliedDailyDelta: dailyKcalDelta,
        etaLabel: '2+ yrs'
      };
    }
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + weeksLeft * 7);
    return {
      recentAvg: avg,
      avg30: m30,
      minWeight: low,
      maxWeight: high,
      weeklyPace: pace,
      impliedDailyDelta: dailyKcalDelta,
      etaLabel: targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    };
  }, [sortedAsc, sortedDesc, currentWeight, goalReached, isGainGoal, remainingToGoal]);

  const getLocalTrendSummary = () => {
    if (sortedDesc.length < 2) {
      return 'Log at least 2 weigh-ins (or sync Apple Health) to unlock weekly pace and calorie deficit insights.';
    }
    const avgDiff = round1(recentAvg - avg30);
    const directionNote = avgDiff < -0.2
      ? `Your 7-entry average (${recentAvg} lbs) is ${Math.abs(avgDiff)} lbs below your 30-entry average (${avg30} lbs), confirming a downward trend.`
      : avgDiff > 0.2
        ? `Your 7-entry average (${recentAvg} lbs) is ${avgDiff} lbs above your 30-entry average (${avg30} lbs), suggesting a slight uptick or water retention.`
        : `Your recent average (${recentAvg} lbs) is closely aligned with your longer-term average (${avg30} lbs).`;

    const paceNote = weeklyPace === null
      ? ''
      : goalReached
        ? `You have reached your ${goalWeight} lbs goal! Consider shifting to maintenance calories.`
        : `At ${weeklyPace > 0 ? `+${weeklyPace}` : weeklyPace} lb/wk (~${impliedDailyDelta > 0 ? `+${impliedDailyDelta}` : impliedDailyDelta} kcal/day net), ${remainingToGoal} lbs remain to ${goalWeight} lbs.`;

    return `${directionNote}\n\n${paceNote}`.trim();
  };

  const handleGenerateAiInsight = async () => {
    if (loadingAiInsight) return;
    setLoadingAiInsight(true);
    try {
      const todayHealth = appState?.days?.[getTodayStr()]?.appleHealth;
      const body = userProfile.appleHealth?.bodyMetrics || {};
      const recentPoints = sortedDesc.slice(0, 10).map(p => `${p.date}: ${p.weight} lbs`).join(', ');
      const context = `You are Dr. Nutri, a clinical nutritionist & weight-management specialist.
User Weight Profile:
- Current: ${currentWeight} lbs | Start: ${startWeight} lbs | Goal: ${goalWeight} lbs (${progressPct}% complete, ${remainingToGoal} lbs left)
- 7-entry Avg: ${recentAvg} lbs | 30-entry Avg: ${avg30} lbs | Weekly Pace: ${weeklyPace ?? 'N/A'} lb/wk
- Range: ${minWeight} - ${maxWeight} lbs | Daily Calorie Budget: ${userProfile.calorieBudget || 2000} kcal
- Apple Health Today: ${todayHealth ? `${todayHealth.steps || 0} steps, ${todayHealth.activeCalories || 0} active kcal` : 'Not synced'}
- Body Fat: ${body.bodyFatPct ? `${body.bodyFatPct}%` : 'N/A'} | BMI: ${body.bmi || 'N/A'}
- Recent Weigh-Ins: ${recentPoints}`;

      const reply = await fetchAICoachReply({
        aiConfig: userProfile.aiConfig,
        systemContext: context,
        messages: [],
        query: 'Give me 3 short, specific clinical bullets analyzing my weight trend, calorie/activity pace, and one concrete action for this week.'
      });
      setAiInsightText(reply || getLocalTrendSummary());
    } catch (err) {
      setAiInsightText(`${getLocalTrendSummary()}\n\n(AI Coach offline: ${err.message})`);
    } finally {
      setLoadingAiInsight(false);
    }
  };

  const showToast = (msg) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(''), 2800);
  };

  const stepWeightInput = (delta) => {
    const base = parseFloat(weightInput);
    const next = round1((Number.isFinite(base) ? base : currentWeight) + delta);
    if (next > 0) setWeightInput(next.toFixed(1));
  };

  const handleSaveWeight = () => {
    const val = round1(parseFloat(weightInput));
    if (!val || isNaN(val) || val <= 0) return;

    const todayStr = getTodayStr();
    const newEntry = {
      id: 'w_' + Date.now(),
      date: todayStr,
      weight: val
    };

    const existing = userProfile.weightHistory || [];
    const updatedHistory = [newEntry, ...existing.filter(h => h.date !== todayStr)]
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        weight: val,
        weightHistory: updatedHistory
      }
    });

    if (userProfile.appleHealth?.connected && userProfile.appleHealth?.autoSync !== false) {
      void syncWeightToAppleHealth(val, todayStr);
    }
    showToast(`✓ Logged ${val} lbs for Today`);
  };

  const handleDeleteEntry = (entryId) => {
    const updatedHistory = (userProfile.weightHistory || [])
      .filter(h => h.id !== entryId)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const latestWeight = updatedHistory[0]?.weight ?? currentWeight;

    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        weight: latestWeight,
        weightHistory: updatedHistory
      }
    });
  };

  const handleSaveTargets = () => {
    const nextStart = round1(parseFloat(startInput));
    const nextGoal = round1(parseFloat(goalInput));
    if (!nextStart || !nextGoal || isNaN(nextStart) || isNaN(nextGoal)) return;

    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        startWeight: nextStart,
        goalWeight: nextGoal
      }
    });
    setEditingTargets(false);
    showToast('✓ Weight targets updated');
  };

  const handlePullHealthWeight = async () => {
    if (syncingHealth) return;
    setSyncingHealth(true);
    try {
      if (!isHealthConnected) {
        const res = await connectAppleHealth();
        if (!res.connected) {
          showToast(res.error || 'Apple Health requires an iOS Development Build');
          return;
        }
      }

      const todayStr = getTodayStr();
      const healthData = await syncFromAppleHealth(todayStr);
      if (healthData) {
        const merged = mergeAppleHealthData(appState, todayStr, healthData);
        saveState(merged);
        const importedCount = healthData.weightSamples?.length || 0;
        if (healthData.weightLbs) {
          setWeightInput(String(healthData.weightLbs));
          showToast(
            importedCount > 1
              ? `🍎 Imported ${importedCount} weigh-ins (latest: ${healthData.weightLbs} lbs)`
              : `🍎 Synced ${healthData.weightLbs} lbs from Apple Health`
          );
        } else {
          showToast(`🍎 Synced Apple Health (${healthData.steps || 0} steps, ${healthData.activeCalories || 0} kcal)`);
        }
      } else {
        showToast('Apple Health unavailable on this device');
      }
    } finally {
      setSyncingHealth(false);
    }
  };

  const isTrendGood = isGainGoal ? totalChange >= 0 : totalChange <= 0;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {!!statusBanner && (
        <View style={styles.toastBanner}>
          <Text style={styles.toastText}>{statusBanner}</Text>
        </View>
      )}

      {/* Hero Journey Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroEyebrow}>CURRENT WEIGHT</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
              <Text style={styles.heroWeight}>{currentWeight}</Text>
              <Text style={styles.heroUnit}>lbs</Text>
            </View>
            <View style={[styles.deltaPill, { backgroundColor: isTrendGood ? t.accentTint : t.warnTint }]}>
              <Text style={[styles.deltaPillText, { color: isTrendGood ? t.accent : t.warn }]}>
                {totalChange <= 0 ? `▼ ${Math.abs(totalChange)}` : `▲ +${totalChange}`} lbs since start
              </Text>
            </View>
          </View>

          <View style={styles.goalRingBox}>
            <Text style={styles.goalRingPct}>{progressPct}%</Text>
            <Text style={styles.goalRingLabel}>
              {goalReached ? 'Goal Hit!' : `${remainingToGoal} lbs left`}
            </Text>
          </View>
        </View>

        {/* Visual Milestone Track */}
        <View style={styles.trackSection}>
          <View style={styles.trackBarBg}>
            <View style={[styles.trackBarFill, { width: `${progressPct}%` }]} />
          </View>
          <View style={styles.trackLabels}>
            <Text style={styles.trackLabelText}>Start: {startWeight} lbs</Text>
            <TouchableOpacity onPress={() => setEditingTargets(!editingTargets)}>
              <Text style={styles.editTargetLink}>{editingTargets ? 'Cancel' : 'Edit Targets ✎'}</Text>
            </TouchableOpacity>
            <Text style={styles.trackLabelText}>Goal: {goalWeight} lbs</Text>
          </View>
        </View>

        {editingTargets && (
          <View style={styles.targetEditBox}>
            <View style={{ flex: 1 }}>
              <Text style={styles.targetEditLabel}>Start (lbs)</Text>
              <TextInput
                style={styles.targetEditInput}
                keyboardType="decimal-pad"
                value={startInput}
                onChangeText={setStartInput}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.targetEditLabel}>Goal (lbs)</Text>
              <TextInput
                style={styles.targetEditInput}
                keyboardType="decimal-pad"
                value={goalInput}
                onChangeText={setGoalInput}
              />
            </View>
            <TouchableOpacity style={styles.targetSaveBtn} onPress={handleSaveTargets}>
              <Text style={styles.targetSaveText}>Save</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 3-Column Metrics Strip */}
        <View style={styles.heroStatsRow}>
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>RECENT AVG</Text>
            <Text style={styles.heroStatVal}>{recentAvg} lbs</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>WEEKLY PACE</Text>
            <Text style={styles.heroStatVal}>
              {weeklyPace === null ? '—' : `${weeklyPace > 0 ? '+' : ''}${weeklyPace} lb/wk`}
            </Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>EST. GOAL</Text>
            <Text style={[styles.heroStatVal, { color: t.accent }]}>{etaLabel}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.insightsHeroBtn}
          onPress={() => setInsightsOpen(true)}
          activeOpacity={0.85}
        >
          <Text style={styles.insightsHeroBtnText}>✨ Offer Insights & Trend Analysis</Text>
          <Text style={styles.insightsHeroArrow}>→</Text>
        </TouchableOpacity>
      </View>

      {/* Zoomable Interactive Trend Chart */}
      <ZoomableWeightChart sortedAsc={sortedAsc} goalWeight={goalWeight} />

      {/* Estimated vs. Actual Weight Loss (Weigh-Ins vs Calorie Deficit) */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>⚖️ Estimated vs. Actual Weight Loss</Text>
          {deficitSummary.actualStartDate && (
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748b' }}>
              {deficitSummary.actualSpanDays}d weigh-in span
            </Text>
          )}
        </View>

        <View style={styles.wlCompareRow}>
          <View style={styles.wlBoxEst}>
            <Text style={styles.wlBoxLabel}>ESTIMATED LOSS</Text>
            <Text style={[styles.wlBoxVal, { color: t.accent }]}>
              {deficitSummary.spanEstimatedLossLbs !== null
                ? `${deficitSummary.spanEstimatedLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitSummary.spanEstimatedLossLbs)} lbs`
                : `${deficitSummary.projectedFatLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitSummary.projectedFatLossLbs)} lbs`}
            </Text>
            <Text style={styles.wlBoxSub}>
              {deficitSummary.spanEstimatedLossLbs !== null
                ? `Calorie deficit (${deficitSummary.actualStartDate}→${deficitSummary.actualEndDate})`
                : `From 30D food logs`}
            </Text>
          </View>

          <View style={styles.wlBoxAct}>
            <Text style={styles.wlBoxLabel}>ACTUAL (WEIGH-INS)</Text>
            <Text style={[styles.wlBoxVal, { color: t.info }]}>
              {deficitSummary.actualWeightLossLbs === null
                ? `${deficitSummary.overallActualLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitSummary.overallActualLossLbs)} lbs`
                : `${deficitSummary.actualWeightLossLbs >= 0 ? '-' : '+'}${Math.abs(deficitSummary.actualWeightLossLbs)} lbs`}
            </Text>
            <Text style={styles.wlBoxSub}>
              {deficitSummary.actualStartWeight !== null
                ? `${deficitSummary.actualStartWeight} → ${deficitSummary.actualEndWeight} lbs`
                : `${startWeight} → ${currentWeight} lbs`}
            </Text>
          </View>
        </View>

        {deficitSummary.weightLossVarianceLbs !== null && (
          <Text style={styles.wlVarianceNote}>
            {Math.abs(deficitSummary.weightLossVarianceLbs) <= 0.4
              ? `Spot-on alignment: scale matches your logged calorie deficit within ${Math.abs(deficitSummary.weightLossVarianceLbs)} lbs.`
              : (deficitSummary.weightLossVarianceLbs > 0
                ? `Scale shows ${deficitSummary.weightLossVarianceLbs} lbs MORE loss than food logs alone predict.`
                : `Scale trails calorie-deficit prediction by ${Math.abs(deficitSummary.weightLossVarianceLbs)} lbs (water retention or higher intake).`)}
          </Text>
        )}
      </View>

      {/* Quick Stepper Weigh-In Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Quick Weigh-In</Text>
          <TouchableOpacity style={styles.healthSyncPill} onPress={handlePullHealthWeight} disabled={syncingHealth}>
            <Text style={styles.healthSyncText}>
              {syncingHealth
                ? 'Syncing...'
                : (isHealthConnected ? '🍎 Sync All Health' : '🍎 Connect Apple Health')}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.stepperRow}>
          <TouchableOpacity style={styles.stepBtn} onPress={() => stepWeightInput(-0.5)}>
            <Text style={styles.stepBtnText}>-0.5</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.stepBtnMinor} onPress={() => stepWeightInput(-0.1)}>
            <Text style={styles.stepBtnMinorText}>-0.1</Text>
          </TouchableOpacity>

          <View style={styles.weightInputWrap}>
            <TextInput
              style={styles.weightBigInput}
              keyboardType="decimal-pad"
              value={weightInput}
              onChangeText={setWeightInput}
              selectTextOnFocus
            />
            <Text style={styles.weightBigUnit}>lbs</Text>
          </View>

          <TouchableOpacity style={styles.stepBtnMinor} onPress={() => stepWeightInput(0.1)}>
            <Text style={styles.stepBtnMinorText}>+0.1</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.stepBtn} onPress={() => stepWeightInput(0.5)}>
            <Text style={styles.stepBtnText}>+0.5</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveWeight}>
          <Text style={styles.primaryBtnText}>Save Today's Weigh-In</Text>
        </TouchableOpacity>
      </View>

      {/* Apple Health Body & Activity Snapshot */}
      {(() => {
        const todayHealth = appState?.days?.[getTodayStr()]?.appleHealth;
        const body = userProfile.appleHealth?.bodyMetrics || {};
        const computedBmi = body.bmi || (body.heightInches ? round1((currentWeight / (body.heightInches * body.heightInches)) * 703) : null);
        const heightText = body.heightInches ? `${Math.floor(body.heightInches / 12)}'${Math.round(body.heightInches % 12)}"` : '—';
        if (!isHealthConnected && !todayHealth && !body.bodyFatPct && !computedBmi) return null;

        return (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>Apple Health Snapshot</Text>
              <Text style={styles.historyCount}>
                {userProfile.appleHealth?.importedWeightCount ? `${userProfile.appleHealth.importedWeightCount} weights imported` : 'Synced'}
              </Text>
            </View>
            <View style={styles.bodyMetricsGrid}>
              <View style={styles.bodyMetricBox}>
                <Text style={styles.bodyMetricLabel}>BMI</Text>
                <Text style={styles.bodyMetricVal}>{computedBmi || '—'}</Text>
              </View>
              <View style={styles.bodyMetricBox}>
                <Text style={styles.bodyMetricLabel}>BODY FAT</Text>
                <Text style={styles.bodyMetricVal}>{body.bodyFatPct ? `${body.bodyFatPct}%` : '—'}</Text>
              </View>
              <View style={styles.bodyMetricBox}>
                <Text style={styles.bodyMetricLabel}>HEIGHT</Text>
                <Text style={styles.bodyMetricVal}>{heightText}</Text>
              </View>
            </View>
            {todayHealth && (
              <View style={styles.healthActivityStrip}>
                <Text style={styles.healthActivityText}>
                  👟 {(todayHealth.steps || 0).toLocaleString()} steps
                </Text>
                <Text style={styles.healthActivityText}>
                  🔥 {todayHealth.activeCalories || 0} kcal active
                </Text>
                <Text style={styles.healthActivityText}>
                  📍 {todayHealth.distanceMiles || 0} mi
                </Text>
              </View>
            )}
          </View>
        );
      })()}

      {/* Collapsible Weigh-In History Dropdown */}
      <View style={styles.card}>
        <TouchableOpacity
          style={[styles.dropdownHeader, historyOpen && { marginBottom: 10 }]}
          onPress={() => setHistoryOpen(!historyOpen)}
          activeOpacity={0.75}
        >
          <View>
            <Text style={styles.cardTitle}>Weigh-In History</Text>
            <Text style={styles.dropdownSub}>
              {sortedDesc.length} entries{sortedDesc[0] ? ` • Latest: ${sortedDesc[0].weight} lbs (${formatShortDate(sortedDesc[0].date)})` : ''}
            </Text>
          </View>
          <View style={styles.dropdownPill}>
            <Text style={styles.dropdownPillText}>{historyOpen ? 'Hide ▲' : 'Show ▼'}</Text>
          </View>
        </TouchableOpacity>

        {historyOpen && (
          sortedDesc.length === 0 ? (
            <Text style={styles.emptyText}>No weigh-ins recorded yet.</Text>
          ) : (
            <>
              {(showAllHistory ? sortedDesc : sortedDesc.slice(0, 10)).map((item, idx, arr) => {
                const olderItem = sortedDesc[idx + 1];
                const diff = olderItem ? round1(Number(item.weight) - Number(olderItem.weight)) : null;
                const diffGood = diff !== null && (isGainGoal ? diff >= 0 : diff <= 0);

                return (
                  <View key={item.id || item.date} style={[styles.historyRow, idx === arr.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={styles.historyLeft}>
                      <View style={[styles.timelineDot, idx === 0 && styles.timelineDotLatest]} />
                      <View>
                        <Text style={styles.historyDate}>{formatShortDate(item.date)}</Text>
                        <Text style={styles.historyFullDate}>
                          {item.date}{item.source === 'apple_health' ? ' • 🍎 Apple Health' : ''}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.historyRight}>
                      {diff !== null ? (
                        <View style={[styles.rowDeltaBadge, { backgroundColor: diff === 0 ? '#f1f5f9' : (diffGood ? '#ecfdf5' : '#fef2f2') }]}>
                          <Text style={[styles.rowDeltaText, { color: diff === 0 ? '#64748b' : (diffGood ? '#059669' : '#dc2626') }]}>
                            {diff > 0 ? `+${diff}` : diff} lb
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.rowDeltaBadge, { backgroundColor: '#f1f5f9' }]}>
                          <Text style={[styles.rowDeltaText, { color: '#64748b' }]}>Start</Text>
                        </View>
                      )}
                      <Text style={styles.historyWeight}>{item.weight} lbs</Text>
                      {sortedDesc.length > 1 && (
                        <TouchableOpacity
                          onPress={() => handleDeleteEntry(item.id)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={styles.deleteText}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
              {sortedDesc.length > 10 && (
                <TouchableOpacity
                  style={styles.showMoreBtn}
                  onPress={() => setShowAllHistory(!showAllHistory)}
                >
                  <Text style={styles.showMoreText}>
                    {showAllHistory ? 'Show Fewer ▲' : `Show All ${sortedDesc.length} Entries ▼`}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )
        )}
      </View>

      {/* Insights & Trend Analysis Modal */}
      <Modal visible={insightsOpen} animationType="slide" onRequestClose={() => setInsightsOpen(false)}>
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView style={{ flex: 1, padding: 16 }}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Weight Insights & Trend</Text>
                <Text style={styles.modalSub}>Clinical trend analysis from your logged weigh-ins</Text>
              </View>
              <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setInsightsOpen(false)}>
                <Text style={styles.modalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.insightGrid}>
              <View style={styles.insightStatCard}>
                <Text style={styles.insightStatLabel}>7-ENTRY AVG</Text>
                <Text style={styles.insightStatVal}>{recentAvg} lbs</Text>
              </View>
              <View style={styles.insightStatCard}>
                <Text style={styles.insightStatLabel}>30-ENTRY AVG</Text>
                <Text style={styles.insightStatVal}>{avg30} lbs</Text>
              </View>
              <View style={styles.insightStatCard}>
                <Text style={styles.insightStatLabel}>LOWEST / HIGHEST</Text>
                <Text style={styles.insightStatVal}>{minWeight} – {maxWeight}</Text>
              </View>
              <View style={styles.insightStatCard}>
                <Text style={styles.insightStatLabel}>IMPLIED ENERGY</Text>
                <Text style={[styles.insightStatVal, { color: impliedDailyDelta !== null && impliedDailyDelta <= 0 ? '#059669' : '#d97706' }]}>
                  {impliedDailyDelta === null ? '—' : `${impliedDailyDelta > 0 ? '+' : ''}${impliedDailyDelta} kcal/d`}
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Trend Breakdown</Text>
              <Text style={styles.insightBody}>{getLocalTrendSummary()}</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>Dr. Nutri AI Trend Coach</Text>
                <TouchableOpacity
                  style={styles.aiGenerateBtn}
                  onPress={handleGenerateAiInsight}
                  disabled={loadingAiInsight}
                >
                  <Text style={styles.aiGenerateText}>
                    {loadingAiInsight ? 'Analyzing...' : (aiInsightText ? '↻ Refresh' : '✨ Analyze')}
                  </Text>
                </TouchableOpacity>
              </View>

              {loadingAiInsight ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }}>
                  <ActivityIndicator size="small" color="#059669" />
                  <Text style={{ fontSize: 13, color: '#64748b' }}>Analyzing your weight trend & Apple Health...</Text>
                </View>
              ) : aiInsightText ? (
                <Text style={styles.insightBody}>{aiInsightText}</Text>
              ) : (
                <Text style={styles.emptyText}>
                  Tap "✨ Analyze" for personalized guidance based on your pace, calorie budget, and Apple Health activity.
                </Text>
              )}
            </View>

            <View style={{ height: 30 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <View style={{ height: 40 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (t) => StyleSheet.create({
  container: { flex: 1, backgroundColor: t.bg, padding: 16 },
  toastBanner: {
    backgroundColor: t.accent,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 12
  },
  toastText: { color: '#fff', fontWeight: '700', fontSize: 13, textAlign: 'center' },

  heroCard: {
    backgroundColor: t.heroCard,
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: t.heroBorder
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroEyebrow: { fontSize: 11, fontWeight: '800', color: t.heroMuted, letterSpacing: 1 },
  heroWeight: { fontSize: 36, fontWeight: '800', color: t.heroText },
  heroUnit: { fontSize: 16, fontWeight: '700', color: t.heroMuted },
  deltaPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, marginTop: 6 },
  deltaPillText: { fontSize: 12, fontWeight: '700' },

  goalRingBox: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: t.accentTint,
    borderWidth: 3,
    borderColor: t.accentBright,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6
  },
  goalRingPct: { fontSize: 22, fontWeight: '800', color: t.heroText },
  goalRingLabel: { fontSize: 10, fontWeight: '700', color: t.accent, textAlign: 'center', marginTop: 2 },

  trackSection: { marginTop: 16 },
  trackBarBg: { height: 8, backgroundColor: t.heroTrack, borderRadius: 4, overflow: 'hidden' },
  trackBarFill: { height: '100%', backgroundColor: t.accentBright, borderRadius: 4 },
  trackLabels: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  trackLabelText: { fontSize: 11, color: t.heroSub, fontWeight: '600' },
  editTargetLink: { fontSize: 11, color: t.info, fontWeight: '700' },

  targetEditBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
    backgroundColor: t.heroChipBg,
    borderRadius: 12,
    padding: 10,
    marginTop: 10
  },
  targetEditLabel: { fontSize: 10, color: t.heroSub, fontWeight: '700', marginBottom: 4 },
  targetEditInput: { backgroundColor: t.inputBg, color: t.inputText, borderRadius: 8, padding: 8, fontSize: 14, fontWeight: '700', borderWidth: 1, borderColor: t.border },
  targetSaveBtn: { backgroundColor: t.accent, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  targetSaveText: { color: '#fff', fontWeight: '800', fontSize: 12 },

  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: t.border
  },
  heroStatItem: { flex: 1, alignItems: 'center' },
  heroStatDivider: { width: 1, height: 26, backgroundColor: t.border },
  heroStatLabel: { fontSize: 10, color: t.heroMuted, fontWeight: '700', letterSpacing: 0.5 },
  heroStatVal: { fontSize: 14, color: t.heroText, fontWeight: '800', marginTop: 3 },

  card: {
    backgroundColor: t.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: t.border
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: t.text },

  healthSyncPill: { backgroundColor: t.roseTint, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: t.accentBorder },
  healthSyncText: { fontSize: 11, fontWeight: '700', color: t.roseText },

  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  stepBtn: { backgroundColor: t.cardSoft, paddingVertical: 11, paddingHorizontal: 10, borderRadius: 10 },
  stepBtnText: { fontSize: 12, fontWeight: '800', color: t.text },
  stepBtnMinor: { backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
  stepBtnMinorText: { fontSize: 11, fontWeight: '700', color: t.textSecondary },
  weightInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.inputBg,
    borderWidth: 1,
    borderColor: t.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  weightBigInput: { fontSize: 22, fontWeight: '800', color: t.inputText, textAlign: 'center', minWidth: 64 },
  weightBigUnit: { fontSize: 13, fontWeight: '700', color: t.textMuted, marginLeft: 2 },

  primaryBtn: { backgroundColor: t.accent, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  primaryBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },

  bodyMetricsGrid: { flexDirection: 'row', gap: 8 },
  bodyMetricBox: { flex: 1, backgroundColor: t.cardAlt, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: t.border },
  bodyMetricLabel: { fontSize: 10, fontWeight: '700', color: t.textMuted },
  bodyMetricVal: { fontSize: 16, fontWeight: '800', color: t.text, marginTop: 3 },
  healthActivityStrip: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: t.roseTint, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, marginTop: 10 },
  healthActivityText: { fontSize: 11, fontWeight: '700', color: t.roseText },

  historyCount: { fontSize: 11, fontWeight: '700', color: t.textSubtle },
  emptyText: { fontSize: 12, color: t.textSubtle, fontStyle: 'italic', paddingVertical: 8 },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: t.border
  },
  historyLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timelineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: t.borderStrong },
  timelineDotLatest: { backgroundColor: t.accent },
  historyDate: { fontSize: 13, fontWeight: '700', color: t.textSecondary },
  historyFullDate: { fontSize: 11, color: t.textSubtle, marginTop: 1 },
  historyRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDeltaBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  rowDeltaText: { fontSize: 11, fontWeight: '700' },
  historyWeight: { fontSize: 15, fontWeight: '800', color: t.text, minWidth: 62, textAlign: 'right' },
  deleteText: { fontSize: 14, color: t.textSubtle, fontWeight: '700', paddingLeft: 4 },

  insightsHeroBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: t.accentTint,
    borderWidth: 1,
    borderColor: t.accentBorder,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 14
  },
  insightsHeroBtnText: { color: t.accent, fontSize: 13, fontWeight: '800' },
  insightsHeroArrow: { color: t.accentBright, fontSize: 15, fontWeight: '800' },

  dropdownHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dropdownSub: { fontSize: 11, color: t.textMuted, marginTop: 2, fontWeight: '600' },
  dropdownPill: { backgroundColor: t.cardSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  dropdownPillText: { fontSize: 11, fontWeight: '800', color: t.text },
  showMoreBtn: { alignItems: 'center', paddingVertical: 10, marginTop: 4, backgroundColor: t.cardAlt, borderRadius: 10 },
  showMoreText: { fontSize: 12, fontWeight: '700', color: t.info },

  modalSafe: { flex: 1, backgroundColor: t.bg },
  modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: t.text },
  modalSub: { fontSize: 12, color: t.textMuted, marginTop: 2 },
  modalCloseBtn: { backgroundColor: t.cardSoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  modalCloseText: { fontSize: 12, fontWeight: '800', color: t.text },
  insightGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  insightStatCard: {
    width: '48%',
    backgroundColor: t.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: t.border
  },
  insightStatLabel: { fontSize: 10, fontWeight: '700', color: t.textMuted, letterSpacing: 0.5 },
  insightStatVal: { fontSize: 16, fontWeight: '800', color: t.text, marginTop: 4 },
  insightBody: { fontSize: 13, color: t.textSecondary, lineHeight: 20, marginTop: 6 },
  aiGenerateBtn: { backgroundColor: t.accent, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  aiGenerateText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  wlCompareRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  wlBoxEst: {
    flex: 1,
    backgroundColor: t.accentTint,
    borderWidth: 1,
    borderColor: t.accentBorder,
    borderRadius: 12,
    padding: 12
  },
  wlBoxAct: {
    flex: 1,
    backgroundColor: t.infoTint,
    borderWidth: 1,
    borderColor: t.infoBorder,
    borderRadius: 12,
    padding: 12
  },
  wlBoxLabel: { fontSize: 9, fontWeight: '800', color: t.textMuted, letterSpacing: 0.5 },
  wlBoxVal: { fontSize: 20, fontWeight: '800', marginTop: 3 },
  wlBoxSub: { fontSize: 10, fontWeight: '600', color: t.textSecondary, marginTop: 2 },
  wlVarianceNote: { fontSize: 11, color: t.textSecondary, marginTop: 8, lineHeight: 16 }
});
