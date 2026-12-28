import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ui';
import './globals.css';

export const metadata: Metadata = {
  title: 'Attribution Video Editor — Studio Slate',
  description:
    'Multi-tenant attribution-ready video assembly platform for human creators and AI agents.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-studio-canvas font-sans text-studio-text antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
