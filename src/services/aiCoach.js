export const DEFAULT_AI_API_KEY = (process.env.EXPO_PUBLIC_AI_API_KEY || '').trim();
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.0-flash'];

/**
 * Infers the AI provider from the API key prefix.
 * Google AI Studio and Vertex AI Express keys start with 'AIza' or 'AQ.'.
 */
export function detectAIProvider(rawKey) {
  const key = (rawKey || '').trim();
  if (!key) return 'auto';
  if (key.startsWith('AIza') || key.startsWith('AQ.')) return 'gemini';
  if (key.startsWith('sk-')) return 'openai';
  return 'auto';
}

export function getAIProviderLabel(rawKey) {
  const provider = detectAIProvider(rawKey);
  if (provider === 'gemini') return 'Google Gemini';
  if (provider === 'openai') return 'OpenAI';
  return 'Standard API';
}

async function postJson(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

function getGeminiCandidateModels(configuredModel) {
  const trimmed = (configuredModel || '').trim();
  // gemini-1.5-* models are retired; skip if stored from an older config
  const isUsableGeminiModel = trimmed.includes('gemini') && !trimmed.includes('gemini-1.5');
  if (!isUsableGeminiModel) return GEMINI_MODELS;
  return [trimmed, ...GEMINI_MODELS.filter(m => m !== trimmed)];
}

async function discoverAIStudioModels(key, existingModels) {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': key }
    });
    if (!res.ok) return [];
    const data = await res.json();
    const available = (data.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => (m.name || '').replace(/^models\//, ''))
      .filter(name => name && !existingModels.includes(name));

    // Prefer fast flash chat models over specialized/legacy ones
    return available.sort((a, b) => {
      const score = n => (n.includes('flash') ? 0 : 1) + (n.includes('gemini') ? 0 : 2);
      return score(a) - score(b);
    });
  } catch {
    return [];
  }
}

async function tryAIStudio({ key, candidateModels, payload }) {
  let sawNotFound = false;
  let errorMsg = null;

  const attemptModels = async (modelsToTry) => {
    for (const model of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const { status, data } = await postJson(url, { 'x-goog-api-key': key }, payload);
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply) return reply.trim();

      if (data?.error?.message) errorMsg = data.error.message;
      if (status === 404) {
        sawNotFound = true;
      } else {
        return null;
      }
    }
    return null;
  };

  const directReply = await attemptModels(candidateModels);
  if (directReply) return { reply: directReply };

  if (sawNotFound) {
    const discovered = await discoverAIStudioModels(key, candidateModels);
    if (discovered.length > 0) {
      const discoveredReply = await attemptModels(discovered.slice(0, 3));
      if (discoveredReply) return { reply: discoveredReply };
    }
  }

  return { error: errorMsg };
}

async function tryVertexExpress({ key, candidateModels, payload }) {
  let errorMsg = null;
  for (const model of candidateModels) {
    const url = `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const { status, data } = await postJson(url, {}, payload);
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (reply) return { reply: reply.trim() };

    if (data?.error?.message) errorMsg = data.error.message;
    if (status !== 404) break;
  }
  return { error: errorMsg };
}

export function cleanAiMarkdown(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .replace(/\r\n/g, '\n')
    // Strip markdown headings like "### Title" -> "Title"
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Strip bold/italic wrappers (**text**, __text__)
    .replace(/\*\*(.*?)\*\*/gs, '$1')
    .replace(/__(.*?)__/gs, '$1')
    // Strip inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Convert leading markdown list markers ("- " or "* ") into clean bullet ("• ")
    .replace(/^\s*[-*]\s+/gm, '• ')
    // Remove any remaining stray double/triple asterisks
    .replace(/\*{2,}/g, '')
    // Collapse excess blank lines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function callGemini({ key, preferredModel, systemContext, query }) {
  const candidateModels = getGeminiCandidateModels(preferredModel);
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: `${systemContext}\n\nUser Question: ${query}` }]
      }
    ]
  };

  const studioResult = await tryAIStudio({ key, candidateModels, payload });
  if (studioResult.reply) return studioResult.reply;

  const isBillingOrQuotaError = /prepayment|billing|quota/i.test(studioResult.error || '');
  if (key.startsWith('AQ.') && !isBillingOrQuotaError) {
    const vertexResult = await tryVertexExpress({ key, candidateModels, payload });
    if (vertexResult.reply) return vertexResult.reply;

    // Preserve the primary AI Studio error if Vertex is simply blocked by key restrictions
    if (studioResult.error && vertexResult.error?.includes('are blocked')) {
      throw new Error(studioResult.error);
    }
    if (vertexResult.error && studioResult.error) {
      throw new Error(`${studioResult.error} (Vertex fallback: ${vertexResult.error})`);
    }
    throw new Error(vertexResult.error || studioResult.error || 'Gemini API Error');
  }

  throw new Error(studioResult.error || 'Gemini API Error');
}

async function callOpenAI({ key, preferredModel, systemContext, messages, query }) {
  const model = preferredModel && !preferredModel.includes('gemini') ? preferredModel : 'gpt-4o-mini';
  const chatMessages = [
    { role: 'system', content: systemContext },
    ...messages.slice(-4).map(m => ({
      role: m.sender === 'user' ? 'user' : 'assistant',
      content: m.text
    })),
    { role: 'user', content: query }
  ];

  const { data } = await postJson(
    'https://api.openai.com/v1/chat/completions',
    { Authorization: `Bearer ${key}` },
    { model, messages: chatMessages, temperature: 0.7 }
  );

  const reply = data?.choices?.[0]?.message?.content;
  if (reply) return reply.trim();
  if (data?.error?.message) throw new Error(data.error.message);
  return null;
}

/**
 * Sends a prompt to the configured AI Coach provider (Google Gemini or OpenAI).
 */
export async function fetchAICoachReply({ aiConfig, systemContext, messages, query }) {
  const key = (aiConfig?.apiKey || '').trim();
  if (!key) return null;

  const detected = detectAIProvider(key);
  const provider = detected !== 'auto' ? detected : (aiConfig?.provider || 'auto');

  let rawReply = null;
  if (provider === 'gemini') {
    rawReply = await callGemini({
      key,
      preferredModel: aiConfig?.model,
      systemContext,
      query
    });
  } else {
    rawReply = await callOpenAI({
      key,
      preferredModel: aiConfig?.model,
      systemContext,
      messages,
      query
    });
  }
  return rawReply ? cleanAiMarkdown(rawReply) : null;
}
