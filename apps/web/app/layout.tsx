import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Lift2Lift',
  description: 'Find a ride to the mountains, or fill the empty seats in your car. Built for Colorado college skiers.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#13213A' },
    { media: '(prefers-color-scheme: dark)', color: '#070D18' },
  ],
};

/**
 * Runs before the page paints. The server sends the public landing page for
 * "/" because it can't see the sign-in (Supabase keeps it in localStorage), so
 * mark browsers that have one (or that just came back from Google sign-in) and
 * the landing page stays hidden until the app loads and shows the ride board.
 * providers.tsx removes the mark on mount.
 */
const SESSION_MARK = `try{var d=document.documentElement;if(/[#&?](access_token|refresh_token|code|error_description)=/.test(location.search+location.hash)){d.dataset.session='1'}else{for(var k in localStorage){if(/^sb-.+-auth-token$/.test(k)){d.dataset.session='1';break}}}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SESSION_MARK }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
