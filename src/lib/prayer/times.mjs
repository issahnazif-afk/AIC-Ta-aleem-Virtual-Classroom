// Prayer times for the Sheikh's prayer visit, worked out on the device (no service is asked).
//   settings(): { lat, lng, place, method, madhab, off, asked }   kept in localStorage 'ql-prayer'
//   timesFor(date, s): [{ id, name, at: Date, until: Date, iqamah: Date, open: Date }]   the five prayers of that day
//   lockNow(now, s): the prayer whose time Ta'aleem is closed for (from the adhan until 10 minutes after the iqamah)
// The iqamah: the family's own masjid times when they set them (iqamah: { fajr: '06:15', ... }), else the usual
// gap after the adhan (IQAMAH_GAP).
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

// minutes from the adhan to the iqamah when the family has not set their masjid's time
export const IQAMAH_GAP = { fajr: 20, dhuhr: 15, asr: 15, maghrib: 5, isha: 15 };
export const AFTER_IQAMAH = 10;   // minutes after the iqamah before Ta'aleem opens again

export function settings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  return { ...FALLBACK, method: 'isna', madhab: 'shafi', off: false, asked: false, own: false, iqamah: {}, ...s };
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
  // the family's iqamah time on this day ("HH:MM"), if it falls after the adhan (else the usual gap)
  const iqamahOf = (id) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.iqamah?.[id] || '');
    if (m) { const d = new Date(t[id]); d.setHours(+m[1], +m[2], 0, 0); if (d > t[id] && d - t[id] < 3 * 3600e3) return d; }
    return new Date(t[id].getTime() + IQAMAH_GAP[id] * 60e3);
  };
  return ids.map((id) => ({
    id, name: NAMES[id], at: t[id], iqamah: iqamahOf(id), open: new Date(iqamahOf(id).getTime() + AFTER_IQAMAH * 60e3),
    // the Sheikh comes during the first part of the prayer's time only (never once it is nearly over)
    until: new Date(Math.min((ends[id] ?? new Date(t.isha.getTime() + 90 * 60e3)).getTime(), t[id].getTime() + 45 * 60e3)),
  }));
}

// The prayer whose visit time it is now, if any.
export function prayerNow(now = new Date(), s = settings()) {
  return timesFor(now, s).find((p) => now >= p.at && now < p.until) ?? null;
}

// The prayer Ta'aleem is closed for now, if any: from its adhan until 10 minutes after its iqamah.
export function lockNow(now = new Date(), s = settings()) {
  return timesFor(now, s).find((p) => now >= p.at && now < p.open) ?? null;
}
