/**
 * src/ui/nav.js
 * 
 * Layer 1 UI Component: App Shell & Navigation
 * Manages 5 unified destinations on desktop and mobile:
 * Home · Explore · + Create · Inbox (Chats + Applications tabs, badge count) · Profile
 * Manages view transitions (Landing -> Auth -> Dashboard).
 */

import { escapeHtml, safeUrl } from '../utils/dom.js';
import { getPendingDeepLink, parseRoute } from '../utils/router.js';
import { openSheet } from './sheet.js';
import { calculateInboxBadge } from './inbox.js';
import { setUi, getState, viewProfile } from '../store/store.js';

export function syncViewAndTabDOM(state) {
  const viewName = (state && state.ui && state.ui.currentView) || 'landing';
  const landingView = document.getElementById('landing-view');
  const authView = document.getElementById('auth-view');
  const dashboardView = document.getElementById('dashboard-view');

  if (landingView) landingView.classList.toggle('hidden', viewName !== 'landing');
  if (authView) authView.classList.toggle('hidden', viewName !== 'auth');
  if (dashboardView) dashboardView.classList.toggle('hidden', viewName !== 'dashboard');

  const target = (state && state.ui && state.ui.currentTab) || 'home';
  const allDestinations = ['home', 'explore', 'inbox', 'profile'];
  allDestinations.forEach(d => {
    const sub = document.getElementById('subview-' + d);
    if (sub) sub.classList.toggle('hidden', d !== target);

    const nav = document.getElementById('nav-' + d);
    if (nav) {
      nav.classList.toggle('active', d === target);
      if (d === target) nav.setAttribute('aria-current', 'page');
      else nav.removeAttribute('aria-current');
    }

    const mobNav = document.getElementById('mob-nav-' + d);
    if (mobNav) {
      mobNav.classList.toggle('active', d === target);
      if (d === target) mobNav.setAttribute('aria-current', 'page');
      else mobNav.removeAttribute('aria-current');
    }
  });

  const activeCategory = (state && state.ui && state.ui.categoryFilter) || 'All';
  document.querySelectorAll('.category-pill').forEach(btn => {
    const btnText = btn.innerText ? btn.innerText.trim() : '';
    btn.classList.toggle('active', btnText === activeCategory || (activeCategory === 'All' && btnText === 'All Posts'));
  });
}

export function updateTopNavAndSidebar(state) {
  if (!state.user) return;
  const name = state.user.name || "User";
  const handle = state.user.user || "@username";
  const initial = name[0] ? name[0].toUpperCase() : 'U';

  const sideName = document.getElementById('side-user-name');
  const sideHandle = document.getElementById('side-user-handle');
  if (sideName) sideName.innerText = name;
  if (sideHandle) sideHandle.innerText = handle;

  const sideAvatar = document.getElementById('side-user-avatar');
  const topAvatar = document.getElementById('top-nav-avatar');
  const validPic = safeUrl(state.user.pic);

  if (sideAvatar) {
    if (validPic) sideAvatar.innerHTML = `<img src="${validPic}" loading="lazy" decoding="async" alt="${escapeHtml(name)}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    else sideAvatar.innerText = initial;
  }
  if (topAvatar) {
    if (validPic) topAvatar.innerHTML = `<img src="${validPic}" loading="lazy" decoding="async" alt="${escapeHtml(name)}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    else topAvatar.innerText = initial;
  }

  // Update inbox notification badges
  const badgeCount = calculateInboxBadge(state);
  const sideBadge = document.getElementById('inbox-sidebar-badge');
  const mobBadge = document.getElementById('inbox-mobile-badge');
  if (sideBadge) {
    sideBadge.innerText = badgeCount;
    sideBadge.style.display = badgeCount > 0 ? 'inline-block' : 'none';
  }
  if (mobBadge) {
    mobBadge.innerText = badgeCount;
    mobBadge.style.display = badgeCount > 0 ? 'inline-block' : 'none';
  }

  // Email verification banner (only for real non-anonymous email accounts)
  const banner = document.getElementById('email-verify-banner');
  if (banner) {
    const fbAuth = window.firebase?.auth?.();
    const isDemoOrAnon = Boolean(state.user.isDemo || state.user.isAnonymous || state.user.uid === 'guest_demo_user');
    if (!isDemoOrAnon && fbAuth && fbAuth.currentUser && fbAuth.currentUser.email && !fbAuth.currentUser.isAnonymous && !fbAuth.currentUser.emailVerified) {
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }
}

export function navigateTo(viewName) {
  setUi({ currentView: viewName });
  syncViewAndTabDOM(getState());

  if (viewName === 'landing') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (viewName === 'dashboard') {
    window.SyncUpApp?.initFeedSubscription?.();
    window.SyncUpApp?.initChatSubscription?.();
    window.SyncUpApp?.initNotificationsSubscription?.();

    const deepLink = getPendingDeepLink();
    if (deepLink) {
      parseRoute(deepLink, ({ route, param }) => {
        if (route === 'home' || route === 'explore' || route === 'inbox') {
          switchTab(route);
        } else if (route === 'profile') {
          if (param) viewProfile(param);
          else switchTab('profile');
        }
      });
    }
  }
}

export function switchTab(destination) {
  if (destination === 'create') {
    openSheet('sheet-create-post');
    return;
  }

  let target = destination;
  if (destination === 'feed') target = 'home';
  if (destination === 'chat') {
    target = 'inbox';
    setUi({ inboxTab: 'chats' });
  }
  if (destination === 'uploads') {
    target = 'inbox';
    setUi({ inboxTab: 'applications' });
  }

  if (target === 'profile') {
    setUi({ currentTab: target, viewingProfileUid: null });
  } else {
    setUi({ currentTab: target });
  }

  syncViewAndTabDOM(getState());

  if (typeof window !== 'undefined' && window.location && window.location.hash !== `#/${target}`) {
    window.location.hash = `#/${target}`;
  }

  if (target === 'inbox') {
    window.SyncUpApp?.initChatSubscription?.();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function toggleMobileSidebar(open) {
  const sidebar = document.getElementById('app-sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  if (!sidebar) return;
  if (open) {
    sidebar.classList.add('mobile-open');
    if (overlay) overlay.style.display = 'block';
  } else {
    sidebar.classList.remove('mobile-open');
    if (overlay) overlay.style.display = 'none';
  }
}
