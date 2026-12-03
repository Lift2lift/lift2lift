import Link from 'next/link';
import type { ReactNode } from 'react';
// Deep imports: these files are plain constants. The package index pulls in
// React Native screens, which can't load in a server component.
import { SUPPORT_EMAIL } from '@lift2lift/app/lib/config';
import { COMPANY_NAME } from '@lift2lift/app/lib/legal';
import s from './site.module.css';

/** Header, footer and page frame for the public website (home page and /support). */
export function SitePage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={className ? `${s.page} ${className}` : s.page}>
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}

function SiteHeader() {
  return (
    <header className={`${s.wrap} ${s.header}`}>
      <Link href="/" className={s.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={34} height={34} />
        <span>Lift2Lift</span>
      </Link>
      <nav className={s.nav} aria-label="Main">
        <Link href="/support" className={s.navLink}>
          Help
        </Link>
        <Link href="/sign-in" className={s.navLink}>
          Log in
        </Link>
        <Link href="/sign-up" className={s.navPill}>
          Sign up
        </Link>
      </nav>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className={s.footer}>
      <div className={`${s.wrap} ${s.footerInner}`}>
        <span>
          © {new Date().getFullYear()} {COMPANY_NAME}
        </span>
        <nav className={s.footerLinks} aria-label="Footer">
          <Link href="/support">Support</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </nav>
      </div>
    </footer>
  );
}
