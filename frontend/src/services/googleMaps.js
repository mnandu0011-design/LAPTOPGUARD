// Loads the Google Maps JavaScript API once. The key comes from VITE_GOOGLE_MAPS_API_KEY (build time).
// The key is a *browser* key: restrict it by HTTP referrer in Google Cloud. Never commit it.
const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
let promise = null;

export const hasMapsKey = () => !!KEY && !/^(your|replace|changeme)/i.test(KEY);

export function loadGoogleMaps() {
  if (!hasMapsKey()) return Promise.reject(Object.assign(new Error('Google Maps API key is not configured (VITE_GOOGLE_MAPS_API_KEY).'), { code: 'NO_KEY' }));
  if (typeof window !== 'undefined' && window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (promise) return promise;
  promise = new Promise((resolve, reject) => {
    const fail = (message, code) => { promise = null; reject(Object.assign(new Error(message), { code })); };
    // Google calls this global when the key is invalid, restricted for this site, or billing is off.
    window.gm_authFailure = () => fail('Google rejected the Maps API key (invalid key, referrer restriction, API not enabled, or billing disabled).', 'AUTH');
    const cb = `__lgMapsReady${Date.now()}`;
    window[cb] = () => { delete window[cb]; resolve(window.google.maps); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&callback=${cb}&loading=async&v=weekly`;
    s.async = true;
    s.onerror = () => fail('The Google Maps script could not be loaded. Check the internet connection.', 'NETWORK');
    document.head.appendChild(s);
    setTimeout(() => { if (!window.google?.maps?.Map) fail('Google Maps did not finish loading in time.', 'TIMEOUT'); }, 20000);
  });
  return promise;
}
