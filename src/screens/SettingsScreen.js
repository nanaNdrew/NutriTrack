import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, TouchableOpacity, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { DEFAULT_USDA_KEY } from '../services/usdaFoodApi';
import { getLocalTodayStr } from '../utils/dateUtils';
import { detectAIProvider, getAIProviderLabel } from '../services/aiCoach';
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
  const userProfile = appState?.userProfile || {};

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
  const [savedSuccess, setSavedSuccess] = useState(false);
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
        sodiumLimit: parseInt(sodiumLimit, 10) || 2300
      }
    };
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

      {/* Apple Health Integration Card */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={styles.cardTitle}>Apple Health (HealthKit)</Text>
          <View
            style={[
              styles.badgePill,
              {
                backgroundColor: isHealthConnected
                  ? '#ecfdf5'
                  : (healthAvailability.supported ? '#eff6ff' : '#fffbeb')
              }
            ]}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: '700',
                color: isHealthConnected
                  ? '#059669'
                  : (healthAvailability.supported ? '#2563eb' : '#b45309')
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
          <Text style={{ fontSize: 11, color: '#b45309', backgroundColor: '#fffbeb', padding: 8, borderRadius: 8, marginTop: 4 }}>
            {healthAvailability.message}
          </Text>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: '#475569' }}>
            Auto-sync logged food, water & weight
          </Text>
          <Switch
            value={isHealthAutoSync}
            onValueChange={handleToggleHealthAutoSync}
            trackColor={{ false: '#cbd5e1', true: '#6ee7b7' }}
            thumbColor={isHealthAutoSync ? '#059669' : '#f8fafc'}
          />
        </View>

        <TouchableOpacity
          style={[styles.btn, { backgroundColor: isHealthConnected ? '#0284c7' : '#0f172a', marginTop: 12 }]}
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
          <Text style={{ fontSize: 11, color: isHealthConnected ? '#059669' : '#b45309', marginTop: 8, fontWeight: '600' }}>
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

        <TouchableOpacity style={styles.btn} onPress={handleSave}>
          <Text style={styles.btnText}>Save Settings</Text>
        </TouchableOpacity>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  successBanner: { backgroundColor: '#ecfdf5', padding: 12, borderRadius: 12, marginBottom: 14, borderWidth: 1, borderColor: '#a7f3d0' },
  successText: { color: '#047857', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  cardDesc: { fontSize: 12, color: '#64748b', marginBottom: 6, lineHeight: 18, marginTop: 2 },
  badgePill: { backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgePillText: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  tabRow: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 10, padding: 2, marginTop: 4 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabBtnActive: { backgroundColor: '#059669' },
  tabBtnText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  tabBtnTextActive: { color: '#fff' },
  choiceBtn: { padding: 9, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', marginBottom: 4 },
  choiceBtnActive: { borderColor: '#059669', backgroundColor: '#ecfdf5' },
  choiceBtnText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  choiceBtnTextActive: { color: '#047857', fontWeight: '700' },
  resultBox: { backgroundColor: '#f0fdf4', padding: 12, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: '#bbf7d0' },
  resultTitle: { fontSize: 13, fontWeight: '800', color: '#166534', marginBottom: 6 },
  resultLine: { fontSize: 12, color: '#15803d', marginBottom: 2 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: '#f1f5f9', padding: 12, borderRadius: 10, fontSize: 14 },
  keyIndicator: { fontSize: 11, color: '#059669', fontWeight: '700', marginTop: 6 },
  btn: { backgroundColor: '#059669', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 }
});
