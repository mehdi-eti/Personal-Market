import { requirePageSession } from '@/lib/auth';
import DashboardView from '@/features/dashboard/DashboardView';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await requirePageSession();
  return <DashboardView />;
}
