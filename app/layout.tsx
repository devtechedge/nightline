import type { Metadata, Viewport } from 'next';
import { Oxanium, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const oxanium = Oxanium({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-oxanium',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NIGHTLINE: VESPER CITY',
  description:
    'Original 3D open-world street racing game set across the six interconnected districts of Vesper City, featuring custom driving physics, police pursuits, drift, drag, extraction runs, and full garage customization.',
  openGraph: {
    title: 'NIGHTLINE: VESPER CITY',
    description:
      'Race, drift, customize, and outrun the Vesper City Pursuit Unit across six interconnected nighttime districts.',
    type: 'website',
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
    <html
      lang="en"
      className={`${oxanium.variable} ${jakarta.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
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
