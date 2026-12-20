import React, { useState, useRef } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { fetchAICoachReply } from '../services/aiCoach';

export default function CoachScreen({ appState }) {
  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: "Hello! I'm Dr. Nutri, your clinical AI Nutrition Coach. Ask me what to eat for dinner, high-protein snack ideas, or how to hit your macro targets today!"
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollViewRef = useRef();

  const userProfile = appState?.userProfile || {};
  const todayStr = new Date().toISOString().split('T')[0];
  const today = appState?.days?.[todayStr] || appState?.days?.['today'] || { meals: {}, exercises: [] };

  // Calculate live daily intake
  let foodCal = 0, carbs = 0, protein = 0, fat = 0, fiber = 0, sodium = 0;
  Object.keys(today.meals || {}).forEach(k => {
    (today.meals[k] || []).forEach(item => {
      foodCal += item.calories || 0;
      carbs += item.carbs || 0;
      protein += item.protein || 0;
      fat += item.fat || 0;
      fiber += item.fiber || 0;
      sodium += item.sodium || 0;
    });
  });

  let burnCal = 0;
  (today.exercises || []).forEach(e => { burnCal += e.calories || 0; });

  const budget = userProfile.calorieBudget || 2000;
  const left = budget - (foodCal - burnCal);
  const proteinTarget = Math.round((budget * ((userProfile.macroRatios?.protein || 30) / 100)) / 4);
  const proteinLeft = Math.max(0, proteinTarget - Math.round(protein));

  const buildSystemContext = () => {
    return `You are Dr. Nutri, a board-certified clinical nutritionist and supportive dietitian.
User Context:
- Daily Calorie Budget: ${budget} kcal
- Food Logged Today: ${foodCal} kcal
- Exercise Burn: ${burnCal} kcal
- Remaining Calories: ${left} kcal
- Current Weight: ${userProfile.weight || 174.5} lbs (Goal: ${userProfile.goalWeight || 165.0} lbs)
- Macros Today: Carbs: ${Math.round(carbs)}g, Protein: ${Math.round(protein)}g / ${proteinTarget}g, Fat: ${Math.round(fat)}g, Fiber: ${Math.round(fiber)}g, Sodium: ${Math.round(sodium)}mg.
Provide concise, empathetic, science-based recommendations. Emphasize actionable meal or snack choices with estimated calories and protein.`;
  };

  const callLiveAI = async (query) => {
    const reply = await fetchAICoachReply({
      aiConfig: userProfile.aiConfig,
      systemContext: buildSystemContext(),
      messages,
      query
    });
    return reply || simulateSmartResponse(query);
  };

  const simulateSmartResponse = (query) => {
    const lower = query.toLowerCase();
    if (lower.includes('dinner')) {
      return `🥗 Dinner Recommendation (${left > 0 ? `${left} kcal remaining` : 'Keep it light'}):
• 6 oz Grilled Salmon or Chicken Breast (~240-280 kcal, 35-42g Protein)
• 1 cup Steamed Broccoli or Asparagus with garlic (~45 kcal, 3g Fiber)
• 1/2 cup Quinoa or Roasted Sweet Potato (~110 kcal, 24g Carbs)
Total: ~435 kcal | 40g Protein. This perfectly targets your remaining ${proteinLeft}g protein goal!`;
    } else if (lower.includes('snack')) {
      return `🍗 High-Protein Snacks Under 200 kcal:
• Nonfat Greek Yogurt (170g) + handful blueberries: 120 kcal, 18g Protein
• 2 Hard Boiled Eggs + pinch of sea salt: 144 kcal, 12.6g Protein
• Fairlife Elite or Quest Protein Bar: 190-230 kcal, 21-42g Protein
• 1/2 cup Low-Fat Cottage Cheese: 90 kcal, 14g Protein`;
    } else if (lower.includes('protein') || lower.includes('macro')) {
      return `📊 Macro Analysis:
You have logged ${Math.round(protein)}g of protein today against your ${proteinTarget}g target (${proteinLeft}g remaining).
Prioritize lean poultry, egg whites, whey protein, or seitan to hit your target while staying within your ${budget} kcal budget!`;
    }
    return `Clinical Dietitian Insight:
You currently have ${left} kcal left today with ${proteinLeft}g of protein needed. To stay satiated and maintain lean mass while reaching your goal of ${userProfile.goalWeight || 165} lbs, ensure your upcoming meal pairs lean protein with high-volume greens and ample water.

Tip: Connect your live OpenAI or Gemini API key in Settings for fully customized conversational reasoning!`;
  };

  const handleSend = async (textToSend) => {
    const query = textToSend || input;
    if (!query.trim() || loading) return;

    const newMsgs = [...messages, { sender: 'user', text: query.trim() }];
    setMessages(newMsgs);
    setInput('');
    setLoading(true);

    try {
      const reply = await callLiveAI(query.trim());
      setMessages([...newMsgs, { sender: 'ai', text: reply }]);
    } catch (err) {
      setMessages([
        ...newMsgs,
        {
          sender: 'ai',
          text: `⚠️ API Error: ${err.message}. Showing clinical fallback:\n\n${simulateSmartResponse(query)}`
        }
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  return (
    <View style={styles.container}>
      {/* Real-time contextual banner */}
      <View style={styles.topBanner}>
        <Text style={styles.bannerText}>
          Budget: <Text style={styles.bannerBold}>{budget}</Text> • Left: <Text style={styles.bannerBold}>{left} kcal</Text> • Protein Needed: <Text style={styles.bannerBold}>{proteinLeft}g</Text>
        </Text>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.stream}
        contentContainerStyle={{ padding: 16 }}
        onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((m, idx) => (
          <View key={idx} style={[styles.bubble, m.sender === 'user' ? styles.userBubble : styles.aiBubble]}>
            <Text style={[styles.msgText, m.sender === 'user' ? styles.userText : styles.aiText]}>{m.text}</Text>
          </View>
        ))}
        {loading && (
          <View style={[styles.bubble, styles.aiBubble, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <ActivityIndicator size="small" color="#059669" />
            <Text style={{ color: '#64748b', fontSize: 13, fontStyle: 'italic' }}>Dr. Nutri is analyzing...</Text>
          </View>
        )}
      </ScrollView>

      {/* Suggested chips */}
      <View style={styles.chipRow}>
        <TouchableOpacity style={styles.chip} onPress={() => handleSend("What should I eat for dinner based on my remaining budget?")}>
          <Text style={styles.chipText}>🥗 Dinner Ideas</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.chip} onPress={() => handleSend("Give me high-protein snacks under 200 calories")}>
          <Text style={styles.chipText}>🍗 Protein Snacks</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.chip} onPress={() => handleSend("How are my macros looking today?")}>
          <Text style={styles.chipText}>📊 Macro Check</Text>
        </TouchableOpacity>
      </View>

      {/* Input */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Ask Dr. Nutri anything..."
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => handleSend(null)}
          returnKeyType="send"
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!input.trim() || loading) ? styles.sendBtnDisabled : null]}
          onPress={() => handleSend(null)}
          disabled={!input.trim() || loading}
        >
          <Text style={styles.sendText}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  topBanner: { backgroundColor: '#ecfdf5', paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#d1fae5' },
  bannerText: { fontSize: 11, color: '#047857', textAlign: 'center' },
  bannerBold: { fontWeight: '700' },
  stream: { flex: 1 },
  bubble: { maxWidth: '85%', padding: 13, borderRadius: 16, marginBottom: 10 },
  aiBubble: { backgroundColor: '#ffffff', alignSelf: 'flex-start', borderWidth: 1, borderColor: '#e2e8f0' },
  userBubble: { backgroundColor: '#059669', alignSelf: 'flex-end' },
  msgText: { fontSize: 14, lineHeight: 21 },
  aiText: { color: '#1e293b' },
  userText: { color: '#ffffff', fontWeight: '500' },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 8, flexWrap: 'wrap' },
  chip: { backgroundColor: '#ecfdf5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#a7f3d0' },
  chipText: { fontSize: 12, color: '#047857', fontWeight: '600' },
  inputRow: { flexDirection: 'row', padding: 12, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#e2e8f0', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: '#f1f5f9', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  sendBtn: { backgroundColor: '#059669', paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center', borderRadius: 12 },
  sendBtnDisabled: { backgroundColor: '#94a3b8' },
  sendText: { color: '#ffffff', fontWeight: '700', fontSize: 14 }
});
