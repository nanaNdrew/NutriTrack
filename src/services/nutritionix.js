const NUTRITIONIX_BASE_URL = 'https://trackapi.nutritionix.com/v2';

/**
 * Searches Nutritionix for instant auto-complete matching common and branded foods.
 */
export async function searchNutritionixInstant(query, appId, apiKey) {
  if (!query || !query.trim() || !appId || !apiKey) return [];

  const url = `${NUTRITIONIX_BASE_URL}/search/instant?query=${encodeURIComponent(query.trim())}&detailed=true`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'x-app-id': appId.trim(),
      'x-app-key': apiKey.trim(),
      'Content-Type': 'application/json'
    }
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Nutritionix API error (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  const results = [];

  // 1. Process Branded items (packaged & restaurant items with exact calories & macros)
  if (data.branded && Array.isArray(data.branded)) {
    data.branded.forEach(item => {
      results.push({
        id: item.nix_item_id || 'nix_b_' + Math.random().toString(36).substring(7),
        name: item.food_name,
        brand: item.brand_name_item_name || item.brand_name || 'Branded',
        serving: `${item.serving_qty || 1} ${item.serving_unit || 'serving'}`,
        calories: Math.round(item.nf_calories || 0),
        carbs: Math.round((item.nf_total_carbohydrate || 0) * 10) / 10,
        protein: Math.round((item.nf_protein || 0) * 10) / 10,
        fat: Math.round((item.nf_total_fat || 0) * 10) / 10,
        fiber: Math.round((item.nf_dietary_fiber || 0) * 10) / 10,
        sodium: Math.round(item.nf_sodium || 0),
        photo: item.photo?.thumb,
        source: 'nutritionix_branded'
      });
    });
  }

  // 2. Process Common items (USDA standard whole foods)
  if (data.common && Array.isArray(data.common)) {
    data.common.forEach(item => {
      results.push({
        id: 'nix_c_' + Math.random().toString(36).substring(7),
        name: item.food_name,
        brand: 'Common (USDA Standard)',
        serving: `${item.serving_qty || 1} ${item.serving_unit || 'serving'}`,
        calories: item.full_nutrients?.find(n => n.attr_id === 208) ? Math.round(item.full_nutrients.find(n => n.attr_id === 208).value) : Math.round(item.nf_calories || 0),
        carbs: item.full_nutrients?.find(n => n.attr_id === 205) ? Math.round(item.full_nutrients.find(n => n.attr_id === 205).value * 10) / 10 : 0,
        protein: item.full_nutrients?.find(n => n.attr_id === 203) ? Math.round(item.full_nutrients.find(n => n.attr_id === 203).value * 10) / 10 : 0,
        fat: item.full_nutrients?.find(n => n.attr_id === 204) ? Math.round(item.full_nutrients.find(n => n.attr_id === 204).value * 10) / 10 : 0,
        fiber: item.full_nutrients?.find(n => n.attr_id === 291) ? Math.round(item.full_nutrients.find(n => n.attr_id === 291).value * 10) / 10 : 0,
        sodium: item.full_nutrients?.find(n => n.attr_id === 307) ? Math.round(item.full_nutrients.find(n => n.attr_id === 307).value) : 0,
        photo: item.photo?.thumb,
        needsNutrientLookup: !item.full_nutrients || item.full_nutrients.length === 0,
        source: 'nutritionix_common'
      });
    });
  }

  return results;
}

/**
 * Natural language nutrient parsing via Nutritionix (/v2/natural/nutrients).
 * Example query: "1 cup oatmeal and 2 eggs"
 */
export async function parseNutritionixNatural(query, appId, apiKey) {
  if (!query || !query.trim() || !appId || !apiKey) return [];

  const url = `${NUTRITIONIX_BASE_URL}/natural/nutrients`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'x-app-id': appId.trim(),
      'x-app-key': apiKey.trim(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query: query.trim() })
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Nutritionix Natural Language error (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  if (!data.foods || !Array.isArray(data.foods)) return [];

  return data.foods.map((f, idx) => ({
    id: 'nix_nat_' + Date.now() + '_' + idx,
    name: f.food_name ? f.food_name.charAt(0).toUpperCase() + f.food_name.slice(1) : 'Food Item',
    brand: f.brand_name || 'Nutritionix Natural Analysis',
    serving: `${f.serving_qty || 1} ${f.serving_unit || 'serving'} (${Math.round(f.serving_weight_grams || 0)}g)`,
    calories: Math.round(f.nf_calories || 0),
    carbs: Math.round((f.nf_total_carbohydrate || 0) * 10) / 10,
    protein: Math.round((f.nf_protein || 0) * 10) / 10,
    fat: Math.round((f.nf_total_fat || 0) * 10) / 10,
    fiber: Math.round((f.nf_dietary_fiber || 0) * 10) / 10,
    sodium: Math.round(f.nf_sodium || 0),
    photo: f.photo?.thumb,
    source: 'nutritionix_natural'
  }));
}

