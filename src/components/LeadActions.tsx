"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LEAD_STATUSES, LeadStatus } from "@/lib/types";

export default function LeadActions({
  leadId,
  currentStatus,
  currentInternalNotes,
  estimatedValue,
  confirmedValue,
}: {
  leadId: string;
  currentStatus: LeadStatus;
  currentInternalNotes: string;
  estimatedValue: number;
  confirmedValue: number;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<LeadStatus>(currentStatus);
  const [internalNotes, setInternalNotes] = useState(currentInternalNotes || "");
  const [confirmed, setConfirmed] = useState<string>(confirmedValue ? String(confirmedValue) : "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: leadId, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Save failed");
      } else {
        setMsg("Saved");
        router.refresh();
        setTimeout(() => setMsg(""), 1500);
      }
    } catch {
      setMsg("Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function onStatusChange(next: LeadStatus) {
    setStatus(next);
    const patch: Record<string, unknown> = { status: next };
    // auto-fill confirmed value when marking booked/completed and it's empty
    if ((next === "booked" || next === "completed") && !confirmed && estimatedValue > 0) {
      setConfirmed(String(estimatedValue));
      patch.confirmedValue = estimatedValue;
    }
    if ((next === "cancelled" || next === "no_show") && confirmed === "" && currentStatus !== "cancelled") {
      // leave as-is
    }
    await save(patch);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={status}
          onChange={(e) => onStatusChange(e.target.value as LeadStatus)}
          disabled={saving}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-emerald-500"
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        {saving && <span className="text-[11px] text-slate-400">Saving...</span>}
        {msg && <span className="text-[11px] text-emerald-700">{msg}</span>}
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-slate-500 hover:text-slate-700">Notes / value</summary>
        <div className="mt-2 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-500">Confirmed value ($)</span>
            <input
              type="number"
              min="0"
              value={confirmed}
              onChange={(e) => setConfirmed(e.target.value)}
              placeholder={estimatedValue ? `Est. ${estimatedValue}` : "0"}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-slate-500">Internal note</span>
            <textarea
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              rows={2}
              placeholder="Called, left voicemail, confirmed for..."
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
            />
          </label>
          <button
            onClick={() => save({ internalNotes, confirmedValue: confirmed === "" ? 0 : Number(confirmed) })}
            disabled={saving}
            className="rounded bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-900 disabled:opacity-50"
          >
            Save details
          </button>
        </div>
      </details>
    </div>
  );
}
