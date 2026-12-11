import { isViewer } from '@/features/auth/roles';
import { requirePageUser } from '@/features/auth/server/guards';
import { PencatatanView } from '@/features/invoice/components/PencatatanView';

export default async function PencatatanPage() {
  const user = await requirePageUser('/pencatatan');
  return <PencatatanView userDisplayName={user.displayName} readOnly={isViewer(user)} />;
}
