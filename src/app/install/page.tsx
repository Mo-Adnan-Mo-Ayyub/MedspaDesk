"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ClinicConfig } from "@/lib/clinic-shared";

export default function InstallPage() {
  const [clinics, setClinics] = useState<ClinicConfig[]>([]);
  const [slug, setSlug] = useState("glow-aesthetics-demo");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://medspa-desk.vercel.app");
  const [envMode, setEnvMode] = useState(true);

  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/clinics", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.clinics) && data.clinics.length) {
          setClinics(data.clinics);
          const q = new URLSearchParams(window.location.search).get("clinic");
          setSlug(q || data.clinics[0].slug);
        }
      })
      .catch(() => {});
  }, []);

  const selected = clinics.find((c) => c.slug === slug);
  const color = selected?.accentColor || "#047857";
  const snippet = `<script async src="${origin}/embed.js" data-clinic="${slug}" data-color="${color}"></script>`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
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
            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Install widget</span>
          </div>
          <div className="flex gap-4 text-sm">
            <Link href="/clinics" className="text-slate-600 hover:text-slate-900">Clinic config</Link>
            <Link href="/dashboard" className="text-emerald-700 hover:text-emerald-800">Dashboard</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Install on a clinic website</h1>
        <p className="mt-1 text-sm text-slate-600">Paste one script before the closing &lt;/body&gt; tag. Works on WordPress, Wix, Squarespace, Webflow, or custom HTML.</p>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <label className="block text-xs font-medium text-slate-600">
                Select clinic
                <select value={slug} onChange={(e) => setSlug(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  {clinics.length ? clinics.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>) : <option value={slug}>{slug}</option>}
                </select>
              </label>
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">Embed snippet</span>
                  <button onClick={copy} className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800">
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-emerald-200">{snippet}</pre>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold">Inline embed (optional)</h2>
              <p className="mt-1 text-xs text-slate-600">Place a container on a booking page and load the script with <code>data-mode=&quot;inline&quot;</code>.</p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-emerald-200">{`<div data-medspadesk-widget></div>\n<script async src="${origin}/embed.js" data-clinic="${slug}" data-mode="inline"></script>`}</pre>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
              <h2 className="mb-2 text-sm font-semibold text-slate-800">Go-live checklist</h2>
              <ul className="space-y-1.5 list-disc pl-4">
                <li>Configure services, hours, closed dates, and booking link in <Link href="/clinics" className="text-emerald-700 underline">Clinic config</Link>.</li>
                <li>Set the clinic&apos;s lead alert email in config (or <code>NOTIFY_TO_EMAIL</code> env).</li>
                <li>Paste the snippet into the clinic website and submit one test booking from that site.</li>
                <li>Verify the lead appears in the <Link href="/dashboard" className="text-emerald-700 underline">dashboard</Link> with <code>embedded-widget</code> source and the alert email arrives.</li>
                <li>Optional: set Twilio env vars for SMS alerts and consented follow-ups; set Google Calendar env vars for write-back and live slot availability.</li>
              </ul>
              <label className="mt-3 flex items-center gap-2 text-xs">
                <input type="checkbox" checked={envMode} onChange={(e) => setEnvMode(e.target.checked)} />
                Show production URL (<code>https://medspa-desk.vercel.app</code>)
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Live widget preview</h2>
              <a href={`/widget?clinic=${encodeURIComponent(slug)}`} target="_blank" rel="noreferrer" className="text-xs text-emerald-700 hover:underline">Open standalone ↗</a>
            </div>
            <iframe
              key={slug}
              title="MedspaDesk widget preview"
              src={`${envMode ? "https://medspa-desk.vercel.app" : origin}/widget?clinic=${encodeURIComponent(slug)}&color=${encodeURIComponent(color)}`}
              className="h-[560px] w-full rounded-xl border border-slate-200"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
