import { NextResponse } from 'next/server';

/**
 * Tells iPhones that links to /join and /sign-up on this site belong to the Lift2Lift app, so scanning an
 * invite QR code opens the app when it's installed (and this website when it isn't).
 *
 * Apple fetches this file from https://<domain>/.well-known/apple-app-site-association when the app is
 * installed. It needs the Apple Developer Team ID, set as APPLE_TEAM_ID where the site is hosted. Until
 * that's set this answers 404, and links simply keep opening the website.
 *
 * The bundle id matches ios.bundleIdentifier in apps/mobile/app.json, and the domains match
 * ios.associatedDomains there.
 */
const BUNDLE_ID = 'app.lift2lift.ios';

export const dynamic = 'force-dynamic';

export function GET() {
  const team = (process.env.APPLE_TEAM_ID ?? '').trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) return new NextResponse('Not found', { status: 404 });
  return NextResponse.json(
    {
      applinks: {
        details: [
          {
            appIDs: [`${team}.${BUNDLE_ID}`],
            components: [
              { '/': '/join', comment: 'Community invite links and QR codes' },
              { '/': '/sign-up', comment: 'The "get Lift2Lift" QR code' },
            ],
          },
        ],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
