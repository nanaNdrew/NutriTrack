import { addLocalDaysStr, toLocalDateStr } from '../utils/dateUtils';

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function addDays(dateStr, delta) {
  return addLocalDaysStr(dateStr, delta);
}

function getWeekdayInfo(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  const dayIndex = d.getDay(); // 0 = Sun, 6 = Sat
  const short = d.toLocaleDateString('en-US', { weekday: 'short' });
  const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return {
    dayIndex,
    isWeekend: dayIndex === 0 || dayIndex === 6,
    short2: short.slice(0, 2),
    label
  };
}

/**
 * Estimates baseline BMR using Mifflin-St Jeor.
 */
export function estimateBmrKcal({ weightLbs = 175, heightInches = 70, age = 28, gender = 'male' }) {
  const wKg = (Number(weightLbs) || 175) * 0.453592;
  const hCm = (Number(heightInches) || 70) * 2.54;
  const yrs = Number(age) || 28;
  const base = (10 * wKg) + (6.25 * hCm) - (5 * yrs);
  return Math.round(base + (gender === 'female' ? -161 : 5));
}

function summarizeDay(dateStr, dayObj, baseline) {
  const meals = dayObj?.meals || {};
  let intake = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let foodCount = 0;

  for (const mealList of Object.values(meals)) {
    for (const item of mealList || []) {
      foodCount += 1;
      intake += Number(item?.calories) || 0;
      protein += Number(item?.protein) || 0;
      carbs += Number(item?.carbs) || 0;
      fat += Number(item?.fat) || 0;
    }
  }

  const manualExerciseKcal = (dayObj?.exercises || []).reduce(
    (sum, ex) => sum + (Number(ex?.calories) || 0),
    0
  );

  const ah = dayObj?.appleHealth || {};
  const ahBasal = Number(ah.basalCalories) || 0;
  const ahActive = Number(ah.activeCalories) || 0;

  let burn = 0;
  let burnSource = 'estimated';
  if (ahBasal > 0) {
    burn = Math.round(ahBasal + Math.max(ahActive, manualExerciseKcal));
    burnSource = 'apple_health';
  } else if (ahActive > 0) {
    burn = Math.round(baseline.bmr + Math.max(ahActive, manualExerciseKcal));
    burnSource = 'apple_health_active';
  } else if (baseline.customMaintenanceTdee > 0) {
    burn = Math.round(baseline.customMaintenanceTdee + manualExerciseKcal);
    burnSource = 'custom';
  } else {
    burn = Math.round(baseline.estimatedTdee + manualExerciseKcal);
    burnSource = 'estimated';
  }

  const roundedIntake = Math.round(intake);
  const hasFoodLog = foodCount > 0 && roundedIntake > 0;
  const deficit = hasFoodLog ? Math.round(burn - roundedIntake) : null;
  const budgetDiff = hasFoodLog ? Math.round(baseline.calorieBudget - roundedIntake) : null;
  const weekday = getWeekdayInfo(dateStr);

  return {
    date: dateStr,
    ...weekday,
    intake: roundedIntake,
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    foodCount,
    hasFoodLog,
    burn,
    burnSource,
    activeBurn: Math.max(ahActive, manualExerciseKcal),
    basalBurn: ahBasal || baseline.bmr,
    deficit,
    budgetDiff,
    onBudget: hasFoodLog ? roundedIntake <= baseline.calorieBudget + 50 : false,
    inDeficit: hasFoodLog ? deficit > 0 : false
  };
}

function classifyDeficit(deficit, targetDeficit) {
  if (deficit === null) {
    return { status: 'No Food Logged', tone: 'muted' };
  }
  if (deficit >= Math.max(900, targetDeficit + 350)) {
    return { status: 'Aggressive Deficit', tone: 'amber' };
  }
  if (deficit >= 250) {
    return { status: 'Active Fat-Loss Deficit', tone: 'green' };
  }
  if (deficit > 0) {
    return { status: 'Mild Deficit', tone: 'teal' };
  }
  if (deficit >= -150) {
    return { status: 'Near Maintenance', tone: 'slate' };
  }
  return { status: 'Calorie Surplus', tone: 'red' };
}

/**
 * Computes full calorie deficit analysis across a sliding window (7, 14, or 30 days)
 * combining food diary logs, manual/Apple Health energy burn, and scale weigh-ins.
 */
export function computeDeficitAnalysis({
  appState,
  todayStr,
  windowDays = 7
}) {
  const daysMap = appState?.days || {};
  const userProfile = appState?.userProfile || {};
  const bodyMetrics = userProfile.appleHealth?.bodyMetrics || {};

  const currentWeight = Number(userProfile.weight) || 175;
  const goalWeight = Number(userProfile.goalWeight) || 165;
  const calorieBudget = Number(userProfile.calorieBudget) || 2000;
  const age = Number(userProfile.age) || 28;
  const heightInches = Number(bodyMetrics.heightInches || userProfile.heightInches) || 70;
  const gender = userProfile.gender || 'male';

  const bmr = Number(userProfile.bmr) || estimateBmrKcal({
    weightLbs: currentWeight,
    heightInches,
    age,
    gender
  });
  const customMaintenanceTdee = Number(userProfile.maintenanceTdee || userProfile.tdee) || 0;
  const estimatedTdee = customMaintenanceTdee > 0 ? customMaintenanceTdee : Math.round(bmr * 1.35);

  const baseline = {
    bmr,
    customMaintenanceTdee,
    estimatedTdee,
    calorieBudget
  };

  // Build weekly energy lookup in case days[date] hasn't been hydrated yet
  const weeklyEnergyByDate = new Map();
  for (const item of userProfile.appleHealth?.weeklyEnergy || []) {
    if (item?.date) weeklyEnergyByDate.set(item.date, item);
  }

  const dailySeries = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    const dStr = addDays(todayStr, -i);
    let dayObj = daysMap[dStr] || null;
    if (!dayObj?.appleHealth && weeklyEnergyByDate.has(dStr)) {
      dayObj = {
        ...(dayObj || { water: 0, meals: {}, exercises: [] }),
        appleHealth: weeklyEnergyByDate.get(dStr)
      };
    }
    dailySeries.push(summarizeDay(dStr, dayObj, baseline));
  }

  const todayEntry = dailySeries[dailySeries.length - 1] || summarizeDay(todayStr, daysMap[todayStr], baseline);
  const loggedDays = dailySeries.filter(d => d.hasFoodLog);

  const avgIntake = loggedDays.length > 0
    ? Math.round(loggedDays.reduce((s, d) => s + d.intake, 0) / loggedDays.length)
    : 0;
  const avgBurn = loggedDays.length > 0
    ? Math.round(loggedDays.reduce((s, d) => s + d.burn, 0) / loggedDays.length)
    : todayEntry.burn;
  const avgProtein = loggedDays.length > 0
    ? Math.round(loggedDays.reduce((s, d) => s + d.protein, 0) / loggedDays.length)
    : 0;

  const cumulativeDeficit = loggedDays.reduce((s, d) => s + (d.deficit || 0), 0);
  const avgDailyDeficit = loggedDays.length > 0
    ? Math.round(cumulativeDeficit / loggedDays.length)
    : 0;

  const targetDeficit = Math.max(
    150,
    Math.round((todayEntry.burnSource === 'apple_health' ? todayEntry.burn : estimatedTdee) - calorieBudget)
  );

  const projectedFatLossLbs = round2(cumulativeDeficit / 3500);
  const projectedWeeklyLossLbs = round2((avgDailyDeficit * 7) / 3500);

  const deficitDaysCount = loggedDays.filter(d => d.inDeficit).length;
  const budgetDaysCount = loggedDays.filter(d => d.onBudget).length;
  const deficitConsistencyPct = loggedDays.length > 0
    ? Math.round((deficitDaysCount / loggedDays.length) * 100)
    : 0;
  const budgetAdherencePct = loggedDays.length > 0
    ? Math.round((budgetDaysCount / loggedDays.length) * 100)
    : 0;

  // Weekday vs Weekend comparison
  const weekdayLogs = loggedDays.filter(d => !d.isWeekend);
  const weekendLogs = loggedDays.filter(d => d.isWeekend);
  const weekdayAvgDeficit = weekdayLogs.length > 0
    ? Math.round(weekdayLogs.reduce((s, d) => s + d.deficit, 0) / weekdayLogs.length)
    : null;
  const weekendAvgDeficit = weekendLogs.length > 0
    ? Math.round(weekendLogs.reduce((s, d) => s + d.deficit, 0) / weekendLogs.length)
    : null;

  // Scale vs. Calorie Reality Check (adaptive TDEE & actual vs estimated weight loss)
  const sortedWeights = [...(userProfile.weightHistory || [])]
    .filter(w => w?.date && !isNaN(Number(w.weight)))
    .sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));

  let scaleWeeklyPace = null;
  let scaleImpliedDeficit = null;
  let adaptiveTdee = null;
  let actualWeightLossLbs = null;
  let actualStartWeight = null;
  let actualEndWeight = null;
  let actualStartDate = null;
  let actualEndDate = null;
  let actualSpanDays = 0;
  let spanEstimatedLossLbs = null;
  let weightLossVarianceLbs = null;

  if (sortedWeights.length >= 2) {
    const windowStart = addDays(todayStr, -windowDays);
    // Prefer the closest weigh-in on or just before windowStart as baseline, or earliest in window
    const beforeOrAtStart = sortedWeights.filter(w => w.date <= windowStart);
    const inWindow = sortedWeights.filter(w => w.date >= windowStart && w.date <= todayStr);
    let firstW = null;
    let lastW = sortedWeights[sortedWeights.length - 1];

    if (beforeOrAtStart.length > 0 && lastW.date > beforeOrAtStart[beforeOrAtStart.length - 1].date) {
      firstW = beforeOrAtStart[beforeOrAtStart.length - 1];
    } else if (inWindow.length >= 2) {
      firstW = inWindow[0];
      lastW = inWindow[inWindow.length - 1];
    } else {
      firstW = sortedWeights[0];
    }

    const spanDays = Math.max(
      1,
      Math.round((new Date(`${lastW.date}T12:00:00`) - new Date(`${firstW.date}T12:00:00`)) / (1000 * 60 * 60 * 24))
    );
    if (firstW.date !== lastW.date) {
      actualStartWeight = round1(Number(firstW.weight));
      actualEndWeight = round1(Number(lastW.weight));
      actualStartDate = firstW.date;
      actualEndDate = lastW.date;
      actualSpanDays = spanDays;
      actualWeightLossLbs = round2(Number(firstW.weight) - Number(lastW.weight));

      // Compute calorie-deficit estimated loss over the exact weigh-in span for apples-to-apples comparison
      let spanCumulativeDeficit = 0;
      let spanLoggedCount = 0;
      let dCursor = addDays(actualStartDate, 1);
      while (dCursor <= actualEndDate) {
        let dayObj = daysMap[dCursor] || null;
        if (!dayObj?.appleHealth && weeklyEnergyByDate.has(dCursor)) {
          dayObj = {
            ...(dayObj || { water: 0, meals: {}, exercises: [] }),
            appleHealth: weeklyEnergyByDate.get(dCursor)
          };
        }
        if (dayObj) {
          const s = summarizeDay(dCursor, dayObj, baseline);
          if (s.hasFoodLog && s.deficit !== null) {
            spanCumulativeDeficit += s.deficit;
            spanLoggedCount += 1;
          }
        }
        dCursor = addDays(dCursor, 1);
      }

      if (spanLoggedCount > 0) {
        spanEstimatedLossLbs = round2(spanCumulativeDeficit / 3500);
        weightLossVarianceLbs = round2(actualWeightLossLbs - spanEstimatedLossLbs);
      } else {
        weightLossVarianceLbs = round2(actualWeightLossLbs - projectedFatLossLbs);
      }
    }

    if (spanDays >= 2) {
      scaleWeeklyPace = round2(((Number(lastW.weight) - Number(firstW.weight)) / spanDays) * 7);
      // Losing weight => negative pace => positive deficit
      scaleImpliedDeficit = Math.round((-scaleWeeklyPace * 3500) / 7);
      if (loggedDays.length >= 5 && avgIntake > 0) {
        adaptiveTdee = Math.max(1200, Math.round(avgIntake + scaleImpliedDeficit));
      }
    }
  }

  const startBaselineWeight = Number(userProfile.startWeight) || Number(sortedWeights[0]?.weight) || currentWeight;
  const overallActualLossLbs = round2(startBaselineWeight - currentWeight);

  // Goal ETA from logged deficit pace
  const lbsToLose = round1(currentWeight - goalWeight);
  let etaLabel = 'Set Deficit';
  let etaWeeks = null;
  if (lbsToLose <= 0) {
    etaLabel = 'Goal Reached';
    etaWeeks = 0;
  } else if (avgDailyDeficit >= 75) {
    const totalNeededKcal = lbsToLose * 3500;
    const daysNeeded = Math.ceil(totalNeededKcal / avgDailyDeficit);
    etaWeeks = round1(daysNeeded / 7);
    if (daysNeeded > 730) {
      etaLabel = '2+ yrs';
    } else {
      const targetDate = new Date(`${todayStr}T12:00:00`);
      targetDate.setDate(targetDate.getDate() + daysNeeded);
      // Keep calculation anchored locally
      void toLocalDateStr(targetDate);
      etaLabel = targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  } else if (loggedDays.length > 0) {
    etaLabel = 'At Surplus / Flat';
  }

  // Protein retention adequacy during fat loss
  const proteinPerLb = currentWeight > 0 ? round2(avgProtein / currentWeight) : 0;
  const proteinTargetMin = Math.round(Math.min(currentWeight, goalWeight) * 0.8);

  // Max absolute deficit/surplus for bar chart scaling
  const absValues = dailySeries
    .filter(d => d.deficit !== null)
    .map(d => Math.abs(d.deficit));
  const chartMaxAbs = Math.max(targetDeficit, ...absValues, 400);

  return {
    windowDays,
    today: todayEntry,
    todayClassification: classifyDeficit(todayEntry.deficit, targetDeficit),
    dailySeries,
    loggedDaysCount: loggedDays.length,
    avgIntake,
    avgBurn,
    avgProtein,
    cumulativeDeficit,
    avgDailyDeficit,
    targetDeficit,
    projectedFatLossLbs,
    projectedWeeklyLossLbs,
    deficitDaysCount,
    budgetDaysCount,
    deficitConsistencyPct,
    budgetAdherencePct,
    weekdayAvgDeficit,
    weekendAvgDeficit,
    scaleWeeklyPace,
    scaleImpliedDeficit,
    adaptiveTdee,
    actualWeightLossLbs,
    actualStartWeight,
    actualEndWeight,
    actualStartDate,
    actualEndDate,
    actualSpanDays,
    spanEstimatedLossLbs,
    weightLossVarianceLbs,
    overallActualLossLbs,
    estimatedTdee,
    bmr,
    lbsToLose,
    etaLabel,
    etaWeeks,
    proteinPerLb,
    proteinTargetMin,
    chartMaxAbs
  };
}
