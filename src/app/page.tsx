import Link from "next/link";
import Image from "next/image";
import ChatWidget from "@/components/ChatWidget";
import DemoRequestForm from "@/components/DemoRequestForm";
import { DEMO_CLINIC } from "@/lib/clinic-shared";

const painPoints = [
  {
    title: "Missed after-hours inquiries",
    desc: "Leads visit your site at night or on weekends. If no one replies instantly, they book with the next med spa.",
  },
  {
    title: "Front desk is overloaded",
    desc: "Your team is on the phone or with clients. Website chats and DMs slip through the cracks.",
  },
  {
    title: "Slow follow-up kills bookings",
    desc: "A 5-minute response can be the difference between a $900 booking and a lost lead.",
  },
];

const features = [
  { title: "24/7 front-desk assistant", desc: "Answers FAQs about services, pricing, and hours instantly — day or night." },
  { title: "Booking request intake", desc: "Captures name, phone, service, preferred time, and SMS reminder consent." },
  { title: "Instant lead alerts", desc: "New leads land in your inbox and dashboard with the full conversation." },
  { title: "Works on your website", desc: "One paste-in script adds the widget to any site. No app download for clients." },
  { title: "Built for med spas", desc: "Configured for your actual services, hours, closed dates, and booking link." },
  { title: "You stay in control", desc: "You confirm the appointment and track booked revenue. No fake auto-confirmations." },
];

const steps = [
  { n: "1", title: "We install the widget", desc: "Add one snippet to your website. We configure it with your services, hours, and booking link." },
  { n: "2", title: "Visitors chat anytime", desc: "The assistant answers questions and captures booking requests 24/7, including after hours." },
  { n: "3", title: "You confirm & measure", desc: "Leads arrive in your inbox and dashboard. See after-hours captures, bookings, and revenue recovered." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ clinic?: string | string[]; city?: string | string[] }> }) {
  const sp = await searchParams;
  const cleanParam = (v: string | string[] | undefined, max: number) =>
    (Array.isArray(v) ? v[0] : v || "").replace(/[<>]/g, "").trim().slice(0, max);
  const clinicParam = cleanParam(sp.clinic, 80);
  const cityParam = cleanParam(sp.city, 40);
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2">
            <Image src="/logo.svg" alt="MedspaDesk logo" width={36} height={36} className="h-9 w-9 rounded-xl" />
            <span className="text-lg font-semibold tracking-tight">MedspaDesk</span>
          </div>
          <nav className="hidden items-center gap-6 text-sm text-slate-600 md:flex">
            <a href="#how" className="hover:text-slate-900">How it works</a>
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#demo" className="hover:text-slate-900">Live demo</a>
            <Link href="/dashboard" className="hover:text-slate-900">Dashboard</Link>
          </nav>
          <a href="#contact" className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
            Get a free demo
          </a>
        </div>
      </header>

      {clinicParam && (
        <div className="border-b border-emerald-100 bg-emerald-50">
          <div className="mx-auto max-w-6xl px-5 py-3 text-center text-sm text-emerald-900">
            <span className="font-semibold">Preview prepared for {clinicParam}</span>
            {cityParam ? ` (${cityParam})` : ""} — try the live demo below, then request yours in 30 seconds.
          </div>
        </div>
      )}

      <section className="mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-16 md:grid-cols-2 md:items-center md:pt-24">
        <div>
          <p className="mb-4 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
            Built for US med spas & aesthetic clinics
          </p>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-slate-950 md:text-5xl">
            Turn website visitors into <span className="text-emerald-700">booked appointments</span>.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">
            MedspaDesk is a 24/7 front-desk assistant that replies instantly, answers questions, and captures booking requests — so after-hours leads don&apos;t go to your competition.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a href="#demo" className="rounded-full bg-emerald-700 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-800">
              Try the live demo
            </a>
            <a href="#contact" className="rounded-full border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              Get it for your clinic
            </a>
          </div>
          <p className="mt-5 text-sm text-slate-500">No app for clients. Works on your existing website. Setup in 48 hours.</p>
        </div>
        <div className="relative">
          <div className="absolute -inset-4 -z-10 rounded-3xl bg-emerald-50" />
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">What your dashboard tracks</p>
                <p className="text-xs text-slate-500">Example weekly report for a med spa</p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">Proof, not guesses</span>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-2xl font-semibold text-slate-900">47</p>
                <p className="mt-1 text-xs text-slate-500">Leads captured</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-2xl font-semibold text-slate-900">19</p>
                <p className="mt-1 text-xs text-slate-500">Bookings confirmed</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-4">
                <p className="text-2xl font-semibold text-emerald-800">$8.4k</p>
                <p className="mt-1 text-xs text-emerald-700">Revenue recovered</p>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              {[
                { name: "Sarah M.", svc: "Botox", time: "Sat 11:00 AM", status: "After hours", tag: "bg-amber-100 text-amber-800" },
                { name: "Jessica R.", svc: "Hydrafacial", time: "Tomorrow 2:00 PM", status: "New lead", tag: "bg-amber-100 text-amber-800" },
                { name: "Amanda K.", svc: "Free Consultation", time: "Fri 4:00 PM", status: "Booked", tag: "bg-emerald-100 text-emerald-800" },
              ].map((l, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800">
                      {l.name.split(" ").map((n) => n[0]).join("")}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {l.name} <span className="font-normal text-slate-400">· {l.svc}</span>
                      </p>
                      <p className="text-xs text-slate-500">{l.time}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${l.tag}`}>{l.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-100 bg-slate-50">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-2xl font-semibold tracking-tight text-slate-950 md:text-3xl">Your med spa is losing bookings you never see</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-slate-600">Most clinic websites get visitors but don&apos;t convert them. The fix isn&apos;t more ads — it&apos;s faster response.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {painPoints.map((p) => (
              <div key={p.title} className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>
                </div>
                <h3 className="font-semibold text-slate-900">{p.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-center text-2xl font-semibold tracking-tight text-slate-950 md:text-3xl">How it works</h2>
        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.n} className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-700 text-lg font-semibold text-white">{s.n}</div>
              <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="border-y border-slate-100 bg-slate-50">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-2xl font-semibold tracking-tight text-slate-950 md:text-3xl">Everything your front desk wishes it had</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl bg-white p-6 border border-slate-200">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 6 9 17l-5-5"/></svg>
                </div>
                <h3 className="font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="demo" className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid gap-10 md:grid-cols-2 md:items-start">
          <div>
            <p className="mb-3 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">Live demo</p>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-950 md:text-3xl">Try it like a real client would</h2>
            <p className="mt-4 text-slate-600 leading-7">
              This is a sample configuration for <span className="font-medium text-slate-900">{DEMO_CLINIC.name}</span> ({DEMO_CLINIC.city}).
              Ask about services, pricing, or hours — or type <span className="font-mono text-sm bg-slate-100 px-1.5 py-0.5 rounded">book</span> to walk through the booking flow.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-slate-700">
              <li className="flex gap-2"><span className="text-emerald-700">•</span> Answers common questions instantly</li>
              <li className="flex gap-2"><span className="text-emerald-700">•</span> Captures name, phone, service, preferred time & SMS consent</li>
              <li className="flex gap-2"><span className="text-emerald-700">•</span> Saves the lead and alerts the clinic</li>
              <li className="flex gap-2"><span className="text-emerald-700">•</span> Works 24/7 on your website</li>
            </ul>
            <p className="mt-6 text-sm text-slate-500">
              Honest v1: the assistant captures a <strong>booking request</strong>. Your team confirms the exact slot — no fake calendar confirmations.
            </p>
          </div>
          <div className="mx-auto w-full max-w-md">
            <ChatWidget embedded config={DEMO_CLINIC} />
          </div>
        </div>
      </section>

      <section id="contact" className="border-t border-slate-100 bg-emerald-700">
        <div className="mx-auto max-w-6xl px-5 py-16 text-center text-white">
          <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">Want this on your med spa&apos;s website?</h2>
          <p className="mx-auto mt-4 max-w-2xl text-emerald-100 leading-7">
            We&apos;ll configure a demo for your clinic and install it on your site. You only keep it if it brings you leads.
          </p>
          <div className="mt-8">
            <DemoRequestForm initialClinic={clinicParam} initialCity={cityParam} />
          </div>
          <p className="mt-5 text-sm text-emerald-200">
            Prefer email? <a href="mailto:moadnanmoayyub@gmail.com?subject=MedspaDesk%20Demo%20Request" className="underline hover:text-white">moadnanmoayyub@gmail.com</a>
            {" · "}
            <a href="#demo" className="underline hover:text-white">Try the live demo first</a>
          </p>
        </div>
      </section>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-slate-500 md:flex-row">
          <div className="flex items-center gap-2">
            <Image src="/logo.svg" alt="MedspaDesk logo" width={24} height={24} className="h-6 w-6 rounded-md" />
            <p>© {new Date().getFullYear()} MedspaDesk. All rights reserved.</p>
          </div>
          <div className="flex gap-5">
            <Link href="/login" className="hover:text-slate-800">Client login</Link>
            <a href="mailto:moadnanmoayyub@gmail.com" className="hover:text-slate-800">Contact</a>
          </div>
        </div>
      </footer>

      <ChatWidget config={DEMO_CLINIC} />
    </div>
  );
}
