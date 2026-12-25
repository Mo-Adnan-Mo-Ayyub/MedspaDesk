import { NextRequest, NextResponse } from "next/server";
import { readLeads } from "@/lib/leads-store";
import { getSession, isAuthConfigured } from "@/lib/auth";

function csvCell(value: unknown): string {
  let s = String(value ?? "");
  // Prevent CSV formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  if (isAuthConfigured()) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const requested = req.nextUrl.searchParams.get("clinic") || undefined;
  const scope = process.env.CLINIC_SCOPE_SLUG || requested;
  const leads = await readLeads(scope);
  const cols = [
    "id",
    "createdAt",
    "clinicSlug",
    "status",
    "name",
    "phone",
    "email",
    "service",
    "preferredTime",
    "notes",
    "internalNotes",
    "estimatedValue",
    "confirmedValue",
    "afterHours",
    "smsConsent",
    "appointmentAt",
    "source",
  ];
  const lines = [cols.join(",")];
  for (const lead of leads) {
    lines.push(cols.map((c) => csvCell((lead as any)[c])).join(","));
  }
  return new NextResponse("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="medspadesk-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
