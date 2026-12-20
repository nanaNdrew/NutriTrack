import { Platform, TurboModuleRegistry } from 'react-native';
import { toLocalDateStr } from '../utils/dateUtils';

export const HEALTHKIT_READ_TYPES = [
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKQuantityTypeIdentifierBasalEnergyBurned',
  'HKQuantityTypeIdentifierDistanceWalkingRunning',
  'HKQuantityTypeIdentifierAppleExerciseTime',
  'HKQuantityTypeIdentifierBodyMass',
  'HKQuantityTypeIdentifierBodyFatPercentage',
  'HKQuantityTypeIdentifierBodyMassIndex',
  'HKQuantityTypeIdentifierHeight',
  'HKQuantityTypeIdentifierDietaryWater',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKQuantityTypeIdentifierVO2Max',
  'HKCharacteristicTypeIdentifierDateOfBirth',
  'HKCategoryTypeIdentifierSleepAnalysis'
];

export const HEALTHKIT_WRITE_TYPES = [
  'HKQuantityTypeIdentifierDietaryEnergyConsumed',
  'HKQuantityTypeIdentifierDietaryProtein',
  'HKQuantityTypeIdentifierDietaryCarbohydrates',
  'HKQuantityTypeIdentifierDietaryFatTotal',
  'HKQuantityTypeIdentifierDietaryFiber',
  'HKQuantityTypeIdentifierDietarySodium',
  'HKQuantityTypeIdentifierDietaryWater',
  'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKQuantityTypeIdentifierBodyMass'
];

const DEMO_WEIGHT_IDS = new Set(['w1', 'w2', 'w3', 'w4']);

function round1(n) {
  return Math.round(n * 10) / 10;
}

function toDateStr(dateVal) {
  return toLocalDateStr(dateVal);
}

function hasNativeNitroModules() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.NitroModulesProxy) return true;
    // Non-throwing check avoids Metro dev RedBox inside guardedLoadModule in Expo Go
    return Boolean(TurboModuleRegistry?.get?.('NitroModules'));
  } catch {
    return false;
  }
}

function getHealthKitModule() {
  if (Platform.OS !== 'ios' || !hasNativeNitroModules()) return null;
  try {
    const mod = require('@kingstinct/react-native-healthkit');
    return mod?.default || mod;
  } catch {
    return null;
  }
}

export function getAppleHealthAvailability() {
  if (Platform.OS !== 'ios') {
    return {
      supported: false,
      reason: 'non_ios',
      message: 'Apple Health is only available on iOS devices.'
    };
  }

  const hk = getHealthKitModule();
  if (!hk || typeof hk.isHealthDataAvailable !== 'function') {
    return {
      supported: false,
      reason: 'requires_dev_build',
      message: 'Requires an iOS Development Build (npx expo run:ios). Not supported in Expo Go.'
    };
  }

  try {
    if (!hk.isHealthDataAvailable()) {
      return {
        supported: false,
        reason: 'device_unavailable',
        message: 'Apple Health data is unavailable on this device.'
      };
    }
    return { supported: true, reason: 'ready', message: 'Ready to connect Apple Health.' };
  } catch {
    return {
      supported: false,
      reason: 'requires_dev_build',
      message: 'Requires an iOS Development Build (npx expo run:ios). Not supported in Expo Go.'
    };
  }
}

async function ensureAuthorization(hk) {
  if (typeof hk.getRequestStatusForAuthorization === 'function') {
    try {
      const status = await hk.getRequestStatusForAuthorization({
        toRead: HEALTHKIT_READ_TYPES,
        toShare: HEALTHKIT_WRITE_TYPES
      });
      // AuthorizationRequestStatus.unnecessary === 2
      if (status === 2) return true;
    } catch {
      // Fall through to requestAuthorization
    }
  }

  return Boolean(
    await hk.requestAuthorization({
      toRead: HEALTHKIT_READ_TYPES,
      toShare: HEALTHKIT_WRITE_TYPES
    })
  );
}

export async function connectAppleHealth() {
  const availability = getAppleHealthAvailability();
  if (!availability.supported) {
    return { connected: false, error: availability.message, reason: availability.reason };
  }

  const hk = getHealthKitModule();
  try {
    const granted = await ensureAuthorization(hk);
    return {
      connected: granted,
      error: granted ? null : 'Apple Health permission request was declined.'
    };
  } catch (err) {
    return {
      connected: false,
      error: err?.message || 'Failed to request Apple Health permissions.'
    };
  }
}

function getDateBounds(dateStr) {
  const base = dateStr || toDateStr(new Date());
  const startDate = new Date(`${base}T00:00:00`);
  const endDate = new Date(`${base}T23:59:59.999`);
  return { startDate, endDate };
}

function getTimestampForDate(dateStr) {
  const todayStr = toDateStr(new Date());
  if (!dateStr || dateStr === todayStr) return new Date();
  return new Date(`${dateStr}T12:00:00`);
}

async function queryDailySum(hk, identifier, unit, dateStr, decimals = 0) {
  try {
    const { startDate, endDate } = getDateBounds(dateStr);
    const stats = await hk.queryStatisticsForQuantity(identifier, ['cumulativeSum'], {
      filter: { date: { startDate, endDate } },
      unit
    });
    const raw = stats?.sumQuantity?.quantity || 0;
    if (decimals === 1) return round1(raw);
    if (decimals === 2) return Math.round(raw * 100) / 100;
    return Math.round(raw);
  } catch {
    return 0;
  }
}

async function queryAllWeightSamples(hk) {
  try {
    let rawSamples = [];
    if (typeof hk.queryQuantitySamples === 'function') {
      rawSamples = await hk.queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
        limit: 0,
        ascending: false,
        unit: 'lb'
      });
    } else if (typeof hk.getMostRecentQuantitySample === 'function') {
      const latest = await hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass', 'lb');
      if (latest) rawSamples = [latest];
    }

    const byDate = new Map();
    for (const sample of rawSamples || []) {
      const qty = Number(sample?.quantity);
      if (!qty || isNaN(qty)) continue;
      const dateStr = sample.startDate ? toDateStr(sample.startDate) : toDateStr(new Date());
      // Samples are ordered newest-first; keep the most recent weigh-in for each day
      if (!byDate.has(dateStr)) {
        byDate.set(dateStr, {
          id: sample.uuid ? `ah_${sample.uuid}` : `ah_w_${dateStr}`,
          date: dateStr,
          weight: round1(qty),
          source: 'apple_health'
        });
      }
    }

    return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
  } catch {
    return [];
  }
}

async function queryRecentStepsHistory(hk, baseDateStr, days = 7) {
  const anchor = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    dates.push(toDateStr(d));
  }
  const counts = await Promise.all(
    dates.map(d => queryDailySum(hk, 'HKQuantityTypeIdentifierStepCount', 'count', d, 0))
  );
  return dates.map((date, idx) => ({ date, steps: counts[idx] || 0 }));
}

async function queryRecentEnergyHistory(hk, baseDateStr, days = 7) {
  const anchor = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    dates.push(toDateStr(d));
  }
  const [activeList, basalList] = await Promise.all([
    Promise.all(dates.map(d => queryDailySum(hk, 'HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal', d, 0))),
    Promise.all(dates.map(d => queryDailySum(hk, 'HKQuantityTypeIdentifierBasalEnergyBurned', 'kcal', d, 0)))
  ]);
  return dates.map((date, idx) => ({
    date,
    activeCalories: activeList[idx] || 0,
    basalCalories: basalList[idx] || 0
  }));
}

function sumMergedMinutes(intervals) {
  if (!intervals || intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let totalMs = 0;
  let curStart = sorted[0][0];
  let curEnd = sorted[0][1];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= curEnd) {
      if (e > curEnd) curEnd = e;
    } else {
      totalMs += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  totalMs += curEnd - curStart;
  return Math.round(totalMs / 60000);
}

async function queryRecentSleepHistory(hk, baseDateStr, days = 7) {
  const anchor = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date();
  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    dates.push(toDateStr(d));
  }
  const emptyList = () => dates.map(date => ({
    date,
    hours: 0,
    deepMins: 0,
    remMins: 0,
    coreMins: 0,
    awakeMins: 0,
    inBedMins: 0,
    efficiencyPct: 0,
    stagesAvailable: false
  }));

  if (typeof hk.queryCategorySamples !== 'function') {
    return emptyList();
  }

  try {
    const firstDate = dates[0];
    const startDate = new Date(`${firstDate}T00:00:00`);
    startDate.setDate(startDate.getDate() - 1);
    startDate.setHours(18, 0, 0, 0);
    const endDate = new Date(`${baseDateStr || toDateStr(new Date())}T18:00:00`);

    const samples = await hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
      filter: { date: { startDate, endDate } },
      limit: 0,
      ascending: true
    });

    const buckets = new Map();
    for (const d of dates) {
      buckets.set(d, { asleep: [], core: [], deep: [], rem: [], awake: [], inBed: [] });
    }

    for (const sample of samples || []) {
      const sMs = new Date(sample?.startDate).getTime();
      const eMs = new Date(sample?.endDate).getTime();
      if (!sMs || !eMs || eMs <= sMs) continue;

      const endLocal = new Date(eMs);
      // Bedtime intervals ending after 6 PM belong to next morning's wake date
      const wakeDate = new Date(endLocal);
      if (endLocal.getHours() >= 18) {
        wakeDate.setDate(wakeDate.getDate() + 1);
      }
      const wakeKey = toDateStr(wakeDate);
      const b = buckets.get(wakeKey);
      if (!b) continue;

      const val = Number(sample?.value);
      const pair = [sMs, eMs];
      if (val === 0) b.inBed.push(pair);
      else if (val === 2) b.awake.push(pair);
      else if (val === 3) { b.core.push(pair); b.asleep.push(pair); }
      else if (val === 4) { b.deep.push(pair); b.asleep.push(pair); }
      else if (val === 5) { b.rem.push(pair); b.asleep.push(pair); }
      else if (val === 1) b.asleep.push(pair);
    }

    return dates.map(date => {
      const b = buckets.get(date);
      const asleepMins = sumMergedMinutes(b.asleep);
      const coreMins = sumMergedMinutes(b.core);
      const deepMins = sumMergedMinutes(b.deep);
      const remMins = sumMergedMinutes(b.rem);
      const awakeMins = sumMergedMinutes(b.awake);
      const inBedMins = Math.max(asleepMins + awakeMins, sumMergedMinutes(b.inBed));
      const efficiencyPct = inBedMins > 0 ? Math.min(100, Math.round((asleepMins / inBedMins) * 100)) : (asleepMins > 0 ? 90 : 0);
      return {
        date,
        hours: round1(asleepMins / 60),
        deepMins,
        remMins,
        coreMins,
        awakeMins,
        inBedMins,
        efficiencyPct,
        stagesAvailable: deepMins > 0 || remMins > 0
      };
    });
  } catch {
    return emptyList();
  }
}

export async function syncFromAppleHealth(dateStr) {
  const availability = getAppleHealthAvailability();
  if (!availability.supported) return null;

  const hk = getHealthKitModule();
  try {
    await ensureAuthorization(hk);
  } catch {
    // Continue and read whatever types are already authorized
  }

  const [
    steps,
    activeCalories,
    basalCalories,
    distanceMiles,
    exerciseMinutes,
    waterMl,
    weightSamples,
    weeklySteps,
    weeklyEnergy,
    weeklySleep,
    bodyFatSample,
    bmiSample,
    heightSample,
    restingHrSample,
    hrvSample,
    vo2MaxSample,
    dateOfBirth
  ] = await Promise.all([
    queryDailySum(hk, 'HKQuantityTypeIdentifierStepCount', 'count', dateStr, 0),
    queryDailySum(hk, 'HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal', dateStr, 0),
    queryDailySum(hk, 'HKQuantityTypeIdentifierBasalEnergyBurned', 'kcal', dateStr, 0),
    queryDailySum(hk, 'HKQuantityTypeIdentifierDistanceWalkingRunning', 'mi', dateStr, 2),
    queryDailySum(hk, 'HKQuantityTypeIdentifierAppleExerciseTime', 'min', dateStr, 0),
    queryDailySum(hk, 'HKQuantityTypeIdentifierDietaryWater', 'ml', dateStr, 0),
    queryAllWeightSamples(hk),
    queryRecentStepsHistory(hk, dateStr, 7),
    queryRecentEnergyHistory(hk, dateStr, 7),
    queryRecentSleepHistory(hk, dateStr, 7),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyFatPercentage', '%').catch(() => null),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMassIndex', 'count').catch(() => null),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierHeight', 'in').catch(() => null),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierRestingHeartRate', 'count/min').catch(() => null),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'ms').catch(() => null),
    hk.getMostRecentQuantitySample('HKQuantityTypeIdentifierVO2Max', 'ml/(kg*min)').catch(() => null),
    typeof hk.getDateOfBirthAsync === 'function' ? hk.getDateOfBirthAsync().catch(() => null) : Promise.resolve(null)
  ]);

  const latestWeight = weightSamples[0] || null;
  const rawFat = bodyFatSample?.quantity;
  const bodyFatPct = typeof rawFat === 'number' && rawFat > 0
    ? round1(rawFat <= 1 ? rawFat * 100 : rawFat)
    : null;
  const bmi = bmiSample?.quantity ? round1(bmiSample.quantity) : null;
  const heightInches = heightSample?.quantity ? round1(heightSample.quantity) : null;
  const restingHr = restingHrSample?.quantity ? Math.round(restingHrSample.quantity) : null;
  const hrvMs = hrvSample?.quantity ? Math.round(hrvSample.quantity) : null;
  const vo2Max = vo2MaxSample?.quantity ? round1(vo2MaxSample.quantity) : null;

  let healthAge = null;
  if (dateOfBirth) {
    const dob = new Date(dateOfBirth);
    if (!isNaN(dob.getTime())) {
      const diffMs = Date.now() - dob.getTime();
      const yrs = Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365.25));
      if (yrs >= 13 && yrs <= 115) healthAge = yrs;
    }
  }

  return {
    steps,
    activeCalories,
    basalCalories,
    distanceMiles,
    exerciseMinutes,
    waterMl,
    weightLbs: latestWeight ? latestWeight.weight : null,
    weightDate: latestWeight ? latestWeight.date : null,
    weightSamples,
    weeklySteps,
    weeklyEnergy,
    weeklySleep,
    sleep: weeklySleep[weeklySleep.length - 1] || null,
    bodyFatPct,
    bmi,
    heightInches,
    restingHr,
    hrvMs,
    vo2Max,
    healthAge,
    syncedAt: new Date().toISOString()
  };
}

async function saveSamples(entries, dateStr, metadata) {
  const availability = getAppleHealthAvailability();
  if (!availability.supported) return false;

  const hk = getHealthKitModule();
  const at = getTimestampForDate(dateStr);

  const valid = entries.filter(e => typeof e.value === 'number' && e.value > 0);
  if (valid.length === 0) return false;

  await Promise.all(
    valid.map(entry =>
      hk.saveQuantitySample(entry.identifier, entry.unit, entry.value, at, at, metadata).catch(() => null)
    )
  );
  return true;
}

export async function syncFoodToAppleHealth(food, dateStr) {
  if (!food) return false;
  const metadata = food.name ? { HKFoodType: food.name } : undefined;
  return saveSamples(
    [
      { identifier: 'HKQuantityTypeIdentifierDietaryEnergyConsumed', unit: 'kcal', value: Number(food.calories) || 0 },
      { identifier: 'HKQuantityTypeIdentifierDietaryProtein', unit: 'g', value: Number(food.protein) || 0 },
      { identifier: 'HKQuantityTypeIdentifierDietaryCarbohydrates', unit: 'g', value: Number(food.carbs) || 0 },
      { identifier: 'HKQuantityTypeIdentifierDietaryFatTotal', unit: 'g', value: Number(food.fat) || 0 },
      { identifier: 'HKQuantityTypeIdentifierDietaryFiber', unit: 'g', value: Number(food.fiber) || 0 },
      { identifier: 'HKQuantityTypeIdentifierDietarySodium', unit: 'mg', value: Number(food.sodium) || 0 }
    ],
    dateStr,
    metadata
  );
}

export async function syncWaterToAppleHealth(amountMl, dateStr) {
  return saveSamples(
    [{ identifier: 'HKQuantityTypeIdentifierDietaryWater', unit: 'ml', value: Number(amountMl) || 0 }],
    dateStr
  );
}

export async function syncExerciseToAppleHealth(caloriesBurned, dateStr) {
  return saveSamples(
    [{ identifier: 'HKQuantityTypeIdentifierActiveEnergyBurned', unit: 'kcal', value: Number(caloriesBurned) || 0 }],
    dateStr
  );
}

export async function syncWeightToAppleHealth(weightLbs, dateStr) {
  return saveSamples(
    [{ identifier: 'HKQuantityTypeIdentifierBodyMass', unit: 'lb', value: Number(weightLbs) || 0 }],
    dateStr
  );
}

/**
 * Merges synced Apple Health metrics and full weight history into appState.
 */
export function mergeAppleHealthData(appState, dateStr, healthData) {
  if (!healthData) return appState;

  const todayStr = toDateStr(new Date());
  const targetDate = dateStr || todayStr;
  const existingDays = { ...(appState?.days || {}) };
  const baseDay = existingDays[targetDate] ||
    { water: 0, meals: { breakfast: [], lunch: [], dinner: [], snacks: [] }, exercises: [] };

  const clonedDay = JSON.parse(JSON.stringify(baseDay));
  clonedDay.appleHealth = {
    steps: healthData.steps || 0,
    activeCalories: healthData.activeCalories || 0,
    basalCalories: healthData.basalCalories || 0,
    distanceMiles: healthData.distanceMiles || 0,
    exerciseMinutes: healthData.exerciseMinutes || 0,
    waterMl: healthData.waterMl || 0,
    sleep: healthData.sleep?.hours > 0 ? healthData.sleep : (clonedDay.appleHealth?.sleep || null),
    syncedAt: healthData.syncedAt
  };
  if ((healthData.waterMl || 0) > (clonedDay.water || 0)) {
    clonedDay.water = healthData.waterMl;
  }
  existingDays[targetDate] = clonedDay;

  if (Array.isArray(healthData.weeklyEnergy)) {
    for (const entry of healthData.weeklyEnergy) {
      if (!entry?.date || entry.date === targetDate) continue;
      if ((entry.activeCalories || 0) === 0 && (entry.basalCalories || 0) === 0) continue;
      const prevDay = existingDays[entry.date] || {
        water: 0,
        meals: { breakfast: [], lunch: [], dinner: [], snacks: [] },
        exercises: []
      };
      existingDays[entry.date] = {
        ...prevDay,
        appleHealth: {
          ...(prevDay.appleHealth || {}),
          activeCalories: entry.activeCalories || prevDay.appleHealth?.activeCalories || 0,
          basalCalories: entry.basalCalories || prevDay.appleHealth?.basalCalories || 0,
          syncedAt: healthData.syncedAt
        }
      };
    }
  }

  const prevProfile = appState?.userProfile || {};
  let nextWeight = prevProfile.weight;
  let nextStartWeight = prevProfile.startWeight;
  let nextHistory = [...(prevProfile.weightHistory || [])];

  const importedSamples = Array.isArray(healthData.weightSamples) && healthData.weightSamples.length > 0
    ? healthData.weightSamples
    : (healthData.weightLbs && healthData.weightDate
      ? [{ id: `ah_w_${healthData.weightDate}`, date: healthData.weightDate, weight: healthData.weightLbs, source: 'apple_health' }]
      : []);

  if (importedSamples.length > 0) {
    // Drop seeded starter weights once real Apple Health history is imported
    const customHistory = nextHistory.filter(h => !DEMO_WEIGHT_IDS.has(h.id) && h.source !== 'apple_health');
    const byDate = new Map();
    for (const item of importedSamples) {
      byDate.set(item.date, item);
    }
    for (const item of customHistory) {
      if (!byDate.has(item.date)) {
        byDate.set(item.date, item);
      }
    }

    nextHistory = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
    if (nextHistory[0]?.weight) {
      nextWeight = nextHistory[0].weight;
    }

    const usingDefaultStart = !prevProfile.startWeight || Number(prevProfile.startWeight) === 182;
    const oldestImported = importedSamples[importedSamples.length - 1];
    if (usingDefaultStart && oldestImported?.weight) {
      nextStartWeight = oldestImported.weight;
    }
  }

  return {
    ...appState,
    userProfile: {
      ...prevProfile,
      age: healthData.healthAge ?? prevProfile.age ?? 28,
      weight: nextWeight,
      startWeight: nextStartWeight,
      weightHistory: nextHistory,
      appleHealth: {
        ...(prevProfile.appleHealth || {}),
        connected: true,
        autoSync: prevProfile.appleHealth?.autoSync !== false,
        lastSyncedAt: healthData.syncedAt,
        importedWeightCount: importedSamples.length,
        weeklySteps: Array.isArray(healthData.weeklySteps) && healthData.weeklySteps.length > 0
          ? healthData.weeklySteps
          : (prevProfile.appleHealth?.weeklySteps || []),
        weeklyEnergy: Array.isArray(healthData.weeklyEnergy) && healthData.weeklyEnergy.length > 0
          ? healthData.weeklyEnergy
          : (prevProfile.appleHealth?.weeklyEnergy || []),
        weeklySleep: Array.isArray(healthData.weeklySleep) && healthData.weeklySleep.length > 0
          ? healthData.weeklySleep
          : (prevProfile.appleHealth?.weeklySleep || []),
        bodyMetrics: {
          bodyFatPct: healthData.bodyFatPct ?? prevProfile.appleHealth?.bodyMetrics?.bodyFatPct ?? null,
          bmi: healthData.bmi ?? prevProfile.appleHealth?.bodyMetrics?.bmi ?? null,
          heightInches: healthData.heightInches ?? prevProfile.appleHealth?.bodyMetrics?.heightInches ?? null,
          restingHr: healthData.restingHr ?? prevProfile.appleHealth?.bodyMetrics?.restingHr ?? null,
          hrvMs: healthData.hrvMs ?? prevProfile.appleHealth?.bodyMetrics?.hrvMs ?? null,
          vo2Max: healthData.vo2Max ?? prevProfile.appleHealth?.bodyMetrics?.vo2Max ?? null
        }
      }
    },
    days: existingDays
  };
}
