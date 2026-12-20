import { addLocalDaysStr } from '../utils/dateUtils';

function addDays(dateStr, delta) {
  return addLocalDaysStr(dateStr, delta);
}

function getGradeMeta(score) {
  if (score === null || score === undefined) {
    return { grade: '—', shortGrade: '—', badgeColor: '#64748b', summary: 'Log meals to score' };
  }
  if (score >= 93) return { grade: 'GRADE A+', shortGrade: 'A+', badgeColor: '#059669', summary: 'Elite nutrient & macro precision' };
  if (score >= 85) return { grade: 'GRADE A', shortGrade: 'A', badgeColor: '#10b981', summary: 'Strong protein, fiber & calorie alignment' };
  if (score >= 78) return { grade: 'GRADE B+', shortGrade: 'B+', badgeColor: '#0284c7', summary: 'Solid balance with minor room to optimize' };
  if (score >= 70) return { grade: 'GRADE B', shortGrade: 'B', badgeColor: '#3b82f6', summary: 'Good foundation; boost protein or fiber' };
  if (score >= 60) return { grade: 'GRADE C', shortGrade: 'C', badgeColor: '#d97706', summary: 'Moderate balance; tighten sodium or macros' };
  return { grade: 'GRADE D', shortGrade: 'D', badgeColor: '#dc2626', summary: 'Off target; focus on whole-food staples' };
}

function sumDayTotals(dayObj) {
  let calories = 0;
  let carbs = 0;
  let protein = 0;
  let fat = 0;
  let fiber = 0;
  let sodium = 0;
  let foodCount = 0;

  for (const mealList of Object.values(dayObj?.meals || {})) {
    for (const item of mealList || []) {
      foodCount += 1;
      calories += Number(item?.calories) || 0;
      carbs += Number(item?.carbs) || 0;
      protein += Number(item?.protein) || 0;
      fat += Number(item?.fat) || 0;
      fiber += Number(item?.fiber) || 0;
      sodium += Number(item?.sodium) || 0;
    }
  }

  return {
    calories: Math.round(calories),
    carbs: Math.round(carbs),
    protein: Math.round(protein),
    fat: Math.round(fat),
    fiber: Math.round(fiber),
    sodium: Math.round(sodium),
    water: Number(dayObj?.water) || 0,
    foodCount,
    hasData: foodCount > 0 && calories > 0
  };
}

function scoreTotals(totals, targets, includeHydration = true) {
  if (!totals.hasData) {
    return {
      hasData: false,
      score: null,
      ...getGradeMeta(null),
      totals,
      pillars: [],
      topBoosters: ['Log a meal in Diary to unlock today\'s Diet Quality breakdown.']
    };
  }

  const { calorieBudget, proteinTarget, fiberTarget, sodiumLimit, waterTarget } = targets;

  // 1. Calorie Alignment (25 pts)
  const calRatio = calorieBudget > 0 ? totals.calories / calorieBudget : 0;
  let caloriePts = 8;
  let calorieStatus = 'Off Target';
  if (calRatio >= 0.85 && calRatio <= 1.05) {
    caloriePts = 25;
    calorieStatus = 'Optimal';
  } else if (calRatio >= 0.72 && calRatio <= 1.15) {
    caloriePts = 20;
    calorieStatus = 'Close';
  } else if (calRatio >= 0.55 && calRatio <= 1.25) {
    caloriePts = 14;
    calorieStatus = 'Moderate';
  }

  // 2. Protein Adequacy (25 pts)
  const proteinRatio = proteinTarget > 0 ? Math.min(1, totals.protein / proteinTarget) : 0;
  const proteinPts = Math.round(proteinRatio * 25);
  const proteinStatus = proteinRatio >= 0.9 ? 'Optimal' : (proteinRatio >= 0.65 ? 'Building' : 'Low');

  // 3. Dietary Fiber (20 pts)
  const fiberRatio = fiberTarget > 0 ? Math.min(1, totals.fiber / fiberTarget) : 0;
  const fiberPts = Math.round(fiberRatio * 20);
  const fiberStatus = fiberRatio >= 0.85 ? 'Optimal' : (fiberRatio >= 0.5 ? 'Moderate' : 'Low');

  // 4. Sodium Control (15 pts)
  let sodiumPts = 15;
  let sodiumStatus = 'Optimal';
  if (totals.sodium > sodiumLimit * 1.35) {
    sodiumPts = 3;
    sodiumStatus = 'High';
  } else if (totals.sodium > sodiumLimit * 1.1) {
    sodiumPts = 7;
    sodiumStatus = 'Elevated';
  } else if (totals.sodium > sodiumLimit) {
    sodiumPts = 11;
    sodiumStatus = 'Slightly Over';
  }

  // 5. Macro & Hydration Balance (15 pts)
  const fatCalPct = totals.calories > 0 ? ((totals.fat * 9) / totals.calories) * 100 : 0;
  const fatOptimal = fatCalPct >= 15 && fatCalPct <= 35;
  const fatPtsFull = includeHydration ? 8 : 15;
  let macroBalPts = fatOptimal ? fatPtsFull : (fatCalPct >= 10 && fatCalPct <= 45 ? Math.round(fatPtsFull * 0.65) : Math.round(fatPtsFull * 0.35));

  let waterPts = 0;
  if (includeHydration) {
    const waterRatio = waterTarget > 0 ? Math.min(1, totals.water / waterTarget) : 0;
    waterPts = Math.round(waterRatio * 7);
  }
  const balancePts = Math.min(15, macroBalPts + waterPts);
  const balanceStatus = balancePts >= 12 ? 'Balanced' : (balancePts >= 8 ? 'Fair' : 'Low');

  const score = Math.min(100, Math.max(0, caloriePts + proteinPts + fiberPts + sodiumPts + balancePts));
  const gradeMeta = getGradeMeta(score);

  const pillars = [
    {
      key: 'calories',
      label: 'Calories',
      score: caloriePts,
      maxScore: 25,
      pct: Math.round((caloriePts / 25) * 100),
      status: calorieStatus,
      detail: `${totals.calories.toLocaleString()} / ${calorieBudget.toLocaleString()} kcal (${Math.round(calRatio * 100)}%)`,
      tip: calRatio < 0.85
        ? `Eat closer to your ${calorieBudget} kcal target to avoid under-fueling.`
        : (calRatio > 1.05 ? `Trim ~${Math.max(50, totals.calories - calorieBudget)} kcal to hit your budget.` : 'Calorie intake is dialed in.')
    },
    {
      key: 'protein',
      label: 'Protein',
      score: proteinPts,
      maxScore: 25,
      pct: Math.round((proteinPts / 25) * 100),
      status: proteinStatus,
      detail: `${totals.protein}g / ${proteinTarget}g`,
      tip: proteinTarget > totals.protein
        ? `Add ${proteinTarget - totals.protein}g lean protein (Greek yogurt, chicken, tuna, or whey) for up to +${25 - proteinPts} pts.`
        : 'Protein sufficiency target met.'
    },
    {
      key: 'fiber',
      label: 'Fiber',
      score: fiberPts,
      maxScore: 20,
      pct: Math.round((fiberPts / 20) * 100),
      status: fiberStatus,
      detail: `${totals.fiber}g / ${fiberTarget}g`,
      tip: fiberTarget > totals.fiber
        ? `Add ${fiberTarget - totals.fiber}g fiber (oats, peas, sweet potato, or berries) for up to +${20 - fiberPts} pts.`
        : 'Dietary fiber target met.'
    },
    {
      key: 'sodium',
      label: 'Sodium',
      score: sodiumPts,
      maxScore: 15,
      pct: Math.round((sodiumPts / 15) * 100),
      status: sodiumStatus,
      detail: `${totals.sodium.toLocaleString()} / ${sodiumLimit.toLocaleString()} mg`,
      tip: totals.sodium > sodiumLimit
        ? `Lower sodium by ${totals.sodium - sodiumLimit} mg via whole foods to recover +${15 - sodiumPts} pts.`
        : 'Within cardiovascular sodium limit.'
    },
    {
      key: 'balance',
      label: includeHydration ? 'Fat & Water' : 'Fat Balance',
      score: balancePts,
      maxScore: 15,
      pct: Math.round((balancePts / 15) * 100),
      status: balanceStatus,
      detail: includeHydration
        ? `Fat ${Math.round(fatCalPct)}% cal • Water ${totals.water} mL`
        : `Dietary fat ${Math.round(fatCalPct)}% of calories`,
      tip: includeHydration && totals.water < waterTarget * 0.8
        ? `Drink ${Math.max(250, waterTarget - totals.water)} mL more water and keep fat at 20–35% of calories.`
        : (!fatOptimal ? 'Keep dietary fat within 15–35% of calories for hormone & lipid health.' : 'Macro & hydration balance looks great.')
    }
  ];

  const topBoosters = pillars
    .filter(p => p.score < p.maxScore)
    .sort((a, b) => (b.maxScore - b.score) - (a.maxScore - a.score))
    .slice(0, 2)
    .map(p => `+${p.maxScore - p.score} pts possible (${p.label}): ${p.tip}`);

  return {
    hasData: true,
    score,
    ...gradeMeta,
    totals,
    pillars,
    topBoosters: topBoosters.length > 0 ? topBoosters : ['All 5 nutrition pillars are optimized!']
  };
}

/**
 * Evaluates Diet Quality across today and the last 7 logged days.
 */
export function computeDietQuality({ appState, todayStr }) {
  const daysMap = appState?.days || {};
  const userProfile = appState?.userProfile || {};

  const calorieBudget = Number(userProfile.calorieBudget) || 2000;
  const fiberTarget = Number(userProfile.fiberTarget) || 28;
  const sodiumLimit = Number(userProfile.sodiumLimit) || 2300;
  const waterTarget = Number(userProfile.waterTarget) || 2500;
  const proteinRatioPct = userProfile.macroRatios?.protein || 30;
  const proteinTarget = Math.round((calorieBudget * (proteinRatioPct / 100)) / 4);

  const targets = {
    calorieBudget,
    proteinTarget,
    fiberTarget,
    sodiumLimit,
    waterTarget
  };

  const todayRaw = daysMap[todayStr] || null;
  const todayResult = scoreTotals(sumDayTotals(todayRaw), targets, true);

  // Build 7-day history and 7-day averages
  const dailyHistory = [];
  const loggedTotalsList = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = addDays(todayStr, -i);
    const dayRaw = daysMap[dStr] || null;
    const totals = sumDayTotals(dayRaw);
    const scored = scoreTotals(totals, targets, dStr === todayStr);
    const d = new Date(`${dStr}T12:00:00`);
    dailyHistory.push({
      date: dStr,
      shortDay: dStr === todayStr ? 'Tod' : d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2),
      hasData: scored.hasData,
      score: scored.score,
      shortGrade: scored.shortGrade,
      badgeColor: scored.badgeColor
    });
    if (totals.hasData) {
      loggedTotalsList.push(totals);
    }
  }

  let weeklyResult;
  if (loggedTotalsList.length === 0) {
    weeklyResult = {
      hasData: false,
      score: null,
      ...getGradeMeta(null),
      totals: { calories: 0, carbs: 0, protein: 0, fat: 0, fiber: 0, sodium: 0, water: 0, foodCount: 0, hasData: false },
      pillars: [],
      topBoosters: ['Log meals across the week to unlock your 7-Day Diet Quality average.'],
      loggedDaysCount: 0
    };
  } else {
    const n = loggedTotalsList.length;
    const avgTotals = {
      calories: Math.round(loggedTotalsList.reduce((s, t) => s + t.calories, 0) / n),
      carbs: Math.round(loggedTotalsList.reduce((s, t) => s + t.carbs, 0) / n),
      protein: Math.round(loggedTotalsList.reduce((s, t) => s + t.protein, 0) / n),
      fat: Math.round(loggedTotalsList.reduce((s, t) => s + t.fat, 0) / n),
      fiber: Math.round(loggedTotalsList.reduce((s, t) => s + t.fiber, 0) / n),
      sodium: Math.round(loggedTotalsList.reduce((s, t) => s + t.sodium, 0) / n),
      water: Math.round(loggedTotalsList.reduce((s, t) => s + t.water, 0) / n),
      foodCount: Math.round(loggedTotalsList.reduce((s, t) => s + t.foodCount, 0) / n),
      hasData: true
    };
    weeklyResult = {
      ...scoreTotals(avgTotals, targets, avgTotals.water > 0),
      loggedDaysCount: n
    };
  }

  return {
    targets,
    today: todayResult,
    weekly: weeklyResult,
    dailyHistory
  };
}
