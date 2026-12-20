# NutriTrack AI

A full-featured iOS & cross-platform nutrition, calorie deficit, Apple Health, and longevity tracker built with **React Native (`0.88.1`)** and **Expo SDK 58**.

---

## ✨ Key Features

### 1. Daily Diary & Energy Dashboard (`DiaryScreen`)
- **Calendar Date Navigation**: Swipeable 7-day strip, `◀` / `▶` day arrows, a clickable date header, and a full-month **Calendar Picker Modal** with visual indicators on logged days.
- **Goal & Deficit / Surplus Indicator**: Live hero equation (`Goal`, `Food`, `Burn`, `Remaining/Over`) paired with a real-time **Deficit Achieved** or **Calorie Surplus** banner computed against your daily burn (Apple Health Basal + Active Energy, custom Maintenance TDEE, or Mifflin-St Jeor estimate).
- **Food & Macros Pie Graphs**: Side-by-side circular pie breakdowns for **Food by Meal** (Breakfast, Lunch, Dinner, Snacks) and **Macros Split** (Protein, Carbs, Fat by calorie share and grams).
- **Collapsible Meal Dropdowns**: Clean, expandable meal sections (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) with calorie badges, per-meal macro totals, quick `+ Add` actions, portion multipliers (`0.5x`–`2x`), custom food entry, and **Copy Yesterday**.
- **USDA + Curated Local Food Database**: Searches **USDA FoodData Central** (`usdaFoodApi.js`) alongside **124 verified offline staple & branded foods** (`VERIFIED_FOOD_DB` in `src/constants/foodDb.js`, including MyNetDiary frequent meals & brands).
- **Hydration & Exercise Tracking**: Quick water logging (`+250mL`, `+500mL`, `-250mL`) and workout burn tracking synced with Apple Health.

### 2. Calorie Deficit Analysis (`AnalyticsScreen` + `deficitAnalysis.js`)
- **7D / 14D / 30D Energy Balance**: Tracks average intake, average total burn, daily net deficit, cumulative calorie deficit, estimated fat loss (`cumulativeDeficit / 3500` lbs), and goal consistency.
- **Interactive Daily Diverging Chart**: Visualizes daily deficits above the center baseline vs. surpluses below; tap any bar to inspect exact daily intake, burn, and net balance.
- **Scale Reality Check & Adaptive TDEE**: Compares logged calorie math against actual weigh-in velocity (`lb/wk`) to infer your real-world **Adaptive TDEE** with one-tap adoption into your profile.
- **Weekday vs. Weekend & Protein Retention Audit**: Compares Mon–Fri vs. Sat–Sun average deficits and checks daily protein adequacy while cutting, plus an on-demand **Dr. Nutri AI Deficit Audit**.

### 3. Biological Age & Health Analytics (`AnalyticsScreen` + `bioAge.js`)
- **Biological Age Estimator**: Combines chronological age (via Apple Health DOB or manual adjustment) with 5 longevity pillars: Daily Movement, Heart & Cardio (`RHR`, `HRV`, `VO₂ Max`), Body Composition (`Body Fat %` / `BMI`), Nutrition Quality, and Hydration & Active Energy.
- **Apple Health Steps Analytics**: Daily step hero ring, configurable step goal presets (`8k`, `10k`, `12k`), distance/active calories/exercise minutes strip, and an interactive 7-day bar chart.
- **Dynamic Diet Quality Score**: `0–100` score (`Grade D` to `A+`) evaluating calorie adherence, protein sufficiency, fiber density, and sodium limits.

### 4. Interactive Weight Tracker (`WeightScreen` + `ZoomableWeightChart.js`)
- **Zoomable Weight Chart**: Pinch-to-zoom and `+`/`−` zoom controls (`0.5x`–`4.0x`), time range filters (`7D`, `30D`, `90D`, `All`), goal reference line, and tap-to-inspect data points (inline & full-screen landscape/portrait zoom modal).
- **Trend Insights & Collapsible Weigh-In History**: Tracks 7-entry and 30-entry moving averages, weekly pace (`lb/wk`), implied daily kcal delta, projected goal date, AI trend analysis, and a dropdown-collapsible weigh-in log.

### 5. Apple HealthKit Sync (`appleHealth.js`)
- Bidirectional sync via `@kingstinct/react-native-healthkit` & `react-native-nitro-modules` on iOS Development Builds:
  - **Reads**: Steps (today + 7-day history), Active & Basal Energy Burned (today + 7-day energy history), Walking/Running Distance, Exercise Minutes, full Weight history, Body Fat %, BMI, Height, Resting Heart Rate, HRV (`SDNN`), `VO₂ Max`, Dietary Water, and Date of Birth.
  - **Writes**: Logged foods/macros, water intake, active exercise calories, and weight entries.

### 6. Dr. Nutri AI Coach (`CoachScreen` + `aiCoach.js`)
- Supports **OpenAI** (`sk-...`) and **Google Gemini** (`AIza...`) keys configured in **Settings** or `.env` (`EXPO_PUBLIC_AI_API_KEY`).
- Feeds your live calorie budget, macros, exercise burn, and weight goal into context, with automatic offline/fallback clinical suggestions.

### 7. Historical Data Import & TDEE Calculator
- Pre-wired MyNetDiary history import (`src/constants/mynetdiaryImport.js`) merging historical daily food logs and weigh-ins cleanly into `AsyncStorage`.
- Built-in Mifflin-St Jeor **BMR / TDEE Calculator** in [SettingsScreen.js](src/screens/SettingsScreen.js) that persists `bmr`, `maintenanceTdee`, and daily calorie budget.

---

## 🛠️ Project Structure

```text
├── App.js                             # Navigation shell, state hydration & AsyncStorage persistence
├── app.json                           # Expo config & HealthKit entitlements plugin
└── src/
    ├── components/
    │   ├── CalendarPickerModal.js     # Full-month calendar modal with logged-day indicators
    │   ├── PieChart.js                # Pure React Native circular pie/donut chart
    │   └── ZoomableWeightChart.js     # Interactive zoomable weight trend chart
    ├── constants/
    │   ├── foodDb.js                  # 124 curated & branded local foods (VERIFIED_FOOD_DB)
    │   └── mynetdiaryImport.js        # Historical food diary & weigh-in import helper
    ├── screens/
    │   ├── DiaryScreen.js             # Daily food log, calendar, pie charts, collapsible meals & deficit badge
    │   ├── CoachScreen.js             # Dr. Nutri AI nutrition coach
    │   ├── AnalyticsScreen.js         # Bio Age, Calorie Deficit Analysis, Steps Analytics & Diet Score
    │   ├── WeightScreen.js            # Weight progress, zoomable chart, insights & collapsible history
    │   └── SettingsScreen.js          # Apple Health sync, TDEE calculator, API keys & nutrition targets
    └── services/
        ├── aiCoach.js                 # OpenAI & Gemini chat client
        ├── appleHealth.js             # HealthKit read/write & 7-day history sync
        ├── bioAge.js                  # Biological Age scoring model
        ├── deficitAnalysis.js         # Energy balance, adaptive TDEE & deficit projections
        └── usdaFoodApi.js             # USDA FoodData Central search client
```

---

## 🚀 Running Locally

### 1. Install Dependencies
```bash
npm install
```

### 2. Optional Environment Variables (`.env`)
Create a `.env` file in the project root (ignored by git) or enter keys directly in **Settings**:
```env
EXPO_PUBLIC_AI_API_KEY=your_openai_or_gemini_key
EXPO_PUBLIC_USDA_API_KEY=your_usda_api_key
```

### 3. Run on a Physical iPhone with Apple HealthKit (Recommended)
HealthKit requires a native iOS Development Build (`com.andrewansah.nutritrack`):
```bash
npx expo run:ios --device
```
After the native build is installed once on your iPhone, start Metro anytime to receive live Fast Refresh updates over Wi-Fi:
```bash
npx expo start
```

### 4. Run on Simulator or Web (Without HealthKit)
- **iOS Simulator**: `npx expo run:ios` (or press `i` inside `npx expo start`)
- **Web Preview**: `npx expo start --web`
