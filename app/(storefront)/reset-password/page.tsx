import type { Metadata } from 'next';
import { ResetPasswordPage } from '@/components/storefront/pages/reset-password-page';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  return <ResetPasswordPage token={typeof raw === 'string' ? raw : null} />;
}
