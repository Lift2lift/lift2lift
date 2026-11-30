'use client';

import { JoinScreen } from '@lift2lift/app';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

/** Where an invite link or its QR code lands: /join?code=ABCDEFGHJ. Open signed in or out. */
function Screen() {
  const q = useSearchParams();
  const code = q.get('code') ?? undefined;
  return <JoinScreen key={code} code={code} />;
}

export default function Page() {
  return (
    <Suspense>
      <Screen />
    </Suspense>
  );
}
