import { prisma } from "@/lib/prisma";
import SettingsForm from "./SettingsForm";
import StatusConfigEditor from "./StatusConfigEditor";
import CollectionStartForm from "./CollectionStartForm";
import { dayInput } from "@/lib/dates";
import PageHeader from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await prisma.settings.findUnique({ where: { id: 1 } });

  const lastSync = settings?.lastSyncAt
    ? new Intl.DateTimeFormat("it-IT", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome",
      }).format(settings.lastSyncAt)
    : null;

  return (
    <div className="space-y-6">
      <PageHeader page="/settings" />
      <SettingsForm
        initialUsername={settings?.bggUsername ?? ""}
        initialHasPassword={!!settings?.bggPassword?.trim()}
        initialHasCookie={!!settings?.bggCookie?.trim()}
        initialAutoSync={settings?.autoSyncOnStart ?? true}
        initialLastSync={lastSync}
      />
      <CollectionStartForm initial={settings?.collectionStart ? dayInput(settings.collectionStart) : ""} />
      <StatusConfigEditor />
    </div>
  );
}
