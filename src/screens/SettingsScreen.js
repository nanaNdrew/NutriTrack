import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, TouchableOpacity, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { DEFAULT_USDA_KEY } from '../services/usdaFoodApi';
import { getLocalTodayStr } from '../utils/dateUtils';
import { detectAIProvider, getAIProviderLabel } from '../services/aiCoach';
import { useAppTheme } from '../theme/useAppTheme';
import {
  getAppleHealthAvailability,
  connectAppleHealth,
  syncFromAppleHealth,
  mergeAppleHealthData
} from '../services/appleHealth';

const ACTIVITY_LEVELS = [
  { key: 'sedentary', label: 'Sedentary (Desk Job)', factor: 1.2 },
  { key: 'light', label: 'Lightly Active (1-3 workouts/wk)', factor: 1.375 },
  { key: 'moderate', label: 'Moderately Active (3-5 workouts/wk)', factor: 1.55 },
  { key: 'heavy', label: 'Very Active (6-7 intense days)', factor: 1.725 }
];

const GOALS = [
  { key: 'lose_1_5', label: 'Lose 1.5 lbs / week', deficit: -750 },
  { key: 'lose_1', label: 'Lose 1.0 lb / week', deficit: -500 },
  { key: 'lose_0_5', label: 'Lose 0.5 lb / week', deficit: -250 },
  { key: 'maintain', label: 'Maintain Weight', deficit: 0 },
  { key: 'gain_lean', label: 'Lean Muscle Bulk (+300)', deficit: 300 }
];

export default function SettingsScreen({ appState, saveState }) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const userProfile = appState?.userProfile || {};
  const themeMode = userProfile.themeMode || 'system';

  const handleSetThemeMode = (mode) => {
    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        themeMode: mode
      }
    });
  };

  const [usdaApiKey, setUsdaApiKey] = useState(
    (userProfile.usdaApiKey && userProfile.usdaApiKey !== 'DEMO_KEY')
      ? userProfile.usdaApiKey
      : DEFAULT_USDA_KEY
  );
  const [apiKey, setApiKey] = useState(userProfile.aiConfig?.apiKey || '');

  useEffect(() => {
    setApiKey(userProfile.aiConfig?.apiKey || '');
  }, [userProfile.aiConfig?.apiKey]);
  const [nixAppId, setNixAppId] = useState(userProfile.nutritionix?.appId || '');
  const [nixApiKey, setNixApiKey] = useState(userProfile.nutritionix?.apiKey || '');

  const [budget, setBudget] = useState(String(userProfile.calorieBudget || 2017));
  const [goalWeight, setGoalWeight] = useState(String(userProfile.goalWeight || 200));

  useEffect(() => {
    setBudget(String(userProfile.calorieBudget || 2017));
    setGoalWeight(String(userProfile.goalWeight || 200));
  }, [userProfile.calorieBudget, userProfile.goalWeight]);
  const [waterTarget, setWaterTarget] = useState(String(userProfile.waterTarget || 2500));
  const [fiberTarget, setFiberTarget] = useState(String(userProfile.fiberTarget || 28));
  const [sodiumLimit, setSodiumLimit] = useState(String(userProfile.sodiumLimit || 2300));
  const [carbsPct, setCarbsPct] = useState(String(userProfile.macroRatios?.carbs ?? 40));
  const [proteinPct, setProteinPct] = useState(String(userProfile.macroRatios?.protein ?? 40));
  const [fatPct, setFatPct] = useState(String(userProfile.macroRatios?.fat ?? 20));
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setCarbsPct(String(userProfile.macroRatios?.carbs ?? 40));
    setProteinPct(String(userProfile.macroRatios?.protein ?? 40));
    setFatPct(String(userProfile.macroRatios?.fat ?? 20));
  }, [userProfile.macroRatios?.carbs, userProfile.macroRatios?.protein, userProfile.macroRatios?.fat]);

  const carbsVal = parseInt(carbsPct, 10) || 0;
  const proteinVal = parseInt(proteinPct, 10) || 0;
  const fatVal = parseInt(fatPct, 10) || 0;
  const macroTotalPct = carbsVal + proteinVal + fatVal;
  const previewBudget = parseInt(budget, 10) || 2000;
  const applyMacroPreset = (c, p, f) => {
    setCarbsPct(String(c));
    setProteinPct(String(p));
    setFatPct(String(f));
  };
  const headerHeight = useHeaderHeight();

  const healthAvailability = getAppleHealthAvailability();
  const isHealthConnected = Boolean(userProfile.appleHealth?.connected);
  const isHealthAutoSync = userProfile.appleHealth?.autoSync !== false;
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthStatusMsg, setHealthStatusMsg] = useState('');

  const handleAppleHealthConnectOrSync = async () => {
    if (healthBusy) return;
    setHealthBusy(true);
    setHealthStatusMsg('');

    try {
      if (!isHealthConnected) {
        const res = await connectAppleHealth();
        if (!res.connected) {
          setHealthStatusMsg(res.error || 'Could not connect to Apple Health.');
          return;
        }
      }

      const todayStr = getLocalTodayStr();
      const healthData = await syncFromAppleHealth(todayStr);
      if (healthData) {
        saveState(mergeAppleHealthData(appState, todayStr, healthData));
        const wCount = healthData.weightSamples?.length || 0;
        setHealthStatusMsg(
          `Synced: ${healthData.steps} steps, ${healthData.activeCalories} active kcal${wCount > 0 ? `, ${wCount} weigh-ins` : ''}`
        );
      } else {
        setHealthStatusMsg('Connected! No Apple Health metrics found yet.');
      }
    } finally {
      setHealthBusy(false);
    }
  };

  const handleToggleHealthAutoSync = (value) => {
    saveState({
      ...appState,
      userProfile: {
        ...userProfile,
        appleHealth: {
          ...(userProfile.appleHealth || {}),
          autoSync: value
        }
      }
    });
  };

  // TDEE Calculator state
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcGender, setCalcGender] = useState('male');
  const [calcAge, setCalcAge] = useState('28');
  const [calcWeight, setCalcWeight] = useState(String(userProfile.weight || 174));
  const [calcFeet, setCalcFeet] = useState('5');
  const [calcInches, setCalcInches] = useState('10');
  const [calcActivity, setCalcActivity] = useState('moderate');
  const [calcGoal, setCalcGoal] = useState('lose_1');
  const [calcResult, setCalcResult] = useState(null);

  const calculateTDEE = () => {
    const wLbs = parseFloat(calcWeight) || 170;
    const wKg = wLbs * 0.453592;
    const hInches = ((parseInt(calcFeet, 10) || 5) * 12) + (parseInt(calcInches, 10) || 10);
    const hCm = hInches * 2.54;
    const age = parseInt(calcAge, 10) || 28;

    // Mifflin-St Jeor formula
    let bmr = (10 * wKg) + (6.25 * hCm) - (5 * age);
    if (calcGender === 'male') bmr += 5;
    else bmr -= 161;

    const activityObj = ACTIVITY_LEVELS.find(a => a.key === calcActivity) || ACTIVITY_LEVELS[2];
    const tdee = Math.round(bmr * activityObj.factor);

    const goalObj = GOALS.find(g => g.key === calcGoal) || GOALS[1];
    const targetCalories = Math.max(1200, Math.round(tdee + goalObj.deficit));

    setCalcResult({
      bmr: Math.round(bmr),
      tdee,
      targetCalories,
      heightInches: hInches,
      age,
      gender: calcGender
    });
  };

  const applyCalculatedBudget = () => {
    if (calcResult) {
      setBudget(String(calcResult.targetCalories));
      saveState({
        ...appState,
        userProfile: {
          ...userProfile,
          calorieBudget: calcResult.targetCalories,
          bmr: calcResult.bmr,
          maintenanceTdee: calcResult.tdee,
          heightInches: calcResult.heightInches,
          age: calcResult.age,
          gender: calcResult.gender
        }
      });
      setCalcOpen(false);
    }
  };

  const handleSave = () => {
    const updated = {
      ...appState,
      userProfile: {
        ...userProfile,
        usdaApiKey: usdaApiKey.trim(),
        aiConfig: {
          ...userProfile.aiConfig,
          apiKey: apiKey.trim(),
          provider: detectAIProvider(apiKey)
        },
        nutritionix: {
          appId: nixAppId.trim(),
          apiKey: nixApiKey.trim()
        },
        calorieBudget: parseInt(budget, 10) || 2000,
        goalWeight: parseFloat(goalWeight) || 165,
        waterTarget: parseInt(waterTarget, 10) || 2500,
        fiberTarget: parseInt(fiberTarget, 10) || 28,
        sodiumLimit: parseInt(sodiumLimit, 10) || 2300,
        macroRatios: macroTotalPct === 100
          ? { carbs: carbsVal, protein: proteinVal, fat: fatVal }
          : (userProfile.macroRatios || { carbs: 40, protein: 40, fat: 20 })
      }
    };
    if (macroTotalPct !== 100) {
      setHealthStatusMsg('Note: Macro % must total 100% to update your macro split.');
    }
    saveState(updated);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      {savedSuccess && (
        <View style={styles.successBanner}>
          <Text style={styles.successText}>✓ Settings saved successfully!</Text>
        </View>
      )}

      {/* System / Light / Dark Appearance Card */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={styles.cardTitle}>Appearance</Text>
          <View style={[styles.badgePill, { backgroundColor: t.accentTint }]}>
            <Text style={{ fontSize: 10, fontWeight: '700', color: t.accent }}>
              {t.isDark ? 'Dark Active' : 'Light Active'}
            </Text>
          </View>
        </View>
        <Text style={styles.cardDesc}>
          Automatically matches your iPhone System Light or Dark mode, or override below.
        </Text>
        <View style={styles.tabRow}>
          {[
            { key: 'system', label: 'System (Auto)' },
            { key: 'light', label: '☀️ Light' },
            { key: 'dark', label: '🌙 Dark' }
          ].map(opt => (
            <TouchableOpacity
              key={opt.key}
              style={[styles.tabBtn, themeMode === opt.key && styles.tabBtnActive]}
              onPress={() => handleSetThemeMode(opt.key)}
            >
              <Text style={[styles.tabBtnText, themeMode === opt.key && styles.tabBtnTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Apple Health Integration Card */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={styles.cardTitle}>Apple Health (HealthKit)</Text>
          <View
            style={[
              styles.badgePill,
              {
                backgroundColor: isHealthConnected
                  ? t.accentTint
                  : (healthAvailability.supported ? t.infoTint : t.warnTint)
              }
            ]}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: '700',
                color: isHealthConnected
                  ? t.accent
                  : (healthAvailability.supported ? t.info : t.warn)
              }}
            >
              {isHealthConnected
                ? 'Connected ✓'
                : (healthAvailability.supported ? 'Ready to Connect' : 'Dev Build Required')}
            </Text>
          </View>
        </View>
        <Text style={styles.cardDesc}>
          Sync steps, active calories burned, weigh-ins, hydration, and logged macros with Apple Health.
        </Text>

        {!healthAvailability.supported && (
          <Text style={{ fontSize: 11, color: t.warn, backgroundColor: t.warnTint, padding: 8, borderRadius: 8, marginTop: 4 }}>
            {healthAvailability.message}
          </Text>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: t.textMuted }}>
            Auto-sync logged food, water & weight
          </Text>
          <Switch
            value={isHealthAutoSync}
            onValueChange={handleToggleHealthAutoSync}
            trackColor={{ false: t.borderStrong, true: t.accentBright }}
            thumbColor={isHealthAutoSync ? t.accent : t.cardAlt}
          />
        </View>

        <TouchableOpacity
          style={[styles.btn, { backgroundColor: isHealthConnected ? t.info : t.primaryBtn, marginTop: 12 }]}
          onPress={handleAppleHealthConnectOrSync}
          disabled={healthBusy}
        >
          <Text style={styles.btnText}>
            {healthBusy
              ? 'Syncing Apple Health...'
              : (isHealthConnected ? 'Sync Apple Health Now' : 'Connect Apple Health')}
          </Text>
        </TouchableOpacity>

        {!!healthStatusMsg && (
          <Text style={{ fontSize: 11, color: isHealthConnected ? t.accent : t.warn, marginTop: 8, fontWeight: '600' }}>
            {healthStatusMsg}
          </Text>
        )}
      </View>

      {/* Free USDA FoodData Central Card */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={styles.cardTitle}>USDA FoodData Central (100% Free)</Text>
          <View style={[styles.badgePill, { backgroundColor: '#ecfdf5' }]}>
            <Text style={{ fontSize: 10, fontWeight: '700', color: '#059669' }}>Personal Key Active (1,000 req/hr) ✓</Text>
          </View>
        </View>
        <Text style={styles.cardDesc}>
          Official US Department of Agriculture database with 350,000+ foods, including brands like Great Value, Tyson, Kirkland, and more.
        </Text>

        <Text style={styles.inputLabel}>Personal USDA Key (api.data.gov)</Text>
        <TextInput
          style={styles.input}
          placeholder="Personal USDA API Key"
          value={usdaApiKey}
          onChangeText={setUsdaApiKey}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
          Your verified personal key is configured and provides 1,000 food queries per hour.
        </Text>
      </View>

      {/* TDEE & Calorie Goal Calculator Accordion */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={styles.cardTitle}>Calorie & TDEE Calculator</Text>
            <Text style={styles.cardDesc}>Calculate your daily budget via Mifflin-St Jeor.</Text>
          </View>
          <TouchableOpacity
            style={[styles.badgePill, { backgroundColor: '#ecfdf5' }]}
            onPress={() => setCalcOpen(!calcOpen)}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>
              {calcOpen ? 'Hide ▲' : 'Open ▼'}
            </Text>
          </TouchableOpacity>
        </View>

        {calcOpen && (
          <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 10 }}>
            {/* Gender Switch */}
            <Text style={styles.inputLabel}>Biological Sex</Text>
            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, calcGender === 'male' ? styles.tabBtnActive : null]}
                onPress={() => setCalcGender('male')}
              >
                <Text style={[styles.tabBtnText, calcGender === 'male' ? styles.tabBtnTextActive : null]}>Male</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, calcGender === 'female' ? styles.tabBtnActive : null]}
                onPress={() => setCalcGender('female')}
              >
                <Text style={[styles.tabBtnText, calcGender === 'female' ? styles.tabBtnTextActive : null]}>Female</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Age</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={calcAge}
                  onChangeText={setCalcAge}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Weight (lbs)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={calcWeight}
                  onChangeText={setCalcWeight}
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Height (Feet)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={calcFeet}
                  onChangeText={setCalcFeet}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Height (Inches)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={calcInches}
                  onChangeText={setCalcInches}
                />
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: 10 }]}>Activity Level</Text>
            {ACTIVITY_LEVELS.map(act => (
              <TouchableOpacity
                key={act.key}
                style={[styles.choiceBtn, calcActivity === act.key ? styles.choiceBtnActive : null]}
                onPress={() => setCalcActivity(act.key)}
              >
                <Text style={[styles.choiceBtnText, calcActivity === act.key ? styles.choiceBtnTextActive : null]}>
                  {act.label}
                </Text>
              </TouchableOpacity>
            ))}

            <Text style={[styles.inputLabel, { marginTop: 10 }]}>Target Goal</Text>
            {GOALS.map(g => (
              <TouchableOpacity
                key={g.key}
                style={[styles.choiceBtn, calcGoal === g.key ? styles.choiceBtnActive : null]}
                onPress={() => setCalcGoal(g.key)}
              >
                <Text style={[styles.choiceBtnText, calcGoal === g.key ? styles.choiceBtnTextActive : null]}>
                  {g.label}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity style={[styles.btn, { marginTop: 12 }]} onPress={calculateTDEE}>
              <Text style={styles.btnText}>Compute Metabolic Rate</Text>
            </TouchableOpacity>

            {calcResult && (
              <View style={styles.resultBox}>
                <Text style={styles.resultTitle}>Your Metabolic Profile</Text>
                <Text style={styles.resultLine}>• Basal Metabolic Rate (BMR): <Text style={{ fontWeight: '700' }}>{calcResult.bmr} kcal</Text></Text>
                <Text style={styles.resultLine}>• Total Daily Energy Expenditure (TDEE): <Text style={{ fontWeight: '700' }}>{calcResult.tdee} kcal</Text></Text>
                <Text style={[styles.resultLine, { color: '#059669', fontSize: 14, marginTop: 4 }]}>
                  • Recommended Daily Budget: <Text style={{ fontWeight: '800' }}>{calcResult.targetCalories} kcal / day</Text>
                </Text>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: '#0284c7', marginTop: 10 }]}
                  onPress={applyCalculatedBudget}
                >
                  <Text style={styles.btnText}>Apply {calcResult.targetCalories} kcal as My Budget</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </View>

      {/* AI Coach API Key */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI Coach Configuration</Text>
        <Text style={styles.cardDesc}>
          Enter an OpenAI key (<Text style={{ fontWeight: '700' }}>sk-...</Text>) or Google Gemini key (<Text style={{ fontWeight: '700' }}>AQ...</Text> or <Text style={{ fontWeight: '700' }}>AIzaSy...</Text>). Keys remain encrypted locally on your device.
        </Text>
        <TextInput
          style={styles.input}
          secureTextEntry={true}
          placeholder="sk-..., AQ...., or AIzaSy..."
          value={apiKey}
          onChangeText={setApiKey}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {apiKey.trim().length > 0 && (
          <Text style={styles.keyIndicator}>
            Detected: {getAIProviderLabel(apiKey)}
          </Text>
        )}
      </View>

      {/* Nutrition & Calorie Goals */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Daily Targets & Nutrition Limits</Text>

        <Text style={styles.inputLabel}>Daily Calorie Budget (kcal)</Text>
        <TextInput
          style={styles.input}
          keyboardType="numeric"
          value={budget}
          onChangeText={setBudget}
        />

        <Text style={styles.inputLabel}>Goal Weight (lbs)</Text>
        <TextInput
          style={styles.input}
          keyboardType="decimal-pad"
          value={goalWeight}
          onChangeText={setGoalWeight}
        />

        <Text style={styles.inputLabel}>Hydration Target (mL)</Text>
        <TextInput
          style={styles.input}
          keyboardType="numeric"
          value={waterTarget}
          onChangeText={setWaterTarget}
        />

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.inputLabel}>Fiber Target (g)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={fiberTarget}
              onChangeText={setFiberTarget}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.inputLabel}>Sodium Limit (mg)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={sodiumLimit}
              onChangeText={setSodiumLimit}
            />
          </View>
        </View>

        <View style={styles.macroBoxSection}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={styles.inputLabel}>Macro Split (%)</Text>
            <Text style={[styles.macroSumBadge, macroTotalPct === 100 ? styles.macroSumOk : styles.macroSumBad]}>
              Total: {macroTotalPct}% {macroTotalPct === 100 ? '✓' : '(needs 100%)'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
            <TouchableOpacity style={styles.macroPresetChip} onPress={() => applyMacroPreset(40, 40, 20)}>
              <Text style={styles.macroPresetText}>40/40/20 High Protein</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.macroPresetChip} onPress={() => applyMacroPreset(45, 30, 25)}>
              <Text style={styles.macroPresetText}>45/30/25 Balanced</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.macroPresetChip} onPress={() => applyMacroPreset(25, 40, 35)}>
              <Text style={styles.macroPresetText}>25/40/35 Low Carb</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.macroFieldLabel}>Carbs % ({Math.round((previewBudget * (carbsVal / 100)) / 4)}g)</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={carbsPct} onChangeText={setCarbsPct} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.macroFieldLabel}>Protein % ({Math.round((previewBudget * (proteinVal / 100)) / 4)}g)</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={proteinPct} onChangeText={setProteinPct} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.macroFieldLabel}>Fat % ({Math.round((previewBudget * (fatVal / 100)) / 9)}g)</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={fatPct} onChangeText={setFatPct} />
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.btn, macroTotalPct !== 100 && { backgroundColor: '#94a3b8' }]}
          onPress={handleSave}
          disabled={macroTotalPct !== 100}
        >
          <Text style={styles.btnText}>
            {macroTotalPct === 100 ? 'Save Settings' : 'Macro % Must Equal 100%'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (t) => StyleSheet.create({
  container: { flex: 1, backgroundColor: t.bg, padding: 16 },
  successBanner: { backgroundColor: t.accentTint, padding: 12, borderRadius: 12, marginBottom: 14, borderWidth: 1, borderColor: t.accentBorder },
  successText: { color: t.macroPTxt, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  card: { backgroundColor: t.card, borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: t.border },
  cardTitle: { fontSize: 14, fontWeight: '700', color: t.text },
  cardDesc: { fontSize: 12, color: t.textMuted, marginBottom: 6, lineHeight: 18, marginTop: 2 },
  badgePill: { backgroundColor: t.cardSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgePillText: { fontSize: 10, fontWeight: '700', color: t.textMuted },
  tabRow: { flexDirection: 'row', backgroundColor: t.cardSoft, borderRadius: 10, padding: 2, marginTop: 4 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabBtnActive: { backgroundColor: t.accent },
  tabBtnText: { fontSize: 12, fontWeight: '700', color: t.textMuted },
  tabBtnTextActive: { color: '#fff' },
  choiceBtn: { padding: 9, borderRadius: 8, borderWidth: 1, borderColor: t.border, backgroundColor: t.cardAlt, marginBottom: 4 },
  choiceBtnActive: { borderColor: t.accent, backgroundColor: t.accentTint },
  choiceBtnText: { fontSize: 12, color: t.textMuted, fontWeight: '600' },
  choiceBtnTextActive: { color: t.macroPTxt, fontWeight: '700' },
  resultBox: { backgroundColor: t.accentTint, padding: 12, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: t.accentBorder },
  resultTitle: { fontSize: 13, fontWeight: '800', color: t.macroPTxt, marginBottom: 6 },
  resultLine: { fontSize: 12, color: t.accent, marginBottom: 2 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: t.textSecondary, marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: t.inputBg, color: t.inputText, padding: 12, borderRadius: 10, fontSize: 14 },
  keyIndicator: { fontSize: 11, color: t.accent, fontWeight: '700', marginTop: 6 },
  btn: { backgroundColor: t.accent, paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  macroBoxSection: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border },
  macroSumBadge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  macroSumOk: { backgroundColor: t.accentTint, color: t.accent },
  macroSumBad: { backgroundColor: t.dangerTint, color: t.danger },
  macroPresetChip: { flex: 1, backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  macroPresetText: { fontSize: 10, fontWeight: '700', color: t.textSecondary, textAlign: 'center' },
  macroFieldLabel: { fontSize: 10, fontWeight: '700', color: t.textMuted, marginBottom: 4 }
});
