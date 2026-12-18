import { requirePageSession } from '@/lib/auth';
import AccountsView from '@/features/accounts/AccountsView';

export const dynamic = 'force-dynamic';

export default async function AccountsPage() {
  await requirePageSession();
  return <AccountsView />;
}
