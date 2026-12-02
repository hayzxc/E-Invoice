import { requirePageUser } from '@/features/auth/server/guards';
import { InvoiceEditor } from '@/features/invoice/components/InvoiceEditor';

export default async function PalletsPage() {
  const user = await requirePageUser('/pallets');
  return <InvoiceEditor defaultTemplateType="pallets" userDisplayName={user.displayName} />;
}
