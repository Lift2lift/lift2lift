/**
 * Colorado carpooling-app rules (C.R.S. 43-1-127). The database enforces all
 * of these (supabase/migrations/…_colorado_carpool_rules.sql); the app uses
 * the same numbers to guide people before they hit an error.
 */
import type { TripType } from './types';

/** No more than 6 passengers per car, not counting the driver. */
export const MAX_PASSENGERS = 6;

/** Seats must be reserved at least this far ahead of departure. */
export const BOOKING_LEAD_HOURS = 2;

/** IRS business standard mileage rate, cents per mile. Add each new year in January (also in the mileage_rates table). */
export const MILEAGE_CENTS: Record<number, number> = { 2025: 70, 2026: 72.5 };

/** Disclaimer the law requires carpool apps to display prominently. */
export const CARPOOL_DISCLAIMER =
  'Be advised that carpooling service companies are not regulated by the state of Colorado. Background checks might not be performed on drivers, drivers are not subject to medical examination and certification, vehicles are not subject to inspection by the state, and state insurance verification is not performed.';

export function mileageCents(year: number) {
  const years = Object.keys(MILEAGE_CENTS).map(Number).sort((a, b) => b - a);
  const y = years.find((x) => x <= year) ?? years[0];
  return MILEAGE_CENTS[y];
}

/**
 * Most a driver can collect for the whole trip, in whole dollars, from the one-way
 * driving miles the server measured for this ride (route-quote): a round trip
 * drives them twice. Same math as the database: floor(miles × rate / 100).
 * Works in tenths of a mile and tenths of a cent so there's no float rounding.
 */
export function tripGasCap(oneWayMiles: number, departAt: string | Date, tripType: TripType = 'round_trip') {
  if (!(oneWayMiles > 0)) return 0;
  const tenthsOfMiles = Math.round(oneWayMiles * 10) * (tripType === 'round_trip' ? 2 : 1);
  const tenthsOfCents = Math.round(mileageCents(new Date(departAt).getFullYear()) * 10);
  return Math.floor((tenthsOfMiles * tenthsOfCents) / 10000);
}

/** Miles the cap is based on: both ways for a round trip. */
export function tripMiles(oneWayMiles: number, tripType: TripType = 'round_trip') {
  return Math.round(oneWayMiles * (tripType === 'round_trip' ? 2 : 1) * 10) / 10;
}

/** Highest per-rider ask so that a full car stays under the cap. */
export function maxGasPerRider(oneWayMiles: number, departAt: string | Date, seats: number, tripType: TripType = 'round_trip') {
  return Math.floor(tripGasCap(oneWayMiles, departAt, tripType) / Math.max(1, seats));
}

export function bookingClosed(departAt: string, now = Date.now()) {
  return new Date(departAt).getTime() - now < BOOKING_LEAD_HOURS * 3600 * 1000;
}

/** Earliest departure someone can post right now. */
export function earliestDeparture(now = Date.now()) {
  return new Date(now + BOOKING_LEAD_HOURS * 3600 * 1000);
}
