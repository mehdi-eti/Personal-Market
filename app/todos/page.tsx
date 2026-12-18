import { requirePageSession } from '@/lib/auth';
import TodosView from '@/features/todos/TodosView';

export const dynamic = 'force-dynamic';

export default async function TodosPage() {
  await requirePageSession();
  return <TodosView />;
}
