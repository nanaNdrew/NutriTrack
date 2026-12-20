import { addLocalDaysStr } from '../utils/dateUtils';

function round1(n) {
  return Math.round(n * 10) / 10;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function getSleepBadge(score) {
  if (score === null || score === undefined) {
    return { label: 'No Sleep Logged', color: '#64748b' };
  }
  if (score >= 88) return { label: 'Restorative Peak', color: '#059669' };
  if (score >= 76) return { label: 'Good Sleep', color: '#10b981' };
  if (score >= 62) return { label: 'Fair Sleep', color: '#d97706' };
  return { label: 'Sleep Debt', color: '#dc2626' };
}

function getRecoveryBadge(score) {
  if (score >= 85) {
    return {
      status: 'Peak Recovery',
      tone: 'green',
      advice: 'Nervous system & energy are primed. Great day for heavy resistance training or peak output.'
    };
  }
  if (score >= 70) {
    return {
      status: 'Ready to Train',
      tone: 'teal',
      advice: 'Solid readiness. Proceed with normal training volume and stay consistent on protein & water.'
    };
  }
  if (score >= 55) {
    return {
      status: 'Moderate',
      tone: 'amber',
      advice: 'Mild fatigue detected. Favor moderate cardio, technique work, or extra recovery hydration today.'
    };
  }
  return {
    status: 'Rest Advised',
    tone: 'red',
    advice: 'Recovery is strained. Prioritize walking, mobility, full protein intake, and an earlier bedtime.'
  };
}

function mergeNightEntry(dateStr, dayObj, healthEntry) {
  const manual = dayObj?.sleep;
  const hk = dayObj?.appleHealth?.sleep || healthEntry;

  if (hk && hk.hours > 0) {
    return {
      date: dateStr,
      hours: round1(Number(hk.hours)),
      deepMins: Number(hk.deepMins) || 0,
      remMins: Number(hk.remMins) || 0,
      coreMins: Number(hk.coreMins) || 0,
      awakeMins: Number(hk.awakeMins) || 0,
      efficiencyPct: Number(hk.efficiencyPct) || 90,
      stagesAvailable: Boolean(hk.stagesAvailable),
      quality: Number(manual?.quality) || null,
      source: 'apple_health'
    };
  }

  if (manual && Number(manual.hours) > 0) {
    return {
      date: dateStr,
      hours: round1(Number(manual.hours)),
      deepMins: 0,
      remMins: 0,
      coreMins: 0,
      awakeMins: 0,
      efficiencyPct: clamp(Math.round(74 + ((Number(manual.quality) || 4) * 5)), 70, 98),
      stagesAvailable: false,
      quality: Number(manual.quality) || 4,
      source: 'manual'
    };
  }

  return {
    date: dateStr,
    hours: 0,
    deepMins: 0,
    remMins: 0,
    coreMins: 0,
    awakeMins: 0,
    efficiencyPct: 0,
    stagesAvailable: false,
    quality: null,
    source: 'none'
  };
}

/**
 * Computes Sleep Score (0-100) and Recovery Readiness (0-100%) from Apple Health
 * sleep/heart metrics, manual sleep logs, daily nutrition, and activity strain.
 */
export function computeSleepRecovery({
  appState,
  todayStr,
  sleepGoalHours = 7.5,
  dietScore = null,
  avgDailyDeficit = 0
}) {
  const daysMap = appState?.days || {};
  const userProfile = appState?.userProfile || {};
  const bodyMetrics = userProfile.appleHealth?.bodyMetrics || {};
  const weeklyHealthSleep = userProfile.appleHealth?.weeklySleep || [];

  const healthSleepByDate = new Map();
  for (const item of weeklyHealthSleep) {
    if (item?.date) healthSleepByDate.set(item.date, item);
  }

  const weeklyHistory = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = addLocalDaysStr(todayStr, -i);
    const merged = mergeNightEntry(dStr, daysMap[dStr], healthSleepByDate.get(dStr));
    const dObj = new Date(`${dStr}T12:00:00`);
    weeklyHistory.push({
      ...merged,
      shortDay: dStr === todayStr ? 'Tod' : dObj.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)
    });
  }

  const lastNight = weeklyHistory[weeklyHistory.length - 1];
  const loggedNights = weeklyHistory.filter(n => n.hours > 0);
  const avgHours = loggedNights.length > 0
    ? round1(loggedNights.reduce((s, n) => s + n.hours, 0) / loggedNights.length)
    : 0;
  const targetHitCount = loggedNights.filter(n => n.hours >= sleepGoalHours - 0.5).length;
  const sleepDebtHours = lastNight.hours > 0
    ? round1(Math.max(0, sleepGoalHours - lastNight.hours))
    : null;

  // --- Sleep Score (0-100) ---
  let sleepScore = null;
  const sleepPillars = [];
  if (lastNight.hours > 0) {
    // 1. Duration (45 pts)
    let durationPts = 0;
    if (lastNight.hours >= 7 && lastNight.hours <= 9.2) {
      durationPts = 45;
    } else if (lastNight.hours > 9.2) {
      durationPts = Math.round(clamp(45 - (lastNight.hours - 9.2) * 8, 28, 45));
    } else {
      durationPts = Math.round(clamp((lastNight.hours / 7) * 45, 10, 44));
    }
    sleepPillars.push({
      key: 'duration',
      label: 'Duration',
      score: durationPts,
      maxScore: 45,
      detail: `${lastNight.hours}h vs ${sleepGoalHours}h goal`
    });

    // 2. Weekly Consistency (20 pts)
    let consistencyPts = 14;
    if (loggedNights.length >= 2) {
      const mean = avgHours;
      const variance = loggedNights.reduce((s, n) => s + Math.pow(n.hours - mean, 2), 0) / loggedNights.length;
      const stdev = Math.sqrt(variance);
      const goalFactor = targetHitCount / loggedNights.length;
      consistencyPts = Math.round(clamp((1 - Math.min(1, stdev / 2.2)) * 12 + goalFactor * 8, 4, 20));
    }
    sleepPillars.push({
      key: 'consistency',
      label: 'Consistency',
      score: consistencyPts,
      maxScore: 20,
      detail: `${targetHitCount}/${Math.max(1, loggedNights.length)} nights ≥ ${(sleepGoalHours - 0.5).toFixed(1)}h`
    });

    // 3. Restorative Quality & Stages (35 pts)
    let qualityPts = 0;
    let qualityDetail = '';
    if (lastNight.stagesAvailable) {
      const totalMins = Math.max(1, lastNight.hours * 60);
      const deepPct = Math.round((lastNight.deepMins / totalMins) * 100);
      const remPct = Math.round((lastNight.remMins / totalMins) * 100);
      const deepScore = Math.round(clamp((deepPct / 16) * 12, 3, 12));
      const remScore = Math.round(clamp((remPct / 20) * 12, 3, 12));
      const effScore = Math.round(clamp(((lastNight.efficiencyPct - 65) / 28) * 11, 2, 11));
      qualityPts = deepScore + remScore + effScore;
      qualityDetail = `Deep ${deepPct}% (${lastNight.deepMins}m) • REM ${remPct}% (${lastNight.remMins}m) • ${lastNight.efficiencyPct}% eff`;
    } else if (lastNight.quality) {
      qualityPts = Math.round(clamp((lastNight.quality / 5) * 35, 10, 35));
      qualityDetail = `Restfulness ${lastNight.quality}/5 • ~${lastNight.efficiencyPct}% est. efficiency`;
    } else {
      qualityPts = Math.round(clamp(((lastNight.efficiencyPct - 60) / 35) * 35, 10, 35));
      qualityDetail = `${lastNight.efficiencyPct}% sleep efficiency`;
    }
    sleepPillars.push({
      key: 'quality',
      label: 'Sleep Quality',
      score: qualityPts,
      maxScore: 35,
      detail: qualityDetail
    });

    sleepScore = clamp(durationPts + consistencyPts + qualityPts, 0, 100);
  }
  const sleepMeta = getSleepBadge(sleepScore);

  // --- Recovery Readiness (0-100%) ---
  const recoveryFactors = [];
  let weightedSum = 0;
  let totalWeight = 0;

  // Signal 1: Sleep Foundation (weight 45)
  const sleepSignal = sleepScore !== null ? sleepScore : (avgHours > 0 ? clamp(Math.round((avgHours / sleepGoalHours) * 85), 40, 95) : 70);
  weightedSum += sleepSignal * 45;
  totalWeight += 45;
  recoveryFactors.push({
    key: 'sleep',
    label: 'Sleep Foundation',
    score: sleepSignal,
    detail: lastNight.hours > 0 ? `${lastNight.hours}h slept (Score ${sleepScore}/100)` : 'Log sleep or sync Apple Watch to personalize'
  });

  // Signal 2: Autonomic Cardio (HRV + RHR, weight 30 if available)
  const restingHr = Number(bodyMetrics.restingHr) || null;
  const hrvMs = Number(bodyMetrics.hrvMs) || null;
  if (restingHr || hrvMs) {
    let cardioScore = 75;
    const parts = [];
    if (hrvMs) {
      parts.push(`HRV ${hrvMs} ms`);
      const hrvContrib = hrvMs >= 70 ? 96 : (hrvMs >= 50 ? 84 : (hrvMs >= 35 ? 68 : 48));
      cardioScore = restingHr ? hrvContrib : hrvContrib;
    }
    if (restingHr) {
      parts.push(`RHR ${restingHr} bpm`);
      const rhrContrib = restingHr <= 56 ? 95 : (restingHr <= 64 ? 85 : (restingHr <= 74 ? 70 : 52));
      cardioScore = hrvMs ? Math.round((cardioScore + rhrContrib) / 2) : rhrContrib;
    }
    weightedSum += cardioScore * 30;
    totalWeight += 30;
    recoveryFactors.push({
      key: 'cardio',
      label: 'Heart & HRV',
      score: cardioScore,
      detail: parts.join(' • ')
    });
  } else {
    recoveryFactors.push({
      key: 'cardio',
      label: 'Heart & HRV',
      score: null,
      detail: 'Connect Apple Watch / HealthKit for RHR & HRV recovery tracking'
    });
  }

  // Signal 3: Nutrition & Deficit Stress (weight 25)
  const effectiveDiet = dietScore !== null && dietScore !== undefined ? dietScore : 75;
  let nutritionRecovery = effectiveDiet;
  if (avgDailyDeficit > 950) {
    nutritionRecovery = Math.max(45, effectiveDiet - 14);
  } else if (avgDailyDeficit > 700) {
    nutritionRecovery = Math.max(55, effectiveDiet - 6);
  }
  weightedSum += nutritionRecovery * 25;
  totalWeight += 25;
  recoveryFactors.push({
    key: 'nutrition',
    label: 'Fuel & Deficit Strain',
    score: Math.round(nutritionRecovery),
    detail: avgDailyDeficit > 700
      ? `Diet ${effectiveDiet}/100 under aggressive ${avgDailyDeficit} kcal deficit`
      : `Diet Quality ${effectiveDiet}/100 supporting recovery`
  });

  // Signal 4: Yesterday / Today Activity Strain (informational or slight modulator)
  const todayDay = daysMap[todayStr];
  const activeCals = Number(todayDay?.appleHealth?.activeCalories) || 0;
  const stepsToday = Number(todayDay?.appleHealth?.steps) || 0;
  const strainScore = activeCals >= 700 ? 68 : (activeCals >= 350 || stepsToday >= 8000 ? 85 : 80);
  weightedSum += strainScore * 15;
  totalWeight += 15;
  recoveryFactors.push({
    key: 'strain',
    label: 'Activity Load',
    score: strainScore,
    detail: activeCals > 0 || stepsToday > 0
      ? `${stepsToday.toLocaleString()} steps • ${activeCals} active kcal`
      : 'Light movement load recorded today'
  });

  const recoveryScore = clamp(Math.round(weightedSum / Math.max(1, totalWeight)), 0, 100);
  const recoveryMeta = getRecoveryBadge(recoveryScore);

  return {
    lastNight,
    weeklyHistory,
    loggedNightsCount: loggedNights.length,
    avgHours,
    targetHitCount,
    sleepGoalHours,
    sleepDebtHours,
    sleepScore,
    sleepLabel: sleepMeta.label,
    sleepColor: sleepMeta.color,
    sleepPillars,
    recoveryScore,
    recoveryStatus: recoveryMeta.status,
    recoveryTone: recoveryMeta.tone,
    recoveryAdvice: recoveryMeta.advice,
    recoveryFactors,
    restingHr,
    hrvMs
  };
}
