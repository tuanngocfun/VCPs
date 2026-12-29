import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'mlquest-reminders';
const CONFIG_KEY = 'config';
const ALLOWED_TRACKS = new Set([
  'Foundations',
  'Coding',
  'Deep learning',
  'Systems',
  'Research',
  'Behavioral'
]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function htmlResponse(title, bodyHtml, status = 200) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · MLQuest</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f8fe;color:#181936;font:500 16px/1.6 system-ui,-apple-system,sans-serif;padding:24px}
  main{max-width:520px;background:#fff;border:1px solid #dfe1ee;border-radius:18px;padding:28px;box-shadow:0 4px 16px rgba(24,25,54,.06)}
  h1{margin:0 0 10px;font-size:24px;letter-spacing:-.02em}
  p{margin:0 0 14px;color:#4f5470}
  a{display:inline-block;padding:10px 18px;border-radius:10px;background:#6944eb;color:#fff;text-decoration:none;font-weight:700}
</style>
</head>
<body><main>${bodyHtml}</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function sanitizeConfig(cfg) {
  if (!cfg) {
    return {
      configured: false,
      enabled: false,
      email: '',
      dayOfWeek: 0,
      hourUtc: 14,
      tracks: [],
      lastSentWeek: null,
      updatedAt: null
    };
  }
  return {
    configured: true,
    enabled: Boolean(cfg.enabled),
    email: cfg.email || '',
    dayOfWeek: cfg.dayOfWeek ?? 0,
    hourUtc: cfg.hourUtc ?? 14,
    tracks: Array.isArray(cfg.tracks) ? cfg.tracks : [],
    lastSentWeek: cfg.lastSentWeek || null,
    updatedAt: cfg.updatedAt || null
  };
}

export default async (req) => {
  const url = new URL(req.url);
  const store = getStore(STORE_NAME);

  // 1-click unsubscribe via signed random token (no admin header required).
  if (req.method === 'GET' && url.searchParams.has('unsubscribe')) {
    const token = url.searchParams.get('unsubscribe') || '';
    const existing = await store.get(CONFIG_KEY, { type: 'json' });
    if (!existing || !existing.unsubscribeToken || !safeEqual(token, existing.unsubscribeToken)) {
      return htmlResponse(
        'Invalid Unsubscribe Link',
        '<h1>Invalid or expired link</h1><p>We could not verify this unsubscribe token. You can also turn reminders off directly inside MLQuest under Weekly Plan.</p><a href="/#weekly">Open MLQuest Weekly Plan</a>',
        400
      );
    }

    const updated = {
      ...existing,
      enabled: false,
      updatedAt: new Date().toISOString()
    };
    await store.setJSON(CONFIG_KEY, updated);

    return htmlResponse(
      'Weekly Reminders Turned Off',
      '<h1>Weekly reminders are now OFF</h1><p>MLQuest will no longer send weekly practice emails to your address. You can re-enable or adjust reminders anytime inside MLQuest.</p><a href="/#weekly">Return to MLQuest Weekly Plan</a>',
      200
    );
  }

  // Authenticated GET / POST require REMINDER_SECRET on the server.
  const serverSecret = process.env.REMINDER_SECRET;
  if (!serverSecret) {
    return jsonResponse(
      { error: 'REMINDER_SECRET is not configured in Netlify environment variables.' },
      503
    );
  }

  const providedSecret = req.headers.get('x-reminder-secret') || '';
  if (!safeEqual(providedSecret, serverSecret)) {
    return jsonResponse({ error: 'Unauthorized: invalid or missing X-Reminder-Secret header.' }, 401);
  }

  if (req.method === 'GET') {
    const existing = await store.get(CONFIG_KEY, { type: 'json' });
    return jsonResponse(sanitizeConfig(existing), 200);
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const existing = (await store.get(CONFIG_KEY, { type: 'json' })) || {};
    const enabled = Boolean(body.enabled);
    const rawEmail = typeof body.email === 'string' ? body.email.trim() : (existing.email || '');

    if (enabled && (!rawEmail || rawEmail.length > 254 || !EMAIL_RE.test(rawEmail))) {
      return jsonResponse({ error: 'A valid recipient email is required when reminders are enabled.' }, 400);
    }
    if (rawEmail && (rawEmail.length > 254 || !EMAIL_RE.test(rawEmail))) {
      return jsonResponse({ error: 'Recipient email format is invalid.' }, 400);
    }

    const dayOfWeek = Number(body.dayOfWeek ?? existing.dayOfWeek ?? 0);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      return jsonResponse({ error: 'dayOfWeek must be an integer from 0 (Sunday) to 6 (Saturday).' }, 400);
    }

    const hourUtc = Number(body.hourUtc ?? existing.hourUtc ?? 14);
    if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) {
      return jsonResponse({ error: 'hourUtc must be an integer from 0 to 23.' }, 400);
    }

    const tracks = Array.isArray(body.tracks)
      ? [...new Set(body.tracks.filter(t => typeof t === 'string' && ALLOWED_TRACKS.has(t)))]
      : (Array.isArray(existing.tracks) ? existing.tracks : []);

    const unsubscribeToken =
      typeof existing.unsubscribeToken === 'string' && existing.unsubscribeToken.length >= 32
        ? existing.unsubscribeToken
        : crypto.randomBytes(32).toString('hex');

    const nextCfg = {
      enabled,
      email: rawEmail,
      dayOfWeek,
      hourUtc,
      tracks,
      unsubscribeToken,
      lastSentWeek: existing.lastSentWeek || null,
      updatedAt: new Date().toISOString()
    };

    await store.setJSON(CONFIG_KEY, nextCfg);
    return jsonResponse(sanitizeConfig(nextCfg), 200);
  }

  return jsonResponse({ error: 'Method not allowed.' }, 405);
};
