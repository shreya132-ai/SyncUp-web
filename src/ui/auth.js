/**
 * src/ui/auth.js
 * 
 * Layer 1 UI Component: Authentication & Demo Mode Controller
 * Handles email/password sign in, registration, Google sign-in, and Demo guest access.
 * Triggers onboarding modal upon new registration.
 */

import {
  signIn,
  signUp,
  signOut,
  signInAnonymously,
  signInWithGooglePopup,
  signInWithGoogleRedirect,
  getGoogleRedirectResult,
  isGoogleRedirectFlagSet,
  clearGoogleRedirectFlag,
  buildGoogleUserProfile,
  getUserProfile,
  saveUserProfile,
  checkUsernameAvailable,
  DEMO_USER_CONFIG
} from '../services/authService.js';
import { setUser, getState } from '../store/store.js';
import { safeUrl } from '../utils/dom.js';
import { showToast } from './toast.js';
import { openOnboarding } from './onboarding.js';

let currentAuthMode = 'login';
let googleAuthPending = false;
let redirectCheckPromise = null;
let anonAuthBlocked = false;

export function isGoogleAuthPending() {
  return googleAuthPending;
}

function setGoogleBtnLoading(isLoading, loadingText = 'Connecting to Google...') {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('btn-google-signin');
  const labelEl = document.getElementById('btn-google-signin-label');
  if (btn) {
    btn.disabled = !!isLoading;
    btn.setAttribute('aria-busy', isLoading ? 'true' : 'false');
  }
  if (labelEl) {
    labelEl.innerText = isLoading ? loadingText : 'Continue with Google';
  }
}

export function openAuthTab(mode) {
  window.SyncUpApp?.navigateTo('auth');
  switchAuthTab(mode);
}

export function switchAuthTab(mode) {
  currentAuthMode = mode;
  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  if (tabLogin) tabLogin.classList.toggle('active', mode === 'login');
  if (tabReg) tabReg.classList.toggle('active', mode === 'register');

  const isReg = (mode === 'register');
  const nameField = document.getElementById('field-reg-name');
  const userField = document.getElementById('field-reg-username');
  const collField = document.getElementById('field-reg-college');
  const confField = document.getElementById('field-reg-confirm');
  const auxRow = document.getElementById('auth-aux-row');
  const submitBtn = document.getElementById('btn-auth-submit');

  if (nameField) nameField.classList.toggle('hidden', !isReg);
  if (userField) userField.classList.toggle('hidden', !isReg);
  if (collField) collField.classList.toggle('hidden', !isReg);
  if (confField) confField.classList.toggle('hidden', !isReg);
  if (auxRow) auxRow.classList.toggle('hidden', isReg);

  const emailLabel = document.getElementById('lbl-auth-email');
  const emailInput = document.getElementById('inp-email');
  if (emailLabel) {
    emailLabel.innerText = isReg ? "Email Address" : "Email or Username";
  }
  if (emailInput) {
    emailInput.placeholder = isReg ? "Enter your email address" : "Enter your email or @username";
  }

  if (submitBtn) submitBtn.innerText = isReg ? 'Create Account' : 'Login';
}

export function togglePasswordVisibility(inputId) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.type = (el.type === 'password') ? 'text' : 'password';
}

export async function continueAsDemoGuest() {
  showToast({ message: "Connecting to SyncUp Demo Session...", icon: "⏳", type: "info" });

  let realUid = null;
  if (!anonAuthBlocked) {
    try {
      const cred = await signInAnonymously();
      if (cred && cred.user) {
        realUid = cred.user.uid;
      }
    } catch (err) {
      const code = String(err?.code || '').replace(/\.+$/, '');
      if (code === 'auth/permission-denied-on-the-service' || code === 'auth/operation-not-allowed') {
        anonAuthBlocked = true;
      }
      console.warn("[Auth] Anonymous Auth notice (local mode active):", err.message);
    }
  }

  const finalUid = realUid || ("demo_" + Date.now().toString(36));

  const demoUser = {
    uid: finalUid,
    isDemo: true,
    isAnonymous: true,
    name: DEMO_USER_CONFIG.name || "Demo Developer (Shreya)",
    user: DEMO_USER_CONFIG.user || "@demo_dev",
    email: "",
    pic: "",
    college: DEMO_USER_CONFIG.college || "Amity University Patna",
    edu: DEMO_USER_CONFIG.edu || "BCA 2nd Sem | Amity University Patna",
    bio: DEMO_USER_CONFIG.bio || "Passionate developer exploring SyncUp Demo Mode.",
    skills: [...(DEMO_USER_CONFIG.skills || ["Java", "Python", "React"])],
    github: DEMO_USER_CONFIG.github || "https://github.com",
    linkedin: DEMO_USER_CONFIG.linkedin || "https://linkedin.com",
    blockedUsers: [],
    hiddenPosts: [],
    savedPosts: []
  };

  setUser(demoUser);
  window.SyncUpApp?.navigateTo('dashboard');
  showToast({ message: `👋 Welcome to SyncUp Demo Mode, ${demoUser.name}!`, icon: "🚀", type: "success" });
}

async function completeGoogleUserSession(result) {
  const user = result?.user;
  if (!user) return false;

  const uid = user.uid;
  let profile = null;
  try {
    profile = await getUserProfile(uid);
  } catch (e) {
    console.warn("[Auth] getUserProfile notice during Google login:", e.message);
  }

  const isNewProfile = !profile;
  let finalUser = profile;

  if (!finalUser) {
    finalUser = buildGoogleUserProfile(user);
    try {
      const avail = await checkUsernameAvailable(finalUser.user, uid);
      if (!avail) {
        finalUser.user = `${finalUser.user}_${uid.slice(0, 4).toLowerCase()}`;
      }
      await saveUserProfile(uid, finalUser);
    } catch (e) {
      console.warn("[Auth] Google profile sync notice:", e.message);
    }
  } else {
    finalUser = {
      ...finalUser,
      pic: finalUser.pic || safeUrl(user.photoURL || ''),
      blockedUsers: Array.isArray(finalUser.blockedUsers) ? finalUser.blockedUsers : [],
      hiddenPosts: Array.isArray(finalUser.hiddenPosts) ? finalUser.hiddenPosts : [],
      savedPosts: Array.isArray(finalUser.savedPosts) ? finalUser.savedPosts : []
    };
  }

  setUser(finalUser);
  window.SyncUpApp?.navigateTo('dashboard');
  showToast({ message: `Welcome, ${finalUser.name}! Signed in via Google.`, icon: "✨", type: "success" });

  if (isNewProfile || result?.additionalUserInfo?.isNewUser) {
    setTimeout(() => {
      openOnboarding();
    }, 400);
  }

  return true;
}

async function handleGoogleAuthError(err) {
  const code = String(err?.code || '').trim().replace(/\.+$/, '');
  const msgLower = String(err?.message || '').toLowerCase();
  if (code === 'auth/popup-blocked') {
    showToast({ message: "Popup blocked by browser. Redirecting to Google Sign-In...", icon: "🔄", type: "info" });
    try {
      await signInWithGoogleRedirect();
      return;
    } catch (redirectErr) {
      showToast({ message: "Google Sign-in redirect failed: " + (redirectErr?.message || 'Unable to redirect.'), icon: "⚠️", type: "error" });
      return;
    }
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    showToast({ message: "Google sign-in was cancelled. Click 'Continue with Google' when ready.", icon: "ℹ️", type: "info" });
    return;
  }

  if (code === 'auth/permission-denied-on-the-service' || msgLower.includes('permission denied on the service')) {
    showToast({
      message: "Google Sign-In blocked by Firebase project 'syncup-web-d3f9b' (Identity Toolkit 403). Verify Identity Toolkit API is enabled and API key Website restrictions allow this URL + syncup-web-d3f9b.firebaseapp.com.",
      icon: "🔒",
      type: "error",
      duration: 9000
    });
    return;
  }

  if (code === 'auth/operation-not-allowed') {
    showToast({
      message: "Google Sign-In provider is not enabled yet in Firebase Console → Authentication → Sign-in method.",
      icon: "🔒",
      type: "error",
      duration: 7000
    });
    return;
  }

  if (code === 'auth/unauthorized-domain') {
    const host = (typeof window !== 'undefined' && window.location?.hostname) ? window.location.hostname : 'this domain';
    showToast({
      message: `Domain '${host}' must be added under Firebase Console → Authentication → Settings → Authorized domains.`,
      icon: "🔒",
      type: "error",
      duration: 7000
    });
    return;
  }

  if (code === 'auth/account-exists-with-different-credential') {
    showToast({
      message: "An account already exists with this email. Sign in using Email & Password below.",
      icon: "ℹ️",
      type: "info",
      duration: 6000
    });
    return;
  }

  if (code === 'auth/operation-not-supported-in-this-environment') {
    showToast({ message: "Google Sign-In requires HTTP/HTTPS hosting (e.g. http://localhost:3000). Loading Demo mode...", icon: "ℹ️", type: "info" });
    continueAsDemoGuest();
    return;
  }

  showToast({ message: "Google Sign-in: " + (err?.message || "Unable to complete sign-in."), icon: "⚠️", type: "error" });
}

export function finalizePendingGoogleRedirect() {
  if (redirectCheckPromise) return redirectCheckPromise;
  const hadPendingRedirect = isGoogleRedirectFlagSet();

  redirectCheckPromise = (async () => {
    if (typeof window === 'undefined' || window.location?.protocol === 'file:' || !window.firebase?.auth) {
      clearGoogleRedirectFlag();
      return null;
    }

    try {
      googleAuthPending = true;
      const result = await getGoogleRedirectResult();
      if (result && result.user) {
        await completeGoogleUserSession(result);
      }
      return result;
    } catch (err) {
      clearGoogleRedirectFlag();
      if (hadPendingRedirect) {
        await handleGoogleAuthError(err);
      } else {
        console.warn("[Auth] Redirect check notice:", err?.message || err);
      }
      return null;
    } finally {
      googleAuthPending = false;
      redirectCheckPromise = null;
      setGoogleBtnLoading(false);
    }
  })();

  return redirectCheckPromise;
}

export async function handleGoogleSignIn() {
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    showToast({ message: "Google Sign-In needs http://localhost:3000 (not file://). Launching Demo Mode...", icon: "🚀", type: "info" });
    continueAsDemoGuest();
    return;
  }

  if (typeof window === 'undefined' || typeof window.firebase === 'undefined' || typeof window.firebase?.auth !== 'function') {
    showToast({ message: "Firebase SDK unavailable offline. Loading Demo mode...", icon: "ℹ️", type: "info" });
    continueAsDemoGuest();
    return;
  }

  if (googleAuthPending) return;
  googleAuthPending = true;
  setGoogleBtnLoading(true);

  try {
    const result = await signInWithGooglePopup();
    await completeGoogleUserSession(result);
  } catch (err) {
    await handleGoogleAuthError(err);
  } finally {
    googleAuthPending = false;
    setGoogleBtnLoading(false);
  }
}

export async function handleAuthSubmit() {
  const emailInp = document.getElementById('inp-email');
  const passInp = document.getElementById('inp-password');
  const btn = document.getElementById('btn-auth-submit');

  let email = emailInp ? emailInp.value.trim() : '';
  const pass = passInp ? passInp.value : '';

  if (!email || !pass) {
    showToast({ message: "Please fill in all required fields.", icon: "⚠️", type: "error" });
    return;
  }
  if (pass.length < 6) {
    showToast({ message: "Password must be at least 6 characters.", icon: "⚠️", type: "error" });
    return;
  }

  btn.disabled = true;
  btn.innerText = currentAuthMode === 'login' ? 'Signing in...' : 'Creating account...';

  // Normalize username login (only in login mode; registration requires a valid email)
  if (currentAuthMode === 'login') {
    if (!email.includes('@') || (email.startsWith('@') && !email.slice(1).includes('@')) || !email.includes('.')) {
      const cleanUser = email.replace(/^@/, '').toLowerCase();
      email = cleanUser + '@syncup.local';
    }
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    btn.disabled = false;
    btn.innerText = 'Create Account';
    showToast({ message: "Please enter a valid email address to register.", icon: "⚠️", type: "error" });
    return;
  }

  if (currentAuthMode === 'login') {
    try {
      const cred = await signIn(email, pass);
      const uid = cred.user.uid;
      const profile = await getUserProfile(uid);
      const finalUser = profile || {
        uid,
        name: cred.user.displayName || email.split('@')[0],
        user: '@' + (cred.user.displayName || email.split('@')[0]).replace(/\s+/g, '_').toLowerCase(),
        email: email,
        college: "Amity University Patna",
        edu: "BCA 2nd Sem | Amity University Patna",
        bio: "Passionate developer looking to collaborate on cool projects.",
        skills: ["Java", "Python", "React", "Git"],
        pic: "",
        blockedUsers: [],
        hiddenPosts: [],
        savedPosts: []
      };

      setUser(finalUser);
      btn.disabled = false;
      btn.innerText = 'Login';
      window.SyncUpApp?.navigateTo('dashboard');
      showToast({ message: "Welcome back, " + finalUser.name + "!", icon: "👋", type: "success" });
    } catch (err) {
      btn.disabled = false;
      btn.innerText = 'Login';
      const code = String(err?.code || '').trim().replace(/\.+$/, '');
      if (code === 'auth/invalid-login-credentials' || code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
        showToast({ 
          message: "Account not found or password incorrect. You can click 'Preview Demo' below to explore instantly.", 
          icon: "🔒", 
          type: "error",
          duration: 5000 
        });
        return;
      }
      if (code === 'auth/permission-denied-on-the-service') {
        showToast({
          message: "Email sign-in is blocked by Firebase project 'syncup-web-d3f9b' API restrictions. Click 'Preview Demo' below to explore instantly.",
          icon: "🔒",
          type: "error",
          duration: 7000
        });
        return;
      }
      showToast({ message: "Login note: " + err.message, icon: "⚠️", type: "error" });
    }
  } else {
    // Register
    const name = (document.getElementById('inp-name')?.value || '').trim();
    let username = (document.getElementById('inp-username')?.value || '').trim();
    const college = (document.getElementById('inp-college')?.value || '').trim();
    const confirmPass = document.getElementById('inp-confirm-password')?.value || '';

    if (!name || !username) {
      btn.disabled = false;
      btn.innerText = 'Create Account';
      showToast({ message: "Please enter your Full Name and Username.", icon: "⚠️", type: "error" });
      return;
    }
    const cleanHandle = username.replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    if (cleanHandle.length < 2) {
      btn.disabled = false;
      btn.innerText = 'Create Account';
      showToast({ message: "Please enter a valid username (at least 2 letters, numbers, or underscores).", icon: "⚠️", type: "error" });
      return;
    }
    if (pass !== confirmPass) {
      btn.disabled = false;
      btn.innerText = 'Create Account';
      showToast({ message: "Passwords do not match.", icon: "⚠️", type: "error" });
      return;
    }
    username = '@' + cleanHandle;

    // Check unique username before registration
    const isAvail = await checkUsernameAvailable(username);
    if (!isAvail) {
      btn.disabled = false;
      btn.innerText = 'Create Account';
      showToast({ message: `Username ${username} is already taken. Please choose another.`, icon: "⚠️", type: "error" });
      return;
    }

    try {
      const cred = await signUp(email, pass);
      const newUser = {
        uid: cred.user.uid,
        name: name,
        user: username,
        email: email,
        college: college || "Amity University Patna",
        edu: (college || "Amity University Patna") + " | BCA 2nd Sem",
        bio: "Passionate developer, always eager to learn and build cool projects.",
        skills: ["Java", "Python", "React", "HTML/CSS", "UI/UX", "Git"],
        pic: "",
        blockedUsers: [],
        hiddenPosts: [],
        savedPosts: []
      };

      setUser(newUser);
      await saveUserProfile(cred.user.uid, newUser);
      btn.disabled = false;
      btn.innerText = 'Create Account';
      window.SyncUpApp?.navigateTo('dashboard');
      showToast({ message: "Account created successfully! Welcome to SyncUp.", icon: "🎉", type: "success" });

      setTimeout(() => {
        openOnboarding();
      }, 400);
    } catch (err) {
      btn.disabled = false;
      btn.innerText = 'Create Account';
      const code = String(err?.code || '').trim().replace(/\.+$/, '');
      if (code === 'auth/permission-denied-on-the-service') {
        showToast({
          message: "Registration is blocked by Firebase project 'syncup-web-d3f9b' API restrictions. Click 'Preview Demo' below to explore instantly.",
          icon: "🔒",
          type: "error",
          duration: 7000
        });
        return;
      }
      showToast({ message: "Registration note: " + err.message, icon: "⚠️", type: "error" });
    }
  }
}

export async function logout() {
  try {
    await signOut();
  } catch (err) {
    console.warn("[Auth] SignOut notice:", err.message);
  }
  setUser(null);
  if (typeof window !== 'undefined') {
    if (window.history && typeof window.history.replaceState === 'function' && window.location) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } else if (window.location) {
      window.location.hash = '';
    }
    window.location.reload();
  }
}
