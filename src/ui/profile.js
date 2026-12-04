/**
 * src/ui/profile.js
 * 
 * Layer 1 UI Component: Developer Profile View
 * Supports:
 * 1. Personal Profile Mode: user bio, college details, skill badges, account settings,
 *    and tabs for "My Published Projects" and "Saved Projects" (bookmarks).
 * 2. Public Author Profile Mode: viewing another developer's profile via data-action="view-profile",
 *    showing their bio, skills, active projects, and a direct "Message" button.
 */

import { escapeHtml, safeUrl } from '../utils/dom.js';
import { getIcon } from '../utils/icons.js';
import { getState, setUi, triggerDirectChatCTA, defaultFeaturedPosts } from '../store/store.js';

export function switchProfileTab(tab) {
  setUi({ profileTab: tab });
}

export function renderProfile(state) {
  if (!state.user && !state.ui.viewingProfileUid) return;

  const currentUid = state.user ? state.user.uid : null;
  const viewingUid = state.ui && state.ui.viewingProfileUid;
  const isPublicView = viewingUid && viewingUid !== currentUid;

  let displayUser = state.user;
  let authorProjects = [];

  if (isPublicView) {
    // Find public author from posts, uploads, or chat contacts
    const authorPost = (state.posts || []).find(p => p.userUid === viewingUid);
    const authorContact = (state.chats && state.chats.contacts || []).find(c => c.uid === viewingUid);

    displayUser = {
      uid: viewingUid,
      name: authorPost?.userName || authorContact?.name || "Developer",
      user: authorPost?.userHandle || authorContact?.handle || "@developer",
      college: authorPost?.college || "NIT Patna | CS",
      edu: authorPost?.college || "NIT Patna | CS",
      bio: "Student developer & open source collaborator on SyncUp.",
      skills: authorPost?.skills || ["JavaScript", "Python", "React", "Git"],
      pic: authorPost?.userPic || authorContact?.avatar || ""
    };

    authorProjects = (state.posts || []).filter(p => p.userUid === viewingUid);
  }

  if (!displayUser) return;

  const name = displayUser.name || "Collaborator";
  const handle = displayUser.user || "@user";
  const edu = displayUser.edu || (displayUser.college ? `${displayUser.college} | BCA 2nd Sem` : "Amity University Patna");
  const bio = displayUser.bio || "Passionate developer looking to build great projects!";
  const initial = name[0] ? name[0].toUpperCase() : 'U';

  const pName = document.getElementById('prof-display-name');
  const pHandle = document.getElementById('prof-display-handle');
  const pEdu = document.getElementById('prof-display-edu');
  const pBio = document.getElementById('prof-display-bio');
  const pSideTitle = document.getElementById('prof-side-edu-title');
  const pSideSub = document.getElementById('prof-side-edu-sub');

  if (pName) pName.innerText = name;
  if (pHandle) pHandle.innerText = handle;
  if (pEdu) pEdu.innerText = edu;
  if (pBio) pBio.innerText = bio;
  if (pSideTitle) pSideTitle.innerText = displayUser.edu || "Developer Education";
  if (pSideSub) pSideSub.innerText = displayUser.college || "University Student";

  const dispAvatar = document.getElementById('profile-display-avatar');
  const sideThumb = document.getElementById('profile-side-thumb');

  const validUserPic = safeUrl(displayUser.pic);
  if (dispAvatar) {
    if (validUserPic) dispAvatar.innerHTML = `<img src="${validUserPic}" loading="lazy" decoding="async" alt="${escapeHtml(name)}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    else dispAvatar.innerText = initial;
  }
  if (sideThumb) {
    if (validUserPic) sideThumb.innerHTML = `<img src="${validUserPic}" loading="lazy" decoding="async" alt="${escapeHtml(name)}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    else sideThumb.innerText = initial;
  }

  // Toggle owner-only controls vs public author profile view
  const editBtn = document.getElementById('profile-edit-btn');
  const photoCard = document.getElementById('profile-photo-card');
  const accountCard = document.getElementById('profile-account-card');
  const tabsRow = document.getElementById('profile-projects-tabs');
  if (editBtn) editBtn.classList.toggle('hidden', Boolean(isPublicView));
  if (photoCard) photoCard.classList.toggle('hidden', Boolean(isPublicView));
  if (accountCard) accountCard.classList.toggle('hidden', Boolean(isPublicView));
  if (tabsRow) tabsRow.classList.toggle('hidden', Boolean(isPublicView));

  const ghLink = document.getElementById('prof-link-github');
  const liLink = document.getElementById('prof-link-linkedin');
  if (ghLink) {
    const safeGh = safeUrl(displayUser.github, { allowDataImage: false });
    ghLink.href = safeGh || 'https://github.com';
  }
  if (liLink) {
    const safeLi = safeUrl(displayUser.linkedin, { allowDataImage: false });
    liLink.href = safeLi || 'https://linkedin.com';
  }

  // Handle Public Profile Back Banner & Message CTA
  let headerControls = document.getElementById('profile-header-controls');
  if (!headerControls) {
    const wrapper = typeof document.querySelector === 'function' ? document.querySelector('.profile-page-wrapper') : null;
    if (wrapper) {
      headerControls = document.createElement('div');
      headerControls.id = 'profile-header-controls';
      headerControls.style.marginBottom = '12px';
      wrapper.insertBefore(headerControls, wrapper.firstChild);
    }
  }

  if (headerControls) {
    if (isPublicView) {
      headerControls.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--color-card-bg); padding:10px 16px; border-radius:var(--radius-card); border:1px solid var(--border); margin-bottom:14px;">
          <button type="button" class="btn btn-outline" style="font-size:var(--font-size-12); padding:4px 10px; display:inline-flex; align-items:center; gap:6px;" data-action="exit-public-profile">
            ${getIcon('arrow-left', { size: 14 })}
            <span>Back to My Profile</span>
          </button>
          <button type="button" class="btn btn-primary" style="font-size:var(--font-size-12); padding:6px 14px; display:inline-flex; align-items:center; gap:6px;" data-action="chat-cta" data-user-uid="${escapeHtml(displayUser.uid)}" data-user-name="${escapeHtml(displayUser.name)}" data-user-handle="${escapeHtml(displayUser.user)}" data-project-title="Collaborative Project">
            ${getIcon('message-square', { size: 14 })}
            <span>Message ${escapeHtml(displayUser.name)}</span>
          </button>
        </div>
      `;
    } else {
      headerControls.innerHTML = '';
    }
  }

  // Skills List
  const skills = displayUser.skills || ["Java", "Python", "React", "HTML/CSS", "UI/UX", "Git"];
  const skillsContainer = document.getElementById('profile-skills-list');
  if (skillsContainer) {
    skillsContainer.innerHTML = skills.map((s, idx) => `
      <span class="profile-skill-badge">
        ${escapeHtml(s)}
        ${!isPublicView ? `
          <button type="button" class="remove-skill-btn" data-action="remove-skill" data-skill-index="${idx}" title="Remove skill" aria-label="Remove skill ${escapeHtml(s)}" style="background:none; border:none; color:inherit; cursor:pointer; padding:0 2px;">✕</button>
        ` : ''}
      </span>
    `).join('') + (!isPublicView ? `
      <button type="button" class="add-skill-inline-btn" data-action="open-sheet" data-sheet-id="sheet-add-skill">+ Add Skill</button>
    ` : '');
  }

  // Render Projects List (or Bookmarked Posts when in 'saved' tab)
  const myProjectsContainer = document.getElementById('profile-my-projects-list');
  const activeTab = (state.ui && state.ui.profileTab) || 'projects';

  const tabProjectsBtn = document.getElementById('prof-tab-projects');
  const tabSavedBtn = document.getElementById('prof-tab-saved');
  if (tabProjectsBtn) tabProjectsBtn.classList.toggle('active', activeTab === 'projects');
  if (tabSavedBtn) tabSavedBtn.classList.toggle('active', activeTab === 'saved');

  if (myProjectsContainer) {
    if (isPublicView) {
      // Show projects by this author
      if (!authorProjects.length) {
        myProjectsContainer.innerHTML = `
          <div style="text-align:center; padding:24px; color:var(--color-text-muted); font-size:var(--font-size-14);">
            ${escapeHtml(name)} hasn't posted any open projects yet.
          </div>
        `;
      } else {
        myProjectsContainer.innerHTML = authorProjects.map(p => renderProjectCardRow(p, false, false, state)).join('');
      }
    } else if (activeTab === 'saved') {
      // Show Bookmarked / Saved posts across live posts, demo uploads, and curated defaults
      const savedIds = (state.user && state.user.savedPosts) || [];
      const savedLookup = new Map();
      defaultFeaturedPosts.forEach(p => savedLookup.set(p.id, p));
      (state.myUploads || []).forEach(p => savedLookup.set(p.id, p));
      (state.posts || []).forEach(p => savedLookup.set(p.id, p));
      const savedPosts = savedIds.map(id => savedLookup.get(id)).filter(Boolean);

      if (!savedPosts.length) {
        myProjectsContainer.innerHTML = `
          <div style="text-align:center; padding:32px 20px; color:var(--color-text-muted); font-size:var(--font-size-14); background:var(--color-card-bg); border-radius:var(--radius-card); border:1px solid var(--border);">
            <div style="font-size:var(--font-size-20); margin-bottom:8px;">🔖</div>
            <div style="font-weight:600; color:var(--color-text); margin-bottom:4px;">No Saved Projects Yet</div>
            <div style="font-size:var(--font-size-12);">Click "Save" on any project in the feed to bookmark it for later reference.</div>
          </div>
        `;
      } else {
        myProjectsContainer.innerHTML = savedPosts.map(p => renderProjectCardRow(p, false, true, state)).join('');
      }
    } else {
      // My Published Projects
      const isDemoSession = Boolean(state.user && (state.user.isDemo || state.user.isAnonymous));
      const postMap = new Map();
      (state.posts || []).forEach(p => {
        if ((p.userUid && p.userUid === currentUid) || (displayUser.user && p.userHandle && p.userHandle === displayUser.user)) {
          postMap.set(p.id, p);
        }
      });
      if (isDemoSession && Array.isArray(state.myUploads)) {
        state.myUploads.forEach(p => {
          if (!postMap.has(p.id)) postMap.set(p.id, p);
        });
      }
      const myPosts = Array.from(postMap.values());

      if (!myPosts.length) {
        myProjectsContainer.innerHTML = `
          <div style="text-align:center; padding:24px; color:var(--color-text-muted); font-size:var(--font-size-14);">
            You haven't published any project posts yet.
            <div style="margin-top:10px;">
              <button type="button" class="btn btn-primary" data-action="open-sheet" data-sheet-id="sheet-create-post">+ Create Post</button>
            </div>
          </div>
        `;
      } else {
        myProjectsContainer.innerHTML = myPosts.map(p => renderProjectCardRow(p, true, false, state)).join('');
      }
    }
  }
}

function renderProjectCardRow(p, isOwner = false, isSaved = false, state = null) {
  const appCount = (p.applications || []).length;
  const currentUid = state && state.user ? state.user.uid : '';
  const userHandle = state && state.user ? state.user.user : '';
  const hasApplied = (p.applications || []).some(a =>
    (currentUid && a.applicantUid === currentUid) || (userHandle && a.applicantHandle === userHandle)
  );
  return `
    <div class="application-item-card" style="padding:14px; margin-bottom:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <h4 style="font-size:var(--font-size-16); color:var(--color-text); margin-bottom:4px;">${escapeHtml(p.title || 'Project')}</h4>
          <div style="font-size:var(--font-size-12); color:var(--color-text-secondary); display:flex; align-items:center; gap:8px;">
            <span>${escapeHtml(p.category || 'General')}</span>
            <span>•</span>
            <span style="display:inline-flex; align-items:center; gap:3px;">
              ${getIcon('heart', { size: 12, filled: true, stroke: '#EF4444' })} ${p.likes || 0} Likes
            </span>
            <span>•</span>
            <span style="display:inline-flex; align-items:center; gap:3px;">
              ${getIcon('message-circle', { size: 12 })} ${(p.comments || []).length} Comments
            </span>
          </div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          ${isOwner ? `
            <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:4px;" data-action="review-applications" data-post-id="${escapeHtml(p.id)}">
              ${getIcon('inbox', { size: 14 })}
              <span>Apps (${appCount})</span>
            </button>
            <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:var(--font-size-12);" data-action="edit-post" data-post-id="${escapeHtml(p.id)}" title="Edit post" aria-label="Edit post">
              ${getIcon('edit', { size: 14 })}
            </button>
            <button type="button" class="btn-icon" style="color:var(--danger);" data-action="delete-post" data-post-id="${escapeHtml(p.id)}" title="Delete post" aria-label="Delete post">
              ${getIcon('trash', { size: 16 })}
            </button>
          ` : (isSaved ? `
            <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:4px;" data-action="bookmark-post" data-post-id="${escapeHtml(p.id)}">
              ${getIcon('bookmark', { size: 14, filled: true, stroke: 'var(--color-primary-btn)' })}
              <span>Remove</span>
            </button>
          ` : (hasApplied ? `
            <button type="button" class="btn btn-primary" style="padding:4px 12px; font-size:var(--font-size-12); opacity:0.6; cursor:default;" disabled>
              Applied ✓
            </button>
          ` : `
            <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:var(--font-size-12); display:inline-flex; align-items:center; gap:4px;" data-action="apply-team" data-sheet="sheet-apply-team" data-post-id="${escapeHtml(p.id)}" data-post-title="${escapeHtml(p.title || '')}">
              <span>Apply to Join</span>
            </button>
          `))}
        </div>
      </div>
    </div>
  `;
}

export function exitPublicProfile() {
  setUi({ viewingProfileUid: null });
  if (typeof window !== 'undefined' && window.location) {
    window.location.hash = '#/profile';
  }
}

export function messageAuthor(uid, name, handle) {
  triggerDirectChatCTA(uid, name, handle, 'Collaborative Project');
}
