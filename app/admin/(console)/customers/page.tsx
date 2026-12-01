import type { Metadata } from 'next';
import { AdminCustomers } from '@/components/admin/customers';

export const metadata: Metadata = { title: 'Customers', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminCustomers />;
}
