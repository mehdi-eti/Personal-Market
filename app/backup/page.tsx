import { requirePageSession } from '@/lib/auth';
import BackupView from '@/features/backup/BackupView';

export const dynamic = 'force-dynamic';

export default async function BackupPage() {
  await requirePageSession();
  return <BackupView />;
}
