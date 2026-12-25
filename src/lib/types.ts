export type Role = "assistant" | "user";

export type ChatMessage = {
  role: Role;
  content: string;
};

export type LeadStatus = "new" | "contacted" | "booked" | "completed" | "cancelled" | "no_show";

export type FollowupStage =
  | "none"
  | "lead_5m"
  | "lead_2h"
  | "reminder_24h"
  | "review_request"
  | "done";

export type Lead = {
  id: string;
  createdAt: string;
  updatedAt: string;
  clinicSlug: string;
  afterHours: boolean;
  smsConsent: boolean;
  appointmentAt: string; // ISO datetime set when clinic confirms a slot
  calendarEventId: string;
  followupStage: FollowupStage;
  followupNextAt: string;
  followupLog: { at: string; stage: string; channel: string; status: string }[];
  name: string;
  phone: string;
  email: string;
  service: string;
  preferredTime: string;
  notes: string;
  source: string;
  status: LeadStatus;
  estimatedValue: number;
  confirmedValue: number;
  internalNotes: string;
  transcript: ChatMessage[];
};

export type LeadInput = Omit<
  Lead,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "status"
  | "estimatedValue"
  | "confirmedValue"
  | "internalNotes"
  | "afterHours"
  | "appointmentAt"
  | "calendarEventId"
  | "followupStage"
  | "followupNextAt"
  | "followupLog"
> & {
  estimatedValue?: number;
  afterHours?: boolean;
  smsConsent?: boolean;
  appointmentAt?: string;
};

export const LEAD_STATUSES: { value: LeadStatus; label: string; color: string }[] = [
  { value: "new", label: "New", color: "bg-amber-100 text-amber-800" },
  { value: "contacted", label: "Contacted", color: "bg-blue-100 text-blue-800" },
  { value: "booked", label: "Booked", color: "bg-emerald-100 text-emerald-800" },
  { value: "completed", label: "Completed", color: "bg-emerald-100 text-emerald-800" },
  { value: "cancelled", label: "Cancelled", color: "bg-rose-100 text-rose-800" },
  { value: "no_show", label: "No-show", color: "bg-slate-200 text-slate-700" },
];
