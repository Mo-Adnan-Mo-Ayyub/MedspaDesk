import ChatWidget from "@/components/ChatWidget";
import { getClinicBySlug } from "@/lib/clinic-config";

export const dynamic = "force-dynamic";

export default async function WidgetPage({
  searchParams,
}: {
  searchParams: Promise<{ clinic?: string; color?: string; mode?: string }>;
}) {
  const q = await searchParams;
  const config = await getClinicBySlug(q.clinic);
  const color = q.color && /^#[0-9a-fA-F]{6}$/.test(q.color) ? q.color : undefined;
  const compact = q.mode === "inline";

  return (
    <div className={`flex h-screen w-screen flex-col bg-white ${compact ? "p-0" : "p-2 sm:p-3"}`}>
      <ChatWidget widgetMode config={config} accentColor={color} />
    </div>
  );
}
