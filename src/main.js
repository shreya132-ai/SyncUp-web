/**
 * src/main.js
 * 
 * Main Application Bootstrap & Entry Point
 * Implements the 4-layer one-way data flow:
 * UI Components -> Store -> Data Service -> Firestore / Storage / Auth
 * Subscribes master render loop to Store state, attaches auth listener,
 * and exposes public handlers for HTML event attributes.
 */

import * as store from './store/store.js';
import * as postsService from './services/postsService.js';
import * as chatService from './services/chatService.js';
import * as authService from './services/authService.js';
import * as notificationsService from './services/notificationsService.js';
import { isFirebaseReady } from './services/firebase.js';
import { compressImage } from './utils/imageCompress.js';
import { escapeHtml, formatRelativeTime } from './utils/dom.js';
import { initRouter, parseRoute } from './utils/router.js';

import { showToast } from './ui/toast.js';
import { openSheet, closeSheet } from './ui/sheet.js';
import { renderFeed, renderRightRail } from './ui/feed.js';
import { renderExplore } from './ui/explore.js';
import { renderInbox, switchInboxTab, filterContacts, calculateInboxBadge, calculatePendingAppsCount } from './ui/inbox.js';
import { renderProfile, switchProfileTab, exitPublicProfile, messageAuthor } from './ui/profile.js';
import { updateTopNavAndSidebar, navigateTo, switchTab, toggleMobileSidebar, syncViewAndTabDOM } from './ui/nav.js';
import {
  renderModals,
  updateLivePostPreview,
  handleWordLimitCount,
  goToCreateStep,
  handlePostScreenshotUpload,
  removePostScreenshot,
  submitNewProjectPost,
  submitTeamApplication,
  confirmSubmitReport,
  openEditProfileModal,
  saveProfileChanges,
  confirmAddSkill,
  openEditPost,
  submitEditPost
} from './ui/modals.js';
import { openOnboarding, toggleSkill, submitOnboarding, renderOnboardingGrid } from './ui/onboarding.js';
import {
  openAuthTab,
  switchAuthTab,
  togglePasswordVisibility,
  continueAsDemoGuest,
  handleGoogleSignIn,
  finalizePendingGoogleRedirect,
  isGoogleAuthPending,
  handleAuthSubmit,
  logout
} from './ui/auth.js';

let unsubscribeFeed = null;
let unsubscribeChat = null;
let unsubscribeNotifications = null;
let currentChatDocId = null;
let feedLoadFallbackTimer = null;

/**
 * Renders notifications bell badge and dropdown items.
 */
function renderNotificationsUI(state) {
  const list = state.notifications || [];
  const unreadCount = list.filter(n => !n.read).length;

  const badgeEl = document.getElementById('header-notif-badge');
  if (badgeEl) {
    badgeEl.innerText = unreadCount > 99 ? '99+' : String(unreadCount);
    badgeEl.classList.toggle('hidden', unreadCount === 0);
  }

  const dropdownEl = document.getElementById('notifications-dropdown');
  if (dropdownEl) {
    dropdownEl.classList.toggle('hidden', !(state.ui && state.ui.notificationsOpen));
  }

  const listEl = document.getElementById('notif-dropdown-list');
  if (listEl) {
    if (!list.length) {
      listEl.innerHTML = `<div style="padding:16px; text-align:center; color:var(--color-text-muted); font-size:var(--font-size-12);">No notifications yet</div>`;
    } else {
      listEl.innerHTML = list.map(n => `
        <button type="button" class="notif-dropdown-item ${n.read ? '' : 'unread'}" data-action="mark-notif-read" data-notif-id="${escapeHtml(n.id)}" data-post-id="${escapeHtml(n.postId || '')}" data-type="${escapeHtml(n.type || '')}">
          <div class="notif-item-text">${escapeHtml(n.text || '')}</div>
          <div class="notif-item-time">${formatRelativeTime(n.createdAt || n.timestamp)}</div>
        </button>
      `).join('');
    }
  }
}

/**
 * Master Render Loop: runs whenever Store state updates.
 */
function renderAll(state) {
  syncViewAndTabDOM(state);
  updateTopNavAndSidebar(state);
  renderNotificationsUI(state);

  // Synchronize inbox notification badges across desktop sidebar & mobile bottom nav
  const badgeCount = calculateInboxBadge(state);
  const pendingAppsCount = calculatePendingAppsCount(state);
  const sideBadge = document.getElementById('inbox-sidebar-badge');
  const mobBadge = document.getElementById('inbox-mobile-badge');
  const tabAppsBadge = document.getElementById('inbox-tab-apps-badge');
  if (sideBadge) {
    sideBadge.innerText = badgeCount;
    sideBadge.style.display = badgeCount > 0 ? 'inline-block' : 'none';
  }
  if (mobBadge) {
    mobBadge.innerText = badgeCount;
    mobBadge.style.display = badgeCount > 0 ? 'inline-block' : 'none';
  }
  if (tabAppsBadge) {
    tabAppsBadge.innerText = pendingAppsCount;
    tabAppsBadge.style.display = pendingAppsCount > 0 ? 'inline-block' : 'none';
  }

  const currentView = state.ui ? state.ui.currentView : 'landing';
  const currentTab = state.ui ? state.ui.currentTab : 'home';

  if (currentView === 'dashboard') {
    if (currentTab === 'home') {
      renderFeed(state);
      renderRightRail(state);
    } else if (currentTab === 'explore') {
      renderExplore(state);
    } else if (currentTab === 'inbox') {
      initChatSubscription();
      renderInbox(state);
    } else if (currentTab === 'profile') {
      renderProfile(state);
    }
  }

  renderModals(state);
}

/**
 * Firestore Real-time Notifications Listener
 */
function initNotificationsSubscription() {
  const state = store.getState();
  if (!state.user || state.user.isAnonymous || state.user.isDemo || unsubscribeNotifications) return;

  unsubscribeNotifications = notificationsService.listenToNotifications(
    state.user.uid,
    (list) => {
      if (Array.isArray(list) && list.length > 0) {
        store.setNotifications(list);
      }
    },
    (err) => {
      console.warn("[Notifications] Listener notice:", err.message);
    }
  );
}

/**
 * Firestore Real-time Feed Listener
 */
function initFeedSubscription() {
  if (unsubscribeFeed) return;
  if (feedLoadFallbackTimer) clearTimeout(feedLoadFallbackTimer);
  const initialState = store.getState();
  const hasInitialPosts = Array.isArray(initialState.posts) && initialState.posts.length > 0;
  if (!hasInitialPosts) {
    store.setUi({ loading: { feed: true } });

    feedLoadFallbackTimer = setTimeout(() => {
      feedLoadFallbackTimer = null;
      const curState = store.getState();
      if (curState.ui && curState.ui.loading && curState.ui.loading.feed) {
        store.setUi({ loading: { feed: false } });
      }
    }, 3500);
  }

  unsubscribeFeed = postsService.listenToFeed(
    (posts) => {
      if (feedLoadFallbackTimer) {
        clearTimeout(feedLoadFallbackTimer);
        feedLoadFallbackTimer = null;
      }
      store.setPosts(posts);
    },
    (err) => {
      if (feedLoadFallbackTimer) {
        clearTimeout(feedLoadFallbackTimer);
        feedLoadFallbackTimer = null;
      }
      console.warn("[Feed] Real-time stream notice:", err.message);
      store.setUi({
        error: { feed: err.message || "Failed to load live project posts." },
        loading: { feed: false }
      });
      showToast({ message: "Unable to load live feed. Tap Retry to reconnect.", icon: "⚠️", type: "error" });
    }
  );
}

/**
 * Firestore Real-time Chat Listener
 */
function initChatSubscription() {
  const state = store.getState();
  const currentUid = state.user ? state.user.uid : 'guest';
  const targetUid = (state.chats && state.chats.activeContact) ? state.chats.activeContact.uid : 'user_rohit';

  const docId = (state.chats && state.chats.activeMode === 'global')
    ? "GLOBAL_COMMUNITY_CHAT"
    : "CHAT_" + [currentUid, targetUid].sort().join('_');

  if (unsubscribeChat && currentChatDocId === docId) {
    return;
  }

  if (unsubscribeChat) {
    try { unsubscribeChat(); } catch (e) {}
    unsubscribeChat = null;
  }

  currentChatDocId = docId;
  unsubscribeChat = chatService.listenToChatThread(
    docId,
    (messages) => {
      store.setChatMessages(docId, messages);
    },
    (err) => {
      console.warn("Chat stream note:", err.message);
    }
  );
}

function retryFeed() {
  store.setUi({ error: { feed: null }, loading: { feed: true } });
  if (unsubscribeFeed) {
    try { unsubscribeFeed(); } catch (e) {}
    unsubscribeFeed = null;
  }
  initFeedSubscription();
}

function toggleDropdown(postId) {
  const state = store.getState();
  const nextId = state.ui.dropdownPostId === postId ? null : postId;
  store.setUi({ dropdownPostId: nextId });
}

function toggleComments(postId) {
  const state = store.getState();
  const exp = { ...(state.ui.expandedComments || {}) };
  exp[postId] = !exp[postId];
  store.setUi({ expandedComments: exp });
}

function submitComment(postId) {
  const inp = document.getElementById('comment-inp-' + postId);
  if (!inp) return;
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  store.commentPost(postId, text);
}

function blockUserPrompt(userUid, userName) {
  const state = store.getState();
  if (!state.user) {
    showToast({ message: "Please login first.", icon: "🔒", type: "info" });
    return;
  }
  if (!confirm(`Are you sure you want to block ${userName}? All their posts will be hidden from your account.`)) return;

  const updated = { ...state.user };
  if (!updated.blockedUsers) updated.blockedUsers = [];
  if (!updated.blockedUsers.includes(userUid)) {
    updated.blockedUsers.push(userUid);
    store.setUser(updated);
    if (!updated.isAnonymous && !updated.isDemo) {
      authService.saveUserProfile(updated.uid, { blockedUsers: updated.blockedUsers }).catch(() => {});
    }
  }
  if (state.chats && state.chats.activeContact && state.chats.activeContact.uid === userUid) {
    const nextContact = (state.chats.contacts || []).find(c => !updated.blockedUsers.includes(c.uid));
    if (nextContact) store.selectContact(nextContact.id);
    else store.clearActiveChatContact();
  }
  showToast({ message: `${userName} has been blocked.`, icon: "🚫", type: "info" });
}

function blockCurrentChatContact() {
  const state = store.getState();
  if (!state.chats || state.chats.activeMode !== 'dm' || !state.chats.activeContact) return;
  const contact = state.chats.activeContact;
  blockUserPrompt(contact.uid, contact.name || 'this user');
}

function removeSkill(index) {
  const state = store.getState();
  if (!state.user || !state.user.skills) return;
  const updated = { ...state.user };
  updated.skills = [...updated.skills];
  updated.skills.splice(index, 1);
  store.setUser(updated);
  authService.saveUserProfile(updated.uid, updated).catch(() => {});
}

function filterCategory(category) {
  store.setUi({ categoryFilter: category });
  document.querySelectorAll('.category-pill').forEach(btn => {
    const btnText = btn.innerText.trim();
    btn.classList.toggle('active', btnText === category || (category === 'All' && btnText === 'All Posts'));
  });
}

function filterBySkill(skill) {
  store.setUi({ skillFilter: skill });
}

function filterByRole(role) {
  store.setUi({ roleFilter: role });
}

function sortBy(order) {
  store.setUi({ sortOrder: order });
}

function resetFilters() {
  store.setUi({
    categoryFilter: 'All',
    skillFilter: 'All',
    roleFilter: 'All',
    searchTerm: '',
    sortOrder: 'newest'
  });
  document.querySelectorAll('.category-pill').forEach(btn => {
    btn.classList.toggle('active', btn.innerText.trim() === 'All Posts');
  });
  const searchInput = document.getElementById('global-search-input');
  if (searchInput) searchInput.value = '';
  const exploreSearch = document.getElementById('explore-view-search');
  if (exploreSearch) exploreSearch.value = '';
  const clearBtn = document.getElementById('search-clear-btn');
  if (clearBtn) clearBtn.classList.add('hidden');
}

function syncSearchInputs(val) {
  const searchInput = document.getElementById('global-search-input');
  if (searchInput && searchInput.value !== val) searchInput.value = val;
  const exploreSearch = document.getElementById('explore-view-search');
  if (exploreSearch && document.activeElement !== exploreSearch && exploreSearch.value !== val) {
    exploreSearch.value = val;
  }
  const clearBtn = document.getElementById('search-clear-btn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !val);
}

let searchDebounceTimer = null;
function handleSearch(term, immediate = false) {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  const raw = term || "";
  const val = raw.trim();
  const clearBtn = document.getElementById('search-clear-btn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !val);

  if (immediate || !val) {
    syncSearchInputs(val);
    store.setUi({ searchTerm: val });
  } else {
    searchDebounceTimer = setTimeout(() => {
      syncSearchInputs(val);
      store.setUi({ searchTerm: val });
    }, 250);
  }
}

function clearSearch() {
  handleSearch('', true);
}

function sendEmailVerificationLink() {
  const fbAuth = window.firebase?.auth?.();
  if (fbAuth && fbAuth.currentUser) {
    fbAuth.currentUser.sendEmailVerification()
      .then(() => showToast({ message: "Verification link sent to " + fbAuth.currentUser.email, icon: "✉️", type: "success" }))
      .catch(err => showToast({ message: "Verification link: " + err.message, icon: "⚠️", type: "error" }));
  }
}

function handleForgotPassword() {
  const emailInp = document.getElementById('inp-email');
  const email = emailInp ? emailInp.value.trim() : '';
  if (!email || !email.includes('@')) {
    showToast({ message: "Please enter your valid email address first, then click 'Forgot password?'.", icon: "⚠️", type: "error" });
    return;
  }
  const fbAuth = window.firebase?.auth?.();
  if (!fbAuth) {
    showToast({ message: "Password reset is unavailable offline.", icon: "⚠️", type: "error" });
    return;
  }
  fbAuth.sendPasswordResetEmail(email)
    .then(() => showToast({ message: "Password reset email sent! Check your inbox.", icon: "📧", type: "success" }))
    .catch(err => {
      const code = String(err?.code || '').trim().replace(/\.+$/, '');
      if (code === 'auth/permission-denied-on-the-service') {
        showToast({ message: "Password reset is blocked by Firebase API restrictions. You can use Preview Demo in the meantime.", icon: "🔒", type: "error", duration: 6000 });
        return;
      }
      showToast({ message: "Password reset: " + err.message, icon: "⚠️", type: "error" });
    });
}

async function handleProfilePhotoUpload(e) {
  if (!e.target.files || !e.target.files.length) return;
  const file = e.target.files[0];
  try {
    // Compress avatar enforcing under 70 KB target
    const compressed = await compressImage(file, { maxWidth: 400, maxHeight: 400, quality: 0.8, maxBytes: 70 * 1024 });
    const state = store.getState();
    if (state.user) {
      const updated = { ...state.user, pic: compressed };
      store.setUser(updated);
      await authService.saveUserProfile(updated.uid, updated);
      showToast({ message: "Profile photo updated!", icon: "📷", type: "success" });
    }
  } catch (err) {
    console.error("Photo upload error:", err);
    showToast({ message: "Could not process image: " + err.message, icon: "⚠️", type: "error" });
  }
}

// Client-side rate limiting / debouncing guards
const pendingLikes = new Set();
let lastCommentTime = 0;

function handleDelegatedAction(action, el, e) {
  switch (action) {
    case 'toggle-dropdown': {
      const postId = el.dataset.postId;
      if (postId) toggleDropdown(postId);
      break;
    }
    case 'edit-post': {
      const postId = el.dataset.postId;
      store.setUi({ dropdownPostId: null });
      if (postId) openEditPost(postId);
      break;
    }
    case 'delete-post': {
      const postId = el.dataset.postId;
      store.setUi({ dropdownPostId: null });
      if (postId) store.openDeleteConfirm(postId);
      break;
    }
    case 'confirm-delete-post': {
      store.confirmDeletePost();
      break;
    }
    case 'report-post': {
      const postId = el.dataset.postId;
      store.setUi({ dropdownPostId: null });
      if (postId) openSheet('sheet-report-post', { reportPostId: postId });
      break;
    }
    case 'block-user': {
      const userUid = el.dataset.userUid;
      const userName = el.dataset.userName || 'Author';
      store.setUi({ dropdownPostId: null });
      if (userUid) blockUserPrompt(userUid, userName);
      break;
    }
    case 'view-profile': {
      const uid = el.dataset.uid;
      if (uid) store.viewProfile(uid);
      break;
    }
    case 'exit-public-profile': {
      exitPublicProfile();
      break;
    }
    case 'switch-profile-tab': {
      const tab = el.dataset.tab || 'projects';
      switchProfileTab(tab);
      break;
    }
    case 'bookmark-post': {
      const postId = el.dataset.postId;
      if (postId) store.bookmarkPost(postId);
      break;
    }
    case 'mark-notif-read': {
      const notifId = el.dataset.notifId;
      const type = el.dataset.type || '';
      if (notifId) store.markNotificationRead(notifId);
      store.toggleNotificationsDropdown(false);
      if (type === 'message') {
        switchTab('chat');
      } else if (type.startsWith('application')) {
        switchTab('uploads');
      } else if (type === 'comment') {
        switchTab('home');
      }
      break;
    }
    case 'like-post': {
      const postId = el.dataset.postId;
      if (!postId) break;
      if (pendingLikes.has(postId)) break;
      pendingLikes.add(postId);
      store.likePost(postId).finally(() => {
        setTimeout(() => pendingLikes.delete(postId), 350);
      });
      break;
    }
    case 'toggle-comments': {
      const postId = el.dataset.postId;
      if (postId) toggleComments(postId);
      break;
    }
    case 'chat-cta': {
      const { userUid, userName, userHandle, projectTitle } = el.dataset;
      store.triggerDirectChatCTA(userUid, userName, userHandle, projectTitle);
      break;
    }
    case 'chat-cta-close': {
      closeSheet();
      const { userUid, userName, userHandle, projectTitle } = el.dataset;
      store.triggerDirectChatCTA(userUid, userName, userHandle, projectTitle);
      break;
    }
    case 'review-applications': {
      const postId = el.dataset.postId;
      if (postId) openSheet('sheet-review-applications', { reviewPostId: postId });
      break;
    }
    case 'apply-team': {
      const postId = el.dataset.postId;
      const postTitle = el.dataset.postTitle || '';
      if (postId) openSheet('sheet-apply-team', { postId, postTitle });
      break;
    }
    case 'submit-comment': {
      const postId = el.dataset.postId;
      if (!postId) break;
      const now = Date.now();
      if (now - lastCommentTime < 1000) {
        showToast({ message: "Please wait a moment before posting another comment.", icon: "⏳", type: "info" });
        break;
      }
      lastCommentTime = now;
      submitComment(postId);
      break;
    }
    case 'update-app-status': {
      const { postId, appIndex, status } = el.dataset;
      if (postId && appIndex !== undefined && status) {
        store.updateApplicationStatus(postId, parseInt(appIndex, 10), status);
      }
      break;
    }
    case 'select-contact': {
      const contactId = el.dataset.contactId;
      if (contactId) {
        store.selectContact(contactId);
        const chatBox = document.getElementById('chat-layout-box');
        if (chatBox) chatBox.classList.add('mobile-conversation-active');
      }
      break;
    }
    case 'chat-mobile-back': {
      store.closeMobileChatPane();
      break;
    }
    case 'toggle-theme': {
      toggleTheme();
      break;
    }
    case 'remove-skill': {
      const skillIndex = parseInt(el.dataset.skillIndex, 10);
      if (!isNaN(skillIndex)) removeSkill(skillIndex);
      break;
    }
    case 'open-sheet': {
      const sheetId = el.dataset.sheetId;
      if (sheetId) openSheet(sheetId);
      break;
    }
    case 'close-sheet': {
      closeSheet();
      break;
    }
    case 'filter-skill': {
      const skill = el.dataset.skill;
      if (skill) filterBySkill(skill);
      break;
    }
    case 'filter-category': {
      const category = el.dataset.category;
      if (category) {
        filterCategory(category);
        switchTab('home');
      }
      break;
    }
    case 'search-tag': {
      const tag = el.dataset.tag;
      if (tag) handleSearch(tag, true);
      break;
    }
    case 'clear-search': {
      clearSearch();
      break;
    }
    case 'reset-filters': {
      resetFilters();
      break;
    }
    case 'retry-feed': {
      retryFeed();
      break;
    }
    case 'load-more-posts': {
      store.loadMorePosts();
      break;
    }
    case 'toggle-onboarding-skill': {
      const skill = el.dataset.skill;
      if (skill) toggleSkill(skill);
      break;
    }
    default:
      break;
  }
}

// Master Global Delegated Click Listener
document.addEventListener('click', (e) => {
  if (e.target.classList && e.target.classList.contains('sheet-overlay')) {
    closeSheet();
  }
  if (!e.target.closest('.dropdown-menu') && !e.target.closest('.btn-icon')) {
    if (store.getState().ui.dropdownPostId !== null) {
      store.setUi({ dropdownPostId: null });
    }
  }
  if (!e.target.closest('#notifications-dropdown') && !e.target.closest('#header-notif-btn')) {
    if (store.getState().ui.notificationsOpen) {
      store.toggleNotificationsDropdown(false);
    }
  }

  // Handle centralized [data-action] interactions
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;
    if (action) {
      handleDelegatedAction(action, actionEl, e);
    }
  }
});

// Delegated keydown listener (Escape key + Enter key for comment inputs)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const curUi = store.getState().ui || {};
    if (curUi.activeSheet) closeSheet();
    if (curUi.dropdownPostId !== null || curUi.notificationsOpen) {
      store.setUi({ dropdownPostId: null, notificationsOpen: false });
    }
    toggleMobileSidebar(false);
  } else if (e.key === 'Enter' && e.target && e.target.classList.contains('comment-input')) {
    e.preventDefault();
    const postId = e.target.dataset.postId;
    if (postId) {
      const now = Date.now();
      if (now - lastCommentTime < 1000) {
        showToast({ message: "Please wait a moment before posting another comment.", icon: "⏳", type: "info" });
        return;
      }
      lastCommentTime = now;
      submitComment(postId);
    }
  }
});

// Dark Mode Theme Management (tokens + prefers-color-scheme + localStorage)
export function initTheme() {
  let theme = 'light';
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('syncup_theme') : null;
    if (saved === 'dark' || saved === 'light') {
      theme = saved;
    } else if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch (e) {}
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', theme);
  }
  updateThemeIcons(theme);
}

export function toggleTheme() {
  const current = (typeof document !== 'undefined' && document.documentElement)
    ? (document.documentElement.getAttribute('data-theme') || 'light')
    : 'light';
  const newTheme = current === 'dark' ? 'light' : 'dark';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', newTheme);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('syncup_theme', newTheme);
    }
  } catch (e) {}
  updateThemeIcons(newTheme);
  showToast({
    message: `${newTheme === 'dark' ? 'Dark' : 'Light'} theme activated`,
    icon: newTheme === 'dark' ? '🌙' : '☀️',
    type: 'info'
  });
}

function updateThemeIcons(theme) {
  if (typeof document === 'undefined') return;
  const topBtn = document.getElementById('theme-toggle-btn');
  const sidebarBtn = document.getElementById('theme-toggle-btn-sidebar');
  const sunIcon = `<svg class="lucide-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  const moonIcon = `<svg class="lucide-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  const icon = theme === 'dark' ? sunIcon : moonIcon;
  if (topBtn) topBtn.innerHTML = icon;
  if (sidebarBtn) sidebarBtn.innerHTML = icon;
}

// App Startup
function init() {
  // Initialize light/dark theme preference
  initTheme();

  // Subscribe master render loop to store
  store.subscribe(renderAll);

  // Initial render with current state
  renderAll(store.getState());

  // Setup drag-and-drop on post screenshot upload dropzone
  const dropzone = document.getElementById('post-upload-dropzone');
  if (dropzone && typeof dropzone.addEventListener === 'function') {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handlePostScreenshotUpload({ target: { files: e.dataTransfer.files } });
      }
    });
  }

  // Register Service Worker for offline static shell support over HTTP/HTTPS
  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:')
  ) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] Registration notice:', err?.message || err);
    });
  }

  // Hash-based route coordination when authenticated in dashboard
  initRouter(({ route, param }) => {
    const state = store.getState();
    if (!state.user || state.ui.currentView !== 'dashboard') return;
    if (route === 'home' || route === 'explore' || route === 'inbox') {
      if (state.ui.currentTab !== route) switchTab(route);
    } else if (route === 'profile') {
      if (param) {
        if (state.ui.currentTab !== 'profile' || state.ui.viewingProfileUid !== param) {
          store.viewProfile(param);
        }
      } else if (state.ui.currentTab !== 'profile' || state.ui.viewingProfileUid !== null) {
        store.setUi({ currentTab: 'profile', viewingProfileUid: null });
      }
    }
  });

  const redirectReady = finalizePendingGoogleRedirect();

  // Listen to Auth State
  authService.onAuthStateChanged(async (firebaseUser) => {
    await redirectReady;
    if (isGoogleAuthPending()) return;

    const state = store.getState();
    const buildFallbackFirebaseUser = (fbUser) => ({
      uid: fbUser.uid,
      name: fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'Developer'),
      user: '@' + (fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'developer')).replace(/\s+/g, '_').toLowerCase(),
      email: fbUser.email || '',
      college: "Amity University Patna",
      edu: "BCA 2nd Sem | Amity University Patna",
      bio: "Passionate developer, always eager to learn and build cool projects.",
      skills: ["Java", "Python", "React", "HTML/CSS", "UI/UX", "Git"],
      pic: fbUser.photoURL || "",
      blockedUsers: [],
      hiddenPosts: [],
      savedPosts: []
    });

    if (firebaseUser) {
      if (firebaseUser.isAnonymous) {
        if (!state.user || state.user.uid !== firebaseUser.uid) {
          const demoUser = {
            uid: firebaseUser.uid,
            isDemo: true,
            isAnonymous: true,
            name: (state.user && state.user.name) || "Demo Developer (Shreya)",
            user: (state.user && state.user.user) || "@demo_dev",
            email: "",
            pic: "",
            college: "Amity University Patna",
            edu: "BCA 2nd Sem | Amity University Patna",
            bio: "Passionate developer exploring SyncUp Demo Mode.",
            skills: ["Java", "Python", "React", "HTML/CSS", "UI/UX", "Git"],
            blockedUsers: [],
            hiddenPosts: [],
            savedPosts: []
          };
          store.setUser(demoUser);
        }
        navigateTo('dashboard');
        return;
      }

      authService.getUserProfile(firebaseUser.uid).then(profile => {
        const latestState = store.getState();
        const existingSameUser = (latestState.user && latestState.user.uid === firebaseUser.uid) ? latestState.user : null;
        const finalUser = profile || existingSameUser || buildFallbackFirebaseUser(firebaseUser);
        store.setUser(finalUser);
        navigateTo('dashboard');
        initNotificationsSubscription();
      }).catch(() => {
        const latestState = store.getState();
        const existingSameUser = (latestState.user && latestState.user.uid === firebaseUser.uid) ? latestState.user : null;
        store.setUser(existingSameUser || buildFallbackFirebaseUser(firebaseUser));
        navigateTo('dashboard');
        initNotificationsSubscription();
      });
    } else {
      if (unsubscribeNotifications) {
        try { unsubscribeNotifications(); } catch (e) {}
        unsubscribeNotifications = null;
      }
      if (state.user && (state.user.isDemo || state.user.isAnonymous)) {
        navigateTo('dashboard');
        return;
      }
      if (state.user && isFirebaseReady()) {
        store.setUser(null);
      }
      navigateTo('landing');
    }
  });
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Global Public API for HTML Event Attributes
window.SyncUpApp = {
  navigateTo,
  switchTab,
  toggleMobileSidebar,
  initTheme,
  toggleTheme,
  retryFeed,
  toggleDropdown,
  toggleComments,
  submitComment,
  blockUserPrompt,
  removeSkill,
  filterCategory,
  filterBySkill,
  filterByRole,
  sortBy,
  resetFilters,
  handleSearch,
  clearSearch,
  toggleNotificationsDropdown: () => store.toggleNotificationsDropdown(),
  markAllNotificationsRead: () => store.markAllNotificationsRead(),
  loadMorePosts: store.loadMorePosts,
  sendEmailVerificationLink,
  handleForgotPassword,
  handleProfilePhotoUpload,
  initFeedSubscription,
  initChatSubscription,
  initNotificationsSubscription
};

window.SyncUpStore = store;
window.SyncUpSheet = { open: openSheet, close: closeSheet };
window.SyncUpToast = {
  show: showToast,
  success: (msg, opts) => showToast({ message: msg, type: 'success', ...opts }),
  error: (msg, opts) => showToast({ message: msg, type: 'error', ...opts }),
  info: (msg, opts) => showToast({ message: msg, type: 'info', ...opts })
};
window.SyncUpUtils = {
  escapeHtml,
  compressImage,
  showToast: (msg, icon) => showToast({ message: msg, icon })
};

window.SyncUpUIAuth = {
  openAuthTab,
  switchAuthTab,
  togglePasswordVisibility,
  continueAsDemoGuest,
  handleGoogleSignIn,
  finalizePendingGoogleRedirect,
  handleAuthSubmit,
  logout
};

window.SyncUpUIFeed = {
  renderFeed,
  renderRightRail
};

window.SyncUpUIInbox = {
  renderInbox,
  switchInboxTab,
  calculateInboxBadge: () => calculateInboxBadge(store.getState())
};

window.SyncUpUIModals = {
  renderModals,
  updateLivePostPreview,
  handleWordLimitCount,
  goToCreateStep,
  handlePostScreenshotUpload,
  removePostScreenshot,
  submitNewProjectPost,
  submitTeamApplication,
  confirmSubmitReport,
  openEditProfileModal,
  saveProfileChanges,
  confirmAddSkill,
  openEditPost,
  submitEditPost
};

window.SyncUpProfile = {
  exitPublicProfile,
  messageAuthor,
  switchProfileTab
};

window.SyncUpUIOnboarding = {
  openOnboarding,
  toggleSkill,
  submitOnboarding,
  renderOnboardingGrid
};

// Global direct bindings for inline HTML attributes
window.continueAsDemoGuest = continueAsDemoGuest;
window.navigateTo = navigateTo;
window.switchDashboardTab = switchTab;
window.loadMorePosts = store.loadMorePosts;
window.openAuthTab = openAuthTab;
window.switchAuthTab = switchAuthTab;
window.handleGoogleSignIn = handleGoogleSignIn;
window.handleAuthSubmit = handleAuthSubmit;
window.togglePasswordVisibility = togglePasswordVisibility;
window.handleForgotPassword = handleForgotPassword;
window.sendEmailVerificationLink = sendEmailVerificationLink;
window.toggleMobileSidebar = toggleMobileSidebar;
window.logout = logout;
window.filterByCategory = filterCategory;
window.filterBySkill = filterBySkill;
window.filterByRole = filterByRole;
window.sortBy = sortBy;
window.resetFilters = resetFilters;
window.handleSearchFilter = handleSearch;
window.openCreatePostModal = () => openSheet('sheet-create-post');
window.openEditProfileModal = openEditProfileModal;
window.saveProfileChanges = saveProfileChanges;
window.confirmAddSkill = confirmAddSkill;
window.removeSkill = removeSkill;
window.handleProfilePhotoUpload = handleProfilePhotoUpload;
window.switchChatMode = (m) => store.setChatMode(m);
window.filterChatContacts = filterContacts;
window.sendChatMessage = () => {
  const inp = document.getElementById('chat-message-input');
  if (inp) {
    store.sendMessage(inp.value);
    inp.value = '';
  }
};
window.submitNewProjectPost = submitNewProjectPost;
window.submitNewPost = submitNewProjectPost;
window.openEditPost = openEditPost;
window.submitEditPost = submitEditPost;
window.blockCurrentChatContact = blockCurrentChatContact;
window.submitTeamApplication = submitTeamApplication;
window.confirmSubmitReport = confirmSubmitReport;
window.handleWordLimitCount = handleWordLimitCount;
window.handlePostScreenshotUpload = handlePostScreenshotUpload;
window.removePostScreenshot = removePostScreenshot;
window.updateLivePostPreview = updateLivePostPreview;
window.goToCreateStep = goToCreateStep;
window.switchInboxTab = switchInboxTab;
window.toggleTheme = toggleTheme;
window.scrollToLandingSection = (id) => {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth' });
};
