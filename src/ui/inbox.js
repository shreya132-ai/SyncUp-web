/**
 * src/ui/inbox.js
 * 
 * Layer 1 UI Component: Unified Inbox (Chats + Applications Tabs)
 * - Dynamic Badge Count: computes unread messages + pending applications
 * - Tab 1: Chats (1-on-1 DMs & Global Community Room, typing indicators, read receipts, timestamps)
 * - Single-Pane Mobile Flow: Contact list first, tap opens conversation full-screen with a Back button
 * - Tab 2: Applications (Received Team Applications + Sent Applications)
 * - Status chips (Pending amber, Accepted green, Declined gray)
 * - Accepting applicant automatically opens a chat with them; Undo toast on decline
 * - Semantic buttons for contact cards & action delegation
 */

import { escapeHtml, safeUrl } from '../utils/dom.js';
import { getIcon } from '../utils/icons.js';

function getOwnedPosts(state) {
  const currentUid = state.user ? state.user.uid : '';
  const userHandle = state.user ? state.user.user : '';
  const isDemoSession = Boolean(state.user && (state.user.isDemo || state.user.isAnonymous));

  const map = new Map();
  (state.posts || []).forEach(p => {
    if ((currentUid && p.userUid === currentUid) || (userHandle && p.userHandle && p.userHandle === userHandle)) {
      map.set(p.id, p);
    }
  });
  if (isDemoSession && Array.isArray(state.myUploads)) {
    state.myUploads.forEach(p => {
      if (!map.has(p.id)) map.set(p.id, p);
    });
  }
  return Array.from(map.values());
}

export function calculatePendingAppsCount(state) {
  if (!state) return 0;
  let count = 0;
  getOwnedPosts(state).forEach(p => {
    (p.applications || []).forEach(a => {
      if (a.status === 'pending') count++;
    });
  });
  return count;
}

export function calculateInboxBadge(state) {
  if (!state) return 0;
  let count = calculatePendingAppsCount(state);

  // Count unread chat messages
  if (state.chats) {
    if (Array.isArray(state.chats.contacts)) {
      state.chats.contacts.forEach(c => {
        const unreadVal = c.unreadCount || c.unread || 0;
        if (typeof unreadVal === 'number' && unreadVal > 0) {
          count += unreadVal;
        }
      });
    }
    if (state.chats.threads) {
      const currentUid = state.user ? state.user.uid : '';
      Object.keys(state.chats.threads).forEach(key => {
        const msgs = state.chats.threads[key];
        if (Array.isArray(msgs)) {
          msgs.forEach(m => {
            const isMine = m.uid ? (m.uid === currentUid) : Boolean(m.isMe);
            if (!isMine && m.read === false) {
              count++;
            }
          });
        }
      });
    }
  }

  return count;
}

export function renderInbox(state) {
  const badgeCount = calculateInboxBadge(state);
  const pendingAppsCount = calculatePendingAppsCount(state);

  // Update Sidebar and Mobile Badges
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

  // Check active inbox tab
  const activeInboxTab = (state.ui && state.ui.inboxTab) || 'chats';

  const btnChats = document.getElementById('btn-inbox-tab-chats');
  const btnApps = document.getElementById('btn-inbox-tab-apps');
  const paneChats = document.getElementById('inbox-pane-chats');
  const paneApps = document.getElementById('inbox-pane-apps');

  if (btnChats) btnChats.classList.toggle('active', activeInboxTab === 'chats');
  if (btnApps) btnApps.classList.toggle('active', activeInboxTab === 'applications');

  if (paneChats) paneChats.classList.toggle('hidden', activeInboxTab !== 'chats');
  if (paneApps) paneApps.classList.toggle('hidden', activeInboxTab !== 'applications');

  if (activeInboxTab === 'chats') {
    renderChat(state);
  } else {
    renderApplicationsTab(state);
  }
}

export function getStatusChip(status) {
  const s = (status || 'pending').toLowerCase();
  if (s === 'accepted') return `<span class="status-badge status-chip-accepted">ACCEPTED ✓</span>`;
  if (s === 'declined') return `<span class="status-badge status-chip-declined">DECLINED</span>`;
  return `<span class="status-badge status-chip-pending">PENDING</span>`;
}

export function renderApplicationsTab(state) {
  const container = document.getElementById('inbox-applications-stream');
  if (!container) return;

  const currentUid = state.user ? state.user.uid : '';
  const userHandle = state.user ? state.user.user : '';

  // 1. Applications Received on User's Posts
  const myPosts = getOwnedPosts(state);

  let receivedApps = [];
  myPosts.forEach(post => {
    (post.applications || []).forEach((app, index) => {
      receivedApps.push({
        app,
        post,
        appIndex: index
      });
    });
  });

  // 2. Applications Sent by User
  let sentApps = [];
  (state.posts || []).forEach(post => {
    (post.applications || []).forEach(app => {
      if ((app.applicantUid && app.applicantUid === currentUid) || (userHandle && app.applicantHandle === userHandle)) {
        sentApps.push({
          app,
          post
        });
      }
    });
  });

  // Add sample sent app if demo mode and empty
  const isDemoSession = Boolean(state.user && (state.user.isDemo || state.user.isAnonymous || state.user.uid === 'guest_demo_user'));
  if (!sentApps.length && isDemoSession) {
    sentApps.push({
      app: {
        role: "FastAPI Engineer",
        pitch: "I built backend services using FastAPI and PostgreSQL and can implement real-time question generation.",
        status: "pending"
      },
      post: {
        title: "AI Mock Interview & Resume Analyzer",
        userName: "Priya Sharma"
      }
    });
  }

  container.innerHTML = `
    <div style="margin-bottom:28px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
        <h3 class="inbox-section-heading" style="font-size:var(--font-size-20); color:var(--color-text); display:flex; align-items:center; gap:8px;">
          ${getIcon('inbox', { size: 20 })}
          <span>Team Applications Received (${receivedApps.length})</span>
        </h3>
      </div>

      ${!receivedApps.length ? `
        <div class="empty-state" style="padding:32px 20px;">
          <div style="margin-bottom:8px; color:var(--color-text-muted);">${getIcon('inbox', { size: 36 })}</div>
          <p style="color:var(--color-text-muted); font-size:var(--font-size-14);">
            No incoming applications on your project posts yet. Create a recruiting post to invite collaborators!
          </p>
        </div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:14px;">
          ${receivedApps.map(({ app, post, appIndex }) => {
            const applicantAvatarUrl = safeUrl(app.applicantPic);
            return `
              <div class="applicant-card">
                <div class="applicant-card-header" style="display:flex; justify-content:space-between; align-items:flex-start;">
                  <div style="display:flex; align-items:center; gap:12px; min-width:0;">
                    <div class="author-avatar" style="width:40px; height:40px; flex-shrink:0;">
                      ${applicantAvatarUrl ? `<img src="${applicantAvatarUrl}" loading="lazy" decoding="async" alt="Applicant" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">` : (app.applicantName ? escapeHtml(app.applicantName[0]) : 'U')}
                    </div>
                    <div>
                      <div style="font-weight:700; font-size:var(--font-size-14);">
                        ${escapeHtml(app.applicantName)} 
                        <span style="font-size:var(--font-size-12); color:var(--color-text-muted); font-weight:normal;">${escapeHtml(app.applicantHandle)}</span>
                      </div>
                      <div style="font-size:var(--font-size-12); color:var(--color-text-brand); font-weight:600;">
                        Applied for: ${escapeHtml(app.role)}
                      </div>
                      <div style="font-size:var(--font-size-12); color:var(--color-text-secondary);">
                        Project: <strong>${escapeHtml(post.title || 'Your Project')}</strong>
                      </div>
                    </div>
                  </div>
                  ${getStatusChip(app.status)}
                </div>

                <div style="font-size:var(--font-size-14); color:var(--color-text); background:var(--color-surface-subtle); padding:12px; border-radius:8px; border:1px solid var(--border); margin:8px 0;">
                  "${escapeHtml(app.pitch)}"
                </div>

                <div style="display:flex; gap:8px; justify-content:flex-end;">
                  ${app.status === 'pending' ? `
                    <button type="button" class="btn btn-primary" style="padding:6px 14px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:6px;" data-action="update-app-status" data-post-id="${escapeHtml(post.id)}" data-app-index="${appIndex}" data-status="accepted">
                      ${getIcon('check', { size: 14 })}
                      <span>Accept</span>
                    </button>
                    <button type="button" class="btn btn-outline" style="padding:6px 14px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:6px;" data-action="update-app-status" data-post-id="${escapeHtml(post.id)}" data-app-index="${appIndex}" data-status="declined">
                      ${getIcon('x', { size: 14 })}
                      <span>Decline</span>
                    </button>
                  ` : ''}
                  <button type="button" class="btn btn-outline" style="padding:6px 14px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:6px;" data-action="chat-cta" data-user-uid="${escapeHtml(app.applicantUid || 'user_rohit')}" data-user-name="${escapeHtml(app.applicantName)}" data-user-handle="${escapeHtml(app.applicantHandle)}" data-project-title="${escapeHtml(post.title || 'Project')}">
                    ${getIcon('message-square', { size: 14 })}
                    <span>Chat</span>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>

    <div>
      <h3 class="inbox-section-heading" style="font-size:var(--font-size-20); color:var(--color-text); margin-bottom:14px; display:flex; align-items:center; gap:8px;">
        ${getIcon('send', { size: 20 })}
        <span>Applications You've Submitted (${sentApps.length})</span>
      </h3>

      ${!sentApps.length ? `
        <div class="empty-state" style="padding:32px 20px;">
          <div style="margin-bottom:8px; color:var(--color-text-muted);">${getIcon('send', { size: 36 })}</div>
          <p style="color:var(--color-text-muted); font-size:var(--font-size-14);">
            You haven't submitted any applications yet. Browse the Feed or Explore tab to find teams!
          </p>
        </div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:12px;">
          ${sentApps.map(({ app, post }) => `
            <div class="application-item-card">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                  <div style="font-weight:700; font-size:var(--font-size-14); color:var(--color-text);">
                    ${escapeHtml(post.title || 'Project')}
                  </div>
                  <div style="font-size:var(--font-size-12); color:var(--color-text-secondary);">
                    Project Lead: ${escapeHtml(post.userName || 'Lead')} • Role: <strong>${escapeHtml(app.role)}</strong>
                  </div>
                </div>
                ${getStatusChip(app.status)}
              </div>
              ${app.pitch ? `
                <div style="font-size:var(--font-size-14); color:var(--color-text-secondary); background:var(--color-surface-subtle); padding:10px; border-radius:6px; margin-top:8px;">
                  Pitch: "${escapeHtml(app.pitch)}"
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

function renderContactCardItem(c, activeContact) {
  const cAvatar = safeUrl(c.avatar);
  const isActive = activeContact && activeContact.id === c.id;
  const unreadCount = c.unreadCount || c.unread || 0;
  return `
    <button type="button" class="contact-card-item ${isActive ? 'active' : ''}" data-action="select-contact" data-contact-id="${escapeHtml(c.id)}" aria-label="Chat with ${escapeHtml(c.name)}">
      <div class="contact-avatar-box">
        ${cAvatar ? `<img src="${cAvatar}" loading="lazy" decoding="async" alt="Avatar" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">` : (c.name ? escapeHtml(c.name[0]) : 'U')}
        ${c.online ? `<span class="online-dot"></span>` : ''}
      </div>
      <div class="contact-details-box">
        <div class="contact-name-row">
          <span class="contact-display-name">${escapeHtml(c.name)}</span>
          <span class="contact-last-time">${escapeHtml(c.time || '')}</span>
        </div>
        <div class="contact-snippet-row" style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div class="contact-snippet-text">${escapeHtml(c.lastMsg || '')}</div>
          ${unreadCount > 0 ? `<span class="contact-unread-badge" style="background:var(--color-primary-btn); color:#fff; font-size:var(--font-size-12); font-weight:700; padding:1px 6px; border-radius:var(--radius-full);">${unreadCount}</span>` : ''}
        </div>
      </div>
    </button>
  `;
}

export function renderChat(state) {
  const chats = state.chats;
  const currentUid = state.user ? state.user.uid : 'guest';

  // 1. Update Mode Tabs
  const tabDm = document.getElementById('tab-mode-dm');
  const tabGlobal = document.getElementById('tab-mode-global');
  if (tabDm) tabDm.classList.toggle('active', chats.activeMode === 'dm');
  if (tabGlobal) tabGlobal.classList.toggle('active', chats.activeMode === 'global');

  // 2. Single Pane State on Mobile (<1024px)
  const chatBox = document.getElementById('chat-layout-box');
  if (chatBox) {
    if (chats.activeMode === 'global' || (chats.activeContact && chats.mobileConversationOpen === true)) {
      chatBox.classList.add('mobile-conversation-active');
    } else {
      chatBox.classList.remove('mobile-conversation-active');
    }
  }

  // 3. Update Header Info
  const headerName = document.getElementById('chat-active-name');
  const statusLabel = document.getElementById('chat-active-mode-label');
  const av = document.getElementById('chat-active-avatar');
  const contactsPanel = document.getElementById('chat-contacts-panel');
  const headerActions = typeof document.querySelector === 'function' ? document.querySelector('.chat-active-actions') : null;

  if (chats.activeMode === 'global') {
    if (headerName) headerName.innerText = "Global Collaborator Room";
    if (statusLabel) statusLabel.innerText = "Public Real-Time Channel";
    if (contactsPanel) contactsPanel.classList.add('hidden');
    if (headerActions) headerActions.classList.add('hidden');
    if (av) av.innerHTML = getIcon('globe', { size: 20 });
  } else {
    if (contactsPanel) contactsPanel.classList.remove('hidden');
    if (headerActions) headerActions.classList.toggle('hidden', !chats.activeContact);
    if (chats.activeContact) {
      if (headerName) headerName.innerText = chats.activeContact.name;
      if (statusLabel) statusLabel.innerText = "Direct Message (Private)";
      if (av) {
        const contactAvatar = safeUrl(chats.activeContact.avatar);
        if (contactAvatar) av.innerHTML = `<img src="${contactAvatar}" loading="lazy" decoding="async" alt="Avatar" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
        else av.innerText = chats.activeContact.name ? chats.activeContact.name[0] : 'U';
      }
    } else {
      if (headerName) headerName.innerText = "No Contact Selected";
      if (statusLabel) statusLabel.innerText = "Select a collaborator to chat";
      if (av) av.innerText = "—";
    }
  }

  // 4. Render Contacts List (Buttons for keyboard & screen reader accessibility)
  const contactSearchInput = document.getElementById('chat-search-input');
  const searchQuery = contactSearchInput ? contactSearchInput.value.trim().toLowerCase() : '';
  const contactList = document.getElementById('chat-contacts-list');
  if (contactList) {
    const blocked = (state.user && state.user.blockedUsers) ? state.user.blockedUsers : [];
    const visibleContacts = (chats.contacts || []).filter(c => {
      if (blocked.includes(c.uid)) return false;
      if (!searchQuery) return true;
      return c.name.toLowerCase().includes(searchQuery) || (c.handle && c.handle.toLowerCase().includes(searchQuery));
    });
    if (!visibleContacts.length) {
      contactList.innerHTML = `
        <div class="empty-state" style="padding:24px 16px; border:none; text-align:center;">
          <div style="margin-bottom:8px; color:var(--color-text-muted);">${getIcon('users', { size: 32 })}</div>
          <p style="font-size:var(--font-size-12); color:var(--color-text-muted);">No chat contacts found.</p>
        </div>
      `;
    } else {
      contactList.innerHTML = visibleContacts.map(c => renderContactCardItem(c, chats.activeContact)).join('');
    }
  }

  // 5. Render Message Bubbles
  const messagesContainer = document.getElementById('chat-messages-container');
  if (!messagesContainer) return;

  if (chats.activeMode === 'dm' && !chats.activeContact) {
    messagesContainer.innerHTML = `
      <div class="empty-state" style="margin:auto; max-width:360px;">
        <div style="margin-bottom:8px; color:var(--color-text-muted);">${getIcon('message-square', { size: 32 })}</div>
        <p style="font-size:var(--font-size-14); color:var(--color-text-muted);">No active conversation selected. Choose a collaborator from the list or apply to a project.</p>
      </div>
    `;
    return;
  }

  let docId = "GLOBAL_COMMUNITY_CHAT";
  if (chats.activeMode === 'dm' && chats.activeContact) {
    const targetUid = chats.activeContact.uid || 'user_rohit';
    docId = "CHAT_" + [currentUid, targetUid].sort().join('_');
  }

  const messages = chats.threads[docId] || [];
  let allDisplay = [];

  if (!messages.length) {
    if (chats.activeMode === 'global') {
      allDisplay = [
        { isMe: false, sender: 'Team SyncUp', text: "Welcome to the Global Collaborator Room! Connect, collaborate, and find teammates for your projects.", time: "10:00 AM" }
      ];
    } else {
      const partnerName = chats.activeContact ? chats.activeContact.name : 'Rohit Kumar';
      allDisplay = [
        { isMe: false, sender: partnerName, text: `Hey! I saw your profile and project ideas on SyncUp. Let's connect!`, time: "10:20 AM" },
        { isMe: true, sender: 'You', text: "Hi! Thanks for reaching out. What technologies do you enjoy working with?", time: "10:22 AM" }
      ];
    }
  } else {
    messages.forEach(m => {
      const isMine = m.uid
        ? (m.uid === currentUid)
        : (m.isMe !== undefined ? Boolean(m.isMe) : Boolean(state.user && m.senderName === state.user.name));
      let timeStr = "Now";
      try {
        const rawTs = m.timestamp || m.createdAt || Date.now();
        const dateObj = (rawTs && typeof rawTs.toDate === 'function') ? rawTs.toDate() : new Date(rawTs);
        if (!isNaN(dateObj.getTime())) {
          timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      } catch(e) {}
      allDisplay.push({
        isMe: isMine,
        sender: isMine ? 'You' : (m.senderName || 'Collaborator'),
        text: m.text,
        time: timeStr,
        read: Boolean(m.read)
      });
    });
  }

  let bubblesHtml = allDisplay.map(msg => `
    <div class="msg-bubble-row ${msg.isMe ? 'mine' : 'theirs'}">
      <span class="msg-sender-name">${escapeHtml(msg.sender)}</span>
      <div class="msg-bubble">${escapeHtml(msg.text)}</div>
      <div class="msg-time-stamp">
        <span>${escapeHtml(msg.time)}</span>
        ${msg.isMe ? `<span class="read-receipt" title="${msg.read ? 'Read' : 'Sent'}">${msg.read ? '✓✓' : '✓'}</span>` : ''}
      </div>
    </div>
  `).join('');

  // Typing Indicator Bubble (when partner is typing in DM mode)
  if (chats.isPartnerTyping && chats.activeMode === 'dm') {
    const partnerName = chats.activeContact ? chats.activeContact.name : 'Partner';
    bubblesHtml += `
      <div class="typing-bubble-row">
        <div class="typing-indicator">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <span style="font-size:var(--font-size-12); color:var(--color-text-muted); font-weight:500;">
          ${escapeHtml(partnerName)} is typing...
        </span>
      </div>
    `;
  }

  messagesContainer.innerHTML = bubblesHtml;
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

export function filterContacts(query) {
  const term = (query || "").toLowerCase();
  const contactList = document.getElementById('chat-contacts-list');
  if (!contactList) return;

  const state = window.SyncUpStore.getState();
  const blocked = (state.user && state.user.blockedUsers) ? state.user.blockedUsers : [];
  const filtered = state.chats.contacts.filter(c => !blocked.includes(c.uid) && (c.name.toLowerCase().includes(term) || (c.handle && c.handle.toLowerCase().includes(term))));

  if (!filtered.length) {
    contactList.innerHTML = `
      <div style="padding:20px 14px; text-align:center; color:var(--color-text-muted); font-size:var(--font-size-12);">
        No matching contacts found.
      </div>
    `;
    return;
  }

  contactList.innerHTML = filtered.map(c => renderContactCardItem(c, state.chats.activeContact)).join('');
}

export function switchInboxTab(tabName) {
  if (window.SyncUpStore) {
    window.SyncUpStore.setUi({ inboxTab: tabName });
  }
}
