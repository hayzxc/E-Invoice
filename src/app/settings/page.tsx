import { requirePageUser } from '@/features/auth/server/guards';
import { SettingsView } from '@/features/invoice/components/SettingsView';

export default async function SettingsPage() {
  const user = await requirePageUser('/settings');
  return <SettingsView userDisplayName={user.displayName} />;
}
