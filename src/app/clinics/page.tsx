"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ClinicConfig, DEMO_CLINIC, slugify } from "@/lib/clinic-shared";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function blankClinic(): ClinicConfig {
  return {
    ...DEMO_CLINIC,
    slug: "",
    name: "",
    city: "Austin, TX",
    phone: "",
    email: "",
    hoursDisplay: "Mon–Fri 9:00 AM – 6:00 PM (Sat–Sun closed)",
    bookingUrl: "https://calendly.com/your-clinic/consult",
    services: DEMO_CLINIC.services.map((s) => ({ ...s })),
    faqs: DEMO_CLINIC.faqs.map((f) => ({ ...f })),
    schedule: { ...DEMO_CLINIC.schedule },
    closedDates: [],
    notifyEmail: "",
    smsAlertsTo: "",
    googleCalendarId: "",
  };
}

export default function ClinicsPage() {
  const [clinics, setClinics] = useState<ClinicConfig[]>([]);
  const [draft, setDraft] = useState<ClinicConfig>(DEMO_CLINIC);
  const [isNew, setIsNew] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [closedText, setClosedText] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/clinics", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.clinics) && data.clinics.length) {
        setClinics(data.clinics);
        setDraft(data.clinics[0]);
        setClosedText((data.clinics[0].closedDates || []).join(", "));
      }
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  function set<K extends keyof ClinicConfig>(key: K, value: ClinicConfig[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setMsg("");
    const payload = { ...draft, closedDates: closedText.split(",").map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)) };
    try {
      const url = isNew ? "/api/clinics" : `/api/clinics/${encodeURIComponent(draft.slug)}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Save failed");
      } else {
        setMsg("Saved");
        setIsNew(false);
        await load();
        setDraft(data.clinic);
      }
    } catch {
      setMsg("Save failed");
    } finally {
      setSaving(false);
      setTimeout(() => setMsg(""), 2500);
    }
  }

  async function remove(slug: string) {
    if (!confirm(`Delete clinic "${slug}"? Existing leads remain in the database.`)) return;
    const res = await fetch(`/api/clinics/${encodeURIComponent(slug)}`, { method: "DELETE" });
    if (res.ok) await load();
    else setMsg("Could not delete clinic");
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="flex items-center gap-2">
              <Image src="/logo.svg" alt="MedspaDesk logo" width={32} height={32} className="h-8 w-8 rounded-lg" />
              <span className="text-lg font-semibold tracking-tight">MedspaDesk</span>
            </Link>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Clinic config</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/dashboard" className="text-slate-600 hover:text-slate-900">Dashboard</Link>
            <Link href={`/install?clinic=${encodeURIComponent(draft.slug)}`} className="text-emerald-700 hover:text-emerald-800">Install snippet</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-5 py-8 md:grid-cols-[220px_1fr]">
        <aside className="space-y-2">
          <button
            onClick={() => { setIsNew(true); setDraft(blankClinic()); setClosedText(""); }}
            className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            + New clinic
          </button>
          {loading && <p className="text-xs text-slate-500">Loading clinics...</p>}
          {clinics.map((c) => (
            <div key={c.slug} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${!isNew && draft.slug === c.slug ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}>
              <button onClick={() => { setIsNew(false); setDraft(c); setClosedText((c.closedDates || []).join(", ")); }} className="truncate text-left font-medium">
                {c.name}
              </button>
              {c.slug !== DEMO_CLINIC.slug && (
                <button onClick={() => remove(c.slug)} title="Delete" className="ml-2 text-xs text-rose-600 hover:text-rose-800">✕</button>
              )}
            </div>
          ))}
        </aside>

        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold tracking-tight">{isNew ? "New clinic" : draft.name}</h1>
            <div className="flex items-center gap-3">
              {msg && <span className="text-sm text-emerald-700">{msg}</span>}
              <button onClick={save} disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
                {saving ? "Saving..." : "Save clinic"}
              </button>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-800">Identity & delivery</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Clinic name" value={draft.name} onChange={(v) => { set("name", v); if (isNew) set("slug", slugify(v)); }} />
              <Field label="Slug (used in widget URL)" value={draft.slug} onChange={(v) => set("slug", slugify(v))} disabled={!isNew} />
              <Field label="City / state" value={draft.city} onChange={(v) => set("city", v)} />
              <Field label="Timezone (IANA)" value={draft.timezone} onChange={(v) => set("timezone", v)} placeholder="America/New_York" />
              <Field label="Phone" value={draft.phone} onChange={(v) => set("phone", v)} />
              <Field label="Email" value={draft.email} onChange={(v) => set("email", v)} />
              <Field label="Direct booking URL" value={draft.bookingUrl} onChange={(v) => set("bookingUrl", v)} />
              <Field label="Accent color" value={draft.accentColor} onChange={(v) => set("accentColor", v)} placeholder="#047857" />
              <Field label="Lead alert email (private)" value={draft.notifyEmail || ""} onChange={(v) => set("notifyEmail", v)} placeholder="owner@clinic.com" />
              <Field label="Staff SMS alert number (private, E.164)" value={draft.smsAlertsTo || ""} onChange={(v) => set("smsAlertsTo", v)} placeholder="+13055550148" />
              <Field label="Google Calendar ID (optional)" value={draft.googleCalendarId || ""} onChange={(v) => set("googleCalendarId", v)} />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-800">Hours & availability</h2>
            <Field label="Hours shown to visitors" value={draft.hoursDisplay} onChange={(v) => set("hoursDisplay", v)} />
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {DAYS.map((day, i) => {
                const entry = draft.schedule[i];
                return (
                  <div key={day} className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <label className="flex w-16 items-center gap-1.5 font-medium">
                      <input
                        type="checkbox"
                        checked={!!entry}
                        onChange={(e) =>
                          set("schedule", {
                            ...draft.schedule,
                            [i]: e.target.checked ? { open: "09:00", close: "18:00" } : null,
                          })
                        }
                      />
                      {day}
                    </label>
                    {entry ? (
                      <>
                        <input type="time" value={entry.open} onChange={(e) => set("schedule", { ...draft.schedule, [i]: { ...entry, open: e.target.value } })} className="rounded border border-slate-300 px-1.5 py-1" />
                        <span>to</span>
                        <input type="time" value={entry.close} onChange={(e) => set("schedule", { ...draft.schedule, [i]: { ...entry, close: e.target.value } })} className="rounded border border-slate-300 px-1.5 py-1" />
                      </>
                    ) : (
                      <span className="text-slate-400">Closed</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Closed dates (YYYY-MM-DD, comma separated)" value={closedText} onChange={setClosedText} />
              <label className="flex items-end gap-2 pb-2 text-xs">
                <input type="checkbox" checked={draft.bookingPaused} onChange={(e) => set("bookingPaused", e.target.checked)} />
                Pause new booking requests (still captures leads)
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">Services & estimated values</h2>
              <button
                onClick={() => set("services", [...draft.services, { name: "New service", price: "from $99", duration: "30 min", value: 99 }])}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                + Add service
              </button>
            </div>
            <div className="space-y-2">
              {draft.services.map((s, idx) => (
                <div key={idx} className="grid gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 sm:grid-cols-[1.4fr_1fr_1fr_0.7fr_auto]">
                  <input value={s.name} onChange={(e) => updateService(draft, set, idx, "name", e.target.value)} placeholder="Service name" className="rounded border border-slate-300 px-2 py-1.5 text-xs" />
                  <input value={s.price} onChange={(e) => updateService(draft, set, idx, "price", e.target.value)} placeholder="Price" className="rounded border border-slate-300 px-2 py-1.5 text-xs" />
                  <input value={s.duration} onChange={(e) => updateService(draft, set, idx, "duration", e.target.value)} placeholder="Duration" className="rounded border border-slate-300 px-2 py-1.5 text-xs" />
                  <input type="number" min="0" value={s.value} onChange={(e) => updateService(draft, set, idx, "value", Number(e.target.value))} placeholder="Value $" className="rounded border border-slate-300 px-2 py-1.5 text-xs" />
                  <button onClick={() => set("services", draft.services.filter((_, i) => i !== idx))} className="px-1 text-xs text-rose-600">✕</button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">FAQs</h2>
              <button onClick={() => set("faqs", [...draft.faqs, { q: "New question?", a: "Answer" }])} className="text-xs font-medium text-emerald-700 hover:underline">+ Add FAQ</button>
            </div>
            <div className="space-y-3">
              {draft.faqs.map((f, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div className="flex gap-2">
                    <input value={f.q} onChange={(e) => updateFaq(draft, set, idx, "q", e.target.value)} placeholder="Question" className="flex-1 rounded border border-slate-300 px-2 py-1.5 text-xs" />
                    <button onClick={() => set("faqs", draft.faqs.filter((_, i) => i !== idx))} className="px-1 text-xs text-rose-600">✕</button>
                  </div>
                  <textarea value={f.a} onChange={(e) => updateFaq(draft, set, idx, "a", e.target.value)} rows={2} placeholder="Answer" className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs" />
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      <input
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
      />
    </label>
  );
}

function updateService(draft: ClinicConfig, set: <K extends keyof ClinicConfig>(k: K, v: ClinicConfig[K]) => void, idx: number, key: "name" | "price" | "duration" | "value", value: string | number) {
  const next = draft.services.map((s, i) => (i === idx ? { ...s, [key]: value } : s));
  set("services", next);
}

function updateFaq(draft: ClinicConfig, set: <K extends keyof ClinicConfig>(k: K, v: ClinicConfig[K]) => void, idx: number, key: "q" | "a", value: string) {
  const next = draft.faqs.map((f, i) => (i === idx ? { ...f, [key]: value } : f));
  set("faqs", next);
}
