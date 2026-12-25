import { getClinicBySlug } from "./clinic-config";
import { readLeads, updateLead } from "./leads-store";
import { isSmsConfigured, sendSms } from "./sms";
import { Lead } from "./types";

const MS_MIN = 60_000;

export function nextStageForLead(lead: Lead): { stage: Lead["followupStage"]; nextAt: string } {
  if (!lead.smsConsent) return { stage: "done", nextAt: "" };
  if (lead.status === "cancelled" || lead.status === "no_show" || lead.status === "contacted") {
    return { stage: "done", nextAt: "" };
  }
  if (lead.status === "booked" && lead.appointmentAt) {
    const appt = new Date(lead.appointmentAt).getTime();
    if (!isNaN(appt) && appt > Date.now() + 2 * 60 * MS_MIN) {
      return { stage: "reminder_24h", nextAt: new Date(appt - 24 * 60 * MS_MIN).toISOString() };
    }
    return { stage: "done", nextAt: "" };
  }
  return { stage: "lead_5m", nextAt: new Date(Date.now() + 5 * MS_MIN).toISOString() };
}

export async function runFollowups(now = new Date()): Promise<{
  checked: number;
  sent: number;
  failed: number;
  skipped: number;
  smsConfigured: boolean;
}> {
  const smsConfigured = isSmsConfigured();
  const leads = await readLeads();
  const due = leads.filter((l) => l.followupNextAt && new Date(l.followupNextAt).getTime() <= now.getTime());
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const lead of due) {
    // Never message leads older than 7 days or without consent.
    const ageDays = (now.getTime() - new Date(lead.createdAt).getTime()) / (24 * 60 * MS_MIN);
    if (!lead.smsConsent || ageDays > 7 || ["cancelled", "no_show", "completed"].includes(lead.status)) {
      await updateLead(lead.id, { followupStage: "done", followupNextAt: "" });
      skipped++;
      continue;
    }
    if (!smsConfigured) {
      skipped++;
      continue;
    }

    const config = await getClinicBySlug(lead.clinicSlug);
    let message = "";
    let nextStage: Lead["followupStage"] = "done";
    let nextAt = "";

    if (lead.followupStage === "lead_5m" && lead.status === "new") {
      message = `Hi ${lead.name.split(" ")[0]}, we received your ${lead.service} request for ${config.name}. Our team will confirm shortly. Book directly: ${config.bookingUrl} Reply STOP to opt out.`;
      nextStage = "lead_2h";
      nextAt = new Date(now.getTime() + 2 * 60 * MS_MIN).toISOString();
    } else if (lead.followupStage === "lead_2h" && lead.status === "new") {
      message = `Still interested in ${lead.service} at ${config.name}? Call ${config.phone} or book here: ${config.bookingUrl} Reply STOP to opt out.`;
      nextStage = "done";
    } else if (lead.followupStage === "reminder_24h" && lead.status === "booked" && lead.appointmentAt) {
      const appt = new Date(lead.appointmentAt);
      const when = new Intl.DateTimeFormat("en-US", {
        timeZone: config.timezone,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(appt);
      message = `Reminder from ${config.name}: your ${lead.service} appointment is ${when}. Need to change it? Call ${config.phone}. Reply STOP to opt out.`;
      nextStage = "review_request";
      nextAt = new Date(appt.getTime() + 2 * 60 * MS_MIN).toISOString();
    } else if (lead.followupStage === "review_request" && lead.status === "booked") {
      message = `Thanks for visiting ${config.name}! We'd love to hear how your ${lead.service} went. Reply STOP to opt out.`;
      nextStage = "done";
    } else {
      await updateLead(lead.id, { followupStage: "done", followupNextAt: "" });
      skipped++;
      continue;
    }

    const result = await sendSms(lead.phone, message);
    const log = [
      ...(lead.followupLog || []),
      { at: now.toISOString(), stage: lead.followupStage, channel: "sms", status: result.ok ? "sent" : result.error || "failed" },
    ].slice(-20);

    if (result.ok) sent++;
    else failed++;

    // Only advance on success (or permanent invalid number); retry next cron run on transient errors.
    if (result.ok || result.error === "invalid_number") {
      await updateLead(lead.id, {
        followupStage: nextStage,
        followupNextAt: nextAt,
        followupLog: log,
      });
    } else {
      await updateLead(lead.id, { followupLog: log, followupNextAt: new Date(now.getTime() + 15 * MS_MIN).toISOString() });
    }
  }

  return { checked: due.length, sent, failed, skipped, smsConfigured };
}
