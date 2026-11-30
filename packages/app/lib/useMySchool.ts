import { useEffect, useState } from 'react';
import { useApi, useAuth } from '../providers';
import { GENERIC_SCHOOL_LABEL } from './config';
import type { School } from './types';

/** One lookup per signed-in person: the school only changes with the email. */
let cache: { userId: string; school: Promise<School | null> } | null = null;

/**
 * The signed-in person's school (from their email, on the server), and the
 * label to show for it: the school's short name, or "College student" for an
 * .edu we don't have a row for yet.
 */
export function useMySchool() {
  const api = useApi();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const [school, setSchool] = useState<School | null>(null);

  useEffect(() => {
    if (!userId) {
      setSchool(null);
      return;
    }
    if (!cache || cache.userId !== userId) {
      const pending = api.mySchool().catch(() => null);
      cache = { userId, school: pending };
      // Only a found school is kept: no school (or a failed lookup) is asked again next time.
      pending.then((s) => {
        if (!s && cache?.school === pending) cache = null;
      });
    }
    let stale = false;
    cache.school.then((s) => {
      if (!stale) setSchool(s);
    });
    return () => {
      stale = true;
    };
  }, [api, userId]);

  return { school, label: school?.shortName || GENERIC_SCHOOL_LABEL };
}
