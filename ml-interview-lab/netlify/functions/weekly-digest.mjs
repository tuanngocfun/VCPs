import { getStore } from '@netlify/blobs';

export const config = {
  schedule: '0 * * * *'
};

const STORE_NAME = 'mlquest-reminders';
const CONFIG_KEY = 'config';

const ROUNDS_CATALOG = [
  { id: 'nucleus', title: 'Top-p sampling', category: 'Coding', difficulty: 'Medium' },
  { id: 'kmeans', title: 'K-means from scratch', category: 'Foundations', difficulty: 'Medium' },
  { id: 'uniform', title: 'Sum of two uniforms', category: 'Foundations', difficulty: 'Easy' },
  { id: 'rlvr', title: 'From tokens to rewards', category: 'Foundations', difficulty: 'Medium' },
  { id: 'ppo', title: 'PPO or GRPO?', category: 'Research', difficulty: 'Hard' },
  { id: 'rope', title: 'How attention sees order', category: 'Deep learning', difficulty: 'Medium' },
  { id: 'batchnorm', title: 'Synchronize batch statistics', category: 'Deep learning', difficulty: 'Hard' },
  { id: 'regularization', title: 'Close a generalization gap', category: 'Foundations', difficulty: 'Easy' },
  { id: 'nan', title: 'Find the first NaN', category: 'Deep learning', difficulty: 'Medium' },
  { id: 'leakage', title: 'Catch a cheating decoder', category: 'Coding', difficulty: 'Medium' },
  { id: 'contrastive', title: 'Match images to captions', category: 'Coding', difficulty: 'Medium' },
  { id: 'packing', title: 'Pack a training batch', category: 'Coding', difficulty: 'Hard' },
  { id: 'clone', title: 'Clone a cyclic graph', category: 'Coding', difficulty: 'Easy' },
  { id: 'workers', title: 'Score rewards concurrently', category: 'Coding', difficulty: 'Hard' },
  { id: 'disagreement', title: 'Defend a disputed result', category: 'Behavioral', difficulty: 'Easy' },
  { id: 'threshold', title: 'Spend a review budget', category: 'Foundations', difficulty: 'Medium' },
  { id: 'experiment', title: 'Design a search experiment', category: 'Research', difficulty: 'Hard' },
  { id: 'ddp', title: 'Weight gradients across devices', category: 'Systems', difficulty: 'Hard' },
  { id: 'pairs', title: 'Score an unordered pair', category: 'Research', difficulty: 'Medium' },
  { id: 'experiment-setback', title: 'Withdraw a promising result', category: 'Behavioral', difficulty: 'Medium' },
  { id: 'coach-debug', title: 'Coach a struggling teammate', category: 'Behavioral', difficulty: 'Easy' },
  { id: 'unclear-brief', title: 'Define a late delivery', category: 'Behavioral', difficulty: 'Medium' },
  { id: 'release-guard', title: 'Hold a risky rollout', category: 'Behavioral', difficulty: 'Hard' },
  { id: 'exec-brief', title: 'Brief the leadership team', category: 'Behavioral', difficulty: 'Medium' },
  { id: 'cache', title: 'Size a KV cache', category: 'Systems', difficulty: 'Medium' },
  { id: 'music', title: 'One song at login', category: 'Systems', difficulty: 'Hard' },
  { id: 'grpo', title: 'Train a math solver', category: 'Research', difficulty: 'Hard' },
  { id: 'eta', title: 'Parcel delivery ETA', category: 'Systems', difficulty: 'Medium' },
  { id: 'rag', title: 'Research copilot', category: 'Systems', difficulty: 'Hard' },
  { id: 'kl', title: 'Forward vs reverse KL', category: 'Foundations', difficulty: 'Medium' },
  { id: 'flash-attn', title: 'Tile FlashAttention', category: 'Deep learning', difficulty: 'Hard' },
  { id: 'lora', title: 'LoRA & QLoRA math', category: 'Deep learning', difficulty: 'Medium' },
  { id: 'spec-decode', title: 'Speculative decoding', category: 'Systems', difficulty: 'Hard' }
];

const SYSTEMS_CATALOG = [
  { id: 'music', title: 'One song at login' },
  { id: 'grpo', title: 'Train a math solver' },
  { id: 'eta', title: 'Parcel delivery ETA' },
  { id: 'rag', title: 'Research copilot' }
];

function getIsoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return {
    key: `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    weekNo,
    year: d.getUTCFullYear()
  };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function pickWeeklyPack(weekInfo, preferredTracks = []) {
  const seed = hashSeed(weekInfo.key);
  const pref = Array.isArray(preferredTracks) && preferredTracks.length ? new Set(preferredTracks) : null;
  const ranked = ROUNDS_CATALOG
    .map((r, i) => ({
      r,
      score: (pref && pref.has(r.category) ? 10 : 0) + ((hashSeed(r.id + ':' + seed) + i * 29) % 1000) / 1000
    }))
    .sort((a, b) => b.score - a.score)
    .map(x => x.r);

  const chosen = [];
  const usedTracks = new Set();
  for (const r of ranked) {
    if (chosen.length >= 4) break;
    if (!usedTracks.has(r.category)) {
      chosen.push(r);
      usedTracks.add(r.category);
    }
  }
  for (const r of ranked) {
    if (chosen.length >= 4) break;
    if (!chosen.includes(r)) chosen.push(r);
  }

  const system = SYSTEMS_CATALOG[(weekInfo.weekNo + weekInfo.year) % SYSTEMS_CATALOG.length];
  return { rounds: chosen, system };
}

export default async () => {
  const store = getStore(STORE_NAME);
  const cfg = await store.get(CONFIG_KEY, { type: 'json' });

  if (!cfg || !cfg.enabled || !cfg.email) {
    return new Response('Skipped: weekly reminders are disabled or unconfigured.');
  }

  const now = new Date();
  const utcDay = now.getUTCDay();
  const utcHour = now.getUTCHours();
  const weekInfo = getIsoWeek(now);

  if (utcDay !== cfg.dayOfWeek || utcHour !== cfg.hourUtc) {
    return new Response(`Skipped: not scheduled hour (now UTC day=${utcDay} hour=${utcHour}).`);
  }

  if (cfg.lastSentWeek === weekInfo.key) {
    return new Response(`Skipped: already sent for ${weekInfo.key}.`);
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    console.warn('RESEND_API_KEY is not configured; skipping weekly digest.');
    return new Response('Skipped: RESEND_API_KEY missing.');
  }

  const siteUrl = (process.env.URL || process.env.DEPLOY_PRIME_URL || '').replace(/\/$/, '');
  const { rounds, system } = pickWeeklyPack(weekInfo, cfg.tracks);
  const unsubUrl = `${siteUrl}/.netlify/functions/reminder-config?unsubscribe=${encodeURIComponent(cfg.unsubscribeToken || '')}`;
  const weeklyUrl = `${siteUrl}/#weekly`;
  const quizUrl = `${siteUrl}/#quiz`;
  const designUrl = `${siteUrl}/#design/${system.id}`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f7f8fe;color:#181936;font-family:system-ui,-apple-system,sans-serif;line-height:1.55">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #dfe1ee;border-radius:16px;padding:28px">
    <p style="margin:0 0 6px;font-size:12px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#6944eb">MLQuest · Weekly Study Pack (${escHtml(weekInfo.key)})</p>
    <h1 style="margin:0 0 12px;font-size:24px;color:#181936">Your ML interview practice pack is ready</h1>
    <p style="margin:0 0 20px;color:#555a78">Aim for 4 staged interview rounds, 1 C4 system design walkthrough, and 1 five-question Quiz Arena sprint this week.</p>

    <h2 style="margin:0 0 10px;font-size:17px">4 Curated Rounds</h2>
    <ul style="padding-left:18px;margin:0 0 20px">
      ${rounds.map(r => `<li style="margin:0 0 8px"><a href="${escHtml(`${siteUrl}/#round/${r.id}`)}" style="color:#5741cd;font-weight:700;text-decoration:none">${escHtml(r.title)}</a> <span style="color:#606580;font-size:13px">(${escHtml(r.category)} · ${escHtml(r.difficulty)})</span></li>`).join('')}
    </ul>

    <h2 style="margin:0 0 8px;font-size:17px">1 C4 System Design Case</h2>
    <p style="margin:0 0 18px"><a href="${escHtml(designUrl)}" style="color:#5741cd;font-weight:700;text-decoration:none">${escHtml(system.title)}</a> — trace all 4 C4 zoom levels.</p>

    <h2 style="margin:0 0 8px;font-size:17px">1 Quiz Arena Sprint</h2>
    <p style="margin:0 0 24px"><a href="${escHtml(quizUrl)}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#6944eb;color:#ffffff;font-weight:700;text-decoration:none">Launch 5-Question Sprint</a></p>

    <hr style="border:0;border-top:1px solid #e6e8f4;margin:20px 0">
    <p style="margin:0;font-size:13px;color:#606580">
      Manage your schedule in <a href="${escHtml(weeklyUrl)}" style="color:#5741cd">MLQuest Weekly Plan</a> ·
      <a href="${escHtml(unsubUrl)}" style="color:#b42348;font-weight:700">Turn off weekly reminders (1-click)</a>
    </p>
  </div>
</body>
</html>`;

  const text = [
    `MLQuest Weekly Study Pack (${weekInfo.key})`,
    '',
    '4 Curated Interview Rounds:',
    ...rounds.map((r, i) => `${i + 1}. ${r.title} (${r.category} · ${r.difficulty}) — ${siteUrl}/#round/${r.id}`),
    '',
    `1 C4 System Design Case: ${system.title} — ${designUrl}`,
    `1 Quiz Arena Sprint — ${quizUrl}`,
    '',
    `Manage schedule: ${weeklyUrl}`,
    `Turn off weekly reminders (1-click): ${unsubUrl}`
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: process.env.FROM_EMAIL || 'MLQuest <onboarding@resend.dev>',
      to: [cfg.email],
      subject: `MLQuest Weekly Study Pack (${weekInfo.key})`,
      html,
      text,
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`Resend API error (${res.status}): ${errText}`);
    return new Response(`Resend error: HTTP ${res.status}`, { status: 502 });
  }

  await store.setJSON(CONFIG_KEY, {
    ...cfg,
    lastSentWeek: weekInfo.key,
    lastSentAt: now.toISOString()
  });

  return new Response(`Sent weekly digest for ${weekInfo.key}.`);
};
