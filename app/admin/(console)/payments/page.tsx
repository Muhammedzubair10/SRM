import type { Metadata } from 'next';
import { AdminPayments } from '@/components/admin/payments';

export const metadata: Metadata = { title: 'Payments', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminPayments />;
}
