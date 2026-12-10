import { autoInitials } from '@/features/auth/profile';
import { requirePageUser } from '@/features/auth/server/guards';
import { getSavedPreparerInitials } from '@/features/auth/server/profileService';
import { SettingsView } from '@/features/invoice/components/SettingsView';
import { prisma } from '@/lib/prisma';

export default async function SettingsPage() {
  const user = await requirePageUser('/settings');
  const saved = await getSavedPreparerInitials(prisma, user.id);
  return (
    <SettingsView
      userId={user.id}
      userDisplayName={user.displayName}
      savedPreparerInitials={saved}
      autoPreparerInitials={autoInitials(user.username)}
    />
  );
}
