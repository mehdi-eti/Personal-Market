import { requirePageSession } from '@/lib/auth';
import VaultView from '@/features/vault/VaultView';

export const dynamic = 'force-dynamic';

export default async function VaultPage() {
  const session = await requirePageSession();
  return <VaultView initialTotpEnabled={session.totpEnabled} />;
}
