/**
 * Shared quota + date helpers for the daily senders.
 *
 * Brevo free plan = 300 sends per calendar day in the account timezone
 * (Asia/Kolkata, verified against /v3/account plan.credits + aggregated stats).
 * Clinic + job senders must share that budget: 200 clinic + 100 jobs.
 */
import fs from 'fs';

export const SHARED_DAILY_CAP = 300;
export const IST_TZ = 'Asia/Kolkata';

export function norm(e) { return (e || '').toLowerCase().trim(); }

export function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; }
}

export function istDateOf(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Count entries with status 'sent' whose timestamp falls on the given IST calendar day. */
export function countSentOnIstDay(log, day = istDateOf()) {
  return (log || []).filter(l => l && l.status === 'sent' && l.at && istDateOf(l.at) === day).length;
}

/** Brevo remaining credits for the current IST day (free plan sendLimit), or null on failure. */
export async function getBrevoQuota(apiKey) {
  if (!apiKey) return null;
  try {
    const res = await fetch('https://api.brevo.com/v3/account', {
      headers: { accept: 'application/json', 'api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const j = await res.json();
    const plan = Array.isArray(j.plan) ? j.plan[0] : j.plan;
    if (!plan || typeof plan.credits !== 'number') return null;
    return { credits: plan.credits, creditsType: plan.creditsType, planType: plan.type };
  } catch { return null; }
}

/**
 * Remaining sends allowed right now for a channel.
 * @param {object} o
 * @param {number} o.ownSentToday   sends already logged today (IST) for this channel
 * @param {number} o.otherSentToday sends already logged today (IST) for the other channel
 * @param {number} o.dailyCap       this channel's per-day cap (200 clinic / 100 jobs)
 * @param {number|null} o.credits   Brevo remaining credits today (null if unknown)
 */
export function remainingAllowed({ ownSentToday, otherSentToday, dailyCap, credits }) {
  const ownRoom = Math.max(0, dailyCap - ownSentToday);
  const sharedRoom = Math.max(0, SHARED_DAILY_CAP - ownSentToday - otherSentToday);
  const byCredits = typeof credits === 'number' ? Math.max(0, credits) : Infinity;
  return Math.max(0, Math.min(ownRoom, sharedRoom, byCredits));
}
