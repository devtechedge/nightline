import type { Metadata, Viewport } from 'next';
import '@fontsource/oxanium/latin-500.css';
import '@fontsource/oxanium/latin-600.css';
import '@fontsource/oxanium/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './globals.css';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://nightline-vesper-city.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'NIGHTLINE: VESPER CITY',
  description:
    'Browser 3D open-world street racing game across six districts of Vesper City with sunny day, sunset, night, and rain modes, custom physics, police pursuits, and full garage tuning.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Nightline',
  },
  alternates: {
    canonical: '/',
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'NIGHTLINE: VESPER CITY',
    description:
      'Race, drift, tune, and outrun the Vesper City Pursuit Unit across six sunlit and night-lit districts in 3D.',
    type: 'website',
    url: '/',
    siteName: 'NIGHTLINE: VESPER CITY',
    images: [
      {
        url: '/social-preview.png',
        width: 1280,
        height: 640,
        alt: 'NIGHTLINE: VESPER CITY 3D open-world street racing game',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NIGHTLINE: VESPER CITY',
    description:
      'Browser 3D open-world street racing game across six interconnected districts of Vesper City.',
    images: ['/social-preview.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#dce6f2',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-boot.js" />
      </head>
      <body
        data-state="title"
        className="bg-[var(--nl-bg)] text-[var(--nl-ink)] antialiased overflow-hidden select-none"
        suppressHydrationWarning
      >
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
