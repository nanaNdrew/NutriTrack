# NutriTrack AI Mobile (React Native / Expo)

A MyNetDiary-grade Calorie Tracker & AI Nutrition Coach built with React Native and Expo SDK 51.

---

## 🚀 Running Locally

### 1. Run in your Desktop Browser (Fastest way to test)
```bash
npx expo start --web
```
This opens the mobile layout directly in your web browser at `http://localhost:8081`.

### 2. Run on your Physical Phone (iOS & Android)
1. Start the Expo development server:
   ```bash
   npx expo start
   ```
2. Download the free **Expo Go** app:
   - **iOS**: Apple App Store
   - **Android**: Google Play Store
3. Scan the QR code displayed in your terminal:
   - On iOS: Use the built-in Camera app.
   - On Android: Use the scan button inside the Expo Go app.

### 3. Run on Simulators
- **iOS Simulator**: Press `i` in the Expo terminal (requires Xcode on macOS).
- **Android Emulator**: Press `a` in the Expo terminal (requires Android Studio).

---

## ✨ Features

- **Dynamic Calorie Equation**: Real-time `Budget - Food + Exercise = Left/Over` math.
- **Macronutrient Tracking**: Real-time Gram and percentage counters for Protein, Carbs, and Fats.
- **Food Search**: Powered by official **USDA FoodData Central** (350,000+ free foods) plus an offline curated staple database with category filters. Zero subscription required.
- **Exercise Burn Tracker**: Log workout duration and calories burned with dynamic equation deduction.
- **Smart Hydration Logger**: Increment / decrement water intake (+250mL, +500mL, -250mL) against your daily target.
- **Live AI Nutrition Coach ("Dr. Nutri")**:
  - Live API integration with **OpenAI** (`sk-...`) or **Google Gemini** (`AIza...`).
  - Automatically feeds your real-time nutrition budget, remaining calories, logged foods, and weight goals into the AI reasoning context.
  - Smart clinical fallback when offline or without an API key.
- **Dynamic Diet Quality Score**: Scientific scoring algorithm (0-100, Grade A+ to D) evaluating calorie adherence, protein sufficiency, dietary fiber compliance, and sodium moderation.
- **Weight Progress & Weigh-In History**: Tracks current vs starting vs goal weight, milestone percentage, and a full chronological weigh-in history.
- **Local Persistence**: State automatically persists across sessions via `@react-native-async-storage/async-storage`.
