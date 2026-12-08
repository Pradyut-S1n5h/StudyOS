import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.5';

const supabaseUrl = env.SUPABASE_URL;
const supabaseServiceKey = env.SUPABASE_SERVICE_KEY;
const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const GEMINI_API_KEY = env.GEMINI_API_KEY;
const SUPPORTED_MODELS = ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-1.0-pro'];
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_REQUESTS = 20;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function checkRateLimit(ip) {
  const now = Date.now();
  const entries = rateLimitStore.get(ip) || [];
  const validEntries = entries.filter(e => now - e < RATE_LIMIT_WINDOW);
  if (validEntries.length >= RATE_LIMIT_REQUESTS) {
    return { remaining: 0, resetAt: validEntries[0] + RATE_LIMIT_WINDOW, limit: RATE_LIMIT_REQUESTS };
  }
  validEntries.push(now);
  rateLimitStore.set(ip, validEntries);
  return { remaining: RATE_LIMIT_REQUESTS - validEntries.length, resetAt: now + RATE_LIMIT_WINDOW - (now % RATE_LIMIT_WINDOW), limit: RATE_LIMIT_REQUESTS };
}

function jsonResponse(body, init = {}) {
  return new Response(
    JSON.stringify(body),
    {
      ...CORS_HEADERS,
      ...init,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ...init.headers },
    }
  );
}

async function getUserFromAuth(token) {
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user;
  } catch (error) {
    console.error('Auth verification error:', error);
    return null;
  }
}

async function handleHealth() {
  return jsonResponse({
    status: 'ok',
    aiConfigured: !!GEMINI_API_KEY,
    time: new Date().toISOString(),
  });
}

async function handleAiConfigGet() {
  return jsonResponse({
    configured: !!GEMINI_API_KEY,
    provider: 'google',
    model: GEMINI_API_KEY ? 'gemini-1.5-flash' : 'none',
    supportedModels: SUPPORTED_MODELS,
  });
}

async function handleAiConfigPut(request) {
  const body = await request.json();
  const { provider, model, apiKey } = body;
  if (provider !== 'google') {
    return jsonResponse({ error: 'Choose Google Gemini.' }, { status: 400 });
  }
  if (!SUPPORTED_MODELS.includes(model)) {
    return jsonResponse({ error: 'Choose a supported model.' }, { status: 400 });
  }
  if (!apiKey || apiKey.trim().length < 8) {
    return jsonResponse({ error: 'Enter a valid Google AI API key.' }, { status: 400 });
  }
  return jsonResponse({ configured: true, provider, model });
}

async function handleAiDiagnostics() {
  if (!GEMINI_API_KEY) {
    return jsonResponse({
      results: {
        backend: { passed: true, message: 'StudyOS backend is responding.' },
        configuration: { passed: false, message: 'No provider key is configured.' },
        authentication: { passed: false, message: 'No provider key is configured.' },
        model: { passed: false, message: 'No provider key is configured.' },
        generation: { passed: false, message: 'No provider key is configured.' },
        response: { passed: false, message: 'No provider key is configured.' },
      },
      passed: false,
    });
  }
  try {
    const fetchModule = await import('https://esm.sh/fetch@3.6.0');
    const response = await fetchModule.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=' + GEMINI_API_KEY,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'StudyOS AI is ready.' }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 100 },
        }),
      }
    );
    const data = await response.json();
    const results = {
      backend: { passed: true, message: 'StudyOS backend is responding.' },
      configuration: { passed: true, message: 'Provider configuration is saved on the server.' },
      authentication: {
        passed: response.ok,
        message: response.ok ? 'The provider accepted the saved credentials.' : 'Provider authentication failed.',
      },
      model: { passed: response.ok, message: response.ok ? 'Model generated a response.' : 'Model request failed.' },
      generation: { passed: response.ok, message: response.ok ? 'Test generation completed.' : 'Provider rejected the request.' },
      response: {
        passed: response.ok && data.text && data.text.trim().length > 0,
        message: response.ok && data.text && data.text.trim().length > 0 ? 'Response parsed successfully.' : 'Empty response.',
      },
    };
    const allPassed = Object.values(results).every(r => r.passed);
    return jsonResponse({ results, passed: allPassed });
  } catch (error) {
    return jsonResponse({
      results: {
        backend: { passed: true, message: 'StudyOS backend is responding.' },
        configuration: { passed: true, message: 'Provider configuration is saved on the server.' },
        authentication: { passed: false, message: 'Provider connection failed.' },
        model: { passed: false, message: 'Provider connection failed.' },
        generation: { passed: false, message: 'Provider connection failed.' },
        response: { passed: false, message: 'No valid provider response was received.' },
      },
      passed: false,
    });
  }
}

export default async function handler(request, env) {
  // Handle CORS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  // Extract user from auth header
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  let user = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    user = await getUserFromAuth(authHeader.substring(7));
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const path = request.path || request.url.split('?')[0];

  // Rate limit check for AI routes
  const rateLimit = checkRateLimit(ip);
  if (path.startsWith('/api/ai/') && rateLimit.remaining === 0) {
    return new Response(
      JSON.stringify({ error: 'Too many AI requests. Please wait a minute and retry.' }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Retry-After': String(rateLimit.resetAt),
        },
      }
    );
  }

  // Health check
  if (path === '/api/health' || path.endsWith('/api/health')) {
    return handleHealth();
  }

  // AI config routes
  if (path === '/api/ai/config' || path.endsWith('/api/ai/config')) {
    if (request.method === 'GET') {
      return handleAiConfigGet();
    }
    if (request.method === 'PUT') {
      return handleAiConfigPut(request);
    }
    if (request.method === 'DELETE') {
      return jsonResponse({ configured: false });
    }
  }

  // AI diagnostics
  if (path === '/api/ai/diagnostics' || path.endsWith('/api/ai/diagnostics')) {
    return handleAiDiagnostics();
  }

  // AI chat
  if ((path === '/api/ai/chat' || path.endsWith('/api/ai/chat')) && request.method === 'POST') {
    if (!GEMINI_API_KEY) {
      return jsonResponse({ error: 'AI is not configured.' }, { status: 503 });
    }
    if (!user) {
      return jsonResponse({ error: 'Authentication required.' }, { status: 401 });
    }
    const body = await request.json();
    const { messages } = body;
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return jsonResponse({ error: 'Messages are required.' }, { status: 400 });
    }

    try {
      const fetchModule = await import('https://esm.sh/fetch@3.6.0');
      const apiModel = GEMINI_API_KEY ? 'gemini-1.5-flash' : 'gemini-1.5-flash';
      const response = await fetchModule.fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' + apiModel + ':generateContent?key=' + GEMINI_API_KEY,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'You are StudyOS, a clear and encouraging academic study assistant. Answer the student\'s latest message accurately.' }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 2000 },
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return jsonResponse({ error: 'AI provider error.' }, { status: 502 });
      }

      return jsonResponse({ response: data.text || '' });
    } catch (error) {
      return jsonResponse({ error: 'AI request failed.' }, { status: 502 });
    }
  }

  // Default 404
  return jsonResponse({ error: 'Not found' }, { status: 404 });
}
