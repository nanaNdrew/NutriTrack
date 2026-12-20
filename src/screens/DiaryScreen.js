import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Modal, TextInput, FlatList, ActivityIndicator } from 'react-native';
import { VERIFIED_FOOD_DB } from '../constants/foodDb';
import { searchUSDAFoods, DEFAULT_USDA_KEY } from '../services/usdaFoodApi';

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

export default function DiaryScreen({ appState, saveState }) {
  const getTodayStr = () => new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState(getTodayStr());

  const userProfile = appState?.userProfile || {};
  const usdaApiKey = (userProfile.usdaApiKey && userProfile.usdaApiKey !== 'DEMO_KEY')
    ? userProfile.usdaApiKey
    : DEFAULT_USDA_KEY;

  const [modalVisible, setModalVisible] = useState(false);
  const [exerciseModalVisible, setExerciseModalVisible] = useState(false);
  const [activeMeal, setActiveMeal] = useState('breakfast');
  const [activeTab, setActiveTab] = useState('search'); // 'search' or 'custom'
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [portionMultiplier, setPortionMultiplier] = useState(1);

  // Live USDA search state
  const [searchingUSDA, setSearchingUSDA] = useState(false);
  const [usdaResults, setUsdaResults] = useState([]);
  const [searchError, setSearchError] = useState('');

  // Custom food inputs
  const [customName, setCustomName] = useState('');
  const [customCalories, setCustomCalories] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [customServing, setCustomServing] = useState('1 serving');

  // Exercise modal state
  const [exerciseName, setExerciseName] = useState('');
  const [exerciseDuration, setExerciseDuration] = useState('30');
  const [exerciseCalories, setExerciseCalories] = useState('150');

  const shiftDate = (days) => {
    const current = new Date(selectedDate + 'T12:00:00');
    current.setDate(current.getDate() + days);
    setSelectedDate(current.toISOString().split('T')[0]);
  };

  const formatDateDisplay = (dateStr) => {
    const todayStr = getTodayStr();
    if (dateStr === todayStr) return 'Today';
    const yesterday = new Date(todayStr + 'T12:00:00');
    yesterday.setDate(yesterday.getDate() - 1);
    if (dateStr === yesterday.toISOString().split('T')[0]) return 'Yesterday';
    const tomorrow = new Date(todayStr + 'T12:00:00');
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (dateStr === tomorrow.toISOString().split('T')[0]) return 'Tomorrow';
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const dayData = appState?.days?.[selectedDate] ||
    (selectedDate === getTodayStr() ? appState?.days?.['today'] : null) ||
    { water: 0, meals: { breakfast: [], lunch: [], dinner: [], snacks: [] }, exercises: [] };

  const getEnsuredDayState = (stateObj) => {
    const updated = { ...stateObj, days: { ...(stateObj.days || {}) } };
    if (!updated.days[selectedDate]) {
      updated.days[selectedDate] = JSON.parse(JSON.stringify(dayData));
    }
    return updated;
  };

  let totalFoodCal = 0, carbs = 0, protein = 0, fat = 0, fiber = 0, sodium = 0;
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

  let burnCal = 0;
  (dayData.exercises || []).forEach(e => { burnCal += e.calories || 0; });

  const budget = userProfile?.calorieBudget || 2000;
  const netIntake = totalFoodCal - burnCal;
  const left = budget - netIntake;
  const waterTarget = userProfile?.waterTarget || 2500;

  // Macro Target Calculations
  const macroRatios = userProfile?.macroRatios || { carbs: 45, protein: 30, fat: 25 };
  const targetCarbs = Math.round((budget * (macroRatios.carbs / 100)) / 4);
  const targetProtein = Math.round((budget * (macroRatios.protein / 100)) / 4);
  const targetFat = Math.round((budget * (macroRatios.fat / 100)) / 9);

  const carbsPct = Math.min(100, Math.round((carbs / (targetCarbs || 1)) * 100));
  const proteinPct = Math.min(100, Math.round((protein / (targetProtein || 1)) * 100));
  const fatPct = Math.min(100, Math.round((fat / (targetFat || 1)) * 100));

  const handleAddWater = (amt) => {
    const updated = getEnsuredDayState(appState);
    updated.days[selectedDate].water = Math.max(0, (updated.days[selectedDate].water || 0) + amt);
    saveState(updated);
  };

  const handleAddFood = (food) => {
    const mult = portionMultiplier || 1;
    const updated = getEnsuredDayState(appState);
    if (!updated.days[selectedDate].meals[activeMeal]) {
      updated.days[selectedDate].meals[activeMeal] = [];
    }
    updated.days[selectedDate].meals[activeMeal].push({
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
    });
    saveState(updated);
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

    updated.days[selectedDate].meals[activeMeal].push({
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
    });

    saveState(updated);
    setCustomName('');
    setCustomCalories('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFat('');
    setModalVisible(false);
  };

  const handleDeleteFood = (mealKey, index) => {
    const updated = getEnsuredDayState(appState);
    updated.days[selectedDate].meals[mealKey].splice(index, 1);
    saveState(updated);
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

  // Perform Live USDA Search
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
      if (results && results.length > 0) {
        setUsdaResults(results);
      } else {
        setUsdaResults([]);
      }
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
    <ScrollView style={styles.container}>
      {/* Date Navigation Bar */}
      <View style={styles.dateBar}>
        <TouchableOpacity style={styles.dateNavBtn} onPress={() => shiftDate(-1)}>
          <Text style={styles.dateNavArrow}>◀</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dateCenter}
          onPress={() => setSelectedDate(getTodayStr())}
        >
          <Text style={styles.dateTitle}>{formatDateDisplay(selectedDate)}</Text>
          <Text style={styles.dateSub}>{selectedDate}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.dateNavBtn} onPress={() => shiftDate(1)}>
          <Text style={styles.dateNavArrow}>▶</Text>
        </TouchableOpacity>
      </View>

      {/* Calorie Equation Card */}
      <View style={styles.card}>
        <Text style={styles.cardHeader}>DAILY CALORIE BUDGET</Text>
        <View style={styles.equationRow}>
          <View style={styles.eqItem}>
            <Text style={styles.eqNumber}>{budget}</Text>
            <Text style={styles.eqLabel}>Budget</Text>
          </View>
          <Text style={styles.eqOp}>-</Text>
          <View style={styles.eqItem}>
            <Text style={[styles.eqNumber, { color: '#d97706' }]}>{totalFoodCal}</Text>
            <Text style={styles.eqLabel}>Food</Text>
          </View>
          <Text style={styles.eqOp}>+</Text>
          <View style={styles.eqItem}>
            <Text style={[styles.eqNumber, { color: '#2563eb' }]}>{burnCal}</Text>
            <Text style={styles.eqLabel}>Exercise</Text>
          </View>
          <Text style={styles.eqOp}>=</Text>
          <View style={[styles.eqItem, styles.leftBox, left < 0 ? styles.leftBoxOver : null]}>
            <Text style={[styles.eqNumber, { color: left < 0 ? '#dc2626' : '#059669' }]}>{left}</Text>
            <Text style={[styles.eqLabel, { color: left < 0 ? '#dc2626' : '#059669', fontWeight: '700' }]}>
              {left < 0 ? 'Over' : 'Left'}
            </Text>
          </View>
        </View>

        {/* Visual Macro Progress Bars */}
        <View style={styles.macroBarsContainer}>
          <View style={styles.macroBarItem}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.macroBarLabel}>Carbs: {Math.round(carbs)}g / {targetCarbs}g</Text>
              <Text style={styles.macroBarPct}>{carbsPct}%</Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${carbsPct}%`, backgroundColor: '#3b82f6' }]} />
            </View>
          </View>

          <View style={styles.macroBarItem}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.macroBarLabel}>Protein: {Math.round(protein)}g / {targetProtein}g</Text>
              <Text style={[styles.macroBarPct, { color: '#059669' }]}>{proteinPct}%</Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${proteinPct}%`, backgroundColor: '#059669' }]} />
            </View>
          </View>

          <View style={styles.macroBarItem}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.macroBarLabel}>Fat: {Math.round(fat)}g / {targetFat}g</Text>
              <Text style={styles.macroBarPct}>{fatPct}%</Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${fatPct}%`, backgroundColor: '#f59e0b' }]} />
            </View>
          </View>
        </View>
      </View>

      {/* Meals */}
      {['breakfast', 'lunch', 'dinner', 'snacks'].map(meal => {
        const items = dayData.meals?.[meal] || [];
        const mealCal = items.reduce((sum, item) => sum + (item.calories || 0), 0);
        return (
          <View key={meal} style={styles.mealCard}>
            <View style={styles.mealHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.mealTitle}>{meal.toUpperCase()}</Text>
                {mealCal > 0 && <Text style={styles.mealBadge}>{mealCal} kcal</Text>}
              </View>
              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => { setActiveMeal(meal); setModalVisible(true); }}
              >
                <Text style={styles.addBtnText}>+ Log Food</Text>
              </TouchableOpacity>
            </View>
            {items.length === 0 ? (
              <Text style={styles.emptyText}>No food logged yet.</Text>
            ) : (
              items.map((item, idx) => (
                <View key={item.id || idx} style={styles.foodRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.foodName}>{item.name}</Text>
                    <Text style={styles.foodSub}>
                      C:{item.carbs}g • P:{item.protein}g • F:{item.fat}g • {item.serving || '1 serv'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={styles.foodCal}>{item.calories} kcal</Text>
                    <TouchableOpacity onPress={() => handleDeleteFood(meal, idx)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={styles.deleteFoodText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        );
      })}

      {/* Exercise Card */}
      <View style={styles.card}>
        <View style={styles.mealHeader}>
          <Text style={styles.cardHeader}>EXERCISE BURN: {burnCal} KCAL</Text>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: '#eff6ff' }]}
            onPress={() => setExerciseModalVisible(true)}
          >
            <Text style={[styles.addBtnText, { color: '#2563eb' }]}>+ Log Exercise</Text>
          </TouchableOpacity>
        </View>

        {(dayData.exercises || []).length === 0 ? (
          <Text style={styles.emptyText}>No exercise logged for this day.</Text>
        ) : (
          (dayData.exercises || []).map((ex, idx) => (
            <View key={ex.id || idx} style={styles.foodRow}>
              <View>
                <Text style={styles.foodName}>{ex.name}</Text>
                <Text style={styles.foodSub}>{ex.duration} mins</Text>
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

      {/* Water Tracker */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Text style={styles.cardHeader}>HYDRATION TRACKER</Text>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#0284c7' }}>
            {dayData.water || 0} / {waterTarget} mL ({Math.round(((dayData.water || 0) / waterTarget) * 100)}%)
          </Text>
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

      {/* Modal for Food Logger */}
      <Modal visible={modalVisible} animationType="slide" transparent={false}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Log to {activeMeal.toUpperCase()}</Text>
            <TouchableOpacity onPress={() => setModalVisible(false)}>
              <Text style={styles.closeBtn}>Done</Text>
            </TouchableOpacity>
          </View>

          {/* Tab Switcher: Search vs Custom */}
          <View style={styles.modalTabRow}>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'search' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('search')}
            >
              <Text style={[styles.modalTabText, activeTab === 'search' ? styles.modalTabTextActive : null]}>
                🔍 USDA Search (350k+ Foods)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalTab, activeTab === 'custom' ? styles.modalTabActive : null]}
              onPress={() => setActiveTab('custom')}
            >
              <Text style={[styles.modalTabText, activeTab === 'custom' ? styles.modalTabTextActive : null]}>
                ✏️ Custom Quick Add
              </Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'search' ? (
            <>
              {/* Database Source Badge */}
              <View style={styles.usdaStatusBanner}>
                <Text style={styles.usdaStatusText}>
                  🏛️ <Text style={{ fontWeight: '700' }}>USDA FoodData Central Active</Text> • 100% Free US Government Database
                </Text>
              </View>

              {/* Portion Selector */}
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

              {/* Search input with live USDA query */}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TextInput
                  style={[styles.searchInput, { flex: 1, marginBottom: 0 }]}
                  placeholder="Search chicken, greek yogurt, rice, pizza, steak..."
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

              {/* Category Filter Chips (shown when looking at default database) */}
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
                      <Text style={styles.addTapText}>+ Tap to add</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            </>
          ) : (
            /* Custom Food Form */
            <ScrollView style={{ flex: 1, paddingTop: 10 }}>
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

              <TouchableOpacity style={[styles.btn, { marginTop: 20 }]} onPress={handleAddCustomFood}>
                <Text style={styles.btnText}>Add to {activeMeal.toUpperCase()}</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Modal for Exercise Logger */}
      <Modal visible={exerciseModalVisible} animationType="slide" transparent={true}>
        <View style={styles.exModalOverlay}>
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
        </View>
      </Modal>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 14 },
  dateBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  dateNavBtn: { padding: 8 },
  dateNavArrow: { fontSize: 16, color: '#059669', fontWeight: '700' },
  dateCenter: { alignItems: 'center' },
  dateTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  dateSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardHeader: { fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 0.5, marginBottom: 10 },
  equationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eqItem: { alignItems: 'center' },
  eqNumber: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  eqLabel: { fontSize: 11, color: '#94a3b8', marginTop: 2 },
  eqOp: { fontSize: 18, fontWeight: '700', color: '#cbd5e1' },
  leftBox: { backgroundColor: '#ecfdf5', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10 },
  leftBoxOver: { backgroundColor: '#fef2f2' },
  macroBarsContainer: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', gap: 8 },
  macroBarItem: {},
  macroBarLabel: { fontSize: 11, fontWeight: '600', color: '#475569' },
  macroBarPct: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  barTrack: { height: 6, backgroundColor: '#f1f5f9', borderRadius: 3, marginTop: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  mealCard: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  mealTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  mealBadge: { backgroundColor: '#f1f5f9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, fontSize: 11, fontWeight: '700', color: '#475569' },
  addBtn: { backgroundColor: '#ecfdf5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  addBtnText: { color: '#059669', fontSize: 12, fontWeight: '700' },
  emptyText: { fontSize: 12, color: '#94a3b8', fontStyle: 'italic', paddingVertical: 6 },
  foodRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  foodName: { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  foodSub: { fontSize: 11, color: '#64748b', marginTop: 1 },
  foodCal: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  deleteFoodText: { fontSize: 13, color: '#94a3b8', fontWeight: '700', paddingHorizontal: 4 },
  waterBtnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  waterBtn: { flex: 1, backgroundColor: '#eff6ff', paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  waterBtnText: { color: '#2563eb', fontWeight: '700', fontSize: 12 },
  modalContainer: { flex: 1, backgroundColor: '#fff', paddingTop: 50, paddingHorizontal: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  closeBtn: { fontSize: 14, color: '#059669', fontWeight: '700' },
  modalTabRow: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 12, padding: 3, marginBottom: 12 },
  modalTab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 9 },
  modalTabActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3 },
  modalTabText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  modalTabTextActive: { color: '#059669' },
  usdaStatusBanner: { backgroundColor: '#ecfdf5', padding: 8, borderRadius: 8, marginBottom: 10, borderWidth: 1, borderColor: '#a7f3d0' },
  usdaStatusText: { fontSize: 11, color: '#047857', textAlign: 'center' },
  portionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  portionLabel: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  portionChip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: '#f1f5f9' },
  portionChipActive: { backgroundColor: '#059669' },
  portionChipText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  portionChipTextActive: { color: '#fff' },
  searchInput: { backgroundColor: '#f1f5f9', padding: 12, borderRadius: 12, fontSize: 14 },
  searchSubmitBtn: { backgroundColor: '#059669', paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12 },
  searchSubmitText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  catScroll: { flexDirection: 'row', marginBottom: 10, maxHeight: 34 },
  catChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#f8fafc', marginRight: 6, borderWidth: 1, borderColor: '#e2e8f0' },
  catChipActive: { backgroundColor: '#ecfdf5', borderColor: '#10b981' },
  catChipText: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  catChipTextActive: { color: '#059669', fontWeight: '700' },
  resultsNoticeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f1f5f9', padding: 8, borderRadius: 8, marginBottom: 8 },
  resultsNoticeText: { fontSize: 11, color: '#475569', fontWeight: '600' },
  dbItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  dbName: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  dbSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  dbNutrients: { fontSize: 11, color: '#059669', marginTop: 2, fontWeight: '600' },
  dbCal: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  addTapText: { fontSize: 10, color: '#059669', fontWeight: '700', marginTop: 2 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginTop: 10, marginBottom: 4 },
  modalInput: { backgroundColor: '#f1f5f9', padding: 12, borderRadius: 10, fontSize: 14 },
  btn: { backgroundColor: '#059669', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  exModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  exModalContent: { backgroundColor: '#fff', borderRadius: 16, padding: 20 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  errorBanner: { backgroundColor: '#fef3c7', padding: 10, borderRadius: 8, marginBottom: 10, borderWidth: 1, borderColor: '#fde68a' },
  errorBannerText: { fontSize: 11, color: '#92400e', fontWeight: '700' },
  errorBannerSub: { fontSize: 11, color: '#b45309', marginTop: 2 }
});
