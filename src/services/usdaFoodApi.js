export const DEFAULT_USDA_KEY = (process.env.EXPO_PUBLIC_USDA_API_KEY || '').trim() || 'DEMO_KEY';
const USDA_BASE_URL = 'https://api.nal.usda.gov/fdc/v1';

function formatFoodName(str) {
  if (!str) return 'Food Item';
  return str
    .toLowerCase()
    .split(', ')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(', ');
}

function getNutrient(f, matcher) {
  if (!f.foodNutrients || !Array.isArray(f.foodNutrients)) return 0;
  const found = f.foodNutrients.find(matcher);
  return found ? Math.round(found.value * 10) / 10 : 0;
}

/**
 * Searches USDA FoodData Central database (350,000+ foods).
 * 100% Free US Government Database.
 * Includes thousands of items from Great Value, Tyson, Kirkland, Trader Joe's, etc.
 */
export async function searchUSDAFoods(query, apiKey = DEFAULT_USDA_KEY, pageSize = 25) {
  if (!query || !query.trim()) return [];

  const key = apiKey && apiKey.trim() && apiKey.trim() !== 'DEMO_KEY' ? apiKey.trim() : DEFAULT_USDA_KEY;
  const url = `${USDA_BASE_URL}/foods/search?query=${encodeURIComponent(query.trim())}&dataType=Branded,Foundation,SR%20Legacy&pageSize=${pageSize}&api_key=${key}`;

  const res = await fetch(url);
  if (res.status === 429) {
    throw new Error('USDA API hourly limit reached (1,000 requests/hr). Please try again shortly.');
  }

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`USDA API error (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  if (!data.foods || !Array.isArray(data.foods)) return [];

  return data.foods.map((f, idx) => {
    // Energy in kcal
    const cal = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('energy') && (n.unitName || '').toLowerCase() === 'kcal')
      || getNutrient(f, n => n.nutrientId === 1008 || n.nutrientId === 208);
    const protein = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('protein') || n.nutrientId === 1003);
    const fat = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('total lipid') || n.nutrientId === 1004);
    const carbs = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('carbohydrate') || n.nutrientId === 1005);
    const fiber = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('fiber') || n.nutrientId === 1079);
    const sodium = getNutrient(f, n => (n.nutrientName || '').toLowerCase().includes('sodium') || n.nutrientId === 1093);

    const serving = f.householdServingFullText
      || (f.servingSize ? `${f.servingSize} ${f.servingSizeUnit || 'g'}` : '100g');

    const brand = f.brandOwner || f.brandName || (f.dataType ? `USDA (${f.dataType})` : 'USDA Standard');

    return {
      id: 'usda_' + (f.fdcId || idx),
      name: formatFoodName(f.description),
      brand,
      serving,
      calories: Math.round(cal),
      carbs,
      protein,
      fat,
      fiber,
      sodium,
      source: 'usda'
    };
  });
}
