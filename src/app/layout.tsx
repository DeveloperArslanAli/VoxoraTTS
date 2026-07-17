import type { Metadata } from 'next';
import './globals.css';

import { AuthProvider } from '@/components/providers';
import { ToastProvider } from '@/components/ui/toast';

export const metadata: Metadata = {
  title: 'Voxora — AI Text-to-Speech Platform',
  description: 'Empowering creators with affordable, high-quality AI text-to-speech generation.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body suppressHydrationWarning className="antialiased">
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
