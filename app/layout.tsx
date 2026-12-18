import type { Metadata, Viewport } from 'next';
import { Vazirmatn, JetBrains_Mono } from 'next/font/google';
import AppShell from '@/components/layout/AppShell';
import './globals.css';

const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-vazirmatn',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0f172a',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'حساب‌یار شخصی | مدیریت دارایی، اقساط و چک',
  description: 'سامانه شخصی ثبت دارایی‌ها، اقساط، چک‌ها و گزارش لحظه‌ای سود و زیان با ذخیره محلی SQLite',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'حساب‌یار',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'حساب‌یار شخصی',
    description: 'مدیریت دارایی، اقساط، چک‌ها و گزارش سود و زیان با دیتابیس محلی SQLite',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'حساب‌یار شخصی',
    description: 'مدیریت دارایی، اقساط، چک‌ها و گزارش سود و زیان با دیتابیس محلی SQLite',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fa"
      dir="rtl"
      className={`dark ${vazirmatn.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased" suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
