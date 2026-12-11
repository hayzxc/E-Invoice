import { effectivePreparerInitials } from '@/features/auth/profile';
import { requireAdminPage } from '@/features/auth/server/guards';
import { getSavedPreparerInitials } from '@/features/auth/server/profileService';
import { InvoiceEditor } from '@/features/invoice/components/InvoiceEditor';
import { prisma } from '@/lib/prisma';

export default async function HomePage() {
  const user = await requireAdminPage('/');
  const saved = await getSavedPreparerInitials(prisma, user.id);
  return (
    <InvoiceEditor
      userId={user.id}
      userDisplayName={user.displayName}
      preparerInitials={effectivePreparerInitials(saved, user.username)}
    />
  );
}
