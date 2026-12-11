/**
 * "Use my location" for delivery orders: the phone's GPS position, turned into a street address
 * with OpenStreetMap's free address lookup (Nominatim), so the customer only adds the flat number.
 * The position itself also goes with the order, so the shop can open it in Google Maps.
 */
export interface FoundAddress {
  lat: number;
  lng: number;
  line: string;     // street, area, city (no flat/house number: GPS cannot know that)
  pincode: string;
}

export class LocationError extends Error {
  constructor(message: string, readonly code: 'denied' | 'unavailable' | 'unsupported') {
    super(message);
    this.name = 'LocationError';
  }
}

const position = () => new Promise<GeolocationPosition>((resolve, reject) => {
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    reject(new LocationError('This browser cannot share your location. Please type your address.', 'unsupported'));
    return;
  }
  navigator.geolocation.getCurrentPosition(resolve, (err) => {
    reject(err.code === err.PERMISSION_DENIED
      ? new LocationError('Location is blocked for this site. Type your address, or allow location in your browser settings and try again.', 'denied')
      : new LocationError('Could not find your location. Turn on location (GPS) and try again, or type your address.', 'unavailable'));
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
});

type NominatimAddress = Partial<Record<
  'house_number' | 'building' | 'road' | 'neighbourhood' | 'residential' | 'suburb' | 'quarter' | 'city_district' |
  'village' | 'town' | 'city' | 'county' | 'state_district' | 'postcode', string>>;

const toLine = (a: NominatimAddress) => {
  const parts = [
    [a.house_number, a.building].filter(Boolean).join(' '),
    a.road,
    a.neighbourhood || a.residential || a.quarter,
    a.suburb || a.city_district,
    a.city || a.town || a.village || a.county || a.state_district,
  ].filter((p): p is string => !!p && !!p.trim());
  return [...new Set(parts)].join(', ').slice(0, 200);
};

/** Asks for the phone's location (the browser shows its own permission prompt) and looks up the address. */
export const findMyAddress = async (): Promise<FoundAddress> => {
  const pos = await position();
  const lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
  const lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
  let line = '';
  let pincode = '';
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json() as { address?: NominatimAddress };
      line = toLine(data.address || {});
      const pin = String(data.address?.postcode || '').replace(/\D/g, '');
      if (/^[1-9]\d{5}$/.test(pin)) pincode = pin;
    }
  } catch { /* the address lookup is a bonus: the location itself still goes with the order */ }
  return { lat, lng, line, pincode };
};
