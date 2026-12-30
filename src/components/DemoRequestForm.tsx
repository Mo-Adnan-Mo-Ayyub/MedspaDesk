"use client";

import { useState } from "react";
import { DEMO_SLUG } from "@/lib/clinic-shared";

type Props = {
  initialClinic?: string;
  initialCity?: string;
};

export default function DemoRequestForm({ initialClinic = "", initialCity = "" }: Props) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [clinic, setClinic] = useState(initialClinic);
  const [when, setWhen] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setError("");
    const service = `MedspaDesk demo${clinic ? ` - ${clinic}` : ""}`.slice(0, 80);
    const notes = [
      clinic ? `Clinic: ${clinic}` : "",
      initialCity ? `City: ${initialCity}` : "",
      website ? `Website: ${website}` : "",
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 500);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          email: email || undefined,
          service,
          preferredTime: when,
          notes,
          source: "demo-request",
          clinicSlug: DEMO_SLUG,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again or email us directly.");
        setStatus("error");
        return;
      }
      setStatus("sent");
    } catch {
      setError("Network error. Please try again or email us directly.");
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center text-slate-900 shadow-lg">
        <p className="text-2xl font-semibold">Request received — thank you.</p>
        <p className="mt-3 leading-7 text-slate-600">
          I&apos;ll personally reply (from moadnanmoayyub@gmail.com) with your clinic&apos;s demo and a
          couple of times for a quick look. If it&apos;s urgent, you can also email me directly anytime.
        </p>
      </div>
    );
  }

  const inputCls =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600";
  const labelCls = "block text-sm font-medium text-slate-700";

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto max-w-xl rounded-2xl bg-white p-6 text-left text-slate-900 shadow-lg sm:p-8"
    >
      <p className="text-lg font-semibold">
        {clinic ? `Get ${clinic}'s free demo` : "Get your clinic's free demo"}
      </p>
      <p className="mt-1 text-sm text-slate-500">
        Tell me where to send it and the best time for a quick call. I set it up personally — no obligation.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="demo-name">Your name</label>
          <input id="demo-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="First Last" required />
        </div>
        <div>
          <label className={labelCls} htmlFor="demo-phone">Phone</label>
          <input id="demo-phone" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" required />
        </div>
        <div>
          <label className={labelCls} htmlFor="demo-clinic">Clinic name</label>
          <input id="demo-clinic" className={inputCls} value={clinic} onChange={(e) => setClinic(e.target.value)} placeholder="Your med spa" />
        </div>
        <div>
          <label className={labelCls} htmlFor="demo-when">Best time for a quick call</label>
          <input id="demo-when" className={inputCls} value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Tomorrow morning" required />
        </div>
        <div>
          <label className={labelCls} htmlFor="demo-email">Work email (optional)</label>
          <input id="demo-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@yourclinic.com" />
        </div>
        <div>
          <label className={labelCls} htmlFor="demo-website">Clinic website (optional)</label>
          <input id="demo-website" className={inputCls} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="yourclinic.com" />
        </div>
      </div>
      {status === "error" && <p className="mt-4 text-sm font-medium text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={status === "sending"}
        className="mt-6 w-full rounded-full bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
      >
        {status === "sending" ? "Sending…" : "Request my free demo"}
      </button>
      <p className="mt-3 text-center text-xs text-slate-400">
        No spam, no pressure. Reply STOP anytime and you never hear from us again.
      </p>
    </form>
  );
}
