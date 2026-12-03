import type { Metadata } from 'next';
import Link from 'next/link';
import { SUPPORT_EMAIL } from '@lift2lift/app/lib/config';
import { COMPANY_NAME } from '@lift2lift/app/lib/legal';
import { SitePage } from '../site/Chrome';
import s from '../site/site.module.css';

export const metadata: Metadata = {
  title: 'Support · Lift2Lift',
  description: `Get help with Lift2Lift. Email ${SUPPORT_EMAIL}.`,
};

/** Public support page (the App Store Support URL). Plain HTML: no account or JavaScript needed. */
export default function Page() {
  return (
    <SitePage>
      <main className={`${s.wrap} ${s.doc}`}>
        <h1>Support</h1>
        <p>Questions about a ride, your account or the app? A person at {COMPANY_NAME} reads every message.</p>

        <div className={s.contact}>
          <p>
            Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. We reply within 24 hours.
          </p>
          <a href={`mailto:${SUPPORT_EMAIL}?subject=Lift2Lift%20help`} className={s.primary}>
            Email support
          </a>
        </div>

        <h2>Who can use Lift2Lift?</h2>
        <p>College students. You sign up with your school email address (it ends in .edu).</p>

        <h2>How do I post a ride?</h2>
        <p>
          Sign in and tap Post. Before your first ride you verify once with a photo of your driver&apos;s license and a selfie. Drivers also add their
          insurance card.
        </p>

        <h2>Someone made me feel unsafe</h2>
        <p>
          In an emergency, call 911. Otherwise tap Report in the app, or email us. We review every report within 24 hours, and you can block anyone from
          their profile.
        </p>

        <h2>How do I delete my account?</h2>
        <p>
          In the app, open Account settings and tap Delete account at the bottom. This deletes your account and the data that goes with it. You can also
          email us to ask.
        </p>

        <h2>Privacy and terms</h2>
        <p>
          Read our <Link href="/privacy">privacy and cookies policy</Link> and <Link href="/terms">terms of use</Link>.
        </p>
      </main>
    </SitePage>
  );
}
