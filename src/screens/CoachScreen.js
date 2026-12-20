import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  Keyboard
} from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { fetchAICoachReply, cleanAiMarkdown } from '../services/aiCoach';
import { useLocalTodayStr } from '../utils/dateUtils';

const WELCOME_MSG = {
  sender: 'ai',
  text: "Hello! I'm Dr. Nutri, your clinical AI Nutrition Coach. Ask me what to eat for dinner, high-protein snack ideas, or how to hit your macro targets today!"
};

function FormattedCoachMessage({ text, isUser }) {
  if (isUser) {
    return <Text style={[styles.msgText, styles.userText]}>{text}</Text>;
  }

  const cleaned = cleanAiMarkdown(text);
  const lines = cleaned.split('\n');

  return (
    <View style={{ gap: 4 }}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <View key={i} style={{ height: 4 }} />;
        }

        // Numbered item header e.g. "1. Greek Yogurt (6 oz)"
        if (/^\d+\.\s+/.test(trimmed)) {
          return (
            <Text key={i} style={styles.aiHeadingLine}>
              {trimmed}
            </Text>
          );
        }

        // Bullet line with optional "Label: value" split e.g. "• Calories: ~100"
        if (trimmed.startsWith('• ')) {
          const content = trimmed.slice(2);
          const colonIdx = content.indexOf(':');
          if (colonIdx > 0 && colonIdx <= 24) {
            const label = content.slice(0, colonIdx + 1);
            const rest = content.slice(colonIdx + 1);
            return (
              <View key={i} style={styles.bulletRow}>
                <Text style={styles.bulletDot}>•</Text>
                <Text style={[styles.msgText, styles.aiText, { flex: 1 }]}>
                  <Text style={styles.labelBold}>{label}</Text>
                  {rest}
                </Text>
              </View>
            );
          }
          return (
            <View key={i} style={styles.bulletRow}>
              <Text style={styles.bulletDot}>•</Text>
              <Text style={[styles.msgText, styles.aiText, { flex: 1 }]}>{content}</Text>
            </View>
          );
        }

        // General line with optional short "Label: value"
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx > 0 && colonIdx <= 22 && !trimmed.startsWith('http')) {
          const label = trimmed.slice(0, colonIdx + 1);
          const rest = trimmed.slice(colonIdx + 1);
          return (
            <Text key={i} style={[styles.msgText, styles.aiText]}>
              <Text style={styles.labelBold}>{label}</Text>
              {rest}
            </Text>
          );
        }

        return (
          <Text key={i} style={[styles.msgText, styles.aiText]}>
            {trimmed}
          </Text>
        );
      })}
    </View>
  );
}

export default function CoachScreen({ appState, saveState }) {
  const savedActive = Array.isArray(appState?.coachMessages) && appState.coachMessages.length > 0
    ? appState.coachMessages
    : [WELCOME_MSG];

  const [messages, setMessages] = useState(savedActive);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const scrollViewRef = useRef();
  const headerHeight = useHeaderHeight();

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, () => {
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 80);
    });
    return () => sub?.remove?.();
  }, []);

  const latestStateRef = useRef(appState);
  latestStateRef.current = appState;

  // Sync in persisted messages on initial hydration from AsyncStorage
  useEffect(() => {
    if (Array.isArray(appState?.coachMessages) && appState.coachMessages.length > 0) {
      setMessages(appState.coachMessages);
    }
  }, [appState?.coachMessages]);

  const savedChats = Array.isArray(appState?.savedCoachChats) ? appState.savedCoachChats : [];

  const todayStr = useLocalTodayStr();
  const userProfile = appState?.userProfile || {};
  const today = appState?.days?.[todayStr] || { meals: {}, exercises: [] };

  let foodCal = 0;
  let carbs = 0;
  let protein = 0;
  let fat = 0;
  let fiber = 0;
  let sodium = 0;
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

  let manualBurn = 0;
  (today.exercises || []).forEach(e => { manualBurn += e.calories || 0; });
  const burnCal = Math.max(manualBurn, today.appleHealth?.activeCalories || 0);

  const budget = userProfile.calorieBudget || 2000;
  const left = budget + burnCal - foodCal;
  const proteinTarget = Math.round((budget * ((userProfile.macroRatios?.protein || 30) / 100)) / 4);
  const proteinLeft = Math.max(0, proteinTarget - Math.round(protein));

  const persistMessages = (nextMsgs, nextSavedChats) => {
    setMessages(nextMsgs);
    if (!saveState) return;
    const base = latestStateRef.current || appState || {};
    saveState({
      ...base,
      coachMessages: nextMsgs,
      ...(nextSavedChats !== undefined ? { savedCoachChats: nextSavedChats } : {})
    });
  };

  const buildSystemContext = () => {
    return `You are Dr. Nutri, a board-certified clinical nutritionist and supportive dietitian.
User Context:
- Daily Calorie Budget: ${budget} kcal
- Food Logged Today: ${foodCal} kcal
- Exercise / Active Burn: ${burnCal} kcal
- Remaining Calories: ${left} kcal
- Current Weight: ${userProfile.weight || 174.5} lbs (Goal: ${userProfile.goalWeight || 165.0} lbs)
- Macros Today: Carbs ${Math.round(carbs)}g, Protein ${Math.round(protein)}g / ${proteinTarget}g, Fat ${Math.round(fat)}g, Fiber ${Math.round(fiber)}g, Sodium ${Math.round(sodium)}mg.

Formatting rules:
- Write in clean, warm, human-friendly plain text.
- Organize options using numbered items (1., 2., 3.) and clean bullet points (• ).
- NEVER use markdown asterisks (** or *), hashtags (#), underscores (_), or code blocks.`;
  };

  const callLiveAI = async (query, history) => {
    const reply = await fetchAICoachReply({
      aiConfig: userProfile.aiConfig,
      systemContext: buildSystemContext(),
      messages: history,
      query
    });
    return reply || simulateSmartResponse(query);
  };

  const simulateSmartResponse = (query) => {
    const lower = query.toLowerCase();
    if (lower.includes('dinner')) {
      return `Dinner Ideas (${left > 0 ? `${left} kcal remaining` : 'Keep portions light'}):
1. Grilled Salmon or Chicken Breast (6 oz)
• Calories: ~240-280 kcal
• Protein: 35-42g
2. Steamed Broccoli or Asparagus with Garlic (1 cup)
• Calories: ~45 kcal | Fiber: 3g
3. Quinoa or Roasted Sweet Potato (1/2 cup)
• Calories: ~110 kcal | Carbs: 24g

Tip: Pairing lean protein with high-fiber vegetables helps cover your remaining ${proteinLeft}g protein target.`;
    }
    if (lower.includes('snack')) {
      return `High-Protein Snacks Under 200 kcal:
1. Plain Nonfat Greek Yogurt (170g) with Blueberries
• Calories: ~120 kcal | Protein: 18g
2. Two Hard-Boiled Eggs with Sea Salt
• Calories: ~144 kcal | Protein: 13g
3. Low-Fat Cottage Cheese (1/2 cup)
• Calories: ~90 kcal | Protein: 14g
4. Protein Shake (1 scoop in water)
• Calories: ~120 kcal | Protein: 24g`;
    }
    if (lower.includes('protein') || lower.includes('macro')) {
      return `Today's Macro Check:
• Calories: ${foodCal.toLocaleString()} / ${budget.toLocaleString()} kcal (${left >= 0 ? `${left} left` : `${Math.abs(left)} over`})
• Protein: ${Math.round(protein)}g / ${proteinTarget}g (${proteinLeft}g remaining)
• Carbs: ${Math.round(carbs)}g | Fat: ${Math.round(fat)}g

Tip: Focus your next meal around lean poultry, egg whites, Greek yogurt, or tuna to close your ${proteinLeft}g protein gap cleanly.`;
    }
    return `Clinical Dietitian Summary:
You have ${left} kcal remaining today with ${proteinLeft}g of protein still needed toward your target. Pairing a lean protein anchor with high-volume vegetables and water will keep hunger low while progressing toward your ${userProfile.goalWeight || 165} lb goal.`;
  };

  const handleSend = async (textToSend) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    const newMsgs = [...messages, { sender: 'user', text: query, timestamp: Date.now() }];
    persistMessages(newMsgs);
    setInput('');
    setLoading(true);

    try {
      const reply = await callLiveAI(query, newMsgs);
      persistMessages([...newMsgs, { sender: 'ai', text: cleanAiMarkdown(reply), timestamp: Date.now() }]);
    } catch (err) {
      const fallback = simulateSmartResponse(query);
      persistMessages([
        ...newMsgs,
        {
          sender: 'ai',
          text: `Could not reach live AI (${err.message}). Showing offline recommendation:\n\n${fallback}`,
          timestamp: Date.now()
        }
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const handleNewChat = () => {
    const hasUserTurns = messages.some(m => m.sender === 'user');
    if (hasUserTurns) {
      const firstUser = messages.find(m => m.sender === 'user')?.text || 'Nutrition Chat';
      const title = firstUser.length > 48 ? `${firstUser.slice(0, 45)}...` : firstUser;
      const entry = {
        id: `chat_${Date.now()}`,
        title,
        updatedAt: new Date().toISOString(),
        messages
      };
      const updatedSaved = [entry, ...savedChats].slice(0, 30);
      persistMessages([WELCOME_MSG], updatedSaved);
    } else {
      persistMessages([WELCOME_MSG]);
    }
  };

  const handleLoadSavedChat = (chat) => {
    if (!chat?.messages?.length) return;
    // Archive current unsaved chat if it has user messages and isn't already identical
    const hasUserTurns = messages.some(m => m.sender === 'user');
    let nextSaved = savedChats;
    if (hasUserTurns) {
      const sameLast = savedChats[0]?.messages?.length === messages.length &&
        savedChats[0]?.messages?.[messages.length - 1]?.text === messages[messages.length - 1]?.text;
      if (!sameLast) {
        const firstUser = messages.find(m => m.sender === 'user')?.text || 'Nutrition Chat';
        const title = firstUser.length > 48 ? `${firstUser.slice(0, 45)}...` : firstUser;
        nextSaved = [
          { id: `chat_${Date.now()}`, title, updatedAt: new Date().toISOString(), messages },
          ...savedChats
        ].slice(0, 30);
      }
    }
    persistMessages(chat.messages, nextSaved);
    setHistoryModalOpen(false);
  };

  const handleDeleteSavedChat = (chatId) => {
    const nextSaved = savedChats.filter(c => c.id !== chatId);
    persistMessages(messages, nextSaved);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
      {/* Contextual nutrition banner + chat actions */}
      <View style={styles.topBanner}>
        <Text style={styles.bannerText}>
          Budget: <Text style={styles.bannerBold}>{budget}</Text> • Left: <Text style={styles.bannerBold}>{left} kcal</Text> • Protein Needed: <Text style={styles.bannerBold}>{proteinLeft}g</Text>
        </Text>
        <View style={styles.chatToolbar}>
          <Text style={styles.savedStatusText}>✓ Chats auto-saved</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity style={styles.toolBtn} onPress={() => setHistoryModalOpen(true)}>
              <Text style={styles.toolBtnText}>Saved ({savedChats.length})</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.toolBtn, styles.toolBtnNew]} onPress={handleNewChat}>
              <Text style={[styles.toolBtnText, { color: '#059669' }]}>+ New Chat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.stream}
        contentContainerStyle={{ padding: 16 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((m, idx) => (
          <View key={idx} style={[styles.bubble, m.sender === 'user' ? styles.userBubble : styles.aiBubble]}>
            <FormattedCoachMessage text={m.text} isUser={m.sender === 'user'} />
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
          placeholderTextColor="#94a3b8"
          value={input}
          onChangeText={setInput}
          onFocus={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 120)}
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

      {/* Saved Chats Modal */}
      <Modal visible={historyModalOpen} animationType="slide" onRequestClose={() => setHistoryModalOpen(false)}>
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Saved Coach Chats</Text>
              <Text style={styles.modalSub}>{savedChats.length} archived conversations</Text>
            </View>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setHistoryModalOpen(false)}>
              <Text style={styles.modalCloseText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1, paddingHorizontal: 16 }}>
            {savedChats.length === 0 ? (
              <View style={styles.emptySavedBox}>
                <Text style={styles.emptySavedTitle}>No archived chats yet</Text>
                <Text style={styles.emptySavedDesc}>
                  Your active conversation is always saved automatically. Tap "+ New Chat" anytime to archive a chat here and start a fresh topic.
                </Text>
              </View>
            ) : (
              savedChats.map(chat => (
                <View key={chat.id} style={styles.savedChatCard}>
                  <TouchableOpacity style={{ flex: 1, paddingRight: 10 }} onPress={() => handleLoadSavedChat(chat)}>
                    <Text style={styles.savedChatTitle}>{chat.title}</Text>
                    <Text style={styles.savedChatMeta}>
                      {chat.messages?.length || 0} messages • {new Date(chat.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.deleteChatBtn}
                    onPress={() => handleDeleteSavedChat(chat.id)}
                  >
                    <Text style={styles.deleteChatText}>Delete</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  topBanner: { backgroundColor: '#ecfdf5', paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#d1fae5' },
  bannerText: { fontSize: 11, color: '#047857', textAlign: 'center' },
  bannerBold: { fontWeight: '700' },
  chatToolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  savedStatusText: { fontSize: 10, fontWeight: '700', color: '#059669' },
  toolBtn: { backgroundColor: '#ffffff', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: '#a7f3d0' },
  toolBtnNew: { backgroundColor: '#ffffff', borderColor: '#10b981' },
  toolBtnText: { fontSize: 11, fontWeight: '800', color: '#0f172a' },

  stream: { flex: 1 },
  bubble: { maxWidth: '88%', padding: 13, borderRadius: 16, marginBottom: 10 },
  aiBubble: { backgroundColor: '#ffffff', alignSelf: 'flex-start', borderWidth: 1, borderColor: '#e2e8f0' },
  userBubble: { backgroundColor: '#059669', alignSelf: 'flex-end' },
  msgText: { fontSize: 14, lineHeight: 20 },
  aiText: { color: '#1e293b' },
  userText: { color: '#ffffff', fontWeight: '500' },
  aiHeadingLine: { fontSize: 14, lineHeight: 20, fontWeight: '800', color: '#0f172a', marginTop: 4 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 6, gap: 6 },
  bulletDot: { fontSize: 14, lineHeight: 20, color: '#059669', fontWeight: '800' },
  labelBold: { fontWeight: '700', color: '#0f172a' },

  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 8, flexWrap: 'wrap' },
  chip: { backgroundColor: '#ecfdf5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#a7f3d0' },
  chipText: { fontSize: 12, color: '#047857', fontWeight: '600' },
  inputRow: { flexDirection: 'row', padding: 12, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#e2e8f0', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: '#f1f5f9', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  sendBtn: { backgroundColor: '#059669', paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center', borderRadius: 12 },
  sendBtnDisabled: { backgroundColor: '#94a3b8' },
  sendText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },

  modalSafe: { flex: 1, backgroundColor: '#f8fafc' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  modalSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  modalCloseBtn: { backgroundColor: '#e2e8f0', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  modalCloseText: { fontSize: 12, fontWeight: '800', color: '#0f172a' },
  emptySavedBox: { backgroundColor: '#ffffff', borderRadius: 16, padding: 20, marginTop: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  emptySavedTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  emptySavedDesc: { fontSize: 13, color: '#64748b', lineHeight: 19 },
  savedChatCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  savedChatTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  savedChatMeta: { fontSize: 11, color: '#64748b', marginTop: 3 },
  deleteChatBtn: { backgroundColor: '#fef2f2', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  deleteChatText: { fontSize: 11, fontWeight: '700', color: '#dc2626' }
});
