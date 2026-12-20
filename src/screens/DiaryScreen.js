import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  FlatList,
  ActivityIndicator,
  AppState,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { VERIFIED_FOOD_DB } from '../constants/foodDb';
import { searchUSDAFoods, DEFAULT_USDA_KEY } from '../services/usdaFoodApi';
import {
  syncFromAppleHealth,
  syncFoodToAppleHealth,
  syncWaterToAppleHealth,
  syncExerciseToAppleHealth,
  mergeAppleHealthData
} from '../services/appleHealth';
import { estimateBmrKcal } from '../services/deficitAnalysis';
import { parseMealTextWithAI } from '../services/aiCoach';
import { addLocalDaysStr, useLocalTodayStr } from '../utils/dateUtils';
import { useAppTheme } from '../theme/useAppTheme';
import PieChart from '../components/PieChart';
import CalendarPickerModal from '../components/CalendarPickerModal';

const CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'protein', label: '🍗 Protein' },
  { key: 'dairy', label: '🥛 Dairy' },
  { key: 'grains', label: '🍞 Grains' },
  { key: 'fruits', label: '🍎 Fruits' },
  { key: 'vegetables', label: '🥦 Veggies' },
  { key: 'meals', label: '🍕 Meals' },
  { key: 'fats', label: '🥑 Fats' },
  { key: 'snacks', label: '🍿 Snacks' },
  { key: 'drinks', label: '☕ Drinks' }
];

const MEAL_META = [
  { key: 'breakfast', title: 'Breakfast', icon: '🌅', accent: '#f59e0b' },
  { key: 'lunch', title: 'Lunch', icon: '☀️', accent: '#0284c7' },
  { key: 'dinner', title: 'Dinner', icon: '🌙', accent: '#6366f1' },
  { key: 'snacks', title: 'Snacks', icon: '🍎', accent: '#10b981' }
];

function addDaysStr(dateStr, delta) {
  return addLocalDaysStr(dateStr, delta);
}

export default function DiaryScreen({ appState, saveState }) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const todayStr = useLocalTodayStr();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const prevTodayRef = useRef(todayStr);

  useEffect(() => {
    if (todayStr !== prevTodayRef.current) {
      if (selectedDate === prevTodayRef.current) {
        setSelectedDate(todayStr);
        setExpandedMeals({ breakfast: false, lunch: false, dinner: false, snacks: false });
      }
      prevTodayRef.current = todayStr;
    }
  }, [todayStr, selectedDate]);

  const userProfile = appState?.userProfile || {};
  const usdaApiKey = (userProfile.usdaApiKey && userProfile.usdaApiKey !== 'DEMO_KEY')
    ? userProfile.usdaApiKey
    : DEFAULT_USDA_KEY;

  const [modalVisible, setModalVisible] = useState(false);
  const [exerciseModalVisible, setExerciseModalVisible] = useState(false);
  const [activeMeal, setActiveMeal] = useState('breakfast');
  const [activeTab, setActiveTab] = useState('search');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [portionMultiplier, setPortionMultiplier] = useState(1);

  const [searchingUSDA, setSearchingUSDA] = useState(false);
  const [usdaResults, setUsdaResults] = useState([]);
  const [searchError, setSearchError] = useState('');

  const [customName, setCustomName] = useState('');
  const [customCalories, setCustomCalories] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [customServing, setCustomServing] = useState('1 serving');

  const [exerciseName, setExerciseName] = useState('');
  const [exerciseDuration, setExerciseDuration] = useState('30');
  const [exerciseCalories, setExerciseCalories] = useState('150');

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [diaryToast, setDiaryToast] = useState('');
  const [editingTarget, setEditingTarget] = useState(null);
  const [editName, setEditName] = useState('');
  const [editServing, setEditServing] = useState('');
  const [editCalories, setEditCalories] = useState('');
  const [editProtein, setEditProtein] = useState('');
  const [editCarbs, setEditCarbs] = useState('');
  const [editFat, setEditFat] = useState('');
  const [editScale, setEditScale] = useState(1);

  const [aiMealText, setAiMealText] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [aiParsedItems, setAiParsedItems] = useState([]);
  const [aiParseNotice, setAiParseNotice] = useState('');

  const [expandedMeals, setExpandedMeals] = useState({
    breakfast: false,
    lunch: false,
    dinner: false,
    snacks: false
  });

  const showDiaryToast = (msg) => {
    setDiaryToast(msg);
    setTimeout(() => setDiaryToast(''), 2600);
  };

  const toggleMealSection = (mealKey) => {
    setExpandedMeals(prev => ({ ...prev, [mealKey]: !prev[mealKey] }));
  };

  const shiftDate = (days) => {
    setSelectedDate(addDaysStr(selectedDate, days));
  };

  const formatDateDisplay = (dateStr) => {
    if (dateStr === todayStr) return 'Today';
    if (dateStr === addDaysStr(todayStr, -1)) return 'Yesterday';
    if (dateStr === addDaysStr(todayStr, 1)) return 'Tomorrow';
    const d = new Date(`${dateStr}T12:00:00`);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const weekStrip = useMemo(() => {
    const list = [];
    for (let i = -3; i <= 3; i++) {
      const dateKey = addDaysStr(selectedDate, i);
      const d = new Date(`${dateKey}T12:00:00`);
      const entry = appState?.days?.[dateKey];
      const hasFoods = entry && Object.values(entry.meals || {}).some(arr => (arr || []).length > 0);
      list.push({
        dateKey,
        dayLetter: d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1),
        dayNum: d.getDate(),
        hasFoods
      });
    }
    return list;
  }, [selectedDate, appState?.days]);

  const dayData = appState?.days?.[selectedDate] ||
    { water: 0, meals: { breakfast: [], lunch: [], dinner: [], snacks: [] }, exercises: [] };

  const yesterdayStr = addDaysStr(selectedDate, -1);
  const yesterdayData = appState?.days?.[yesterdayStr];

  const getEnsuredDayState = (stateObj) => {
    const updated = { ...stateObj, days: { ...(stateObj.days || {}) } };
    if (!updated.days[selectedDate]) {
      updated.days[selectedDate] = JSON.parse(JSON.stringify(dayData));
    }
    return updated;
  };

  let totalFoodCal = 0;
  let carbs = 0;
  let protein = 0;
  let fat = 0;
  let fiber = 0;
  let sodium = 0;

  Object.keys(dayData.meals || {}).forEach(k => {
    (dayData.meals[k] || []).forEach(item => {
      totalFoodCal += item.calories || 0;
      carbs += item.carbs || 0;
      protein += item.protein || 0;
      fat += item.fat || 0;
      fiber += item.fiber || 0;
      sodium += item.sodium || 0;
    });
  });

  let manualBurnCal = 0;
  (dayData.exercises || []).forEach(e => { manualBurnCal += e.calories || 0; });
  const healthSteps = dayData.appleHealth?.steps || 0;
  const healthActiveCal = dayData.appleHealth?.activeCalories || 0;
  const healthDistance = dayData.appleHealth?.distanceMiles || 0;
  const healthExerciseMins = dayData.appleHealth?.exerciseMinutes || 0;
  const burnCal = Math.max(manualBurnCal, healthActiveCal);
  const isHealthConnected = Boolean(userProfile?.appleHealth?.connected);
  const shouldAutoSyncHealth = isHealthConnected && userProfile?.appleHealth?.autoSync !== false;
  const latestStateRef = useRef(appState);
  latestStateRef.current = appState;

  useEffect(() => {
    if (!isHealthConnected) return undefined;
    let active = true;

    const pullForSelectedDate = async () => {
      const healthData = await syncFromAppleHealth(selectedDate);
      if (active && healthData) {
        saveState(mergeAppleHealthData(latestStateRef.current, selectedDate, healthData));
      }
    };

    void pullForSelectedDate();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void pullForSelectedDate();
    });

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, [isHealthConnected, selectedDate]);

  const budget = userProfile?.calorieBudget || 2000;
  const effectiveBudget = budget + burnCal;
  const left = effectiveBudget - totalFoodCal;

  const ahBasal = Number(dayData.appleHealth?.basalCalories) || 0;
  const bmrEstimate = Number(userProfile?.bmr) || estimateBmrKcal({
    weightLbs: userProfile?.weight,
    heightInches: userProfile?.appleHealth?.bodyMetrics?.heightInches || userProfile?.heightInches,
    age: userProfile?.age,
    gender: userProfile?.gender
  });
  const totalDayBurn = ahBasal > 0
    ? Math.round(ahBasal + burnCal)
    : (Number(userProfile?.maintenanceTdee) > 0
      ? Math.round(Number(userProfile.maintenanceTdee) + burnCal)
      : Math.round((bmrEstimate * 1.35) + burnCal));
  const netDeficitAchieved = Math.round(totalDayBurn - totalFoodCal);

  const macroKcalProtein = Math.round(protein * 4);
  const macroKcalCarbs = Math.round(carbs * 4);
  const macroKcalFat = Math.round(fat * 9);
  const totalMacroKcal = macroKcalProtein + macroKcalCarbs + macroKcalFat;
  const macroPieData = [
    { key: 'protein', label: 'Protein', grams: Math.round(protein), value: macroKcalProtein, color: '#10b981' },
    { key: 'carbs', label: 'Carbs', grams: Math.round(carbs), value: macroKcalCarbs, color: '#38bdf8' },
    { key: 'fat', label: 'Fat', grams: Math.round(fat), value: macroKcalFat, color: '#f59e0b' }
  ];

  const mealPieData = MEAL_META.map(m => {
    const mealItems = dayData.meals?.[m.key] || [];
    const mealKcal = Math.round(mealItems.reduce((sum, i) => sum + (i.calories || 0), 0));
    return {
      key: m.key,
      label: m.title,
      value: mealKcal,
      color: m.accent
    };
  });
  const totalMealPieKcal = mealPieData.reduce((s, m) => s + m.value, 0);
  const waterTarget = userProfile?.waterTarget || 2500;
  const waterPct = Math.min(100, Math.round(((dayData.water || 0) / (waterTarget || 1)) * 100));
  const sodiumLimit = userProfile?.sodiumLimit || 2300;

  const macroRatios = userProfile?.macroRatios || { carbs: 45, protein: 30, fat: 25 };
  const targetCarbs = Math.round((budget * (macroRatios.carbs / 100)) / 4);
  const targetProtein = Math.round((budget * (macroRatios.protein / 100)) / 4);
  const targetFat = Math.round((budget * (macroRatios.fat / 100)) / 9);

  const carbsPct = Math.min(100, Math.round((carbs / (targetCarbs || 1)) * 100));
  const proteinPct = Math.min(100, Math.round((protein / (targetProtein || 1)) * 100));
  const fatPct = Math.min(100, Math.round((fat / (targetFat || 1)) * 100));

  const handleSyncHealthDay = async () => {
    const healthData = await syncFromAppleHealth(selectedDate);
    if (healthData) {
      saveState(mergeAppleHealthData(appState, selectedDate, healthData));
    }
  };

  const handleAddWater = (amt) => {
    const updated = getEnsuredDayState(appState);
    updated.days[selectedDate].water = Math.max(0, (updated.days[selectedDate].water || 0) + amt);
    saveState(updated);
    if (shouldAutoSyncHealth && amt > 0) {
      void syncWaterToAppleHealth(amt, selectedDate);
    }
  };

  const handleAddFood = (food) => {
    const mult = portionMultiplier || 1;
    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[activeMeal]) {
      updated.days[selectedDate].meals[activeMeal] = [];
    }
    const entry = {
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(7),
      name: mult === 1 ? food.name : `${food.name} (${mult}x)`,
      calories: Math.round(food.calories * mult),
      carbs: Math.round(food.carbs * mult * 10) / 10,
      protein: Math.round(food.protein * mult * 10) / 10,
      fat: Math.round(food.fat * mult * 10) / 10,
      fiber: Math.round((food.fiber || 0) * mult * 10) / 10,
      sodium: Math.round((food.sodium || 0) * mult),
      serving: food.serving,
      brand: food.brand
    };
    updated.days[selectedDate].meals[activeMeal].push(entry);
    saveState(updated);
    setExpandedMeals(prev => ({ ...prev, [activeMeal]: true }));
    if (shouldAutoSyncHealth) {
      void syncFoodToAppleHealth(entry, selectedDate);
    }
    setModalVisible(false);
    setPortionMultiplier(1);
    setSearchQuery('');
    setUsdaResults([]);
  };

  const handleAddCustomFood = () => {
    if (!customName.trim()) return;
    const cal = parseInt(customCalories, 10) || 0;
    const p = parseFloat(customProtein) || 0;
    const c = parseFloat(customCarbs) || 0;
    const f = parseFloat(customFat) || 0;

    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[activeMeal]) {
      updated.days[selectedDate].meals[activeMeal] = [];
    }

    const entry = {
      id: 'm_' + Date.now(),
      name: customName.trim(),
      calories: cal,
      carbs: c,
      protein: p,
      fat: f,
      fiber: 0,
      sodium: 0,
      serving: customServing.trim() || '1 serving',
      brand: 'Custom Food'
    };

    updated.days[selectedDate].meals[activeMeal].push(entry);
    saveState(updated);
    setExpandedMeals(prev => ({ ...prev, [activeMeal]: true }));
    if (shouldAutoSyncHealth) {
      void syncFoodToAppleHealth(entry, selectedDate);
    }
    setCustomName('');
    setCustomCalories('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFat('');
    setModalVisible(false);
  };

  const handleCopyMealFromYesterday = (mealKey) => {
    const items = yesterdayData?.meals?.[mealKey];
    if (!items || items.length === 0) return;
    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[mealKey]) {
      updated.days[selectedDate].meals[mealKey] = [];
    }
    const clones = items.map((item, idx) => ({
      ...item,
      id: `m_copy_${Date.now()}_${idx}`
    }));
    updated.days[selectedDate].meals[mealKey].push(...clones);
    saveState(updated);
    setExpandedMeals(prev => ({ ...prev, [mealKey]: true }));
    if (shouldAutoSyncHealth) {
      clones.forEach(entry => { void syncFoodToAppleHealth(entry, selectedDate); });
    }
  };

  const handleDeleteFood = (mealKey, index) => {
    const updated = getEnsuredDayState(appState);
    updated.days[selectedDate].meals[mealKey].splice(index, 1);
    saveState(updated);
  };

  const openEditFood = (mealKey, index, item) => {
    setEditingTarget({ mealKey, index, original: item });
    setEditName(item.name || '');
    setEditServing(item.serving || '1 serving');
    setEditCalories(String(item.calories || 0));
    setEditProtein(String(item.protein || 0));
    setEditCarbs(String(item.carbs || 0));
    setEditFat(String(item.fat || 0));
    setEditScale(1);
  };

  const applyEditScale = (mult) => {
    if (!editingTarget?.original) return;
    const orig = editingTarget.original;
    setEditScale(mult);
    setEditCalories(String(Math.round((Number(orig.calories) || 0) * mult)));
    setEditProtein(String(Math.round((Number(orig.protein) || 0) * mult * 10) / 10));
    setEditCarbs(String(Math.round((Number(orig.carbs) || 0) * mult * 10) / 10));
    setEditFat(String(Math.round((Number(orig.fat) || 0) * mult * 10) / 10));
  };

  const handleSaveEditedFood = () => {
    if (!editingTarget) return;
    const { mealKey, index, original } = editingTarget;
    const updated = getEnsuredDayState(appState);
    const list = updated.days[selectedDate].meals?.[mealKey] || [];
    if (!list[index]) return;

    list[index] = {
      ...original,
      name: editName.trim() || original.name,
      serving: editServing.trim() || original.serving,
      calories: Math.max(0, Math.round(parseFloat(editCalories) || 0)),
      protein: Math.max(0, Math.round((parseFloat(editProtein) || 0) * 10) / 10),
      carbs: Math.max(0, Math.round((parseFloat(editCarbs) || 0) * 10) / 10),
      fat: Math.max(0, Math.round((parseFloat(editFat) || 0) * 10) / 10),
      fiber: Math.round((Number(original.fiber) || 0) * editScale * 10) / 10,
      sodium: Math.round((Number(original.sodium) || 0) * editScale)
    };
    saveState(updated);
    setEditingTarget(null);
    showDiaryToast('✓ Food entry updated');
  };

  const handleDeleteEditedFood = () => {
    if (!editingTarget) return;
    handleDeleteFood(editingTarget.mealKey, editingTarget.index);
    setEditingTarget(null);
  };

  const favoriteMeals = Array.isArray(appState?.favoriteMeals) ? appState.favoriteMeals : [];

  const handleSaveMealAsFavorite = (mealKey, title) => {
    const items = dayData.meals?.[mealKey] || [];
    if (items.length === 0) return;
    const totalCal = Math.round(items.reduce((s, i) => s + (i.calories || 0), 0));
    const combo = {
      id: `fav_${Date.now()}`,
      name: `${title} Combo (${items.length} items)`,
      mealKey,
      totalCalories: totalCal,
      items: items.map(({ id, ...rest }) => rest)
    };
    saveState({
      ...appState,
      favoriteMeals: [combo, ...favoriteMeals].slice(0, 25)
    });
    showDiaryToast(`★ Saved ${title} Combo to Favorites`);
  };

  const handleAddFavoriteCombo = (combo) => {
    if (!combo?.items?.length) return;
    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[activeMeal]) {
      updated.days[selectedDate].meals[activeMeal] = [];
    }
    const clones = combo.items.map((item, idx) => ({
      ...item,
      id: `m_fav_${Date.now()}_${idx}`
    }));
    updated.days[selectedDate].meals[activeMeal].push(...clones);
    saveState(updated);
    setExpandedMeals(prev => ({ ...prev, [activeMeal]: true }));
    if (shouldAutoSyncHealth) {
      clones.forEach(entry => { void syncFoodToAppleHealth(entry, selectedDate); });
    }
    setModalVisible(false);
    showDiaryToast(`★ Added ${combo.name} to ${activeMeal}`);
  };

  const handleDeleteFavoriteCombo = (comboId) => {
    saveState({
      ...appState,
      favoriteMeals: favoriteMeals.filter(f => f.id !== comboId)
    });
  };

  const handleParseAiMeal = async () => {
    if (!aiMealText.trim() || aiParsing) return;
    setAiParsing(true);
    setAiParseNotice('');
    try {
      const { items, source } = await parseMealTextWithAI({
        aiConfig: userProfile.aiConfig,
        mealText: aiMealText
      });
      setAiParsedItems(items);
      if (items.length === 0) {
        setAiParseNotice('Could not match foods. Try naming items like "2 eggs and 1 cup jasmine rice".');
      } else {
        setAiParseNotice(source === 'ai' ? 'Parsed with AI' : 'Matched from local nutrition database');
      }
    } finally {
      setAiParsing(false);
    }
  };

  const handleLogParsedAiItems = () => {
    if (aiParsedItems.length === 0) return;
    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[activeMeal]) {
      updated.days[selectedDate].meals[activeMeal] = [];
    }
    const entries = aiParsedItems.map((item, idx) => ({
      ...item,
      id: `m_ai_${Date.now()}_${idx}`
    }));
    updated.days[selectedDate].meals[activeMeal].push(...entries);
    saveState(updated);
    setExpandedMeals(prev => ({ ...prev, [activeMeal]: true }));
    if (shouldAutoSyncHealth) {
      entries.forEach(entry => { void syncFoodToAppleHealth(entry, selectedDate); });
    }
    setAiMealText('');
    setAiParsedItems([]);
    setAiParseNotice('');
    setModalVisible(false);
    showDiaryToast(`✨ Added ${entries.length} item(s) to ${activeMeal}`);
  };

  const handleAddExercise = () => {
    if (!exerciseName.trim()) return;
    const cal = parseInt(exerciseCalories, 10) || 100;
    const dur = parseInt(exerciseDuration, 10) || 20;

    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].exercises) updated.days[selectedDate].exercises = [];

    updated.days[selectedDate].exercises.push({
      id: 'e_' + Date.now(),
      name: exerciseName.trim(),
      duration: dur,
      calories: cal
    });
    saveState(updated);
    if (shouldAutoSyncHealth) {
      void syncExerciseToAppleHealth(cal, selectedDate);
    }
    setExerciseName('');
    setExerciseDuration('30');
    setExerciseCalories('150');
    setExerciseModalVisible(false);
  };

  const handleDeleteExercise = (index) => {
    const updated = getEnsuredDayState(appState);
    updated.days[selectedDate].exercises.splice(index, 1);
    saveState(updated);
  };

  const handlePerformUSDASearch = async (text) => {
    const term = text !== undefined ? text : searchQuery;
    setSearchQuery(term);
    if (!term.trim()) {
      setUsdaResults([]);
      setSearchError('');
      return;
    }

    setSearchingUSDA(true);
    setSearchError('');
    try {
      const results = await searchUSDAFoods(term, usdaApiKey, 25);
      setUsdaResults(results && results.length > 0 ? results : []);
    } catch (err) {
      console.warn('USDA search error:', err.message);
      setSearchError(err.message || 'Error searching USDA database');
    } finally {
      setSearchingUSDA(false);
    }
  };

  const filteredLocalFoods = VERIFIED_FOOD_DB.filter(f => {
    const matchesCat = selectedCategory === 'all' || f.category === selectedCategory;
    const matchesQuery = !searchQuery.trim() ||
      f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (f.brand && f.brand.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCat && matchesQuery;
  });

  const displayList = usdaResults.length > 0 ? usdaResults : filteredLocalFoods;

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {!!diaryToast && (
        <View style={styles.toastBanner}>
          <Text style={styles.toastText}>{diaryToast}</Text>
        </View>
      )}
      {/* Interactive Date & Week Strip */}
      <View style={styles.dateCard}>
        <View style={styles.dateTopRow}>
          <TouchableOpacity style={styles.dateArrowBtn} onPress={() => shiftDate(-1)}>
            <Text style={styles.dateArrowText}>◀</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dateCenter} onPress={() => setCalendarOpen(true)}>
            <Text style={styles.dateTitle}>{formatDateDisplay(selectedDate)} ▾</Text>
            <Text style={styles.dateSub}>{selectedDate} • Tap for calendar</Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity style={styles.calendarBtn} onPress={() => setCalendarOpen(true)}>
              <Text style={styles.calendarBtnText}>📅</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dateArrowBtn} onPress={() => shiftDate(1)}>
              <Text style={styles.dateArrowText}>▶</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.weekStrip}>
          {weekStrip.map(d => {
            const active = d.dateKey === selectedDate;
            const isToday = d.dateKey === todayStr;
            return (
              <TouchableOpacity
                key={d.dateKey}
                style={[styles.dayPill, active && styles.dayPillActive]}
                onPress={() => setSelectedDate(d.dateKey)}
              >
                <Text style={[styles.dayPillLetter, active && styles.dayPillTextActive]}>
                  {d.dayLetter}
                </Text>
                <Text style={[styles.dayPillNum, active && styles.dayPillTextActive, !active && isToday && { color: t.accent }]}>
                  {d.dayNum}
                </Text>
                <View
                  style={[
                    styles.dayDot,
                    d.hasFoods && { backgroundColor: active ? '#ffffff' : t.accentBright }
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Navy Hero Calorie & Macro Dashboard */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>
              {left >= 0 ? 'CALORIES REMAINING' : 'CALORIES OVER BUDGET'}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
              <Text style={[styles.heroCalBig, left < 0 && { color: t.danger }]}>
                {Math.abs(left).toLocaleString()}
              </Text>
              <Text style={styles.heroCalUnit}>kcal</Text>
            </View>
            <View style={styles.equationChipRow}>
              <Text style={styles.eqChipText}>Goal {budget.toLocaleString()}</Text>
              <Text style={styles.eqChipSep}>•</Text>
              <Text style={[styles.eqChipText, { color: t.warn }]}>Food {totalFoodCal.toLocaleString()}</Text>
              <Text style={styles.eqChipSep}>•</Text>
              <Text style={[styles.eqChipText, { color: t.info }]}>Burn +{burnCal}</Text>
            </View>
          </View>
        </View>

        {/* Deficit Achieved / Surplus Status Strip */}
        <View style={styles.goalStatusStrip}>
          {totalFoodCal === 0 ? (
            <View style={[styles.goalStatusBadge, { backgroundColor: t.heroChipBg }]}>
              <Text style={[styles.goalStatusBadgeText, { color: t.heroSub }]}>
                ⏳ Log food to calculate Deficit / Surplus
              </Text>
            </View>
          ) : netDeficitAchieved > 0 ? (
            <View style={[styles.goalStatusBadge, { backgroundColor: t.accentTint }]}>
              <Text style={[styles.goalStatusBadgeText, { color: t.accent }]}>
                ✓ Deficit Achieved: -{netDeficitAchieved.toLocaleString()} kcal
              </Text>
            </View>
          ) : netDeficitAchieved === 0 ? (
            <View style={[styles.goalStatusBadge, { backgroundColor: t.heroChipBg }]}>
              <Text style={[styles.goalStatusBadgeText, { color: t.heroSub }]}>
                ⚖️ Maintenance Balanced (0 kcal)
              </Text>
            </View>
          ) : (
            <View style={[styles.goalStatusBadge, { backgroundColor: t.dangerTint }]}>
              <Text style={[styles.goalStatusBadgeText, { color: t.danger }]}>
                ▲ Calorie Surplus: +{Math.abs(netDeficitAchieved).toLocaleString()} kcal
              </Text>
            </View>
          )}
          <Text style={styles.goalBurnSub}>
            Est. Total Burn: {totalDayBurn.toLocaleString()} kcal
          </Text>
        </View>

        {/* 3 Macro Progress Columns */}
        <View style={styles.macroGrid}>
          <View style={styles.macroCol}>
            <View style={styles.macroColHead}>
              <Text style={styles.macroLabel}>Protein</Text>
              <Text style={[styles.macroPct, { color: '#34d399' }]}>{proteinPct}%</Text>
            </View>
            <Text style={styles.macroVal}>
              {Math.round(protein)}<Text style={styles.macroTarget}>/{targetProtein}g</Text>
            </Text>
            <View style={styles.heroTrack}>
              <View style={[styles.heroFill, { width: `${proteinPct}%`, backgroundColor: '#10b981' }]} />
            </View>
          </View>

          <View style={styles.macroCol}>
            <View style={styles.macroColHead}>
              <Text style={styles.macroLabel}>Carbs</Text>
              <Text style={[styles.macroPct, { color: '#38bdf8' }]}>{carbsPct}%</Text>
            </View>
            <Text style={styles.macroVal}>
              {Math.round(carbs)}<Text style={styles.macroTarget}>/{targetCarbs}g</Text>
            </Text>
            <View style={styles.heroTrack}>
              <View style={[styles.heroFill, { width: `${carbsPct}%`, backgroundColor: '#38bdf8' }]} />
            </View>
          </View>

          <View style={styles.macroCol}>
            <View style={styles.macroColHead}>
              <Text style={styles.macroLabel}>Fat</Text>
              <Text style={[styles.macroPct, { color: '#fbbf24' }]}>{fatPct}%</Text>
            </View>
            <Text style={styles.macroVal}>
              {Math.round(fat)}<Text style={styles.macroTarget}>/{targetFat}g</Text>
            </Text>
            <View style={styles.heroTrack}>
              <View style={[styles.heroFill, { width: `${fatPct}%`, backgroundColor: '#f59e0b' }]} />
            </View>
          </View>
        </View>

        <View style={styles.microRow}>
          <Text style={styles.microText}>Fiber: {Math.round(fiber)}g</Text>
          <Text style={[styles.microText, sodium > sodiumLimit && { color: '#fca5a5' }]}>
            Sodium: {Math.round(sodium).toLocaleString()} / {sodiumLimit.toLocaleString()} mg
          </Text>
          <Text style={styles.microText}>Water: {dayData.water || 0} mL</Text>
        </View>
      </View>

      {/* Quick Action Bar */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickActionScroll}>
        {MEAL_META.map(m => (
          <TouchableOpacity
            key={m.key}
            style={styles.quickActionPill}
            onPress={() => { setActiveMeal(m.key); setModalVisible(true); }}
          >
            <Text style={styles.quickActionText}>{m.icon} + {m.title}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={[styles.quickActionPill, { backgroundColor: t.infoTint, borderColor: t.infoBorder }]}
          onPress={() => setExerciseModalVisible(true)}
        >
          <Text style={[styles.quickActionText, { color: t.info }]}>🏃 + Exercise</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickActionPill, { backgroundColor: t.cyanTint, borderColor: t.cyanBorder }]}
          onPress={() => handleAddWater(250)}
        >
          <Text style={[styles.quickActionText, { color: t.info }]}>💧 +250mL</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Food & Macros Pie Graphs */}
      <View style={styles.card}>
        <View style={styles.pieCardHead}>
          <Text style={styles.cardTitle}>🥧 Food & Macros Breakdown</Text>
          <Text style={styles.cardSub}>{totalFoodCal.toLocaleString()} kcal logged</Text>
        </View>

        <View style={styles.pieSplitRow}>
          {/* Food by Meal Pie */}
          <View style={styles.pieCol}>
            <Text style={styles.pieColTitle}>Food by Meal</Text>
            <PieChart
              data={mealPieData}
              size={104}
              donutHoleRatio={0.38}
              centerTitle={`${totalMealPieKcal}`}
              centerSub="kcal"
            />
            <View style={styles.pieLegendList}>
              {mealPieData.map(m => {
                const pct = totalMealPieKcal > 0 ? Math.round((m.value / totalMealPieKcal) * 100) : 0;
                return (
                  <View key={m.key} style={styles.pieLegendRow}>
                    <View style={[styles.pieLegendDot, { backgroundColor: m.color }]} />
                    <Text style={styles.pieLegendName} numberOfLines={1}>{m.label}</Text>
                    <Text style={styles.pieLegendVal}>{pct}% ({m.value})</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.pieColDivider} />

          {/* Macros Calorie Pie */}
          <View style={styles.pieCol}>
            <Text style={styles.pieColTitle}>Macros Split</Text>
            <PieChart
              data={macroPieData}
              size={104}
              donutHoleRatio={0.38}
              centerTitle={`${Math.round(protein + carbs + fat)}g`}
              centerSub="macros"
            />
            <View style={styles.pieLegendList}>
              {macroPieData.map(m => {
                const pct = totalMacroKcal > 0 ? Math.round((m.value / totalMacroKcal) * 100) : 0;
                return (
                  <View key={m.key} style={styles.pieLegendRow}>
                    <View style={[styles.pieLegendDot, { backgroundColor: m.color }]} />
                    <Text style={styles.pieLegendName}>{m.label}</Text>
                    <Text style={styles.pieLegendVal}>{pct}% ({m.grams}g)</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </View>

      {/* Collapsible Meal Sections */}
      {MEAL_META.map(({ key, title, icon, accent }) => {
        const items = dayData.meals?.[key] || [];
        const mealCal = items.reduce((sum, item) => sum + (item.calories || 0), 0);
        const mealP = Math.round(items.reduce((sum, item) => sum + (item.protein || 0), 0));
        const mealC = Math.round(items.reduce((sum, item) => sum + (item.carbs || 0), 0));
        const mealF = Math.round(items.reduce((sum, item) => sum + (item.fat || 0), 0));
        const canCopyYesterday = items.length === 0 && (yesterdayData?.meals?.[key]?.length || 0) > 0;
        const isExpanded = Boolean(expandedMeals[key]);

        return (
          <View key={key} style={[styles.mealCard, { borderLeftColor: accent, borderLeftWidth: 4 }]}>
            <View style={[styles.mealHeader, !isExpanded && { marginBottom: 0 }]}>
              <TouchableOpacity
                style={styles.mealDropdownTrigger}
                onPress={() => toggleMealSection(key)}
                activeOpacity={0.7}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.mealChevron}>{isExpanded ? '▾' : '▸'}</Text>
                  <Text style={styles.mealTitle}>{icon} {title}</Text>
                  <View style={styles.mealCalBadge}>
                    <Text style={styles.mealCalBadgeText}>{mealCal} kcal</Text>
                  </View>
                </View>
                <Text style={styles.mealMacroSummary}>
                  {items.length > 0
                    ? `P ${mealP}g • C ${mealC}g • F ${mealF}g • ${items.length} ${items.length === 1 ? 'item' : 'items'} (tap to ${isExpanded ? 'hide' : 'view'})`
                    : (isExpanded ? 'Empty — add food below' : 'No foods logged • Tap to open')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => { setActiveMeal(key); setModalVisible(true); }}
              >
                <Text style={styles.addBtnText}>+ Add</Text>
              </TouchableOpacity>
            </View>

            {isExpanded && (
              <View style={styles.mealBody}>
                {items.length === 0 ? (
                  <View style={styles.emptyMealRow}>
                    <Text style={styles.emptyText}>No {title.toLowerCase()} logged.</Text>
                    {canCopyYesterday && (
                      <TouchableOpacity
                        style={styles.copyYesterdayBtn}
                        onPress={() => handleCopyMealFromYesterday(key)}
                      >
                        <Text style={styles.copyYesterdayText}>↻ Copy Yesterday</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : (
                  items.map((item, idx) => (
                    <TouchableOpacity
                      key={item.id || idx}
                      style={[styles.foodRow, idx === items.length - 1 && { borderBottomWidth: 0 }]}
                      onPress={() => openEditFood(key, idx, item)}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.foodName}>{item.name} <Text style={styles.editTapHint}>✎</Text></Text>
                        <Text style={styles.foodServing}>{item.serving || '1 serving'}</Text>
                        <View style={styles.macroTagRow}>
                          <Text style={[styles.macroTag, { backgroundColor: t.macroPBg, color: t.macroPTxt }]}>P {item.protein}g</Text>
                          <Text style={[styles.macroTag, { backgroundColor: t.macroCBg, color: t.macroCTxt }]}>C {item.carbs}g</Text>
                          <Text style={[styles.macroTag, { backgroundColor: t.macroFBg, color: t.macroFTxt }]}>F {item.fat}g</Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <Text style={styles.foodCal}>{item.calories} kcal</Text>
                        <TouchableOpacity onPress={() => handleDeleteFood(key, idx)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                          <Text style={styles.deleteFoodText}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
                {items.length > 0 && (
                  <View style={styles.mealFooterBar}>
                    <Text style={styles.mealFooterHint}>Tap any food to edit portion</Text>
                    <TouchableOpacity
                      style={styles.saveFavBtn}
                      onPress={() => handleSaveMealAsFavorite(key, title)}
                    >
                      <Text style={styles.saveFavBtnText}>★ Save Combo</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}

      {/* Exercise & Apple Health Activity Card */}
      <View style={styles.card}>
        <View style={styles.mealHeader}>
          <View>
            <Text style={styles.cardTitle}>🏃 Exercise & Activity</Text>
            <Text style={styles.cardSub}>Total burn credited: {burnCal} kcal</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {isHealthConnected && (
              <TouchableOpacity
                style={[styles.addBtn, { backgroundColor: '#fff1f2' }]}
                onPress={handleSyncHealthDay}
              >
                <Text style={[styles.addBtnText, { color: '#be123c' }]}>♥ Sync</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: '#eff6ff' }]}
              onPress={() => setExerciseModalVisible(true)}
            >
              <Text style={[styles.addBtnText, { color: '#2563eb' }]}>+ Log</Text>
            </TouchableOpacity>
          </View>
        </View>

        {(isHealthConnected || healthSteps > 0 || healthActiveCal > 0) && (
          <View style={styles.healthStrip}>
            <Text style={styles.healthStripTitle}>🍎 Apple Health</Text>
            <Text style={styles.healthStripStats}>
              {healthSteps.toLocaleString()} steps • {healthActiveCal} kcal{healthDistance > 0 ? ` • ${healthDistance} mi` : ''}{healthExerciseMins > 0 ? ` • ${healthExerciseMins}m` : ''}
            </Text>
          </View>
        )}

        {(dayData.exercises || []).length === 0 ? (
          <Text style={styles.emptyText}>No manual workouts logged for this day.</Text>
        ) : (
          (dayData.exercises || []).map((ex, idx) => (
            <View key={ex.id || idx} style={[styles.foodRow, idx === (dayData.exercises || []).length - 1 && { borderBottomWidth: 0 }]}>
              <View>
                <Text style={styles.foodName}>{ex.name}</Text>
                <Text style={styles.foodServing}>{ex.duration} mins</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[styles.foodCal, { color: '#2563eb' }]}>-{ex.calories} kcal</Text>
                <TouchableOpacity onPress={() => handleDeleteExercise(idx)}>
                  <Text style={styles.deleteFoodText}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Hydration Card */}
      <View style={styles.card}>
        <View style={styles.mealHeader}>
          <View>
            <Text style={styles.cardTitle}>💧 Hydration Tracker</Text>
            <Text style={styles.cardSub}>
              {dayData.water || 0} / {waterTarget} mL ({waterPct}%)
            </Text>
          </View>
          <Text style={styles.waterGlassesBadge}>{Math.round((dayData.water || 0) / 250)} cups</Text>
        </View>

        <View style={styles.waterBarBg}>
          <View style={[styles.waterBarFill, { width: `${waterPct}%` }]} />
        </View>

        <View style={styles.waterBtnRow}>
          <TouchableOpacity style={styles.waterBtn} onPress={() => handleAddWater(250)}>
            <Text style={styles.waterBtnText}>+250 mL</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.waterBtn} onPress={() => handleAddWater(500)}>
            <Text style={styles.waterBtnText}>+500 mL</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.waterBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => handleAddWater(-250)}>
            <Text style={[styles.waterBtnText, { color: '#64748b' }]}>-250 mL</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Food Logger Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Log to {activeMeal.toUpperCase()}</Text>
            <TouchableOpacity style={styles.donePill} onPress={() => setModalVisible(false)}>
              <Text style={styles.closeBtn}>Done</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.modalTabRow}>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'search' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('search')}
            >
              <Text style={[styles.modalTabText, activeTab === 'search' ? styles.modalTabTextActive : null]}>
                🔍 Search
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'favorites' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('favorites')}
            >
              <Text style={[styles.modalTabText, activeTab === 'favorites' ? styles.modalTabTextActive : null]}>
                ★ Saved ({favoriteMeals.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'ai' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('ai')}
            >
              <Text style={[styles.modalTabText, activeTab === 'ai' ? styles.modalTabTextActive : null]}>
                ✨ AI Log
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'custom' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('custom')}
            >
              <Text style={[styles.modalTabText, activeTab === 'custom' ? styles.modalTabTextActive : null]}>
                ✏️ Custom
              </Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'favorites' ? (
            <ScrollView style={{ flex: 1, paddingTop: 6 }}>
              {favoriteMeals.length === 0 ? (
                <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#475569' }}>No saved favorite combos yet</Text>
                  <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, textAlign: 'center', lineHeight: 18 }}>
                    Expand any logged meal in Diary and tap "★ Save Combo" to save recurring meals for 1-tap logging.
                  </Text>
                </View>
              ) : (
                favoriteMeals.map(combo => (
                  <View key={combo.id} style={styles.favComboCard}>
                    <TouchableOpacity style={{ flex: 1, paddingRight: 10 }} onPress={() => handleAddFavoriteCombo(combo)}>
                      <Text style={styles.dbName}>★ {combo.name}</Text>
                      <Text style={styles.dbSub}>
                        {combo.totalCalories} kcal • {combo.items.map(i => i.name).slice(0, 3).join(', ')}
                      </Text>
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                      <TouchableOpacity style={styles.addBtn} onPress={() => handleAddFavoriteCombo(combo)}>
                        <Text style={styles.addBtnText}>+ Add</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeleteFavoriteCombo(combo.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={styles.deleteFoodText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          ) : activeTab === 'ai' ? (
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
            <ScrollView style={{ flex: 1, paddingTop: 6 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.cardDescText}>
                Describe what you ate in plain English (e.g., "2 hard boiled eggs, 1 cup jasmine rice, and 4 oz grilled chicken") and NutriTrack will break it down into calories and macros.
              </Text>
              <TextInput
                style={[styles.modalInput, { minHeight: 84, textAlignVertical: 'top', marginTop: 8 }]}
                multiline
                placeholder="2 hard boiled eggs and 1 cup oatmeal..."
                value={aiMealText}
                onChangeText={setAiMealText}
              />
              <TouchableOpacity
                style={[styles.btn, { marginTop: 10, backgroundColor: '#0f172a' }]}
                onPress={handleParseAiMeal}
                disabled={aiParsing || !aiMealText.trim()}
              >
                <Text style={styles.btnText}>{aiParsing ? 'Parsing Meal...' : '✨ Parse Meal Items'}</Text>
              </TouchableOpacity>

              {!!aiParseNotice && (
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669', marginTop: 10 }}>{aiParseNotice}</Text>
              )}

              {aiParsedItems.length > 0 && (
                <View style={{ marginTop: 12 }}>
                  {aiParsedItems.map((item, idx) => (
                    <View key={item.id || idx} style={styles.dbItem}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={styles.dbName}>{item.name}</Text>
                        <Text style={styles.dbSub}>{item.serving}</Text>
                        <Text style={styles.dbNutrients}>
                          P {item.protein}g • C {item.carbs}g • F {item.fat}g
                        </Text>
                      </View>
                      <Text style={styles.dbCal}>{item.calories} kcal</Text>
                    </View>
                  ))}
                  <TouchableOpacity style={[styles.btn, { marginTop: 14, marginBottom: 24 }]} onPress={handleLogParsedAiItems}>
                    <Text style={styles.btnText}>+ Add All ({aiParsedItems.length}) to {activeMeal.toUpperCase()}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
            </KeyboardAvoidingView>
          ) : activeTab === 'search' ? (
            <>
              <View style={styles.usdaStatusBanner}>
                <Text style={styles.usdaStatusText}>
                  🏛️ <Text style={{ fontWeight: '700' }}>USDA FoodData Central Active</Text> • Brand & Whole Foods
                </Text>
              </View>

              <View style={styles.portionRow}>
                <Text style={styles.portionLabel}>Portion:</Text>
                {[0.5, 1, 1.5, 2].map(p => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.portionChip, portionMultiplier === p ? styles.portionChipActive : null]}
                    onPress={() => setPortionMultiplier(p)}
                  >
                    <Text style={[styles.portionChipText, portionMultiplier === p ? styles.portionChipTextActive : null]}>
                      {p}x
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TextInput
                  style={[styles.searchInput, { flex: 1, marginBottom: 0 }]}
                  placeholder="Search chicken, greek yogurt, rice, Tyson..."
                  value={searchQuery}
                  onChangeText={(txt) => handlePerformUSDASearch(txt)}
                  returnKeyType="search"
                  onSubmitEditing={() => handlePerformUSDASearch(searchQuery)}
                />
                <TouchableOpacity
                  style={styles.searchSubmitBtn}
                  onPress={() => handlePerformUSDASearch(searchQuery)}
                  disabled={searchingUSDA}
                >
                  {searchingUSDA ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.searchSubmitText}>Search</Text>
                  )}
                </TouchableOpacity>
              </View>

              {searchError ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{searchError}</Text>
                  <Text style={styles.errorBannerSub}>Showing local brand & staple food matches below:</Text>
                </View>
              ) : null}

              {usdaResults.length === 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                  {CATEGORIES.map(cat => (
                    <TouchableOpacity
                      key={cat.key}
                      style={[styles.catChip, selectedCategory === cat.key ? styles.catChipActive : null]}
                      onPress={() => setSelectedCategory(cat.key)}
                    >
                      <Text style={[styles.catChipText, selectedCategory === cat.key ? styles.catChipTextActive : null]}>
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {usdaResults.length > 0 && (
                <View style={styles.resultsNoticeRow}>
                  <Text style={styles.resultsNoticeText}>Found {usdaResults.length} USDA verified results</Text>
                  <TouchableOpacity onPress={() => { setUsdaResults([]); setSearchQuery(''); }}>
                    <Text style={{ fontSize: 11, color: '#059669', fontWeight: '700' }}>Clear</Text>
                  </TouchableOpacity>
                </View>
              )}

              <FlatList
                data={displayList}
                keyExtractor={(item, idx) => item.id || String(idx)}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <View style={{ alignItems: 'center', paddingVertical: 30 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: '#64748b' }}>No foods found</Text>
                    <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 4, textAlign: 'center', paddingHorizontal: 20 }}>
                      Try typing another keyword or add a custom food item.
                    </Text>
                    <TouchableOpacity style={[styles.addBtn, { marginTop: 14 }]} onPress={() => setActiveTab('custom')}>
                      <Text style={styles.addBtnText}>+ Add Custom Food</Text>
                    </TouchableOpacity>
                  </View>
                }
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.dbItem} onPress={() => handleAddFood(item)}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.dbName}>{item.name}</Text>
                      <Text style={styles.dbSub}>{item.brand} • {item.serving}</Text>
                      <Text style={styles.dbNutrients}>
                        C: {Math.round(item.carbs * portionMultiplier)}g | P: {Math.round(item.protein * portionMultiplier)}g | F: {Math.round(item.fat * portionMultiplier)}g
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.dbCal}>{Math.round(item.calories * portionMultiplier)} kcal</Text>
                      <Text style={styles.addTapText}>+ Add</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            </>
          ) : (
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
            <ScrollView style={{ flex: 1, paddingTop: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Food Name</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Homemade Chicken Soup, Protein Smoothie"
                value={customName}
                onChangeText={setCustomName}
              />

              <Text style={styles.inputLabel}>Calories (kcal)</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                placeholder="e.g. 450"
                value={customCalories}
                onChangeText={setCustomCalories}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Protein (g)</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    placeholder="35"
                    value={customProtein}
                    onChangeText={setCustomProtein}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Carbs (g)</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    placeholder="40"
                    value={customCarbs}
                    onChangeText={setCustomCarbs}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Fat (g)</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    placeholder="12"
                    value={customFat}
                    onChangeText={setCustomFat}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Serving Description</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. 1 bowl, 1 slice, 200g"
                value={customServing}
                onChangeText={setCustomServing}
              />

              <TouchableOpacity style={[styles.btn, { marginTop: 20, marginBottom: 24 }]} onPress={handleAddCustomFood}>
                <Text style={styles.btnText}>Add to {activeMeal.toUpperCase()}</Text>
              </TouchableOpacity>
            </ScrollView>
            </KeyboardAvoidingView>
          )}
        </SafeAreaView>
      </Modal>

      {/* Exercise Logger Modal */}
      <Modal visible={exerciseModalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          style={styles.exModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.exModalContent}>
            <Text style={styles.modalTitle}>Log Exercise</Text>
            <Text style={styles.inputLabel}>Exercise Name</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. Running, Cycling, Weightlifting"
              value={exerciseName}
              onChangeText={setExerciseName}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Duration (mins)</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={exerciseDuration}
                  onChangeText={setExerciseDuration}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Calories Burned</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={exerciseCalories}
                  onChangeText={setExerciseCalories}
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#f1f5f9' }]}
                onPress={() => setExerciseModalVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: '#64748b' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#2563eb' }]}
                onPress={handleAddExercise}
              >
                <Text style={styles.modalBtnText}>Log Burn</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <CalendarPickerModal
        visible={calendarOpen}
        selectedDate={selectedDate}
        todayStr={todayStr}
        loggedDatesMap={appState?.days || {}}
        onSelectDate={setSelectedDate}
        onClose={() => setCalendarOpen(false)}
      />

      {/* Edit Logged Food Modal */}
      <Modal visible={Boolean(editingTarget)} animationType="fade" transparent={true} onRequestClose={() => setEditingTarget(null)}>
        <KeyboardAvoidingView
          style={styles.exModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.exModalContent}>
            <Text style={styles.modalTitle}>Edit Logged Food</Text>

            <View style={[styles.portionRow, { marginTop: 10, marginBottom: 4 }]}>
              <Text style={styles.portionLabel}>Scale:</Text>
              {[0.5, 1, 1.5, 2].map(mult => (
                <TouchableOpacity
                  key={mult}
                  style={[styles.portionChip, editScale === mult && styles.portionChipActive]}
                  onPress={() => applyEditScale(mult)}
                >
                  <Text style={[styles.portionChipText, editScale === mult && styles.portionChipTextActive]}>
                    {mult}x
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Food Name</Text>
            <TextInput style={styles.modalInput} value={editName} onChangeText={setEditName} />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Serving</Text>
                <TextInput style={styles.modalInput} value={editServing} onChangeText={setEditServing} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Calories</Text>
                <TextInput style={styles.modalInput} keyboardType="numeric" value={editCalories} onChangeText={setEditCalories} />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Protein (g)</Text>
                <TextInput style={styles.modalInput} keyboardType="decimal-pad" value={editProtein} onChangeText={setEditProtein} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Carbs (g)</Text>
                <TextInput style={styles.modalInput} keyboardType="decimal-pad" value={editCarbs} onChangeText={setEditCarbs} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Fat (g)</Text>
                <TextInput style={styles.modalInput} keyboardType="decimal-pad" value={editFat} onChangeText={setEditFat} />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: t.dangerTint }]}
                onPress={handleDeleteEditedFood}
              >
                <Text style={[styles.modalBtnText, { color: t.danger }]}>Delete</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: t.cardSoft }]}
                onPress={() => setEditingTarget(null)}
              >
                <Text style={[styles.modalBtnText, { color: t.textMuted }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: t.accent }]}
                onPress={handleSaveEditedFood}
              >
                <Text style={styles.modalBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const createStyles = (t) => StyleSheet.create({
  container: { flex: 1, backgroundColor: t.bg, padding: 14 },

  dateCard: {
    backgroundColor: t.card,
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: t.border
  },
  dateTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  dateArrowBtn: { backgroundColor: t.cardAlt, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: t.border },
  dateArrowText: { fontSize: 13, color: t.accent, fontWeight: '800' },
  calendarBtn: { backgroundColor: t.accentTint, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: t.accentBorder },
  calendarBtnText: { fontSize: 13 },
  dateCenter: { alignItems: 'center' },
  dateTitle: { fontSize: 15, fontWeight: '800', color: t.text },
  dateSub: { fontSize: 11, color: t.textSubtle, marginTop: 1 },
  weekStrip: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  dayPill: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 12, backgroundColor: t.cardAlt },
  dayPillActive: { backgroundColor: t.selectedPill },
  dayPillLetter: { fontSize: 10, fontWeight: '700', color: t.textSubtle },
  dayPillNum: { fontSize: 13, fontWeight: '800', color: t.textSecondary, marginTop: 1 },
  dayPillTextActive: { color: '#ffffff' },
  dayDot: { width: 5, height: 5, borderRadius: 3, marginTop: 3, backgroundColor: 'transparent' },

  heroCard: { backgroundColor: t.heroCard, borderRadius: 22, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: t.heroBorder },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroEyebrow: { fontSize: 10, fontWeight: '800', color: t.heroMuted, letterSpacing: 1 },
  heroCalBig: { fontSize: 34, fontWeight: '800', color: t.heroText },
  heroCalUnit: { fontSize: 15, fontWeight: '700', color: t.heroMuted },
  equationChipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  eqChipText: { fontSize: 11, fontWeight: '700', color: t.heroSub },
  eqChipSep: { fontSize: 11, color: t.textSubtle },
  goalStatusStrip: { marginTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  goalStatusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  goalStatusBadgeText: { fontSize: 11, fontWeight: '800' },
  goalBurnSub: { fontSize: 11, fontWeight: '600', color: t.heroMuted },

  macroGrid: { flexDirection: 'row', gap: 10, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.border },
  macroCol: { flex: 1 },
  macroColHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  macroLabel: { fontSize: 11, fontWeight: '700', color: t.heroMuted },
  macroPct: { fontSize: 11, fontWeight: '800' },
  macroVal: { fontSize: 15, fontWeight: '800', color: t.heroText, marginTop: 2 },
  macroTarget: { fontSize: 11, fontWeight: '600', color: t.heroMuted },
  heroTrack: { height: 6, backgroundColor: t.heroTrack, borderRadius: 3, overflow: 'hidden', marginTop: 5 },
  heroFill: { height: '100%', borderRadius: 3 },
  microRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border },
  microText: { fontSize: 11, fontWeight: '600', color: t.heroSub },

  quickActionScroll: { flexDirection: 'row', marginBottom: 12, maxHeight: 38 },
  quickActionPill: {
    backgroundColor: t.card,
    borderWidth: 1,
    borderColor: t.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    marginRight: 8
  },
  quickActionText: { fontSize: 12, fontWeight: '700', color: t.text },

  mealCard: {
    backgroundColor: t.card,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: t.border
  },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  mealDropdownTrigger: { flex: 1, paddingRight: 10 },
  mealChevron: { fontSize: 13, fontWeight: '800', color: t.textMuted, width: 14 },
  mealBody: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: t.border },
  mealTitle: { fontSize: 15, fontWeight: '800', color: t.text },
  mealCalBadge: { backgroundColor: t.cardSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  mealCalBadgeText: { fontSize: 11, fontWeight: '800', color: t.textSecondary },
  mealMacroSummary: { fontSize: 11, color: t.textMuted, marginTop: 2, fontWeight: '600' },
  addBtn: { backgroundColor: t.accentTint, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10 },
  addBtnText: { color: t.accent, fontSize: 12, fontWeight: '800' },
  emptyMealRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  emptyText: { fontSize: 12, color: t.textSubtle, fontStyle: 'italic', paddingVertical: 4 },
  copyYesterdayBtn: { backgroundColor: t.cardAlt, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: t.border },
  copyYesterdayText: { fontSize: 11, fontWeight: '700', color: t.info },

  foodRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.border },
  foodName: { fontSize: 13, fontWeight: '700', color: t.text },
  foodServing: { fontSize: 11, color: t.textMuted, marginTop: 1 },
  macroTagRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  macroTag: { fontSize: 10, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  foodCal: { fontSize: 13, fontWeight: '800', color: t.text },
  deleteFoodText: { fontSize: 13, color: t.textSubtle, fontWeight: '700', paddingHorizontal: 4 },

  card: { backgroundColor: t.card, borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: t.border },
  cardTitle: { fontSize: 15, fontWeight: '800', color: t.text },
  cardSub: { fontSize: 11, fontWeight: '600', color: t.textMuted, marginTop: 1 },

  healthStrip: {
    backgroundColor: t.roseTint,
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  healthStripTitle: { fontSize: 12, fontWeight: '800', color: t.roseText },
  healthStripStats: { fontSize: 11, fontWeight: '600', color: t.roseText },

  waterGlassesBadge: { backgroundColor: t.infoTint, color: t.info, fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  waterBarBg: { height: 8, backgroundColor: t.infoTint, borderRadius: 4, overflow: 'hidden', marginBottom: 10 },
  waterBarFill: { height: '100%', backgroundColor: t.info, borderRadius: 4 },
  waterBtnRow: { flexDirection: 'row', gap: 8 },
  waterBtn: { flex: 1, backgroundColor: t.infoTint, paddingVertical: 9, alignItems: 'center', borderRadius: 10 },
  waterBtnText: { color: t.info, fontWeight: '800', fontSize: 12 },

  modalContainer: { flex: 1, backgroundColor: t.bg, paddingHorizontal: 16, paddingTop: 12 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingTop: 6 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: t.text },
  donePill: { backgroundColor: t.accentTint, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  closeBtn: { fontSize: 13, color: t.accent, fontWeight: '800' },
  modalTabRow: { flexDirection: 'row', backgroundColor: t.cardSoft, borderRadius: 12, padding: 3, marginBottom: 12 },
  modalTab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 9 },
  modalTabActive: { backgroundColor: t.card },
  modalTabText: { fontSize: 12, fontWeight: '700', color: t.textMuted },
  modalTabTextActive: { color: t.accent },
  usdaStatusBanner: { backgroundColor: t.accentTint, padding: 8, borderRadius: 10, marginBottom: 10, borderWidth: 1, borderColor: t.accentBorder },
  usdaStatusText: { fontSize: 11, color: t.macroPTxt, textAlign: 'center' },
  portionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  portionLabel: { fontSize: 12, fontWeight: '700', color: t.textMuted },
  portionChip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: t.cardSoft },
  portionChipActive: { backgroundColor: t.accent },
  portionChipText: { fontSize: 12, fontWeight: '700', color: t.textMuted },
  portionChipTextActive: { color: '#ffffff' },
  searchInput: { backgroundColor: t.inputBg, color: t.inputText, padding: 12, borderRadius: 12, fontSize: 14 },
  searchSubmitBtn: { backgroundColor: t.accent, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12 },
  searchSubmitText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  catScroll: { flexDirection: 'row', marginBottom: 10, maxHeight: 34 },
  catChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: t.cardAlt, marginRight: 6, borderWidth: 1, borderColor: t.border },
  catChipActive: { backgroundColor: t.accentTint, borderColor: t.accentBright },
  catChipText: { fontSize: 11, fontWeight: '600', color: t.textMuted },
  catChipTextActive: { color: t.accent, fontWeight: '700' },
  resultsNoticeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: t.cardSoft, padding: 8, borderRadius: 8, marginBottom: 8 },
  resultsNoticeText: { fontSize: 11, color: t.textSecondary, fontWeight: '600' },
  dbItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.border },
  dbName: { fontSize: 14, fontWeight: '700', color: t.text },
  dbSub: { fontSize: 12, color: t.textMuted, marginTop: 2 },
  dbNutrients: { fontSize: 11, color: t.accent, marginTop: 2, fontWeight: '600' },
  dbCal: { fontSize: 14, fontWeight: '800', color: t.text },
  addTapText: { fontSize: 10, color: t.accent, fontWeight: '800', marginTop: 2 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: t.textSecondary, marginTop: 10, marginBottom: 4 },
  modalInput: { backgroundColor: t.inputBg, color: t.inputText, padding: 12, borderRadius: 10, fontSize: 14 },
  btn: { backgroundColor: t.accent, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  exModalOverlay: { flex: 1, backgroundColor: t.overlay, justifyContent: 'center', padding: 20 },
  exModalContent: { backgroundColor: t.card, borderRadius: 18, padding: 20, borderWidth: 1, borderColor: t.border },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  modalBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  pieCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  pieSplitRow: { flexDirection: 'row', alignItems: 'flex-start' },
  pieCol: { flex: 1, alignItems: 'center' },
  pieColDivider: { width: 1, alignSelf: 'stretch', backgroundColor: t.border, marginHorizontal: 10 },
  pieColTitle: { fontSize: 12, fontWeight: '800', color: t.textSecondary, marginBottom: 8 },
  pieLegendList: { width: '100%', marginTop: 10, gap: 4 },
  pieLegendRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pieLegendDot: { width: 8, height: 8, borderRadius: 4 },
  pieLegendName: { flex: 1, fontSize: 11, fontWeight: '600', color: t.textMuted },
  pieLegendVal: { fontSize: 11, fontWeight: '700', color: t.text },

  errorBanner: { backgroundColor: t.warnTint, padding: 10, borderRadius: 8, marginBottom: 10, borderWidth: 1, borderColor: t.warnBorder },
  errorBannerText: { fontSize: 11, color: t.warn, fontWeight: '700' },
  errorBannerSub: { fontSize: 11, color: t.warn, marginTop: 2 },

  toastBanner: { backgroundColor: t.accent, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 10 },
  toastText: { color: '#ffffff', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  editTapHint: { fontSize: 11, color: t.textSubtle },
  mealFooterBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.border },
  mealFooterHint: { fontSize: 11, color: t.textSubtle, fontStyle: 'italic' },
  saveFavBtn: { backgroundColor: t.warnTint, borderWidth: 1, borderColor: t.warnBorder, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  saveFavBtnText: { fontSize: 11, fontWeight: '800', color: t.warn },
  favComboCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.border },
  cardDescText: { fontSize: 12, color: t.textMuted, lineHeight: 18 }
});
