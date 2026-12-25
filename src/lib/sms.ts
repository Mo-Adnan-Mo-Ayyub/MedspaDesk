const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_FROM = process.env.TWILIO_FROM_NUMBER;

export function isSmsConfigured() {
  return !!(TWILIO_SID && TWILIO_TOKEN && TWILIO_FROM);
}

export function toE164(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const d = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (d.length !== 10) return null;
  if (d[0] === "0" || d[0] === "1" || d[3] === "0" || d[3] === "1") return null;
  return `+1${d}`;
}

export async function sendSms(to: string, body: string): Promise<{ ok: boolean; sid?: string; error?: string }> {
  if (!isSmsConfigured()) return { ok: false, error: "not_configured" };
  const dest = toE164(to);
  if (!dest) return { ok: false, error: "invalid_number" };
  try {
    const auth = Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString("base64");
    const form = new URLSearchParams({ To: dest, From: TWILIO_FROM!, Body: body.slice(0, 450) });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("[sms] Twilio error", res.status, data?.message || data);
      return { ok: false, error: `twilio_${res.status}` };
    }
    return { ok: true, sid: data?.sid };
  } catch (err) {
    console.error("[sms] Failed to send", err);
    return { ok: false, error: "send_failed" };
  }
}

export async function sendClinicSmsAlert(leadName: string, leadService: string, clinicNumber?: string) {
  const to = clinicNumber || process.env.SMS_ALERTS_TO;
  if (!to) return { ok: false, error: "no_clinic_number" };
  return sendSms(
    to,
    `MedspaDesk: New ${leadName ? `lead (${leadName})` : "booking request"} for ${leadService}. Call/see dashboard to confirm.`,
  );
}
