/**
 * src/services/authService.js
 * 
 * Layer 3: Authentication & User Profile Data Service
 * Wraps Firebase Auth methods and Firestore user profile queries/mutations.
 * Security Hardening:
 * - Public user profile (/users/{userId}) excludes private email to prevent privacy leaks.
 * - Sensitive private information is stored in private subdoc (/users/{userId}/private/account).
 * - Username uniqueness is tracked via /usernames/{handle}.
 */

import { getAuth, getDb } from './firebase.js';
import { uploadImage } from './storageService.js';
import { safeUrl } from '../utils/dom.js';

export const DEMO_USER_CONFIG = {
  uid: "guest_demo_user",
  name: "Demo Developer (Shreya)",
  user: "@demo_dev",
  pic: "",
  college: "Amity University Patna",
  edu: "BCA 2nd Sem | Amity University Patna",
  bio: "Passionate developer exploring SyncUp Demo Mode. Looking for teammates to build cool projects!",
  skills: ["Java", "Python", "React", "HTML/CSS", "UI/UX", "Git"],
  github: "https://github.com",
  linkedin: "https://linkedin.com",
  blockedUsers: [],
  hiddenPosts: []
};

const GOOGLE_REDIRECT_FLAG = 'syncup_google_redirect_pending';

function resolveAuth() {
  const auth = getAuth();
  if (auth) return auth;
  if (typeof window !== 'undefined' && typeof window.firebase?.auth === 'function') {
    return window.firebase.auth();
  }
  return null;
}

export function isGoogleRedirectFlagSet() {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(GOOGLE_REDIRECT_FLAG) === '1';
  } catch (e) {
    return false;
  }
}

export function clearGoogleRedirectFlag() {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG);
  } catch (e) {}
}

export function createGoogleAuthProvider() {
  const ProviderCtor = typeof window !== 'undefined' ? window.firebase?.auth?.GoogleAuthProvider : null;
  if (typeof ProviderCtor !== 'function') {
    throw new Error("Google Auth provider is unavailable.");
  }
  const provider = new ProviderCtor();
  if (typeof provider.addScope === 'function') {
    provider.addScope('email');
    provider.addScope('profile');
  }
  if (typeof provider.setCustomParameters === 'function') {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  return provider;
}

export function buildGoogleUserProfile(firebaseUser) {
  const rawName = (firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || 'Google Developer').trim();
  const baseHandle = rawName.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'developer';
  return {
    uid: firebaseUser.uid,
    name: rawName,
    user: '@' + baseHandle,
    email: firebaseUser.email || '',
    college: "Amity University Patna",
    edu: "BCA 2nd Sem | Amity University Patna",
    bio: "Passionate developer looking to build great projects.",
    skills: ["JavaScript", "React", "Git"],
    pic: safeUrl(firebaseUser.photoURL || ''),
    github: "",
    linkedin: "",
    blockedUsers: [],
    hiddenPosts: [],
    savedPosts: []
  };
}

export async function signInWithGooglePopup() {
  const auth = resolveAuth();
  if (!auth || typeof auth.signInWithPopup !== 'function') {
    throw new Error("Auth service unavailable");
  }
  if (typeof auth.useDeviceLanguage === 'function') auth.useDeviceLanguage();
  const provider = createGoogleAuthProvider();
  return await auth.signInWithPopup(provider);
}

export async function signInWithGoogleRedirect() {
  const auth = resolveAuth();
  if (!auth || typeof auth.signInWithRedirect !== 'function') {
    throw new Error("Google Redirect Auth unavailable");
  }
  if (typeof auth.useDeviceLanguage === 'function') auth.useDeviceLanguage();
  const provider = createGoogleAuthProvider();
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(GOOGLE_REDIRECT_FLAG, '1');
  } catch (e) {}
  return await auth.signInWithRedirect(provider);
}

export async function getGoogleRedirectResult() {
  const auth = resolveAuth();
  if (!auth || typeof auth.getRedirectResult !== 'function') return null;
  const result = await auth.getRedirectResult();
  clearGoogleRedirectFlag();
  return result;
}

export async function signInAnonymously() {
  const auth = getAuth();
  if (!auth) throw new Error("Auth service unavailable");
  return await auth.signInAnonymously();
}

export async function signIn(email, password) {
  const auth = getAuth();
  if (!auth) throw new Error("Auth service unavailable");
  return await auth.signInWithEmailAndPassword(email, password);
}

export async function signUp(email, password) {
  const auth = getAuth();
  if (!auth) throw new Error("Auth service unavailable");
  return await auth.createUserWithEmailAndPassword(email, password);
}

export async function signOut() {
  const auth = getAuth();
  if (auth && auth.currentUser) {
    await auth.signOut();
  }
}

export function onAuthStateChanged(callback) {
  const auth = getAuth();
  if (!auth || typeof auth.onAuthStateChanged !== 'function') {
    callback(null);
    return () => {};
  }
  return auth.onAuthStateChanged(callback);
}

export async function getUserProfile(userId) {
  const db = getDb();
  if (!db || !userId) return null;

  try {
    const userDoc = await db.collection("users").doc(userId).get();
    if (!userDoc.exists) return null;

    let profile = { uid: userId, ...userDoc.data() };

    // Fetch private info (email) if requesting own profile
    const auth = getAuth();
    if (auth && auth.currentUser && auth.currentUser.uid === userId) {
      try {
        const privDoc = await db.collection("users").doc(userId).collection("private").doc("account").get();
        if (privDoc.exists && privDoc.data().email) {
          profile.email = privDoc.data().email;
        } else if (auth.currentUser.email) {
          profile.email = auth.currentUser.email;
        }
      } catch (e) {
        if (auth.currentUser.email) profile.email = auth.currentUser.email;
      }
    }

    return profile;
  } catch (err) {
    console.warn("[authService] getUserProfile note:", err.message);
    return null;
  }
}

export async function saveUserProfile(userId, profileData) {
  const db = getDb();
  const auth = getAuth();
  if (!db || !userId || userId === DEMO_USER_CONFIG.uid || !auth || !auth.currentUser) return;

  const dataToSave = { ...profileData };

  // Storage rules enforce avatars/{uid}.jpg
  if (dataToSave.pic && dataToSave.pic.startsWith('data:')) {
    dataToSave.pic = await uploadImage(dataToSave.pic, `avatars/${userId}.jpg`);
  } else if (dataToSave.pic) {
    dataToSave.pic = safeUrl(dataToSave.pic);
  }

  // Separate private email to prevent privacy leaks in public profile
  const email = dataToSave.email;
  delete dataToSave.email;

  // Save public profile
  await db.collection("users").doc(userId).set(dataToSave, { merge: true });

  // Save private account doc (accessible only by the owner)
  if (email) {
    try {
      await db.collection("users").doc(userId).collection("private").doc("account").set({
        email: email,
        updatedAt: (typeof window !== 'undefined' && window.firebase?.firestore?.FieldValue) 
          ? window.firebase.firestore.FieldValue.serverTimestamp() 
          : new Date().toISOString()
      }, { merge: true });
    } catch (e) {
      console.warn("[authService] Private email save notice:", e.message);
    }
  }

  // Maintain username uniqueness mapping (/usernames/{handle})
  if (dataToSave.user) {
    const cleanHandle = dataToSave.user.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase().trim();
    if (cleanHandle) {
      try {
        await db.collection("usernames").doc(cleanHandle).set({
          uid: userId,
          handle: dataToSave.user
        }, { merge: true });
      } catch (e) {
        console.warn("[authService] Username claim notice:", e.message);
      }
    }
  }
}

/**
 * Checks whether a given handle is available for claiming during registration.
 * Returns true if available, false if already taken by another user.
 */
export async function checkUsernameAvailable(handle, currentUid = null) {
  const db = getDb();
  if (!db || !handle) return true;

  const cleanHandle = handle.replace(/^@/, '').toLowerCase().trim();
  if (!cleanHandle) return true;

  try {
    const doc = await db.collection("usernames").doc(cleanHandle).get();
    if (!doc.exists) return true;
    const data = doc.data();
    if (currentUid && data.uid === currentUid) return true;
    return false;
  } catch (err) {
    return true;
  }
}
