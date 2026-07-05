// sessionStore.js
// Simple in-memory session storage.
//
// PRODUCTION NOTE:
// Sessions live in server RAM. This is fine for a single Render instance,
// but two things to know:
//   1. If the server restarts (deploy, crash, Render free-tier sleep/wake),
//      all in-progress conversations reset to the beginning.
//   2. If you ever scale to more than 1 instance, sessions won't be shared
//      across instances. For this bot's traffic level, a single instance
//      is enough — do NOT enable "multiple instances" on Render for this app.
//
// A stale-session cleanup timer is included so memory doesn't grow forever
// if customers start a chat and never finish it.

const sessions = new Map();

const SESSION_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours of inactivity = expired

function getSession(phone) {
  if (!sessions.has(phone)) {
    sessions.set(phone, {
      step: "NEW",
      data: {},
      lastActivity: Date.now()
    });
  }
  return sessions.get(phone);
}

function updateSession(phone, updates) {
  const current = getSession(phone);
  const updated = { ...current, ...updates, lastActivity: Date.now() };
  sessions.set(phone, updated);
  return updated;
}

function resetSession(phone) {
  sessions.set(phone, { step: "NEW", data: {}, lastActivity: Date.now() });
  return sessions.get(phone);
}

function cleanupStaleSessions() {
  const now = Date.now();
  let removed = 0;
  for (const [phone, session] of sessions.entries()) {
    if (now - (session.lastActivity || 0) > SESSION_TTL_MS) {
      sessions.delete(phone);
      removed++;
    }
  }
  if (removed > 0) {
    console.log(`[sessionStore] Cleaned up ${removed} stale session(s).`);
  }
}

// Run cleanup every 6 hours
setInterval(cleanupStaleSessions, 6 * 60 * 60 * 1000).unref();

module.exports = {
  getSession,
  updateSession,
  resetSession
};
