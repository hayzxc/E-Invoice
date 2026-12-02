import { requirePageUser } from '@/features/auth/server/guards';
import { InvoiceEditor } from '@/features/invoice/components/InvoiceEditor';

export default async function HomePage() {
  const user = await requirePageUser('/');
  return <InvoiceEditor userDisplayName={user.displayName} />;
}
