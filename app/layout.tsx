import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://nightline-vesper-city.vercel.app'),
  title: 'NIGHTLINE: VESPER CITY',
  description:
    'Original 3D open-world street racing game set across the six interconnected districts of Vesper City, featuring custom driving physics, police pursuits, drift, drag, extraction runs, and full garage customization.',
  alternates: { canonical: '/' },
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }],
  },
  openGraph: {
    title: 'NIGHTLINE: VESPER CITY',
    description:
      'Race, drift, customize, and outrun the Vesper City Pursuit Unit across six interconnected nighttime districts.',
    type: 'website',
    images: ['/social-preview.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NIGHTLINE: VESPER CITY',
    description:
      'Original 3D open-world street racing game set across six interconnected nighttime districts.',
  },
};

export const viewport: Viewport = {
  themeColor: '#050811',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        data-state="title"
        className="bg-[#050811] text-slate-100 antialiased overflow-hidden select-none"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
