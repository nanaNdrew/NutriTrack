import React, { useState, useEffect, useMemo } from 'react';
import { Text } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';

import DiaryScreen from './src/screens/DiaryScreen';
import CoachScreen from './src/screens/CoachScreen';
import AnalyticsScreen from './src/screens/AnalyticsScreen';
import WeightScreen from './src/screens/WeightScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { DEFAULT_AI_API_KEY, detectAIProvider } from './src/services/aiCoach';
import { DEFAULT_USDA_KEY } from './src/services/usdaFoodApi';
import { mergeMyNetDiaryImport } from './src/constants/mynetdiaryImport';
import { ThemeProvider, useAppTheme } from './src/theme/useAppTheme';

const Tab = createBottomTabNavigator();

const DEFAULT_STATE = {
  userProfile: {
    age: 28,
    weight: 174.5,
    startWeight: 182.0,
    goalWeight: 165.0,
    calorieBudget: 2000,
    waterTarget: 2500,
    stepGoal: 10000,
    sodiumLimit: 2300,
    fiberTarget: 28,
    macroRatios: { carbs: 45, protein: 30, fat: 25 },
    themeMode: 'system',
    aiConfig: { provider: detectAIProvider(DEFAULT_AI_API_KEY), apiKey: DEFAULT_AI_API_KEY, model: 'gpt-4o-mini' },
    usdaApiKey: DEFAULT_USDA_KEY,
    appleHealth: { connected: false, autoSync: true, lastSyncedAt: null },
    nutritionix: { appId: '', apiKey: '' },
    weightHistory: [
      { id: 'w1', date: '2026-11-01', weight: 182.0 },
      { id: 'w2', date: '2026-11-05', weight: 178.2 },
      { id: 'w3', date: '2026-11-08', weight: 176.0 },
      { id: 'w4', date: '2026-11-10', weight: 174.5 }
    ]
  },
  days: {},
  favoriteMeals: [],
  coachMessages: null,
  savedCoachChats: []
};

const DEMO_FOOD_IDS = new Set(['f1', 'f2', 'f3', 'f4', 'f5']);
const DEMO_EXERCISE_IDS = new Set(['e1']);

function stripDemoSeededEntries(daysObj) {
  if (!daysObj || typeof daysObj !== 'object') return { cleaned: {}, changed: false };
  let changed = false;
  const cleaned = { ...daysObj };
  if ('today' in cleaned) {
    delete cleaned.today;
    changed = true;
  }
  for (const [dateKey, day] of Object.entries(cleaned)) {
    if (!day || typeof day !== 'object') continue;
    let dayChanged = false;
    const nextMeals = { ...(day.meals || {}) };
    for (const mealKey of ['breakfast', 'lunch', 'dinner', 'snacks']) {
      const list = nextMeals[mealKey];
      if (Array.isArray(list) && list.some(item => DEMO_FOOD_IDS.has(item?.id))) {
        nextMeals[mealKey] = list.filter(item => !DEMO_FOOD_IDS.has(item?.id));
        dayChanged = true;
      }
    }
    let nextEx = day.exercises;
    if (Array.isArray(nextEx) && nextEx.some(ex => DEMO_EXERCISE_IDS.has(ex?.id))) {
      nextEx = nextEx.filter(ex => !DEMO_EXERCISE_IDS.has(ex?.id));
      dayChanged = true;
    }
    if (dayChanged) {
      cleaned[dateKey] = {
        ...day,
        meals: nextMeals,
        exercises: nextEx || [],
        // Clear seeded demo water (1750) if no Apple Health water or food remains
        water: (day.appleHealth?.waterMl || 0) > 0
          ? day.water
          : (day.water === 1750 && Object.values(nextMeals).every(a => (a || []).length === 0) ? 0 : day.water)
      };
      changed = true;
    }
  }
  return { cleaned, changed };
}

const INITIAL_STATE = mergeMyNetDiaryImport(DEFAULT_STATE);

function AppNavigator({ appState, saveState }) {
  const theme = useAppTheme();

  const navTheme = useMemo(() => {
    const base = theme.isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme.isDark,
      colors: {
        ...base.colors,
        primary: theme.accent,
        background: theme.bg,
        card: theme.tabBarBg,
        text: theme.text,
        border: theme.border
      }
    };
  }, [theme]);

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: theme.headerBg, shadowColor: theme.border, borderBottomColor: theme.border },
          headerTitleStyle: { fontWeight: '700', color: theme.text },
          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: theme.textMuted,
          tabBarStyle: {
            paddingBottom: 6,
            paddingTop: 6,
            height: 60,
            backgroundColor: theme.tabBarBg,
            borderTopColor: theme.border
          }
        }}
      >
        <Tab.Screen
          name="Diary"
          children={() => <DiaryScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'Diary', tabBarIcon: () => <Text style={{ fontSize: 18 }}>📔</Text> }}
        />
        <Tab.Screen
          name="AI Coach"
          children={() => <CoachScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'AI Coach', tabBarIcon: () => <Text style={{ fontSize: 18 }}>🤖</Text> }}
        />
        <Tab.Screen
          name="Diet Score"
          children={() => <AnalyticsScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'Analytics', tabBarIcon: () => <Text style={{ fontSize: 18 }}>📊</Text> }}
        />
        <Tab.Screen
          name="Weight"
          children={() => <WeightScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'Weight', tabBarIcon: () => <Text style={{ fontSize: 18 }}>⚖️</Text> }}
        />
        <Tab.Screen
          name="Settings"
          children={() => <SettingsScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'Settings', tabBarIcon: () => <Text style={{ fontSize: 18 }}>⚙️</Text> }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  const [appState, setAppState] = useState(INITIAL_STATE);

  useEffect(() => {
    async function loadData() {
      try {
        const saved = await AsyncStorage.getItem('nutritrack_mobile_state');
        if (saved) {
          const parsed = JSON.parse(saved);
          const savedAi = parsed.userProfile?.aiConfig || {};
          const savedKey = (savedAi.apiKey || '').trim();
          // Replace empty, depleted AQ.*, or mistakenly pasted non-AI keys (e.g. USDA key)
          const isValidAiKey = savedKey.startsWith('sk-') || savedKey.startsWith('AIza');
          const activeKey = isValidAiKey ? savedKey : DEFAULT_AI_API_KEY;

          const hydrated = {
            ...DEFAULT_STATE,
            ...parsed,
            userProfile: {
              ...DEFAULT_STATE.userProfile,
              ...(parsed.userProfile || {}),
              macroRatios: {
                ...DEFAULT_STATE.userProfile.macroRatios,
                ...(parsed.userProfile?.macroRatios || {})
              },
              aiConfig: {
                ...DEFAULT_STATE.userProfile.aiConfig,
                ...savedAi,
                apiKey: activeKey,
                provider: detectAIProvider(activeKey)
              },
              usdaApiKey: (parsed.userProfile?.usdaApiKey && parsed.userProfile.usdaApiKey !== 'DEMO_KEY')
                ? parsed.userProfile.usdaApiKey
                : DEFAULT_USDA_KEY,
              appleHealth: {
                ...DEFAULT_STATE.userProfile.appleHealth,
                ...(parsed.userProfile?.appleHealth || {})
              },
              nutritionix: {
                ...DEFAULT_STATE.userProfile.nutritionix,
                ...(parsed.userProfile?.nutritionix || {})
              },
              weightHistory: parsed.userProfile?.weightHistory || DEFAULT_STATE.userProfile.weightHistory
            },
            days: {
              ...(parsed.days || {})
            },
            favoriteMeals: Array.isArray(parsed.favoriteMeals) ? parsed.favoriteMeals : []
          };

          const { cleaned: cleanedDays, changed: cleanedDemo } = stripDemoSeededEntries(hydrated.days);
          if (cleanedDemo) {
            hydrated.days = cleanedDays;
          }

          const finalState = mergeMyNetDiaryImport(hydrated);
          setAppState(finalState);
          if (!isValidAiKey || cleanedDemo || finalState !== hydrated) {
            await AsyncStorage.setItem('nutritrack_mobile_state', JSON.stringify(finalState));
          }
        }
      } catch (err) {
        console.warn('Storage error:', err);
      }
    }
    loadData();
  }, []);

  const saveState = async (newState) => {
    setAppState(newState);
    try {
      await AsyncStorage.setItem('nutritrack_mobile_state', JSON.stringify(newState));
    } catch (err) {
      console.warn('Save error:', err);
    }
  };

  return (
    <ThemeProvider themeMode={appState.userProfile?.themeMode || 'system'}>
      <AppNavigator appState={appState} saveState={saveState} />
    </ThemeProvider>
  );
}
