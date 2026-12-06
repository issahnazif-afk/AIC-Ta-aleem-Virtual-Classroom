// Prayer times for the Sheikh's prayer visit, worked out on the device (no service is asked).
//   settings(): { lat, lng, place, method, madhab, off, asked }   kept in localStorage 'ql-prayer'
//   timesFor(date, s): [{ id, name, at: Date, until: Date }]       the five prayers of that day
// The place comes from the device's location when the family allows it; otherwise St. John's, NL. The method is
// ISNA (North America); Asr by the majority (Shafi'i, Maliki, Hanbali) unless the family picks Hanafi.
import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from 'adhan';

const KEY = 'ql-prayer';
export const FALLBACK = { lat: 47.5615, lng: -52.7126, place: "St. John's, NL" };
export const NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: "'Isha" };
const METHODS = {
  isna: () => CalculationMethod.NorthAmerica(),
  mwl: () => CalculationMethod.MuslimWorldLeague(),
  egypt: () => CalculationMethod.Egyptian(),
  makkah: () => CalculationMethod.UmmAlQura(),
  karachi: () => CalculationMethod.Karachi(),
};

export function settings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  return { ...FALLBACK, method: 'isna', madhab: 'shafi', off: false, asked: false, own: false, ...s };
}
export function save(patch) {
  const s = { ...settings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  return s;
}

// The device's location, rounded (about 1 km: enough for prayer times, and nothing more precise is kept).
export function locate() {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(
      (p) => ok(save({ lat: +p.coords.latitude.toFixed(2), lng: +p.coords.longitude.toFixed(2), place: 'your location', own: true, asked: true })),
      () => { save({ asked: true }); ok(null); },
      { maximumAge: 6 * 3600e3, timeout: 15000 });
  });
}

export function timesFor(date, s = settings()) {
  const params = (METHODS[s.method] ?? METHODS.isna)();
  params.madhab = s.madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  const t = new PrayerTimes(new Coordinates(s.lat, s.lng), date, params);
  const ids = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const ends = { fajr: t.sunrise, dhuhr: t.asr, asr: t.maghrib, maghrib: t.isha };
  return ids.map((id) => ({
    id, name: NAMES[id], at: t[id],
    // the Sheikh comes during the first part of the prayer's time only (never once it is nearly over)
    until: new Date(Math.min((ends[id] ?? new Date(t.isha.getTime() + 90 * 60e3)).getTime(), t[id].getTime() + 45 * 60e3)),
  }));
}

// The prayer whose visit time it is now, if any.
export function prayerNow(now = new Date(), s = settings()) {
  return timesFor(now, s).find((p) => now >= p.at && now < p.until) ?? null;
}
