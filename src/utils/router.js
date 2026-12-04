/**
 * src/utils/router.js
 * 
 * Hash-based Single Page Application Router
 * Routes supported:
 * - #/home          -> Home feed
 * - #/explore       -> Explore projects & skills
 * - #/inbox         -> Unified Inbox (chats & applications)
 * - #/profile       -> Active user profile & settings
 * - #/profile/:uid  -> Public author developer profile
 * - #/post/:id      -> Deep link to a specific project card
 */

let isRouting = false;
let pendingDeepLink = null;

const VALID_ROUTES = new Set(['home', 'explore', 'inbox', 'profile', 'post']);

export function initRouter(onRouteChanged) {
  if (typeof window === 'undefined' || !window.location) return;

  const handleHashChange = () => {
    const hash = (window.location && window.location.hash) || '#/home';
    if (!hash.startsWith('#/')) return;
    parseRoute(hash, onRouteChanged);
  };

  window.addEventListener('hashchange', handleHashChange);
  
  // Initial route on load (capture only valid SPA hash routes, ignoring landing anchors like #features)
  const initialHash = window.location.hash;
  if (initialHash && initialHash.startsWith('#/') && initialHash !== '#/home') {
    const primary = initialHash.replace(/^#\/?/, '').split('/')[0];
    if (VALID_ROUTES.has(primary)) {
      pendingDeepLink = initialHash;
    }
  }
}

export function parseRoute(hash, callback) {
  if (!hash || hash === '#' || hash === '#/') {
    hash = '#/home';
  }

  const cleanHash = hash.replace(/^#\/?/, '');
  const parts = cleanHash.split('/').filter(Boolean);
  const primary = parts[0] || 'home';
  const param = parts[1] || null;

  if (callback) {
    callback({
      route: primary,
      param: param,
      rawHash: hash
    });
  }
}

export function navigateTo(hash) {
  if (typeof window === 'undefined' || !window.location) return;
  if (!hash.startsWith('#')) hash = '#' + hash;
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  }
}

export function getPendingDeepLink() {
  const link = pendingDeepLink;
  pendingDeepLink = null;
  return link;
}
