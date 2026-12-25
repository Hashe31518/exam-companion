import fs from 'node:fs';

/**
 * Resolve effective AI configuration: user's saved settings take priority over server .env.
 */
export function resolveAiConfig(user) {
  const userProvider = (user?.ai_provider || '').trim().toLowerCase();
  const userKey = (user?.ai_api_key || '').trim();
  const envProvider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();

  if (userKey) {
    const provider = userProvider || 'gemini';
    return {
      configured: true,
      source: 'user',
      provider,
      apiKey: userKey,
      model: user?.ai_model?.trim() || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
      baseUrl: user?.ai_base_url?.trim() || (provider === 'openai' ? 'https://api.openai.com/v1' : '')
    };
  }

  if (envProvider === 'openai' && process.env.OPENAI_API_KEY?.trim()) {
    return {
      configured: true,
      source: 'env',
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY.trim(),
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      baseUrl: process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1'
    };
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      configured: true,
      source: 'env',
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
      baseUrl: ''
    };
  }

  if (process.env.OPENAI_API_KEY?.trim()) {
    return {
      configured: true,
      source: 'env',
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY.trim(),
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      baseUrl: process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1'
    };
  }

  return {
    configured: false,
    source: 'none',
    provider: userProvider || envProvider || 'gemini',
    apiKey: '',
    model: '',
    baseUrl: ''
  };
}

/**
 * Call configured LLM provider (Gemini native REST API or OpenAI-compatible Chat Completions).
 */
export async function callLLM({ user, systemPrompt, prompt, jsonMode = false, temperature = 0.4 }) {
  const cfg = resolveAiConfig(user);
  if (!cfg.configured) {
    const err = new Error('لم يتم ضبط مفتاح API للذكاء الاصطناعي بعد. أضف مفتاح Gemini أو OpenAI من صفحة الإعدادات لتفعيل التوليد الذكي المباشر.');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  if (cfg.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {})
      }
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`خطأ من Gemini API (${response.status}): ${text.slice(0, 260)}`);
    }
    const data = await response.json();
    const output = data?.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
    if (!output) throw new Error('لم يُرجع نموذج Gemini أي محتوى');
    return { text: output, provider: cfg.provider, model: cfg.model };
  }

  // OpenAI or custom OpenAI-compatible API
  const baseUrl = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = `${baseUrl}/chat/completions`;
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  const body = {
    model: cfg.model,
    messages,
    temperature,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${cfg.apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`خطأ من AI API (${response.status}): ${text.slice(0, 260)}`);
  }

  const data = await response.json();
  const output = data?.choices?.[0]?.message?.content || '';
  if (!output) throw new Error('لم يُرجع نموذج الذكاء الاصطناعي أي محتوى');
  return { text: output, provider: cfg.provider, model: cfg.model };
}

/**
 * OCR images using Gemini Vision or OpenAI Vision when API key is configured.
 */
export async function performImageOCR(user, filePath, mimeType) {
  const cfg = resolveAiConfig(user);
  if (!cfg.configured) return null;
  const base64Data = fs.readFileSync(filePath).toString('base64');

  if (cfg.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const body = {
      contents: [{
        role: 'user',
        parts: [
          { text: 'استخرج كل النصوص والمعادلات والجداول الموجودة في هذه الصورة بدقة تامة كما هي (بالعربية والإنجليزية) بدون اختصار أو تعليق إضافي.' },
          { inlineData: { mimeType: mimeType || 'image/png', data: base64Data } }
        ]
      }]
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
  }

  const baseUrl = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${cfg.apiKey}`
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: 'Extract all text, equations, and tables from this image verbatim (Arabic and English) without adding commentary.' },
          { type: 'image_url', image_url: { url: `data:${mimeType || 'image/png'};base64,${base64Data}` } }
        ]
      }]
    })
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

export function safeParseJson(text, fallback = null) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match) {
      try { return JSON.parse(match[1].trim()); } catch {}
    }
    const objStart = text.indexOf('{');
    const objEnd = text.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try { return JSON.parse(text.slice(objStart, objEnd + 1)); } catch {}
    }
    return fallback;
  }
}
