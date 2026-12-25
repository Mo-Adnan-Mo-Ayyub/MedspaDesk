import Link from "next/link";
import Image from "next/image";
import { readLeads, storageMode } from "@/lib/leads-store";
import { canAccessDashboard, getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { LEAD_STATUSES, LeadStatus } from "@/lib/types";
import LeadActions from "@/components/LeadActions";
import { business } from "@/lib/demo-business";

export const dynamic = "force-dynamic";

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: business.timezone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function statusBadge(status: LeadStatus) {
  const s = LEAD_STATUSES.find((x) => x.value === status) || LEAD_STATUSES[0];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${s.color}`}>{s.label}</span>;
}

function money(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export default async function DashboardPage() {
  const access = await canAccessDashboard();
  if (!access.allowed) {
    redirect("/login?next=/dashboard");
  }
  const session = await getSession();
  const leads = await readLeads();
  const today = new Date().toLocaleDateString("en-US", { timeZone: business.timezone });
  const todayCount = leads.filter((l) => new Date(l.createdAt).toLocaleDateString("en-US", { timeZone: business.timezone }) === today).length;
  const bookedCount = leads.filter((l) => l.status === "booked" || l.status === "completed").length;
  const newCount = leads.filter((l) => l.status === "new").length;
  const estimatedPipeline = leads
    .filter((l) => ["new", "contacted", "booked"].includes(l.status))
    .reduce((sum, l) => sum + (l.estimatedValue || 0), 0);
  const confirmedRevenue = leads
    .filter((l) => ["booked", "completed"].includes(l.status))
    .reduce((sum, l) => sum + (l.confirmedValue || l.estimatedValue || 0), 0);
  const roleLabel = access.role === "admin" ? "Admin" : access.role === "clinic" ? "Clinic owner" : "Dev mode (unprotected)";
  const mode = storageMode();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <Image src="/logo.svg" alt="MedspaDesk logo" width={32} height={32} className="h-8 w-8 rounded-lg" />
              <span className="text-lg font-semibold tracking-tight">MedspaDesk</span>
            </Link>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Dashboard</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-xs text-slate-500 sm:inline">Signed in as {roleLabel}</span>
            {session ? (
              <form action="/api/auth/logout" method="post">
                <button type="submit" className="text-sm font-medium text-slate-600 hover:text-slate-900">Sign out</button>
              </form>
            ) : (
              <Link href="/" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">← Back to site</Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        {!access.authConfigured && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Dev mode:</span> this dashboard is currently public because no admin password is set.
            Before going live, set <code className="rounded bg-amber-100 px-1 py-0.5">ADMIN_PASSWORD</code>, <code className="rounded bg-amber-100 px-1 py-0.5">CLINIC_PASSWORD</code>, and <code className="rounded bg-amber-100 px-1 py-0.5">AUTH_SECRET</code> in your environment.
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Leads</h1>
            <p className="mt-1 text-sm text-slate-600">
              Booking requests captured by your assistant. Confirm with the client, then update the status.
            </p>
          </div>
          <div className="text-xs text-slate-500">
            Storage: <span className="font-medium text-slate-700">{mode === "supabase" ? "Supabase (live)" : "Local file (dev)"}</span>
          </div>
        </div>

        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">New leads</p>
            <p className="mt-1 text-3xl font-semibold text-slate-950">{newCount}</p>
            <p className="mt-1 text-xs text-slate-400">{todayCount} today</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Total leads</p>
            <p className="mt-1 text-3xl font-semibold text-slate-950">{leads.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Booked / completed</p>
            <p className="mt-1 text-3xl font-semibold text-slate-950">{bookedCount}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">Estimated pipeline</p>
            <p className="mt-1 text-3xl font-semibold text-slate-950">{money(estimatedPipeline)}</p>
            <p className="mt-1 text-xs text-slate-400">Open leads</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="text-sm text-emerald-700">Confirmed revenue</p>
            <p className="mt-1 text-3xl font-semibold text-emerald-900">{money(confirmedRevenue)}</p>
            <p className="mt-1 text-xs text-emerald-700">Booked/completed</p>
          </div>
        </div>

        {leads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </div>
            <h2 className="text-lg font-semibold text-slate-900">No leads yet</h2>
            <p className="mt-2 text-sm text-slate-600">
              Go to the <Link href="/#demo" className="font-medium text-emerald-700 underline underline-offset-2">live demo</Link>, type &quot;book&quot;, and submit a test booking. It will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Received</th>
                    <th className="px-4 py-3 font-medium">Lead</th>
                    <th className="px-4 py-3 font-medium">Request</th>
                    <th className="px-4 py-3 font-medium">Value</th>
                    <th className="px-4 py-3 font-medium">Status / actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((lead) => (
                    <tr key={lead.id} className="align-top hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                        <div>{fmtDate(lead.createdAt)}</div>
                        <div className="mt-1 text-[11px] text-slate-400">{lead.source}</div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-medium text-slate-900">{lead.name}</div>
                        <div className="mt-1 text-slate-700">
                          <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="text-emerald-700 hover:underline">{lead.phone}</a>
                        </div>
                        {lead.email && <div className="text-xs text-slate-500">{lead.email}</div>}
                      </td>
                      <td className="px-4 py-4 text-slate-700">
                        <div className="font-medium text-slate-800">{lead.service}</div>
                        <div className="mt-1 text-slate-600">{lead.preferredTime || <span className="text-slate-400">—</span>}</div>
                        {lead.notes && <div className="mt-2 max-w-[260px] text-xs text-slate-500"><span className="font-medium text-slate-600">Notes:</span> {lead.notes}</div>}
                      </td>
                      <td className="px-4 py-4 text-slate-700">
                        <div className="text-xs text-slate-500">Est.</div>
                        <div className="font-medium">{money(lead.estimatedValue || 0)}</div>
                        <div className="mt-2 text-xs text-slate-500">Confirmed</div>
                        <div className="font-medium text-emerald-800">{money(lead.confirmedValue || 0)}</div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="mb-2">{statusBadge(lead.status)}</div>
                        <LeadActions
                          leadId={lead.id}
                          currentStatus={lead.status}
                          currentInternalNotes={lead.internalNotes || ""}
                          estimatedValue={lead.estimatedValue || 0}
                          confirmedValue={lead.confirmedValue || 0}
                        />
                        {lead.internalNotes && <p className="mt-2 max-w-[240px] text-[11px] text-slate-500"><span className="font-medium">Internal:</span> {lead.internalNotes}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">How to handle leads (v1)</p>
            <ul className="mt-2 space-y-1 list-disc pl-4">
              <li>New lead comes in → you get notified (when email is configured) → call/text the client to confirm.</li>
              <li>Mark as <strong>Contacted</strong> / <strong>Booked</strong> / <strong>Completed</strong> / <strong>Cancelled</strong> / <strong>No-show</strong>.</li>
              <li>Confirmed revenue counts when a lead is Booked/Completed (you can edit the value in “Notes / value”).</li>
            </ul>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">Business rules</p>
            <ul className="mt-2 space-y-1 list-disc pl-4">
              <li>Hours: {business.hoursDisplay} ({business.timezone})</li>
              <li>Closed dates configured: {business.closedDates.length ? business.closedDates.join(", ") : "none"}</li>
              <li>Booking paused: {business.bookingPaused ? "yes" : "no"}</li>
              <li>Chat captures requests as <strong>pending confirmation</strong> (no fake confirmed slots).</li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}
