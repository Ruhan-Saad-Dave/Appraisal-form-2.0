import { apiClient } from "./api";

const BYOK_STORAGE_KEY = "pbas_support_byok_session_v1";

export function getSupportByokSession() {
  try {
    const raw = sessionStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.provider && parsed.apiKey) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function setSupportByokSession(cfg) {
  try {
    if (!cfg || !cfg.apiKey) {
      sessionStorage.removeItem(BYOK_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function clearSupportByokSession() {
  try {
    sessionStorage.removeItem(BYOK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function buildByokHeaders() {
  const cfg = getSupportByokSession();
  if (!cfg || !cfg.provider || !cfg.apiKey) return {};
  const headers = {
    "X-LLM-BYOK-Provider": cfg.provider,
    "X-LLM-BYOK-Key": cfg.apiKey,
  };
  if (cfg.model) headers["X-LLM-BYOK-Model"] = cfg.model;
  return headers;
}

export async function fetchSupportStatus({ portal = "faculty", academicYear = "2026-2027", targetFacultyEmail = "", refresh = false } = {}) {
  const params = new URLSearchParams({ portal, academic_year: academicYear });
  if (targetFacultyEmail) params.set("target_faculty_email", targetFacultyEmail);
  if (refresh) params.set("refresh", "true");
  const { data } = await apiClient.get(`/support-chat/status?${params.toString()}`);
  return data;
}

export async function fetchSupportQuickHelp({ portal = "faculty", academicYear = "2026-2027", sectionCode = "", targetFacultyEmail = "" } = {}) {
  const params = new URLSearchParams({ portal, academic_year: academicYear });
  if (sectionCode) params.set("section_code", sectionCode);
  if (targetFacultyEmail) params.set("target_faculty_email", targetFacultyEmail);
  const { data } = await apiClient.get(`/support-chat/quick-help?${params.toString()}`);
  return data;
}

export async function fetchSupportSession({ portal = "faculty", academicYear = "2026-2027", targetFacultyEmail = "" } = {}) {
  const params = new URLSearchParams({ portal, academic_year: academicYear });
  if (targetFacultyEmail) params.set("target_faculty_email", targetFacultyEmail);
  const { data } = await apiClient.get(`/support-chat/session?${params.toString()}`);
  return data;
}

export async function clearSupportSession({ portal = "faculty", academicYear = "2026-2027", targetFacultyEmail = "" } = {}) {
  const params = new URLSearchParams({ portal, academic_year: academicYear });
  if (targetFacultyEmail) params.set("target_faculty_email", targetFacultyEmail);
  const { data } = await apiClient.delete(`/support-chat/session?${params.toString()}`);
  return data;
}

export async function sendSupportChatMessage({
  message,
  portal = "faculty",
  academicYear = "2026-2027",
  sectionCode = "",
  columnKey = "",
  targetFacultyEmail = "",
  routePath = "",
  voiceUsed = false,
  attachment = null,
}) {
  const formData = new FormData();
  formData.append("message", message);
  formData.append("portal", portal);
  formData.append("academic_year", academicYear);
  if (sectionCode) formData.append("section_code", sectionCode);
  if (columnKey) formData.append("column_key", columnKey);
  if (targetFacultyEmail) formData.append("target_faculty_email", targetFacultyEmail);
  if (routePath) formData.append("route_path", routePath);
  formData.append("voice_used", voiceUsed ? "true" : "false");
  if (attachment) formData.append("attachment", attachment);

  const { data } = await apiClient.post("/support-chat/chat", formData, {
    headers: {
      ...buildByokHeaders(),
    },
    timeout: 60000,
  });
  return data;
}

export async function verifySupportByok({ provider, apiKey, model }) {
  const { data } = await apiClient.post("/support-chat/verify-byok", {
    provider,
    api_key: apiKey,
    model: model || undefined,
  });
  return data;
}

export async function recordAutofillEvent({ portal = "faculty", sectionCode = "", action = "applied", fieldsCount = 0, targetKind = "table_row" }) {
  try {
    await apiClient.post("/support-chat/autofill-event", {
      portal,
      section_code: sectionCode || undefined,
      action,
      fields_count: fieldsCount,
      target_kind: targetKind,
    });
  } catch {
    // non-blocking telemetry
  }
}
