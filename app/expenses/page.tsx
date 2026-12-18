import { requirePageSession } from '@/lib/auth';
import ExpensesView from '@/features/expenses/ExpensesView';

export const dynamic = 'force-dynamic';

export default async function ExpensesPage() {
  await requirePageSession();
  return <ExpensesView />;
}
