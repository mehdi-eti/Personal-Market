import { requirePageSession } from '@/lib/auth';
import PnlReportView from '@/features/reports/PnlReportView';

export const dynamic = 'force-dynamic';

export default async function PnlPage() {
  await requirePageSession();
  return <PnlReportView />;
}
