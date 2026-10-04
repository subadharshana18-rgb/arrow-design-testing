/** Game server on this machine during development, and the site itself once it is on the domain. */
export function apiBase() {
  if (typeof window === 'undefined' || !window.location?.hostname) return 'http://localhost:3011';
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return `http://${host}:3011`;
  return window.location.origin;
}
