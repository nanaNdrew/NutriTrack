function round1(n) {
  return Math.round(n * 10) / 10;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * Estimates Biological Age from chronological age + lifestyle & Apple Health biomarkers.
 */
export function computeBiologicalAge({
  chronologicalAge = 28,
  stepsAvg = 0,
  todaySteps = 0,
  activeCalories = 0,
  bmi = null,
  bodyFatPct = null,
  restingHr = null,
  hrvMs = null,
  vo2Max = null,
  dietScore = 70,
  waterMl = 0,
  waterTarget = 2500,
  hasHealthConnected = false
}) {
  const baseAge = clamp(Number(chronologicalAge) || 28, 13, 110);
  const factors = [];

  // 1. Movement & Daily Steps
  const effectiveSteps = stepsAvg > 0 ? stepsAvg : todaySteps;
  let stepsDelta = 0;
  let stepsNote = 'Connect Apple Health to measure daily movement';
  if (effectiveSteps >= 10000) {
    stepsDelta = -2.0;
    stepsNote = `${effectiveSteps.toLocaleString()} avg steps/day (Optimal)`;
  } else if (effectiveSteps >= 8000) {
    stepsDelta = -1.2;
    stepsNote = `${effectiveSteps.toLocaleString()} avg steps/day (Active)`;
  } else if (effectiveSteps >= 6000) {
    stepsDelta = -0.3;
    stepsNote = `${effectiveSteps.toLocaleString()} avg steps/day (Moderate)`;
  } else if (effectiveSteps >= 4000) {
    stepsDelta = 0.8;
    stepsNote = `${effectiveSteps.toLocaleString()} avg steps/day (Below 6k target)`;
  } else if (hasHealthConnected || effectiveSteps > 0) {
    stepsDelta = 1.8;
    stepsNote = `${effectiveSteps.toLocaleString()} avg steps/day (Low movement)`;
  }
  factors.push({
    key: 'steps',
    label: 'Daily Movement',
    delta: stepsDelta,
    detail: stepsNote
  });

  // 2. Cardio & Recovery (RHR, HRV, VO2 Max)
  let cardioDelta = 0;
  const cardioParts = [];
  if (restingHr) {
    cardioParts.push(`RHR ${restingHr} bpm`);
    if (restingHr < 55) cardioDelta -= 1.4;
    else if (restingHr <= 64) cardioDelta -= 0.7;
    else if (restingHr >= 85) cardioDelta += 1.6;
    else if (restingHr >= 75) cardioDelta += 0.8;
  }
  if (hrvMs) {
    cardioParts.push(`HRV ${hrvMs} ms`);
    if (hrvMs >= 65) cardioDelta -= 1.2;
    else if (hrvMs >= 45) cardioDelta -= 0.5;
    else if (hrvMs < 25) cardioDelta += 1.2;
    else if (hrvMs < 45) cardioDelta += 0.4;
  }
  if (vo2Max) {
    cardioParts.push(`VO₂ ${vo2Max}`);
    if (vo2Max >= 45) cardioDelta -= 1.4;
    else if (vo2Max >= 36) cardioDelta -= 0.6;
    else if (vo2Max < 28) cardioDelta += 1.2;
  }
  cardioDelta = round1(clamp(cardioDelta, -3.5, 3.5));
  factors.push({
    key: 'cardio',
    label: 'Heart & Cardio',
    delta: cardioDelta,
    detail: cardioParts.length > 0 ? cardioParts.join(' • ') : 'Sync Apple Watch / Health for RHR, HRV & VO₂ Max'
  });

  // 3. Body Composition (Body Fat % preferred, else BMI)
  let bodyDelta = 0;
  let bodyNote = 'Add height/body fat in Apple Health';
  if (bodyFatPct) {
    if (bodyFatPct <= 20) {
      bodyDelta = -1.2;
      bodyNote = `Body Fat ${bodyFatPct}% (Athletic/Lean)`;
    } else if (bodyFatPct <= 26) {
      bodyDelta = -0.2;
      bodyNote = `Body Fat ${bodyFatPct}% (Healthy range)`;
    } else {
      bodyDelta = 1.2;
      bodyNote = `Body Fat ${bodyFatPct}% (Above optimal range)`;
    }
  } else if (bmi) {
    if (bmi >= 18.5 && bmi <= 24.9) {
      bodyDelta = -1.0;
      bodyNote = `BMI ${bmi} (Healthy range)`;
    } else if (bmi < 18.5) {
      bodyDelta = 0.7;
      bodyNote = `BMI ${bmi} (Underweight)`;
    } else if (bmi <= 27.9) {
      bodyDelta = 0.3;
      bodyNote = `BMI ${bmi} (Slightly elevated)`;
    } else if (bmi <= 31.9) {
      bodyDelta = 1.2;
      bodyNote = `BMI ${bmi} (Elevated)`;
    } else {
      bodyDelta = 2.0;
      bodyNote = `BMI ${bmi} (High)`;
    }
  }
  factors.push({
    key: 'body',
    label: 'Body Composition',
    delta: bodyDelta,
    detail: bodyNote
  });

  // 4. Nutrition Quality (from Diet Score)
  let dietDelta = 0;
  let dietNote = `Diet Score ${dietScore}/100`;
  if (dietScore >= 88) {
    dietDelta = -1.5;
    dietNote = `Diet Score ${dietScore}/100 (High protein & fiber)`;
  } else if (dietScore >= 75) {
    dietDelta = -0.7;
    dietNote = `Diet Score ${dietScore}/100 (Balanced nutrition)`;
  } else if (dietScore < 60) {
    dietDelta = 0.8;
    dietNote = `Diet Score ${dietScore}/100 (Room to improve macros)`;
  }
  factors.push({
    key: 'nutrition',
    label: 'Nutrition Quality',
    delta: dietDelta,
    detail: dietNote
  });

  // 5. Hydration & Active Energy
  const waterRatio = waterTarget > 0 ? waterMl / waterTarget : 0;
  let recoveryDelta = 0;
  if (waterRatio >= 0.85 && activeCalories >= 300) recoveryDelta = -0.8;
  else if (waterRatio >= 0.75 || activeCalories >= 250) recoveryDelta = -0.4;
  else if (waterRatio < 0.35 && activeCalories < 100) recoveryDelta = 0.4;
  factors.push({
    key: 'hydration',
    label: 'Hydration & Burn',
    delta: recoveryDelta,
    detail: `${waterMl} mL water • ${activeCalories} kcal active`
  });

  const totalDelta = round1(factors.reduce((sum, f) => sum + f.delta, 0));
  const bioAge = round1(Math.max(18, baseAge + totalDelta));
  const ageDiff = round1(bioAge - baseAge);

  let statusLabel = 'Aligned';
  let statusColor = '#0284c7';
  if (ageDiff <= -3) {
    statusLabel = 'Peak Longevity';
    statusColor = '#059669';
  } else if (ageDiff < -0.5) {
    statusLabel = 'Aging Slower';
    statusColor = '#10b981';
  } else if (ageDiff > 1.0) {
    statusLabel = 'Focus Opportunity';
    statusColor = '#d97706';
  }

  return {
    chronologicalAge: baseAge,
    bioAge,
    ageDiff,
    statusLabel,
    statusColor,
    factors
  };
}
