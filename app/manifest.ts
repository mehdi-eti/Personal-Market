import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'حساب‌یار شخصی | مدیریت دارایی، هزینه و بودجه',
    short_name: 'حساب‌یار',
    description:
      'مدیریت دارایی‌ها، حساب‌های بانکی، هزینه‌های جاری، اقساط و چک‌ها با ذخیره محلی SQLite',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#020617',
    theme_color: '#0f172a',
    lang: 'fa',
    dir: 'rtl',
    categories: ['finance', 'productivity'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
