import { redirect } from 'next/navigation';
import { getServerSession, hasPendingTotpChallenge } from '@/lib/auth';
import LoginView from '@/features/auth/LoginView';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const session = await getServerSession();
  if (session && !session.mustChangeCredentials) {
    redirect('/');
  }

  const pendingTotp = !session ? await hasPendingTotpChallenge() : false;

  return (
    <LoginView
      initialMustChangeCredentials={Boolean(session?.mustChangeCredentials)}
      initialRequiresTotp={pendingTotp}
    />
  );
}
