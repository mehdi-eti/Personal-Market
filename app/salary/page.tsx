import { requirePageSession } from '@/lib/auth';
import SalaryView from '@/features/salary/SalaryView';

export const dynamic = 'force-dynamic';

export default async function SalaryPage() {
  await requirePageSession();
  return <SalaryView />;
}
