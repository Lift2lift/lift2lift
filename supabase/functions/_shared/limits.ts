import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';

/**
 * Deletes location data and call logs older than a day, for everyone (purge_stale_locations()).
 * Cheap: three indexed deletes. A failure is logged and ignored so it never blocks a request.
 */
export async function purgeStaleLocations(admin: SupabaseClient) {
  const { error } = await admin.rpc('purge_stale_locations');
  if (error) console.error('purge_stale_locations', error.message);
}

/**
 * Per-person hourly limit for a metered edge function. Records this call first (so a burst of parallel
 * calls all count), then returns false when the person is over the limit. Throws if the table can't be
 * reached, so a broken limit never means unlimited Mapbox calls.
 */
export async function allowCall(admin: SupabaseClient, userId: string, fn: 'place-search' | 'route-quote', perHour: number) {
  const { error: insertError } = await admin.from('edge_calls').insert({ user_id: userId, fn });
  if (insertError) throw new Error(`edge_calls insert: ${insertError.message}`);
  const { count, error } = await admin
    .from('edge_calls')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('fn', fn)
    .gt('at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (error) throw new Error(`edge_calls count: ${error.message}`);
  return (count ?? 0) <= perHour;
}
