import { ClinicConfig, DEMO_CLINIC } from "./clinic-shared";
import { Lead } from "./types";

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const NOTIFY_TO_EMAIL = process.env.NOTIFY_TO_EMAIL;
const NOTIFY_FROM_EMAIL = process.env.NOTIFY_FROM_EMAIL || "MedspaDesk <onboarding@resend.dev>";
const NOTIFY_BCC = process.env.NOTIFY_BCC;

function escapeHtml(s: string) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isNotifyConfigured() {
  return !!(RESEND_API_KEY && (NOTIFY_TO_EMAIL || NOTIFY_BCC));
}

export async function sendNewLeadNotification(
  lead: Lead,
  config: ClinicConfig = DEMO_CLINIC,
): Promise<{ ok: boolean; error?: string }> {
  const recipients = (config.notifyEmail || NOTIFY_TO_EMAIL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bcc = (NOTIFY_BCC || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!RESEND_API_KEY || (recipients.length === 0 && bcc.length === 0)) {
    console.log("[notify] Email notification skipped (not configured). Lead:", lead.id, lead.name);
    return { ok: false, error: "not_configured" };
  }

  const subject = `New ${lead.afterHours ? "after-hours " : ""}lead: ${lead.name} — ${lead.service} (${config.name})`;
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/$/, "");
  const dashboardUrl = baseUrl ? `${baseUrl}/dashboard?clinic=${encodeURIComponent(config.slug)}` : "/dashboard";

  const rows: [string, string][] = [
    ["Clinic", config.name],
    ["Name", lead.name],
    ["Phone", lead.phone],
    ["Email", lead.email || "(not provided)"],
    ["Service", lead.service],
    ["Preferred time", lead.preferredTime],
    ["Notes", lead.notes || "(none)"],
    ["SMS reminders", lead.smsConsent ? "Consent given" : "Declined / not given"],
    ["Captured", new Date(lead.createdAt).toLocaleString("en-US", { timeZone: config.timezone })],
    ["After hours", lead.afterHours ? "Yes" : "No"],
    ["Source", lead.source],
  ];

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#0f172a">
    <h2 style="margin:0 0 8px">New booking request${lead.afterHours ? " (after hours)" : ""}</h2>
    <p style="margin:0 0 16px;color:#475569">A new lead was captured by your MedspaDesk assistant for <strong>${escapeHtml(config.name)}</strong>.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows
        .map(
          ([k, v]) => `
        <tr>
          <td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc;width:160px;font-weight:600">${escapeHtml(k)}</td>
          <td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(v)}</td>
        </tr>`,
        )
        .join("")}
    </table>
    <p style="margin:16px 0 6px"><a href="tel:${escapeHtml(lead.phone.replace(/[^\d+]/g, ""))}" style="display:inline-block;background:#047857;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Call lead</a></p>
    <p style="margin:12px 0 0;color:#475569;font-size:13px">Tip: confirm the appointment with the client, then mark the lead as <strong>Booked</strong> in your dashboard.</p>
    <p style="margin:6px 0 0;color:#64748b;font-size:12px">Dashboard: ${escapeHtml(dashboardUrl)}</p>
  </div>`;

  const text = `New booking request — ${config.name}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nCall: ${lead.phone}\nDashboard: ${dashboardUrl}`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: NOTIFY_FROM_EMAIL,
        ...(recipients.length ? { to: recipients } : {}),
        ...(bcc.length ? { bcc } : {}),
        subject,
        html,
        text,
        reply_to: lead.email || undefined,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[notify] Resend error", res.status, errText);
      return { ok: false, error: `resend_${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("[notify] Failed to send lead notification", err);
    return { ok: false, error: "send_failed" };
  }
}
