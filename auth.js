// Sign-in and the link to your bot, through Firebase. Nothing secret belongs in this file.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, collection, onSnapshot, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Optional: paste your Firebase config here so new devices do not ask for it. These values are public identifiers,
// not passwords. Example: { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." }
const FILE_CONFIG = null;

const KEYS = ["apiKey", "authDomain", "projectId", "appId"];
let auth, db, pub = null;

export function savedConfig() {
  if (FILE_CONFIG) return FILE_CONFIG;
  try { return JSON.parse(localStorage.getItem("firebase-config")); } catch { return null; }
}
/** Accepts the whole snippet from the Firebase console and picks out the four values. */
export function saveConfig(text) {
  const c = {};
  for (const k of KEYS) { const m = text.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`)); if (!m) throw new Error(`${k} is missing. Copy the whole firebaseConfig block`); c[k] = m[1]; }
  localStorage.setItem("firebase-config", JSON.stringify(c));
}
export function forgetConfig() { localStorage.removeItem("firebase-config"); location.reload(); }

export function start(onUser) {
  const app = initializeApp(savedConfig()); auth = getAuth(app); db = getFirestore(app); onAuthStateChanged(auth, onUser);
}
export async function signIn() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, p); } catch (e) {
    const m = { "auth/unauthorized-domain": `Add ${location.hostname} under Authentication, Settings, Authorized domains in Firebase`, "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups for this page",
      "auth/popup-closed-by-user": "Sign-in was cancelled", "auth/operation-not-allowed": "Turn on Google under Authentication, Sign-in method in Firebase", "auth/configuration-not-found": "Turn on Authentication and the Google sign-in method in Firebase" };
    throw new Error(m[e.code] || `Sign-in failed (${e.code || e.message})`);
  }
}
export const leave = () => signOut(auth);

export function listen(onState, onHistory, onChart, onError) {
  const a = onSnapshot(doc(db, "state", "now"), { includeMetadataChanges: true }, s => { const d = s.data(); if (d) pub = d.pub; onState(d || null, s.metadata.fromCache); }, onError);
  const b = onSnapshot(doc(db, "state", "history"), s => onHistory(s.data() || null), onError);
  const c = onSnapshot(doc(db, "state", "chart"), s => onChart(s.data() || null), () => { });
  return () => { a(); b(); c(); };
}

async function seal(id, secret) {
  if (!pub) throw new Error("Your bot server is not online yet");
  const key = await crypto.subtle.importKey("spki", Uint8Array.from(atob(pub), c => c.charCodeAt(0)), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const out = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, key, new TextEncoder().encode(JSON.stringify({ id, ...secret })));
  return btoa(String.fromCharCode(...new Uint8Array(out)));
}
/** Sends one command and resolves with the server's own answer. Never reports success on the phone's word alone. */
export async function send(type, data, { secret = false, wait = 25000 } = {}) {
  const ref = doc(collection(db, "commands")), body = { type, at: serverTimestamp() };
  if (secret) body.sealed = await seal(ref.id, data); else body.data = data || {};
  let stop, timer;
  const answer = new Promise((ok, no) => {
    timer = setTimeout(() => no(new Error("Your bot server has not answered. Check that it is running")), wait);
    stop = onSnapshot(doc(db, "acks", ref.id), s => { const a = s.data(); if (a) a.ok ? ok(a.msg) : no(new Error(a.msg)); }, no);
  });
  answer.catch(() => { });
  try {
    // a transaction needs a live connection, so an old command can never be queued on the phone and sent later
    await Promise.race([runTransaction(db, async t => { t.set(ref, body); }), answer]);
    return await answer;
  } catch (e) {
    if (e.code === "permission-denied") throw new Error("This Google account is not allowed to use the bot");
    if (e.code) throw new Error("No connection to Firebase"); throw e;
  } finally { clearTimeout(timer); stop(); }
}
