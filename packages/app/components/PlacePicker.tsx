import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTheme } from '../lib/theme';
import type { PickupSpot, PlaceSuggestion } from '../lib/types';
import { useApi } from '../providers';
import { Chip, ChipRow, Field, Label } from './ui';

/**
 * The town end of a ride (pickup, or drop-off for a ride down): a one-tap spot,
 * an address from search, or (editing) the spot the ride already has.
 * A searched address is only a server-side place id (good for 60 minutes) and
 * its name: the app never handles coordinates.
 */
export type TownPlace =
  | { kind: 'spot'; id: string; label: string }
  | { kind: 'address'; placeId: string; label: string }
  | { kind: 'existing'; label: string };

/** Same key for the same place, so quotes can be matched to what's picked. */
export function placeKey(p: TownPlace | null) {
  if (!p) return '';
  if (p.kind === 'spot') return `spot:${p.id}`;
  if (p.kind === 'address') return `place:${p.placeId}`;
  return `existing:${p.label}`;
}

/** A random UUID v4 for Mapbox search sessions. Hermes has no crypto.randomUUID everywhere, so build one. */
export function randomUuid() {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const DEBOUNCE_MS = 300;

export function PlacePicker({
  label,
  value,
  onChange,
  spots,
  spotsError,
  disabled,
}: {
  label: string;
  value: TownPlace | null;
  onChange: (p: TownPlace) => void;
  /** null while loading. */
  spots: PickupSpot[] | null;
  spotsError?: string | null;
  disabled?: boolean;
}) {
  const t = useTheme();
  const api = useApi();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One session token per search session: from opening the search until a place is picked.
  const session = useRef(randomUuid());

  useEffect(() => {
    if (!searching) return;
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    let stale = false;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .placeSuggest(q, session.current)
        .then((list) => {
          if (stale) return;
          setSuggestions(list);
          setError(list.length ? null : 'No matches in Colorado. Try a street address or a place name.');
        })
        .catch((e: Error) => {
          if (!stale) setError(e.message);
        })
        .finally(() => {
          if (!stale) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [api, query, searching]);

  function closeSearch() {
    setSearching(false);
    setQuery('');
    setSuggestions([]);
    setError(null);
    setLoading(false);
  }

  async function pick(s: PlaceSuggestion) {
    setPicking(s.id);
    setError(null);
    try {
      const place = await api.placeRetrieve(s.id, session.current);
      session.current = randomUuid(); // retrieve ends the session
      const name = (place.label || [s.name, s.address].filter(Boolean).join(', ')).trim().slice(0, 80);
      onChange({ kind: 'address', placeId: place.placeId, label: name });
      closeSearch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPicking(null);
    }
  }

  const custom = value && value.kind !== 'spot' ? value : null;

  return (
    <View style={{ gap: 8 }}>
      <Label>{label}</Label>
      {spots == null && !spotsError ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={t.muted} />
          <Text style={{ color: t.muted, fontSize: 13 }}>Loading pickup spots…</Text>
        </View>
      ) : null}
      {spotsError ? <Text style={{ color: t.danger, fontSize: 13 }}>{spotsError}</Text> : null}
      <ChipRow wrap>
        {custom ? <Chip label={`📍 ${custom.label}`} selected onPress={() => {}} /> : null}
        {(spots ?? []).map((s) => (
          <Chip key={s.id} label={s.label} selected={value?.kind === 'spot' && value.id === s.id} onPress={() => !disabled && onChange({ kind: 'spot', id: s.id, label: s.label })} />
        ))}
        <Chip label={searching ? 'Close search' : 'Search an address…'} selected={false} onPress={() => (searching ? closeSearch() : !disabled && setSearching(true))} />
      </ChipRow>
      {searching ? (
        <View style={{ gap: 6 }}>
          <Field
            label="Search an address"
            value={query}
            onChangeText={setQuery}
            placeholder="Street address or place in Colorado"
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            maxLength={120}
          />
          {loading ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator color={t.muted} />
              <Text style={{ color: t.muted, fontSize: 13 }}>Searching…</Text>
            </View>
          ) : null}
          {error ? <Text style={{ color: t.danger, fontSize: 13 }}>{error}</Text> : null}
          {suggestions.length ? (
            <View style={{ borderWidth: 1, borderColor: t.line, borderRadius: 12, overflow: 'hidden', backgroundColor: t.surface }}>
              {suggestions.map((s, i) => (
                <Pressable
                  key={s.id}
                  onPress={() => pick(s)}
                  disabled={!!picking}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.name}${s.address ? `, ${s.address}` : ''}`}
                  style={({ pressed }) => ({
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderTopWidth: i === 0 ? 0 : 1,
                    borderTopColor: t.line,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    opacity: pressed || (picking && picking !== s.id) ? 0.6 : 1,
                  })}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.ink, fontSize: 15, fontWeight: '700' }}>{s.name}</Text>
                    {s.address ? <Text style={{ color: t.muted, fontSize: 13 }}>{s.address}</Text> : null}
                  </View>
                  {picking === s.id ? <ActivityIndicator color={t.muted} /> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
