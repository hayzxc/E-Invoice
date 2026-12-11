import { effectivePreparerInitials } from '@/features/auth/profile';
import { requireAdminPage } from '@/features/auth/server/guards';
import { getSavedPreparerInitials } from '@/features/auth/server/profileService';
import { InvoiceEditor } from '@/features/invoice/components/InvoiceEditor';
import { prisma } from '@/lib/prisma';

export default async function PalletsPage() {
  const user = await requireAdminPage('/pallets');
  const saved = await getSavedPreparerInitials(prisma, user.id);
  return (
    <InvoiceEditor
      defaultTemplateType="pallets"
      userId={user.id}
      userDisplayName={user.displayName}
      preparerInitials={effectivePreparerInitials(saved, user.username)}
    />
  );
}
