/**
 * Multi-Tab Concurrency Control for PBAS Reviewer Workflows (Teaching & Non-Teaching).
 *
 * Combines two complementary client-side defenses that pair with backend
 * PostgreSQL `SELECT ... FOR UPDATE`, Forward-Only FSM guards, and Optimistic Locking:
 *
 * 1. Per-tab in-memory version tracker (`getReviewVersion` / `setReviewVersion`):
 *    Intentionally kept in memory (never shared via localStorage) so each tab remembers
 *    the exact `declaration_version` / `non_teaching_appraisals.version` it loaded.
 *    If another tab or device commits an Approve or Reject first, this tab sends its
 *    older `expected_version` and receives HTTP 409 Conflict instead of overwriting.
 *
 * 2. Real-time Cross-Tab Broadcast (`BroadcastChannel` + `storage` fallback):
 *    The moment Tab A commits an Approve or Reject, Tab B immediately receives the event,
 *    records a stale-tab conflict, and triggers the top CrossTabReviewBanner prompting
 *    the reviewer to refresh before clicking any buttons.
 */

const CHANNEL_NAME = "pbas-review-concurrency-sync";
const STORAGE_PING_KEY = "pbas:review-sync:ping";
const TAB_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const reviewVersionMap = new Map();
const remoteConflictMap = new Map();
const seenEventIds = new Set();
const listeners = new Set();

let initialized = false;
let channel = null;

function makeKey(kind, subjectEmail, academicYear) {
  return [
    String(kind || "teaching").trim().toLowerCase(),
    String(subjectEmail || "").trim().toLowerCase(),
    String(academicYear || "").trim(),
  ].join("::");
}

function handleIncomingEvent(evt) {
  if (!evt || typeof evt !== "object") return;
  if (evt.tabId === TAB_ID) return; // Ignore our own broadcasts
  if (evt.eventId && seenEventIds.has(evt.eventId)) return;
  if (evt.eventId) {
    seenEventIds.add(evt.eventId);
    if (seenEventIds.size > 100) {
      const oldest = seenEventIds.values().next().value;
      if (oldest) seenEventIds.delete(oldest);
    }
  }
  const key = makeKey(evt.kind, evt.subjectEmail, evt.academicYear);
  remoteConflictMap.set(key, evt);
  listeners.forEach((fn) => {
    try {
      fn(evt);
    } catch {
      // Never let a single UI subscriber break other subscribers
    }
  });
}

function ensureListening() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (msg) => handleIncomingEvent(msg?.data);
    }
  } catch {
    channel = null;
  }

  try {
    window.addEventListener("storage", (e) => {
      if (e.key !== STORAGE_PING_KEY || !e.newValue) return;
      try {
        handleIncomingEvent(JSON.parse(e.newValue));
      } catch {
        // Ignore malformed storage payload
      }
    });
  } catch {
    // Ignore restricted environments
  }
}

export function getReviewVersion(kind, subjectEmail, academicYear) {
  const key = makeKey(kind, subjectEmail, academicYear);
  return reviewVersionMap.has(key) ? reviewVersionMap.get(key) : undefined;
}

export function setReviewVersion(kind, subjectEmail, academicYear, version) {
  if (version === undefined || version === null) return;
  const num = Number(version);
  if (!Number.isFinite(num) || num < 1) return;
  const key = makeKey(kind, subjectEmail, academicYear);
  reviewVersionMap.set(key, num);
  // Fresh load/update clears any older cross-tab conflict for this exact key if version caught up
  const conflict = remoteConflictMap.get(key);
  if (conflict && conflict.version && num >= Number(conflict.version)) {
    remoteConflictMap.delete(key);
  }
}

export function getRemoteConflict(kind, subjectEmail, academicYear) {
  ensureListening();
  return remoteConflictMap.get(makeKey(kind, subjectEmail, academicYear)) || null;
}

export function clearRemoteConflict(kind, subjectEmail, academicYear) {
  remoteConflictMap.delete(makeKey(kind, subjectEmail, academicYear));
}

export function broadcastReviewDecision({
  kind = "teaching",
  subjectEmail,
  academicYear,
  reviewerRole = "",
  decision = "approved",
  status = "",
  version = null,
} = {}) {
  ensureListening();
  if (!subjectEmail || !academicYear) return;

  const payload = {
    type: "REVIEW_DECISION_COMMITTED",
    eventId: `${TAB_ID}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    tabId: TAB_ID,
    kind,
    subjectEmail: String(subjectEmail).trim().toLowerCase(),
    academicYear: String(academicYear).trim(),
    reviewerRole: String(reviewerRole || "").trim().toLowerCase(),
    decision: decision === "rejected" ? "rejected" : "approved",
    status: String(status || ""),
    version: version != null ? Number(version) : null,
    timestamp: Date.now(),
  };

  try {
    if (channel) channel.postMessage(payload);
  } catch {
    // Fallback below handles delivery
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_PING_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function subscribeToCrossTabReviewEvents(listener) {
  ensureListening();
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
