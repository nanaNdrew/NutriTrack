# NutriTrack AI — Implementation Roadmap

Planned upgrades organized by whether they ship over **Fast Refresh** (pure JS) or require a one-time **iOS Development Build** (`npx expo run:ios --device`).

---

## Phase 1 — Accuracy & Daily Logging (Pure JS / Fast Refresh)

### 1.1 Scale USDA Nutrition Values to Serving Size
- **Target File**: [`src/services/usdaFoodApi.js`](src/services/usdaFoodApi.js) (`searchUSDAFoods`)
- **Problem**: USDA FoodData Central reports `foodNutrients` per `100g` / `100mL`, whereas branded results display `householdServingFullText` (e.g., `1 cup`, `2 slices`) alongside `servingSize`.
- **Implementation**:
  - When `f.dataType === 'Branded'` and `Number(f.servingSize) > 0`, compute `scale = Number(f.servingSize) / 100` (when `servingSizeUnit` is `g` or `ml`) and apply it to calories, protein, carbs, fat, fiber, and sodium.
  - Keep a fallback per-100g label when `servingSize` is missing so displayed servings always match the macro numbers.

### 1.2 Edit Logged Foods & Save Favorite Meal Combos
- **Target File**: [`src/screens/DiaryScreen.js`](src/screens/DiaryScreen.js)
- **Implementation**:
  - Make each food row inside an expanded meal clickable to open an inline/modal portion editor (`0.25x`–`3x` multiplier or custom gram/calorie override) instead of delete-and-readd.
  - Add a **Save as Favorite / Combo** action on a meal header (storing reusable meal bundles in `appState.favoriteMeals`) with a **Favorites** tab inside the Add Food modal for 1-tap logging.

### 1.3 AI Natural-Language Quick Log
- **Target Files**: [`src/services/aiCoach.js`](src/services/aiCoach.js), [`src/screens/DiaryScreen.js`](src/screens/DiaryScreen.js)
- **Implementation**:
  - Add a **Quick Parse** input in the Add Food modal (e.g., `"2 boiled eggs and 1 cup jasmine rice"`).
  - Prompt OpenAI/Gemini to return strict JSON macro estimates (`name`, `serving`, `calories`, `protein`, `carbs`, `fat`, `fiber`, `sodium`) so users can review and insert multiple foods in one tap.

---

## Phase 2 — Customization & Deeper Coaching (Pure JS / Fast Refresh)

### 2.1 Macro Ratio Editor in Settings
- **Target File**: [`src/screens/SettingsScreen.js`](src/screens/SettingsScreen.js)
- **Implementation**:
  - Add Carbs / Protein / Fat `%` inputs and quick presets (e.g., `40/40/20 High Protein`, `45/30/25 Balanced`, `25/40/35 Low Carb`) persisting to `userProfile.macroRatios`.
  - Validate that macro percentages sum to `100%` before saving so [`DiaryScreen.js`](src/screens/DiaryScreen.js), [`CoachScreen.js`](src/screens/CoachScreen.js), [`AnalyticsScreen.js`](src/screens/AnalyticsScreen.js), and [`dietQuality.js`](src/services/dietQuality.js) stay synchronized.

### 2.2 Enrich Dr. Nutri Context & One-Tap Meal Logging
- **Target File**: [`src/screens/CoachScreen.js`](src/screens/CoachScreen.js)
- **Implementation**:
  - Inject [`computeDeficitAnalysis`](src/services/deficitAnalysis.js) (`avgDailyDeficit`, `weekdayAvgDeficit` vs `weekendAvgDeficit`, `adaptiveTdee`), [`computeDietQuality`](src/services/dietQuality.js) (`topBoosters`), and today's Apple Health steps into `buildSystemContext()`.
  - Optional: surface structured meal suggestions with a `+ Log to Diary` chip.

---

## Phase 3 — Native iOS Features (Requires `npx expo run:ios --device`)

### 3.1 UPC Barcode Scanner
- **Target Files**: `package.json`, `app.json`, [`src/services/usdaFoodApi.js`](src/services/usdaFoodApi.js), [`src/screens/DiaryScreen.js`](src/screens/DiaryScreen.js)
- **Implementation**:
  - Install `expo-camera` with camera usage permission in [`app.json`](app.json).
  - Add a **Scan Barcode** button in the Diary Add Food modal that queries USDA FoodData Central (`gtinUpc`) or OpenFoodFacts by UPC code and pre-fills the food entry.
  - Rebuild native binary once via `npx expo run:ios --device`.

### 3.2 Daily Reminders & Notifications
- **Target Files**: `package.json`, [`src/screens/SettingsScreen.js`](src/screens/SettingsScreen.js)
- **Implementation**:
  - Install `expo-notifications` and add optional local daily reminders (morning weigh-in and evening food-log check-in) configurable in Settings.

---

## Verification Checklist
- Parse all modified JS/JSX files with `@babel/parser`.
- Verify end-to-end bundling with `npx expo export --platform ios`.
- Confirm zero secrets or `.env` values are included before committing to GitHub.
