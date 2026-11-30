import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { dayLabel, isoDay, longDay } from '../lib/dates';
import { RESORT_BY_ID } from '../lib/resorts';
import { useTheme } from '../lib/theme';
import { mySeatOn, seatsOpen, tripLegs } from '../lib/trips';
import type { BoardRide, Leg } from '../lib/types';
import { Button, Chip, ChipRow } from './ui';

const PAGE = 20;

/**
 * A community's Rides tab: every upcoming members-only ride in time order under day headings, with the
 * ride board's filters. Long lists load 20 at a time.
 */
export function CommunityRides({
  rides,
  communityName,
  me,
  renderRide,
  onPost,
}: {
  /** Upcoming rides for this community, soonest first. */
  rides: BoardRide[];
  communityName: string;
  me: string | undefined;
  renderRide: (ride: BoardRide) => ReactNode;
  onPost: () => void;
}) {
  const t = useTheme();
  const [legFilter, setLegFilter] = useState<Leg | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [resort, setResort] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [legFilter, openOnly, resort]);

  // Mountains with rides, busiest first. The mountain filter only shows when there's a choice.
  const mountains = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of rides) count.set(r.resortId, (count.get(r.resortId) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n, name: RESORT_BY_ID[id]?.name ?? id }));
  }, [rides]);
  const picked = resort && mountains.some((m) => m.id === resort) ? resort : null;

  const isMine = (r: BoardRide) => r.driverId === me || !!mySeatOn(r, me);
  const shown = rides.filter(
    (r) =>
      (!picked || r.resortId === picked) &&
      (!legFilter || tripLegs(r.tripType).includes(legFilter)) &&
      (!openOnly || isMine(r) || (legFilter ? seatsOpen(r, legFilter) > 0 : r.seatsTaken < r.seatsTotal)),
  );
  const page = shown.slice(0, limit);
  const dayCounts: Record<string, number> = {};
  for (const r of shown) {
    const d = isoDay(new Date(r.departAt));
    dayCounts[d] = (dayCounts[d] ?? 0) + 1;
  }
  const seatsLeft = shown.reduce((n, r) => n + Math.max(0, r.seatsTotal - r.seatsTaken), 0);

  if (!rides.length) {
    return (
      <View style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: t.line, borderRadius: 16, paddingVertical: 28, paddingHorizontal: 24, alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' }}>No member rides yet</Text>
        <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>Driving up? Post a ride and only {communityName} members will see it.</Text>
        <View style={{ marginTop: 6 }}>
          <Button small title="+ Post a ride" onPress={onPost} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ color: t.muted, fontSize: 13 }}>
          {shown.length} ride{shown.length === 1 ? '' : 's'} · {seatsLeft} open seat{seatsLeft === 1 ? '' : 's'} · members only
        </Text>
        <Button small variant="ghost" title="+ Post a ride" onPress={onPost} />
      </View>

      <View style={{ gap: 8 }}>
        {mountains.length > 1 ? (
          <ChipRow>
            <Chip label="All mountains" selected={!picked} onPress={() => setResort(null)} />
            {mountains.map((m) => (
              <Chip key={m.id} label={m.name} count={m.n} selected={picked === m.id} onPress={() => setResort(picked === m.id ? null : m.id)} />
            ))}
          </ChipRow>
        ) : null}
        <ChipRow>
          <Chip label="↑ Rides up" selected={legFilter === 'to'} onPress={() => setLegFilter((l) => (l === 'to' ? null : 'to'))} />
          <Chip label="↓ Rides down" selected={legFilter === 'from'} onPress={() => setLegFilter((l) => (l === 'from' ? null : 'from'))} />
          <Chip label="Open seats only" selected={openOnly} onPress={() => setOpenOnly((o) => !o)} />
        </ChipRow>
      </View>

      {shown.length === 0 ? (
        <View style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: t.line, borderRadius: 16, paddingVertical: 28, paddingHorizontal: 24, alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' }}>No rides match</Text>
          <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>Try fewer filters, or post the ride yourself.</Text>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {page.map((r, i) => {
            const d = isoDay(new Date(r.departAt));
            const heading = i === 0 || isoDay(new Date(page[i - 1].departAt)) !== d;
            const label = dayLabel(d);
            return (
              <View key={r.id} style={{ gap: 10 }}>
                {heading ? (
                  <Text accessibilityRole="header" style={{ color: t.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, marginTop: i === 0 ? 0 : 6 }}>
                    {`${label === 'Today' || label === 'Tomorrow' ? `${label} · ` : ''}${longDay(d)}`.toUpperCase()} · {dayCounts[d] ?? 0} RIDE{(dayCounts[d] ?? 0) === 1 ? '' : 'S'}
                  </Text>
                ) : null}
                {renderRide(r)}
              </View>
            );
          })}
          {shown.length > page.length ? (
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Text style={{ color: t.muted, fontSize: 13 }}>
                Showing {page.length} of {shown.length} rides
              </Text>
              <Button variant="ghost" title={`Show ${Math.min(PAGE, shown.length - page.length)} more`} onPress={() => setLimit((n) => n + PAGE)} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
