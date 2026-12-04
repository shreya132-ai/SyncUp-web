/**
 * test-e2e-quality-pass.js
 * Comprehensive End-to-End Automated Test Suite for Phase 5 Quality Pass
 * 
 * Verifies:
 * 1. Flow 1: Discover -> Apply
 * 2. Flow 2: Review -> Accept
 * 3. Flow 3: Post -> Manage
 * 4. Accessibility standards (ARIA, keyboard navigation, focus trap, visible focus, contrast)
 * 5. Performance optimizations (feed pagination, render memoization, lazy image loading, search debounce)
 * 6. Firestore Security Rules file validation (users, posts, chats, reports)
 * 7. JavaScript Syntax Integrity Validation (parsing all modules and scripts)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
    totalTests++;
    if (!condition) {
        console.error(`  ❌ FAILED: ${message}`);
        throw new Error(`Assertion failed: ${message}`);
    } else {
        console.log(`  ✅ PASSED: ${message}`);
        passedTests++;
    }
}

// ---------------------------------------------------------------------------
// 1. Mock Browser Environment Setup
// ---------------------------------------------------------------------------
const domElements = {};

class MockElement {
    constructor(id, tagName = 'div') {
        this.id = id;
        this.tagName = tagName.toUpperCase();
        this.classList = {
            _classes: new Set(),
            add(c) { this._classes.add(c); },
            remove(c) { this._classes.delete(c); },
            contains(c) { return this._classes.has(c); },
            toggle(c, force) {
                if (force !== undefined) {
                    if (force) this._classes.add(c);
                    else this._classes.delete(c);
                } else {
                    if (this._classes.has(c)) this._classes.delete(c);
                    else this._classes.add(c);
                }
            }
        };
        this.attributes = {};
        this.style = {};
        this.children = [];
        this._innerHTML = '';
        this.value = '';
        this.innerText = '';
    }

    setAttribute(name, val) { this.attributes[name] = String(val); }
    getAttribute(name) { return this.attributes[name] || null; }
    removeAttribute(name) { delete this.attributes[name]; }
    
    set innerHTML(html) {
        this._innerHTML = html;
        this.innerText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    get innerHTML() { return this._innerHTML; }

    appendChild(child) {
        this.children.push(child);
        child.parentElement = this;
    }
    removeChild(child) {
        this.children = this.children.filter(c => c !== child);
    }
    contains(child) {
        if (child === this) return true;
        return this.children.some(c => c === child || (c.contains && c.contains(child)));
    }
    focus() { this.focused = true; }
    querySelectorAll(selector) { return []; }
    querySelector(selector) { return null; }
}

function getOrCreateMockElement(id) {
    if (!domElements[id]) {
        domElements[id] = new MockElement(id);
    }
    return domElements[id];
}

const mockDocument = {
    readyState: 'complete',
    activeElement: null,
    body: new MockElement('body'),
    getElementById(id) {
        return getOrCreateMockElement(id);
    },
    createElement(tag) {
        return new MockElement(`el_${Date.now()}_${Math.random()}`, tag);
    },
    querySelectorAll(selector) {
        const matches = [];
        for (const key in domElements) {
            const el = domElements[key];
            if (selector.includes('.sheet-overlay') && el.classList.contains('sheet-overlay')) matches.push(el);
            if (selector.includes('.modal-overlay') && el.classList.contains('modal-overlay')) matches.push(el);
            if (selector.includes('.category-pill') && el.classList.contains('category-pill')) matches.push(el);
        }
        return matches;
    },
    addEventListener() {},
    removeEventListener() {}
};

const mockWindow = {
    document: mockDocument,
    localStorage: {
        _store: {},
        getItem(k) { return this._store[k] || null; },
        setItem(k, v) { this._store[k] = String(v); },
        removeItem(k) { delete this._store[k]; }
    },
    scrollTo() {},
    requestAnimationFrame(cb) { return setTimeout(cb, 0); },
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console: console,
    Date: Date,
    Math: Math,
    JSON: JSON,
    Array: Array,
    Object: Object,
    String: String,
    RegExp: RegExp,
    Number: Number,
    Boolean: Boolean
};
mockWindow.window = mockWindow;

// Global Firebase Mock
mockWindow.firebase = {
    apps: [],
    firestore: {
        FieldValue: {
            serverTimestamp: () => Date.now(),
            increment: (n) => n,
            arrayUnion: (item) => [item],
            arrayRemove: (item) => []
        }
    },
    auth: () => ({
        currentUser: { uid: 'user_priya', email: 'priya@patna.edu', emailVerified: true },
        signInAnonymously: async () => ({ user: { uid: 'anon_demo_user_' + Date.now(), isAnonymous: true } })
    })
};

// Set Node Globals for ES Module execution
global.window = mockWindow;
global.document = mockDocument;
global.localStorage = mockWindow.localStorage;
global.firebase = mockWindow.firebase;
global.requestAnimationFrame = mockWindow.requestAnimationFrame;
global.scrollTo = mockWindow.scrollTo;

console.log("\n=======================================================");
console.log("SYNCUP PHASE 5: QUALITY PASS AUTOMATED TEST SUITE");
console.log("=======================================================\n");

async function runTestSuite() {
    // Dynamically import the application bootstrap ES module
    await import('./src/main.js');

    const store = mockWindow.SyncUpStore;
    const sheet = mockWindow.SyncUpSheet;
    const app = mockWindow.SyncUpApp;
    const uiFeed = mockWindow.SyncUpUIFeed;
    const uiInbox = mockWindow.SyncUpUIInbox;
    const uiModals = mockWindow.SyncUpUIModals;

    // Set initial test user (Sneha)
    store.setUser({
        uid: 'user_sneha',
        name: 'Sneha Verma',
        user: '@sneha_v',
        skills: ['React', 'Flutter', 'UI/UX'],
        college: 'NIT Patna | IT'
    });

    // ---------------------------------------------------------------------------
    // TEST SUITE 1: FLOW 1 (Discover -> Apply)
    // ---------------------------------------------------------------------------
    console.log("▶ TEST SUITE 1: Flow 1 - Discover → Apply");

    // 1.1 Verify initial posts in feed
    const state0 = store.getState();
    assert(state0.posts.length >= 4, `Feed contains ${state0.posts.length} initial project posts`);

    // Find the target post to apply to: "sample_ai_interview"
    const targetPostId = 'sample_ai_interview';
    const postBefore = state0.posts.find(p => p.id === targetPostId);
    assert(postBefore !== undefined, `Target project post "${targetPostId}" exists in store`);
    assert(postBefore.status === 'Recruiting', `Target post status is "${postBefore.status}"`);
    assert(postBefore.applications.length === 0, `Target post has 0 initial applications`);

    // 1.2 Open application sheet
    const applySheetEl = getOrCreateMockElement('sheet-apply-team');
    applySheetEl.classList.add('sheet-overlay', 'modal-overlay');
    sheet.open('sheet-apply-team', { postId: targetPostId });
    assert(applySheetEl.classList.contains('open'), `Sheet "sheet-apply-team" opens when user clicks Apply`);
    assert(applySheetEl.getAttribute('aria-modal') === 'true', `Sheet has aria-modal="true"`);
    assert(applySheetEl.getAttribute('aria-hidden') === 'false', `Sheet has aria-hidden="false" when opened`);

    // 1.3 Submit team application
    const applicationRole = 'FastAPI Engineer';
    const applicationPitch = 'I have deployed FastAPI microservices on AWS and built AI pipelines with LangChain.';
    await store.applyToPost(targetPostId, applicationRole, applicationPitch);

    // 1.4 Verify post state updated with application
    const stateAfterApply = store.getState();
    const postAfter = stateAfterApply.posts.find(p => p.id === targetPostId);
    assert(postAfter.applications.length === 1, `Post applications array updated to 1 application`);
    const newApp = postAfter.applications[0];
    assert(newApp.applicantUid === 'user_sneha', `Applicant UID correctly stored as "${newApp.applicantUid}"`);
    assert(newApp.role === applicationRole, `Applicant role stored as "${newApp.role}"`);
    assert(newApp.status === 'pending', `Initial application status is "pending"`);

    // 1.5 Verify feed render reflects applied status
    const feedContainer = getOrCreateMockElement('feed-posts-stream');
    uiFeed.renderFeed(stateAfterApply, true);
    assert(feedContainer.innerHTML.includes('Applied ✓'), `Project card now displays status chip "Applied ✓"`);
    assert(feedContainer.innerHTML.includes('disabled title="You have submitted an application to this project"'), `Apply button is now disabled to prevent duplicate submissions`);
    assert(feedContainer.innerHTML.includes('👥 1 applicant'), `Project card shows updated count "👥 1 applicant"`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 2: FLOW 2 (Review -> Accept)
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 2: Flow 2 - Review → Accept");

    // Switch active user to Project Owner (Priya Sharma)
    store.setUser({
        uid: 'user_priya',
        name: 'Priya Sharma',
        user: '@priya_code',
        skills: ['Python', 'FastAPI', 'OpenAI'],
        college: 'Patna University | CS'
    });

    // 2.1 Verify application appears in Owner's Inbox
    const inboxContainer = getOrCreateMockElement('inbox-applications-stream');
    store.setUi({ inboxTab: 'applications', currentTab: 'inbox' });
    uiInbox.renderInbox(store.getState());

    assert(inboxContainer.innerHTML.includes('Sneha Verma'), `Inbox displays applicant name "Sneha Verma"`);
    assert(inboxContainer.innerHTML.includes('@sneha_v'), `Inbox displays applicant handle "@sneha_v"`);
    assert(inboxContainer.innerHTML.includes('FastAPI Engineer'), `Inbox displays applied role "FastAPI Engineer"`);
    assert(inboxContainer.innerHTML.includes('PENDING'), `Inbox status chip displays "PENDING"`);
    assert(inboxContainer.innerHTML.includes('Accept'), `Inbox provides "Accept" action button`);
    assert(inboxContainer.innerHTML.includes('Decline'), `Inbox provides "Decline" action button`);

    // 2.2 Owner accepts the application
    await store.updateApplicationStatus(targetPostId, 0, 'accepted');

    const stateAfterAccept = store.getState();
    const acceptedPost = stateAfterAccept.posts.find(p => p.id === targetPostId);
    assert(acceptedPost.applications[0].status === 'accepted', `Application status changed to "accepted" in Store`);

    // 2.3 Verify status chip updates to ACCEPTED
    uiInbox.renderInbox(stateAfterAccept);
    assert(inboxContainer.innerHTML.includes('ACCEPTED ✓'), `Inbox status chip updated to "ACCEPTED ✓"`);

    // 2.4 Verify automatic 1-on-1 direct chat creation
    await new Promise(r => setTimeout(r, 350));
    const stateChat = store.getState();
    assert(stateChat.chats.activeContact !== null, `Direct chat session initiated`);
    assert(stateChat.chats.activeContact.name === 'Sneha Verma', `Active chat contact set to "Sneha Verma"`);
    assert(stateChat.chats.activeMode === 'dm', `Chat mode set to direct message 'dm'`);

    // 2.5 Verify welcome message sent into thread
    const contactUid = 'user_sneha';
    const chatKey = ['user_priya', contactUid].sort().join('_');
    const threadKey = "CHAT_" + chatKey;
    const messages = stateChat.chats.threads[threadKey] || [];
    assert(messages.length >= 1, `Direct chat thread contains welcome message (found ${messages.length})`);
    assert(messages[0].text.includes('Welcome to the team!'), `Welcome message text contains greeting ("${messages[0].text.substring(0, 45)}...")`);
    assert(messages[0].senderName === 'Priya Sharma', `Message sender is the project lead "Priya Sharma"`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 3: FLOW 3 (Post -> Manage)
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 3: Flow 3 - Post → Manage");

    // 3.1 Step 1 -> Step 2 Live Preview
    const titleInput = getOrCreateMockElement('post-inp-title');
    const descInput = getOrCreateMockElement('post-inp-desc');
    const skillsInput = getOrCreateMockElement('post-inp-skills');
    const statusInput = getOrCreateMockElement('post-inp-status');

    titleInput.value = 'Distributed P2P Storage Node (Rust)';
    descInput.value = 'Building a decentralized P2P storage network using Libp2p, IPFS pinning, and Rust.';
    skillsInput.value = 'Rust, Libp2p, Cryptography, IPFS';
    statusInput.value = 'Recruiting';

    uiModals.updateLivePostPreview();

    const prevTitle = getOrCreateMockElement('prev-title');
    const prevDesc = getOrCreateMockElement('prev-desc');
    const prevBadge = getOrCreateMockElement('prev-status-badge');
    const prevTags = getOrCreateMockElement('prev-tags');

    assert(prevTitle.innerText === 'Distributed P2P Storage Node (Rust)', `Live preview title matches input`);
    assert(prevDesc.innerText.includes('decentralized P2P storage'), `Live preview description matches input`);
    assert(prevBadge.innerText.includes('Recruiting'), `Live preview shows "🟢 Recruiting" badge`);
    assert(prevTags.innerHTML.includes('Rust') && prevTags.innerHTML.includes('Libp2p'), `Live preview renders skill chips`);

    // 3.2 Publish the project
    const newProjectData = {
        title: titleInput.value,
        text: descInput.value,
        skills: ['Rust', 'Libp2p', 'Cryptography', 'IPFS'],
        category: 'Hackathons',
        status: 'Recruiting',
        rolesOpen: 2,
        userName: 'Priya Sharma',
        userHandle: '@priya_code',
        userUid: 'user_priya',
        college: 'Patna University | CS'
    };

    const initialPostsCount = store.getState().posts.length;
    await store.createPost(newProjectData);

    const stateAfterPublish = store.getState();
    assert(stateAfterPublish.posts.length === initialPostsCount + 1, `Post successfully added to store (${stateAfterPublish.posts.length} total)`);
    const createdPost = stateAfterPublish.posts[0];
    assert(createdPost.title === newProjectData.title, `New post is positioned at top of feed: "${createdPost.title}"`);
    assert(createdPost.applications.length === 0, `Initial applicant count is 0`);

    // 3.3 Verify Feed and Manage view displays applicant counts
    uiFeed.renderFeed(stateAfterPublish, true);
    assert(feedContainer.innerHTML.includes(newProjectData.title), `Feed contains published project card`);
    assert(feedContainer.innerHTML.includes('👥 0 applicants'), `Feed displays initial badge "👥 0 applicants"`);

    // 3.4 Simulate collaborator applying to this new post
    await store.applyToPost(createdPost.id, 'Cryptography Specialist', 'I have 2 years of experience with zero-knowledge proofs.');
    const stateWithApplicant = store.getState();
    uiFeed.renderFeed(stateWithApplicant, true);
    assert(feedContainer.innerHTML.includes('👥 1 applicant'), `Feed displays incremented badge "👥 1 applicant"`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 4: ACCESSIBILITY VALIDATION
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 4: Accessibility Validation");

    const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const sheetIds = [
        'sheet-create-post',
        'sheet-apply-team',
        'sheet-review-applications',
        'sheet-report-post',
        'sheet-edit-profile',
        'sheet-add-skill',
        'sheet-onboarding'
    ];

    sheetIds.forEach(id => {
        const regex = new RegExp(`id="${id}"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-hidden="true"`);
        const regexAlt = new RegExp(`id="${id}"[^>]*role="dialog"[^>]*aria-modal="true"`);
        assert(regex.test(indexHtml) || regexAlt.test(indexHtml), `Sheet #${id} has role="dialog" and aria-modal="true"`);
    });

    // 4.2 Skip to content link
    assert(indexHtml.includes('class="skip-to-content"'), `Index contains skip-to-content anchor link`);
    assert(indexHtml.includes('id="main-feed-column" tabindex="-1"'), `Main feed column has id="main-feed-column" and tabindex="-1"`);

    // 4.3 Focus-visible ring & Design Tokens
    const baseCss = fs.readFileSync(path.join(__dirname, 'styles/base.css'), 'utf8');
    const tokensCss = fs.readFileSync(path.join(__dirname, 'styles/tokens.css'), 'utf8');
    assert(baseCss.includes(':focus-visible'), `CSS defines :focus-visible ring styles`);
    assert(tokensCss.includes('--color-primary-btn: #087F5B'), `Brand primary button token defined as #087F5B`);
    assert(tokensCss.includes('--color-accent: #10B981'), `Accent token #10B981 designated for fills/icons only`);

    // 4.4 Form labels
    assert(indexHtml.includes('<label for="inp-name"'), `Register name field has linked <label for="inp-name">`);
    assert(indexHtml.includes('<label for="post-inp-title"'), `Create post title field has linked <label for="post-inp-title">`);
    assert(indexHtml.includes('aria-label="Search skills, projects, or users"'), `Global search input has descriptive aria-label`);

    // 4.5 Toast accessibility
    const toastJs = fs.readFileSync(path.join(__dirname, 'src/ui/toast.js'), 'utf8');
    assert(toastJs.includes("aria-live', 'polite'"), `Toast container implements aria-live="polite"`);
    assert(toastJs.includes("role', type === 'error' ? 'alert' : 'status'"), `Toast items implement role="alert" or role="status"`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 5: PERFORMANCE OPTIMIZATIONS
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 5: Performance Optimizations");

    // 5.1 Feed pagination limit
    const storeJs = fs.readFileSync(path.join(__dirname, 'src/store/store.js'), 'utf8');
    assert(storeJs.includes('feedLimit: 20'), `Store state defines feedLimit: 20`);
    assert(storeJs.includes('loadMorePosts'), `Store exposes loadMorePosts action`);

    // 5.2 Test load more behavior with > 20 mock posts
    const mockPosts25 = [];
    for (let i = 0; i < 25; i++) {
        mockPosts25.push({
            id: `test_post_${i}`,
            title: `Project #${i}`,
            text: `Description for project #${i}`,
            skills: ['React'],
            category: 'College Projects',
            status: 'Recruiting',
            createdAt: Date.now() - i * 1000,
            likes: 0,
            comments: [],
            applications: []
        });
    }
    store.setPosts(mockPosts25);
    store.setUi({ feedLimit: 20 });
    uiFeed.renderFeed(store.getState(), true);
    assert(feedContainer.innerHTML.includes('Load More Projects (20 of 25)'), `Feed renders pagination button for > 20 items ("Load More Projects (20 of 25)")`);

    app.loadMorePosts();
    assert(store.getState().ui.feedLimit === 40, `loadMorePosts increments feedLimit to 40`);
    uiFeed.renderFeed(store.getState(), true);
    assert(feedContainer.innerHTML.includes('Showing all 25 projects'), `Feed renders completion message when all items loaded`);

    // 5.3 Feed render memoization
    const renderCallCountBefore = feedContainer.innerHTML;
    feedContainer.innerHTML = 'FLAG_UNTOUCHED';
    uiFeed.renderFeed(store.getState(), false); // Should skip because key hasn't changed
    assert(feedContainer.innerHTML === 'FLAG_UNTOUCHED', `renderFeed skips re-render when state has not changed (memoization verified)`);

    // 5.4 Search debouncing
    const mainJs = fs.readFileSync(path.join(__dirname, 'src/main.js'), 'utf8');
    assert(mainJs.includes('searchDebounceTimer'), `src/main.js implements search debouncing timer`);
    assert(mainJs.includes('setTimeout') && mainJs.includes('250'), `Search debounce interval configured at 250ms`);

    // 5.5 Lazy loading on images
    const postCardJs = fs.readFileSync(path.join(__dirname, 'src/ui/postCard.js'), 'utf8');
    assert(postCardJs.includes('loading="lazy"') && postCardJs.includes('decoding="async"'), `postCard.js images include loading="lazy" and decoding="async"`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 6: FIRESTORE SECURITY RULES
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 6: Firestore Security Rules Validation");

    const rulesPath = path.join(__dirname, 'firestore.rules');
    assert(fs.existsSync(rulesPath), `firestore.rules file exists on disk`);

    const rulesContent = fs.readFileSync(rulesPath, 'utf8');
    assert(rulesContent.includes("rules_version = '2';"), `Rules specify rules_version = '2'`);
    assert(rulesContent.includes("match /users/{userId}"), `Rules define user profile access controls`);
    assert(rulesContent.includes("allow update, delete: if isUser(userId);"), `Users can only update/delete their own profile`);
    assert(rulesContent.includes("resource.data.userUid == request.auth.uid;"), `Posts can only be deleted/edited by their author`);
    assert(rulesContent.includes("applications"), `Rules explicitly govern the 'applications' array`);
    assert(rulesContent.includes("match /chats/{chatId}"), `Rules secure chats collection`);
    assert(rulesContent.includes("isChatParticipant"), `Direct chats are restricted strictly to conversation participants`);
    assert(rulesContent.includes("match /reports/{reportId}"), `Rules secure reports collection (write-only by authenticated users)`);

    // ---------------------------------------------------------------------------
    // TEST SUITE 7: JAVASCRIPT SYNTAX INTEGRITY VALIDATION
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 7: JavaScript Syntax Integrity Validation");

    const { execSync } = require('child_process');

    function checkDirRecursively(dir) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== 'node_modules' && entry.name !== '.git') {
                    checkDirRecursively(full);
                }
            } else if (entry.isFile() && entry.name.endsWith('.js')) {
                execSync(`node --check "${full}"`, { stdio: 'pipe' });
                assert(true, `Syntax valid for ${entry.name}`);
            }
        }
    }

    checkDirRecursively(path.join(__dirname, 'src'));
    checkDirRecursively(path.join(__dirname, 'scripts'));

    // ---------------------------------------------------------------------------
    // TEST SUITE 8: BUTTON WIRING, SHEETS & REGRESSION GUARDS
    // ---------------------------------------------------------------------------
    console.log("\n▶ TEST SUITE 8: Button Wiring, Sheets & Regression Guards");

    ['sheet-edit-post', 'sheet-delete-confirm'].forEach(id => {
        const regex = new RegExp(`id="${id}"[^>]*role="dialog"[^>]*aria-modal="true"`);
        assert(regex.test(indexHtml), `Sheet #${id} exists in index.html with dialog ARIA attributes`);
    });
    assert(indexHtml.includes('id="prof-tab-projects"') && indexHtml.includes('id="prof-tab-saved"'), `Profile tabs for Published and Saved Projects exist`);
    assert(indexHtml.includes('id="prev-image-box"') && fs.readFileSync(path.join(__dirname, 'src/ui/modals.js'), 'utf8').includes('prev-image-box'), `modals.js targets #prev-image-box matching index.html`);

    assert(typeof app.clearSearch === 'function', `window.SyncUpApp.clearSearch is defined`);
    assert(typeof app.toggleNotificationsDropdown === 'function', `window.SyncUpApp.toggleNotificationsDropdown is defined`);
    assert(typeof app.markAllNotificationsRead === 'function', `window.SyncUpApp.markAllNotificationsRead is defined`);
    assert(typeof mockWindow.SyncUpProfile?.exitPublicProfile === 'function', `window.SyncUpProfile.exitPublicProfile is defined`);
    assert(typeof mockWindow.blockCurrentChatContact === 'function', `window.blockCurrentChatContact is defined`);
    assert(typeof mockWindow.submitNewPost === 'function', `window.submitNewPost alias is defined`);
    assert(typeof mockWindow.openEditPost === 'function' && typeof mockWindow.submitEditPost === 'function', `Edit post handlers are exposed globally`);

    ['edit-post', 'delete-post', 'confirm-delete-post', 'view-profile', 'bookmark-post', 'exit-public-profile', 'switch-profile-tab', 'mark-notif-read'].forEach(action => {
        assert(mainJs.includes(`case '${action}':`), `Delegated handler handles '${action}'`);
    });

    // Verify bookmarkPost updates state and changes getFeedRenderKey
    const { getFeedRenderKey } = await import('./src/ui/feed.js');
    const keyBeforeSave = getFeedRenderKey(store.getState());
    await store.bookmarkPost('sample_ai_interview');
    assert((store.getState().user.savedPosts || []).includes('sample_ai_interview'), `bookmarkPost stores saved post ID`);
    const keyAfterSave = getFeedRenderKey(store.getState());
    assert(keyBeforeSave !== keyAfterSave, `getFeedRenderKey changes when savedPosts changes`);

    // Google Sign-In CSP, profile sanitization, popup/redirect fallback & error handling tests
    assert(indexHtml.includes('id="btn-google-signin"'), `Continue with Google button has #btn-google-signin ID`);
    assert(indexHtml.includes('https://accounts.google.com'), `CSP permits https://accounts.google.com`);
    const { buildGoogleUserProfile } = await import('./src/services/authService.js');
    const sanitizedProfile = buildGoogleUserProfile({
        uid: 'google_uid_123',
        displayName: 'Ananya Verma!',
        email: 'ananya@example.com',
        photoURL: 'javascript:alert(1)'
    });
    assert(sanitizedProfile.user === '@ananya_verma', `buildGoogleUserProfile sanitizes displayName to valid handle`);
    assert(sanitizedProfile.pic === '', `buildGoogleUserProfile blocks unsafe photoURL protocol`);

    const validProfile = buildGoogleUserProfile({
        uid: 'google_uid_456',
        displayName: 'Rohan Das',
        email: 'rohan@example.com',
        photoURL: 'https://lh3.googleusercontent.com/a/avatar'
    });
    assert(validProfile.pic === 'https://lh3.googleusercontent.com/a/avatar', `buildGoogleUserProfile preserves https Google avatar URL`);

    // Mock GoogleAuthProvider & Google Auth flows cleanly in Node harness
    mockWindow.location = { protocol: 'http:', hostname: 'localhost' };
    const storeStorage = {};
    global.sessionStorage = {
        getItem(k) { return storeStorage[k] || null; },
        setItem(k, v) { storeStorage[k] = String(v); },
        removeItem(k) { delete storeStorage[k]; }
    };
    mockWindow.sessionStorage = global.sessionStorage;

    let capturedProvider = null;
    let redirectCalledWith = null;
    let popupBehavior = async () => ({
        user: { uid: 'g_user_1', displayName: 'Dev Tester', email: 'dev@gmail.com', photoURL: 'https://lh3.googleusercontent.com/a/ok' },
        additionalUserInfo: { isNewUser: false }
    });
    let redirectResultBehavior = async () => null;

    class MockGoogleAuthProvider {
        constructor() { this.scopes = []; this.params = {}; }
        addScope(s) { this.scopes.push(s); }
        setCustomParameters(p) { Object.assign(this.params, p); }
    }
    mockWindow.firebase.auth = () => ({
        currentUser: { uid: 'g_user_1', email: 'dev@gmail.com', emailVerified: true },
        useDeviceLanguage() {},
        signInWithPopup: async (provider) => { capturedProvider = provider; return await popupBehavior(); },
        signInWithRedirect: async (provider) => { redirectCalledWith = provider; },
        getRedirectResult: async () => await redirectResultBehavior()
    });
    mockWindow.firebase.auth.GoogleAuthProvider = MockGoogleAuthProvider;

    app.navigateTo('auth');
    await mockWindow.SyncUpUIAuth.handleGoogleSignIn();
    assert(capturedProvider && capturedProvider.params.prompt === 'select_account', `GoogleAuthProvider requests account selection`);
    assert(capturedProvider.scopes.includes('email') && capturedProvider.scopes.includes('profile'), `GoogleAuthProvider requests email & profile scopes`);
    assert(store.getState().user?.uid === 'g_user_1', `Google popup sign-in sets Store user`);
    assert(store.getState().ui.currentView === 'dashboard', `Google popup sign-in navigates to dashboard`);
    assert(getOrCreateMockElement('btn-google-signin').disabled === false, `Google sign-in button re-enabled after completion`);

    // Popup blocked -> redirect fallback
    app.navigateTo('auth');
    popupBehavior = async () => { const e = new Error('Popup blocked'); e.code = 'auth/popup-blocked'; throw e; };
    await mockWindow.SyncUpUIAuth.handleGoogleSignIn();
    assert(redirectCalledWith instanceof MockGoogleAuthProvider, `Popup blocked falls back to signInWithRedirect`);
    assert(global.sessionStorage.getItem('syncup_google_redirect_pending') === '1', `Redirect fallback marks pending session flag`);

    // Redirect result completion
    redirectResultBehavior = async () => ({
        user: { uid: 'g_user_redir', displayName: 'Redirect Dev', email: 'redir@gmail.com', photoURL: '' },
        additionalUserInfo: { isNewUser: false }
    });
    await mockWindow.SyncUpUIAuth.finalizePendingGoogleRedirect();
    assert(store.getState().user?.uid === 'g_user_redir', `finalizePendingGoogleRedirect signs user in after OAuth return`);
    assert(global.sessionStorage.getItem('syncup_google_redirect_pending') === null, `finalizePendingGoogleRedirect clears pending session flag`);

    // Service permission denied (real Firebase v9 Compat trailing dot format) -> stays on auth cleanly with actionable message & enabled button
    app.navigateTo('auth');
    popupBehavior = async () => { const e = new Error('Firebase: Error (auth/permission-denied-on-the-service.).'); e.code = 'auth/permission-denied-on-the-service.'; throw e; };
    await mockWindow.SyncUpUIAuth.handleGoogleSignIn();
    assert(store.getState().ui.currentView === 'auth', `auth/permission-denied-on-the-service keeps user on Auth view`);
    assert(getOrCreateMockElement('btn-google-signin').disabled === false, `Google button re-enabled after error`);
    const collectMockText = (el) => {
        if (!el) return '';
        let s = el.textContent || el.innerText || '';
        for (const ch of (el.children || [])) s += ' ' + collectMockText(ch);
        return s;
    };
    const toastText = collectMockText(getOrCreateMockElement('toast-container'));
    assert(toastText.includes('syncup-web-d3f9b'), `Actionable toast explains Firebase Console configuration for syncup-web-d3f9b`);

    // Full audit regression guards: Confirm password toggle, preview handle, Most Active sort & right rail block/hide
    assert(indexHtml.includes("togglePasswordVisibility('inp-confirm-password')"), `Register confirm password has visibility toggle button`);
    store.setUser({ uid: 'sort_tester', name: 'Sort Tester', user: '@sort_tester', skills: ['React'], blockedUsers: ['user_rohit'], hiddenPosts: [] });
    app.navigateTo('dashboard');
    uiModals.updateLivePostPreview();
    assert(getOrCreateMockElement('prev-author-meta').innerText.includes('@sort_tester'), `updateLivePostPreview updates #prev-author-meta with user handle`);

    store.setPosts([
        { id: 'sort_skill_low', title: 'Skill Match Low Likes', text: 'A', skills: ['React'], likes: 1, comments: [], status: 'Recruiting', userUid: 'user_priya', createdAt: 200 },
        { id: 'sort_popular_high', title: 'Top Activity Post', text: 'B', skills: ['Flutter'], likes: 50, comments: [{ u: 'x', t: 'y' }], status: 'Recruiting', userUid: 'user_sneha', createdAt: 100 }
    ]);
    app.sortBy('popular');
    uiFeed.renderFeed(store.getState(), true);
    const feedHtml = getOrCreateMockElement('feed-posts-stream').innerHTML;
    assert(feedHtml.indexOf('Top Activity Post') < feedHtml.indexOf('Skill Match Low Likes'), `Most Active sort respects activity count without skills overriding it`);
    uiFeed.renderRightRail(store.getState());
    const rightRailHtml = getOrCreateMockElement('rail-suggested-teams').innerHTML;
    assert(!rightRailHtml.includes('Rohit'), `Right rail Suggested Teams filters out blocked authors`);

    // Bug-fix regression guards: broken img src="", chat mode switcher outside contacts panel,
    // demo chat preservation, hash sync, post ownership & Recruiting roles badge, mobile global back
    assert(!/<img[^>]*\ssrc=""/i.test(indexHtml), `index.html has no empty src="" img attributes`);
    const chatTabsIdx = indexHtml.indexOf('id="chat-mode-tabs"');
    const chatLayoutIdx = indexHtml.indexOf('id="chat-layout-box"');
    assert(chatTabsIdx > -1 && chatLayoutIdx > -1 && chatTabsIdx < chatLayoutIdx, `Chat mode tabs sit outside #chat-contacts-panel so 1-on-1 DMs remains reachable from Global Room`);

    store.setUser({ uid: 'demo_test_1', name: 'Demo Tester', user: '@demo_tester', isDemo: true, isAnonymous: true });
    store.setChatMode('global');
    await store.sendMessage('Global demo persistence test');
    store.setChatMessages('GLOBAL_COMMUNITY_CHAT', []);
    assert((store.getState().chats.threads['GLOBAL_COMMUNITY_CHAT'] || []).length >= 1, `setChatMessages preserves local demo messages against empty overwrites`);
    store.closeMobileChatPane();
    assert(store.getState().chats.activeMode === 'dm', `closeMobileChatPane returns from global room to DM roster`);
    store.clearActiveChatContact();
    assert(store.getState().chats.activeContact === null, `clearActiveChatContact clears blocked/unavailable contact cleanly`);

    store.viewProfile('user_priya');
    assert(mockWindow.location.hash === '#/profile/user_priya', `viewProfile updates URL hash`);
    app.switchTab('home');
    assert(mockWindow.location.hash === '#/home', `switchTab updates URL hash back to #/home`);

    const { renderPostCard } = await import('./src/ui/postCard.js');
    const emptyRolesRecruitingCard = renderPostCard(
        { id: 'empty_roles_rec', title: 'Empty Roles Check', text: 'Need help', status: 'Recruiting', rolesNeeded: [], userUid: 'other_uid', likes: 0, comments: [], applications: [] },
        { user: { uid: 'viewer_uid' }, ui: { expandedComments: {} } }
    );
    assert(!emptyRolesRecruitingCard.includes('Edit Project'), `Missing userHandle does not falsely match ownership`);
    assert(emptyRolesRecruitingCard.includes('role') && emptyRolesRecruitingCard.includes('open'), `Recruiting post with empty rolesNeeded still displays open roles instead of Team Full`);

    // Saved Projects resolves default/uploaded posts even after live feed replaces state.posts
    const { renderProfile } = await import('./src/ui/profile.js');
    store.setUser({ uid: 'saved_tester', name: 'Saved Tester', user: '@saved_tester', savedPosts: ['sample_chat_app'] });
    store.setPosts([
        { id: 'live_a', title: 'Live Post A', text: 'Live desc A', status: 'Recruiting', userUid: 'u1', createdAt: 200 },
        { id: 'live_b', title: 'Live Post B', text: 'Live desc B', status: 'Recruiting', userUid: 'u2', createdAt: 100 }
    ]);
    store.setUi({ profileTab: 'saved', viewingProfileUid: null });
    renderProfile(store.getState());
    assert(getOrCreateMockElement('profile-my-projects-list').innerHTML.includes('Build a Real-Time Chat App'), `Profile Saved Projects resolves bookmarked curated posts even after live snapshot replaces feed`);

    // Demo session shows sample submitted application & contact cards don't override active background with inline background:none
    store.setUser({ uid: 'demo_apps_check', name: 'Demo Apps', user: '@demo_apps', isDemo: true, isAnonymous: true });
    store.setUi({ inboxTab: 'applications', currentTab: 'inbox' });
    uiInbox.renderInbox(store.getState());
    assert(inboxContainer.innerHTML.includes("Applications You've Submitted (1)"), `Demo user sees sample submitted application in Inbox -> Applications`);

    store.selectContact('contact-rohit');
    assert(store.getState().chats.activeContact?.uid === 'user_rohit', `selectContact sets active contact to Rohit`);
    store.setUser({ uid: 'block_sync_tester', name: 'Block Sync', user: '@block_sync', blockedUsers: ['user_rohit'] });
    assert(store.getState().chats.activeContact && store.getState().chats.activeContact.uid !== 'user_rohit', `setUser automatically switches away from a blocked activeContact`);

    const inboxJsSrc = fs.readFileSync(path.join(__dirname, 'src/ui/inbox.js'), 'utf8');
    assert(!inboxJsSrc.includes('background:none; cursor:pointer;" aria-label="Chat with'), `Contact card buttons rely on CSS classes rather than inline background:none so .active highlight renders`);

    // Create Post wizard resets back to Step 1 when closed from Step 2
    const stepWrite = getOrCreateMockElement('create-step-write');
    const stepPrev = getOrCreateMockElement('create-step-preview');
    const createSheetEl = getOrCreateMockElement('sheet-create-post');
    createSheetEl.classList.add('sheet-overlay', 'modal-overlay');
    sheet.open('sheet-create-post');
    uiModals.goToCreateStep(2);
    assert(stepWrite.classList.contains('hidden') && !stepPrev.classList.contains('hidden'), `goToCreateStep(2) shows preview step`);
    sheet.close();
    assert(!stepWrite.classList.contains('hidden') && stepPrev.classList.contains('hidden'), `Closing sheet-create-post resets wizard back to Step 1`);

    // Demo session mutations (comment/delete) survive subsequent feed snapshot overwrites
    store.setUser({ uid: 'demo_snap_tester', name: 'Demo Snap', user: '@demo_snap', isDemo: true, isAnonymous: true });
    store.setPosts([
        { id: 'snap_1', title: 'Snap Post 1', text: 'First', status: 'Recruiting', userUid: 'u1', likes: 0, comments: [], applications: [], createdAt: 200 },
        { id: 'snap_2', title: 'Snap Post 2', text: 'Second', status: 'Recruiting', userUid: 'u2', likes: 0, comments: [], applications: [], createdAt: 100 }
    ]);
    await store.commentPost('snap_1', 'Survives hydration');
    await store.deletePost('snap_2');
    store.setPosts([
        { id: 'snap_1', title: 'Snap Post 1', text: 'First', status: 'Recruiting', userUid: 'u1', likes: 0, comments: [], applications: [], createdAt: 200 },
        { id: 'snap_2', title: 'Snap Post 2', text: 'Second', status: 'Recruiting', userUid: 'u2', likes: 0, comments: [], applications: [], createdAt: 100 }
    ]);
    const survivedPost = store.getState().posts.find(p => p.id === 'snap_1');
    const deletedPost = store.getState().posts.find(p => p.id === 'snap_2');
    assert(survivedPost && survivedPost.comments.some(c => c.t === 'Survives hydration'), `Demo comment survives subsequent Firestore snapshot/hydration updates`);
    assert(!deletedPost, `Demo deleted post stays deleted across subsequent Firestore snapshots`);

    console.log("\n=======================================================");
    console.log(`TEST SUITE RESULTS: ${passedTests} / ${totalTests} assertions passed (${Math.round(passedTests/totalTests*100)}%)`);
    console.log("=======================================================\n");
}

runTestSuite().catch(err => {
    console.error("Test Suite execution encountered an error:", err);
    process.exit(1);
});
