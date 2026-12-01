import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/current-user';

/** A scanned pickup pass: managers land on the handover, the owner on their booking. */
export default async function Pass({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const user = await getCurrentUser();
  if (!/^BK-[A-Z0-9]{5}$/.test(code)) redirect('/');
  if (user?.role === 'MANAGER') redirect(`/desk?code=${code}`);
  redirect(`/bookings/${code}`);
}
