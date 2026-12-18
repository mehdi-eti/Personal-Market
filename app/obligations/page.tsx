import { requirePageSession } from '@/lib/auth';
import ObligationsView from '@/features/obligations/ObligationsView';

export const dynamic = 'force-dynamic';

type ObligationsTab = 'installments' | 'checks' | 'debts' | 'calendar' | 'due_soon';

const VALID_TABS: readonly ObligationsTab[] = [
  'installments',
  'checks',
  'debts',
  'calendar',
  'due_soon',
];

export default async function ObligationsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  await requirePageSession();
  const resolved = searchParams ? await searchParams : undefined;
  const rawTab = resolved?.tab;
  const initialTab: ObligationsTab = VALID_TABS.includes(
    rawTab as ObligationsTab
  )
    ? (rawTab as ObligationsTab)
    : 'installments';

  return <ObligationsView initialTab={initialTab} />;
}
