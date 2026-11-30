'use client';

import { CommunitiesScreen } from '@lift2lift/app';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

function Screen() {
  const q = useSearchParams();
  const code = q.get('code') ?? undefined;
  return <CommunitiesScreen key={code} code={code} />;
}

export default function Page() {
  return (
    <Suspense>
      <Screen />
    </Suspense>
  );
}
