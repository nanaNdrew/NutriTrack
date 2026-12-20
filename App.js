import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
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
  days: {
    'today': {
      water: 1750,
      meals: {
        breakfast: [
          { id: 'f1', name: 'Rolled Oats', calories: 150, carbs: 27, protein: 5, fat: 2.5, fiber: 4, sodium: 2, serving: '1/2 cup (40g)' },
          { id: 'f2', name: 'Whey Protein', calories: 120, carbs: 3, protein: 24, fat: 1.5, fiber: 0, sodium: 50, serving: '1 scoop (30g)' }
        ],
        lunch: [
          { id: 'f3', name: 'Grilled Chicken Breast', calories: 280, carbs: 0, protein: 52, fat: 6, fiber: 0, sodium: 120, serving: '6 oz (170g)' },
          { id: 'f4', name: 'Brown Rice', calories: 218, carbs: 45.8, protein: 4.5, fat: 1.6, fiber: 3.5, sodium: 10, serving: '1 cup (195g)' }
        ],
        dinner: [],
        snacks: [
          { id: 'f5', name: 'Greek Yogurt', calories: 130, carbs: 7, protein: 22, fat: 0, fiber: 0, sodium: 60, serving: '1 cup (227g)' }
        ]
      },
      exercises: [
        { id: 'e1', name: 'Morning Walk', duration: 30, calories: 140 }
      ]
    }
  }
};

const INITIAL_STATE = mergeMyNetDiaryImport(DEFAULT_STATE);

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
              ...DEFAULT_STATE.days,
              ...(parsed.days || {})
            }
          };

          const finalState = mergeMyNetDiaryImport(hydrated);
          setAppState(finalState);
          if (!isValidAiKey || finalState !== hydrated) {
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
    <NavigationContainer>
      <StatusBar style="dark" />
      <Tab.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: '#ffffff' },
          headerTitleStyle: { fontWeight: '700', color: '#0f172a' },
          tabBarActiveTintColor: '#059669',
          tabBarInactiveTintColor: '#64748b',
          tabBarStyle: { paddingBottom: 6, paddingTop: 6, height: 60 }
        }}
      >
        <Tab.Screen
          name="Diary"
          children={() => <DiaryScreen appState={appState} saveState={saveState} />}
          options={{ tabBarLabel: 'Diary', tabBarIcon: () => <Text style={{ fontSize: 18 }}>📔</Text> }}
        />
        <Tab.Screen
          name="AI Coach"
          children={() => <CoachScreen appState={appState} />}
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
