import { requirePageSession } from '@/lib/auth';
import PriceHistoryView from '@/features/prices/PriceHistoryView';

export const dynamic = 'force-dynamic';

export default async function PricesPage() {
  await requirePageSession();
  return <PriceHistoryView />;
}
