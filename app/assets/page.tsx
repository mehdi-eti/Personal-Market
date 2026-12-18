import { requirePageSession } from '@/lib/auth';
import AssetsView from '@/features/assets/AssetsView';

export const dynamic = 'force-dynamic';

export default async function AssetsPage() {
  await requirePageSession();
  return <AssetsView />;
}
