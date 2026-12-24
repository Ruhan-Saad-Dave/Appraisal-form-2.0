import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  clearSupportByokSession,
  clearSupportSession,
  fetchSupportQuickHelp,
  fetchSupportSession,
  fetchSupportStatus,
  getSupportByokSession,
  recordAutofillEvent,
  sendSupportChatMessage,
  setSupportByokSession,
  verifySupportByok,
} from "../services/supportChatService";
import { useVoiceInput } from "../hooks/useVoiceInput";

const REVIEWER_ROLES = new Set([
  "hod",
  "center_head",
  "director",
  "dean",
  "vc",
  "registrar",
  "admin",
  "super_admin",
]);

function readAuthSnapshot() {
  const token = sessionStorage.getItem("accessToken") || sessionStorage.getItem("token");
  const role = String(sessionStorage.getItem("role") || sessionStorage.getItem("appraisalRole") || "faculty")
    .trim()
    .toLowerCase();
  const academicYear = sessionStorage.getItem("academicYear") || "2026-2027";
  return { isAuthenticated: Boolean(token), role, academicYear };
}

/**
 * Try DOM-safe draft remark fill for Higher-Authority review dashboards when no
 * custom React state listener handled the reviewer_remark event.
 */
function tryFillVisibleReviewerRemarkTextarea(remarkText) {
  if (!remarkText || typeof document === "undefined") return false;
  const textareas = Array.from(document.querySelectorAll("textarea")).filter((el) => {
    if (el.disabled || el.readOnly) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const hint = `${el.placeholder || ""} ${el.name || ""} ${el.id || ""} ${el.getAttribute("aria-label") || ""}`.toLowerCase();
    return hint.includes("remark") || hint.includes("comment") || hint.includes("feedback") || hint.includes("review");
  });
  const target = textareas[0];
  if (!target) return false;

  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
  if (nativeSetter) {
    nativeSetter.call(target, remarkText);
  } else {
    target.value = remarkText;
  }
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.style.borderColor = "#f59e0b";
  target.style.boxShadow = "0 0 0 3px rgba(245, 158, 11, 0.25)";
  target.dataset.aiFilled = "true";
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  return true;
}

export default function SupportChatWidget() {
  const location = useLocation();
  const [auth, setAuth] = useState(readAuthSnapshot);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("chat"); // "chat" | "faq"
  const [modePortal, setModePortal] = useState("faculty"); // "faculty" | "reviewer"
  const [status, setStatus] = useState(null);
  const [quickHelp, setQuickHelp] = useState(null);
  const [messages, setMessages] = useState([]);
  const [latestAutofill, setLatestAutofill] = useState(null);
  const [autofillBanner, setAutofillBanner] = useState("");
  const [input, setInput] = useState("");
  const [taggedSection, setTaggedSection] = useState("");
  const [taggedColumn, setTaggedColumn] = useState("");
  const [voiceUsedThisTurn, setVoiceUsedThisTurn] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Optional Session BYOK (Staging / Admin testing only, zero DB persistence)
  const [byokOpen, setByokOpen] = useState(false);
  const [byokSession, setByokSession] = useState(() => getSupportByokSession());
  const [byokProvider, setByokProvider] = useState("gemini");
  const [byokKey, setByokKey] = useState("");
  const [byokModel, setByokModel] = useState("");
  const [byokMsg, setByokMsg] = useState("");
  const [byokTesting, setByokTesting] = useState(false);

  const bottomRef = useRef(null);
  const fileRef = useRef(null);

  const isAuthPage = ["/login", "/signup", "/reset-password", "/"].includes(location.pathname);

  useEffect(() => {
    const sync = () => {
      const snap = readAuthSnapshot();
      setAuth(snap);
      if (REVIEWER_ROLES.has(snap.role) && snap.role !== "faculty") {
        setModePortal((prev) => (prev === "faculty" ? "reviewer" : prev));
      } else {
        setModePortal("faculty");
      }
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("academicYearChanged", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("academicYearChanged", sync);
    };
  }, [location.pathname]);

  const canSwitchReviewerMode = REVIEWER_ROLES.has(auth.role);
  const effectivePortal = canSwitchReviewerMode ? modePortal : "faculty";
  const llmAvailable = Boolean(status?.available) || Boolean(byokSession?.apiKey && status?.byok_allowed);

  const refreshContext = useCallback(async () => {
    if (!auth.isAuthenticated || isAuthPage) return;
    try {
      const [st, qh] = await Promise.all([
        fetchSupportStatus({ portal: effectivePortal, academicYear: auth.academicYear }),
        fetchSupportQuickHelp({ portal: effectivePortal, academicYear: auth.academicYear }),
      ]);
      setStatus(st);
      setQuickHelp(qh);
    } catch {
      setStatus({ available: false, reason: "AI features are not available right now." });
    }
  }, [auth.isAuthenticated, auth.academicYear, effectivePortal, isAuthPage]);

  useEffect(() => {
    if (!auth.isAuthenticated || isAuthPage) return;
    refreshContext();
    const timer = setInterval(refreshContext, 45000);
    return () => clearInterval(timer);
  }, [auth.isAuthenticated, isAuthPage, refreshContext]);

  // Load cross-session persisted (PII-scrubbed) chat when opened or portal mode changes
  useEffect(() => {
    if (!open || !auth.isAuthenticated || isAuthPage) return;
    let active = true;
    fetchSupportSession({ portal: effectivePortal, academicYear: auth.academicYear })
      .then((res) => {
        if (active && Array.isArray(res?.messages)) {
          setMessages(res.messages);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, auth.isAuthenticated, auth.academicYear, effectivePortal, isAuthPage]);

  useEffect(() => {
    if (open && activeTab === "chat") {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, latestAutofill, open, activeTab]);

  const voice = useVoiceInput({
    onTranscript: (text) => {
      setInput((prev) => (prev ? `${prev} ${text}` : text));
      setVoiceUsedThisTurn(true);
    },
  });

  if (!auth.isAuthenticated || isAuthPage) return null;

  async function handleSend(e) {
    e?.preventDefault?.();
    const trimmed = input.trim();
    if (!trimmed || loading || !llmAvailable) return;

    setError("");
    setAutofillBanner("");
    setLoading(true);

    const optimisticUser = {
      role: "user",
      content: attachment ? `${trimmed} [Attached: ${attachment.name}]` : trimmed,
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setInput("");

    try {
      const res = await sendSupportChatMessage({
        message: trimmed,
        portal: effectivePortal,
        academicYear: auth.academicYear,
        sectionCode: taggedSection,
        columnKey: taggedColumn,
        routePath: location.pathname,
        voiceUsed: voiceUsedThisTurn,
        attachment,
      });
      setAttachment(null);
      setVoiceUsedThisTurn(false);
      if (fileRef.current) fileRef.current.value = "";

      if (Array.isArray(res?.messages)) {
        setMessages(res.messages);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: res?.reply || "Done.", guidance_points: res?.guidance_points || [] },
        ]);
      }
      setLatestAutofill(res?.autofill || null);
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Something went wrong while processing your AI request. Please try again or contact the administrator.";
      setError(msg);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  }

  async function handleClearChat() {
    setError("");
    setLatestAutofill(null);
    setAutofillBanner("");
    try {
      await clearSupportSession({ portal: effectivePortal, academicYear: auth.academicYear });
      setMessages([]);
    } catch {
      setError("Could not clear chat history right now.");
    }
  }

  async function handleApplyAutofill(autofill) {
    if (!autofill || !autofill.fields) return;
    let handledByForm = false;

    const eventDetail = {
      ...autofill,
      markHandled: () => {
        handledByForm = true;
      },
    };
    window.dispatchEvent(new CustomEvent("pbas:support-autofill", { detail: eventDetail }));

    if (!handledByForm && autofill.target_kind === "reviewer_remark" && autofill.fields.remark) {
      handledByForm = tryFillVisibleReviewerRemarkTextarea(autofill.fields.remark);
    }

    const fieldCount = Object.keys(autofill.fields || {}).length;
    recordAutofillEvent({
      portal: effectivePortal,
      sectionCode: autofill.section_code || "",
      action: "applied",
      fieldsCount: fieldCount,
      targetKind: autofill.target_kind || "table_row",
    });

    if (handledByForm) {
      setAutofillBanner(
        "✨ Applied to your form with an 'AI-Filled — Verify' marker. Please inspect, edit if needed, and click Save."
      );
    } else {
      try {
        const textSummary = Object.entries(autofill.fields)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n");
        await navigator.clipboard?.writeText(textSummary);
        setAutofillBanner(
          "✨ Draft values copied to clipboard (open the target form section to apply directly with the AI-Filled marker)."
        );
      } catch {
        setAutofillBanner("✨ Open the target section on your form, then click Apply again to auto-fill directly.");
      }
    }
  }

  async function handleConnectByok(e) {
    e.preventDefault();
    if (!byokKey.trim()) return;
    setByokTesting(true);
    setByokMsg("");
    try {
      const res = await verifySupportByok({ provider: byokProvider, apiKey: byokKey.trim(), model: byokModel.trim() });
      const cfg = { provider: byokProvider, apiKey: byokKey.trim(), model: res?.model || byokModel.trim() };
      setSupportByokSession(cfg);
      setByokSession(cfg);
      setByokKey("");
      setByokMsg(`Connected (${cfg.provider}) for this browser tab only.`);
      setByokOpen(false);
    } catch (err) {
      setByokMsg(err?.response?.data?.detail || "Could not verify API key.");
    } finally {
      setByokTesting(false);
    }
  }

  return (
    <>
      {/* Floating Support AI Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open PBAS Support Assistant"
        title={llmAvailable ? "PBAS Support & Auto-Fill Assistant" : "PBAS Quick Help & Support (AI offline)"}
        style={{
          position: "fixed",
          bottom: 22,
          right: 22,
          zIndex: 1100,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "11px 16px",
          borderRadius: 999,
          border: "none",
          cursor: "pointer",
          color: "#ffffff",
          fontWeight: 600,
          fontSize: 13,
          background: llmAvailable
            ? "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)"
            : "linear-gradient(135deg, #475569 0%, #334155 100%)",
          boxShadow: "0 10px 28px rgba(15, 23, 42, 0.28)",
        }}
      >
        <span style={{ fontSize: 16 }}>{open ? "✕" : "✨"}</span>
        <span>{open ? "Close Assistant" : "PBAS Assistant"}</span>
      </button>

      {/* Drawer */}
      {open && (
        <div
          role="dialog"
          aria-label="PBAS Support Assistant"
          style={{
            position: "fixed",
            bottom: 76,
            right: 22,
            width: "min(410px, calc(100vw - 28px))",
            height: "min(590px, calc(100vh - 104px))",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 16,
            boxShadow: "0 24px 64px rgba(15, 23, 42, 0.25)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 1099,
            fontFamily: "inherit",
            color: "#0f172a",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: "12px 14px",
              background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
              color: "#f8fafc",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  <span>PBAS Support Assistant</span>
                  <span
                    style={{
                      fontSize: 10,
                      padding: "2px 7px",
                      borderRadius: 999,
                      background: llmAvailable ? "rgba(34,197,94,0.22)" : "rgba(245,158,11,0.22)",
                      color: llmAvailable ? "#86efac" : "#fde68a",
                    }}
                  >
                    {byokSession?.apiKey ? `BYOK: ${byokSession.provider}` : llmAvailable ? "AI Online" : "AI Offline"}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>
                  Scoped to: <strong>{status?.form_label || quickHelp?.form_label || "Your Assigned Form"}</strong>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {activeTab === "chat" && messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    title="Permanently clear saved chat history"
                    style={{
                      fontSize: 11,
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid rgba(255,255,255,0.22)",
                      background: "transparent",
                      color: "#e2e8f0",
                      cursor: "pointer",
                    }}
                  >
                    Clear Chat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "#cbd5e1",
                    fontSize: 16,
                    cursor: "pointer",
                    padding: "2px 6px",
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Mode & Tab Bar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10, gap: 6 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setActiveTab("chat")}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "5px 10px",
                    borderRadius: 8,
                    border: "none",
                    cursor: "pointer",
                    background: activeTab === "chat" ? "#3b82f6" : "rgba(255,255,255,0.12)",
                    color: "#ffffff",
                  }}
                >
                  AI Chat & Auto-Fill
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("faq")}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "5px 10px",
                    borderRadius: 8,
                    border: "none",
                    cursor: "pointer",
                    background: activeTab === "faq" ? "#3b82f6" : "rgba(255,255,255,0.12)",
                    color: "#ffffff",
                  }}
                >
                  Quick-Help FAQ
                </button>
              </div>

              {canSwitchReviewerMode && (
                <select
                  aria-label="Assistant mode"
                  value={effectivePortal}
                  onChange={(e) => {
                    setModePortal(e.target.value);
                    setLatestAutofill(null);
                  }}
                  style={{
                    fontSize: 11,
                    padding: "4px 6px",
                    borderRadius: 6,
                    background: "#1e293b",
                    color: "#f8fafc",
                    border: "1px solid rgba(255,255,255,0.22)",
                  }}
                >
                  <option value="reviewer">Reviewer Mode</option>
                  <option value="faculty">Self-Appraisal</option>
                </select>
              )}
            </div>
          </div>

          {/* Body */}
          {activeTab === "faq" ? (
            <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10, background: "#f8fafc" }}>
              <div style={{ fontSize: 12, color: "#475569", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "8px 10px", borderRadius: 8 }}>
                Live guidelines for <strong>{quickHelp?.form_label || "your assigned form"}</strong>
                {quickHelp?.is_dynamic_form ? " (synced live with Dynamic Form schema)." : "."} Always available even when the AI server is offline.
              </div>
              {(quickHelp?.faqs || []).map((f, idx) => (
                <div key={idx} style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1e293b" }}>{f.question}</div>
                  <div style={{ fontSize: 12, color: "#475569", marginTop: 4, lineHeight: 1.5 }}>{f.answer}</div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* Messages */}
              <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10, background: "#f8fafc" }}>
                {!llmAvailable && (
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: 10,
                      background: "#fffbeb",
                      border: "1px solid #fcd34d",
                      color: "#92400e",
                      fontSize: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>AI features are not available right now.</strong>
                    <div style={{ marginTop: 4 }}>
                      The assistant will activate automatically when the Local LLM server is online. Meanwhile, you can browse form-specific guidance in the{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("faq")}
                        style={{ background: "none", border: "none", color: "#1d4ed8", textDecoration: "underline", cursor: "pointer", padding: 0, fontWeight: 600 }}
                      >
                        Quick-Help FAQ tab
                      </button>
                      .
                    </div>
                    {status?.byok_allowed && (
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          onClick={() => setByokOpen((v) => !v)}
                          style={{
                            fontSize: 11,
                            padding: "4px 9px",
                            borderRadius: 6,
                            border: "1px solid #d97706",
                            background: "#ffffff",
                            color: "#92400e",
                            cursor: "pointer",
                            fontWeight: 600,
                          }}
                        >
                          {byokOpen ? "Hide Test API Key" : "Staging Tester: Use Temporary BYOK Key"}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {byokOpen && status?.byok_allowed && (
                  <form onSubmit={handleConnectByok} style={{ padding: 10, borderRadius: 10, background: "#ffffff", border: "1px solid #cbd5e1", display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#1e293b" }}>
                      Temporary Session Key (stored in tab memory only, never saved to DB)
                    </div>
                    <select value={byokProvider} onChange={(e) => setByokProvider(e.target.value)} style={{ fontSize: 12, padding: 6, borderRadius: 6, border: "1px solid #cbd5e1" }}>
                      <option value="gemini">Google Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="groq">Groq</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                    <input
                      type="password"
                      value={byokKey}
                      onChange={(e) => setByokKey(e.target.value)}
                      placeholder="Paste personal API key"
                      style={{ fontSize: 12, padding: 6, borderRadius: 6, border: "1px solid #cbd5e1" }}
                    />
                    <input
                      type="text"
                      value={byokModel}
                      onChange={(e) => setByokModel(e.target.value)}
                      placeholder="Optional model override"
                      style={{ fontSize: 12, padding: 6, borderRadius: 6, border: "1px solid #cbd5e1" }}
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="submit" disabled={byokTesting} style={{ flex: 1, fontSize: 12, padding: "6px 10px", borderRadius: 6, border: "none", background: "#2563eb", color: "#fff", cursor: "pointer" }}>
                        {byokTesting ? "Verifying…" : "Verify & Connect"}
                      </button>
                      {byokSession?.apiKey && (
                        <button
                          type="button"
                          onClick={() => {
                            clearSupportByokSession();
                            setByokSession(null);
                          }}
                          style={{ fontSize: 11, padding: "6px 8px", borderRadius: 6, border: "1px solid #ef4444", background: "#fff", color: "#dc2626", cursor: "pointer" }}
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                    {byokMsg && <div style={{ fontSize: 11, color: "#334155" }}>{byokMsg}</div>}
                  </form>
                )}

                {llmAvailable && messages.length === 0 && (
                  <div style={{ textAlign: "center", padding: "18px 8px", color: "#64748b", fontSize: 12, lineHeight: 1.5 }}>
                    <div style={{ fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                      {effectivePortal === "reviewer"
                        ? "Higher-Authority Review Assistant"
                        : "How can I help with your appraisal?"}
                    </div>
                    {effectivePortal === "reviewer"
                      ? "Ask about verification badges, review workflows, or dictate draft remarks to auto-fill with an AI-Filled verification marker."
                      : "Ask what belongs in any table, speak or type your activity details to auto-fill a marked draft row, or attach an academic PDF/DOCX."}
                    <div style={{ fontSize: 10.5, color: "#94a3b8", marginTop: 8 }}>
                      Privacy: Personal emails, phone numbers, IDs, and secrets are automatically scrubbed before chat history is saved.
                    </div>
                  </div>
                )}

                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                      maxWidth: "88%",
                      padding: "9px 12px",
                      borderRadius: m.role === "user" ? "12px 12px 3px 12px" : "12px 12px 12px 3px",
                      background: m.role === "user" ? "linear-gradient(135deg, #2563eb, #1d4ed8)" : "#ffffff",
                      color: m.role === "user" ? "#ffffff" : "#0f172a",
                      border: m.role === "user" ? "none" : "1px solid #e2e8f0",
                      fontSize: 12.5,
                      lineHeight: 1.5,
                    }}
                  >
                    <div>{m.content}</div>
                    {Array.isArray(m.guidance_points) && m.guidance_points.length > 0 && (
                      <ul style={{ margin: "6px 0 0 16px", padding: 0, fontSize: 11.5, color: "#334155" }}>
                        {m.guidance_points.map((pt, pIdx) => (
                          <li key={pIdx} style={{ marginTop: 2 }}>{pt}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}

                {/* Marked AI Auto-Fill Preview Card */}
                {latestAutofill && latestAutofill.fields && Object.keys(latestAutofill.fields).length > 0 && (
                  <div
                    style={{
                      background: "#fffbeb",
                      border: "1.5px solid #f59e0b",
                      borderRadius: 12,
                      padding: "10px 12px",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span style={{ fontWeight: 700, color: "#92400e" }}>✨ {latestAutofill.label || "AI-Suggested Draft"}</span>
                      <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 999, background: "#fef3c7", color: "#b45309", fontWeight: 600 }}>
                        AI-Filled — Verify
                      </span>
                    </div>
                    <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 3, color: "#1e293b", fontSize: 11.5 }}>
                      {Object.entries(latestAutofill.fields).map(([k, v]) => (
                        <div key={k}>
                          <strong style={{ textTransform: "capitalize" }}>{k.replace(/_/g, " ")}:</strong> {String(v)}
                        </div>
                      ))}
                    </div>
                    {(latestAutofill.warnings || []).map((w, wi) => (
                      <div key={wi} style={{ marginTop: 5, fontSize: 11, color: "#b45309" }}>⚠ {w}</div>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleApplyAutofill(latestAutofill)}
                      style={{
                        marginTop: 8,
                        width: "100%",
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: "none",
                        background: "#d97706",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      ✨ Apply to Form (Marked as AI-Filled)
                    </button>
                  </div>
                )}

                {autofillBanner && (
                  <div style={{ padding: "8px 10px", borderRadius: 8, background: "#ecfdf5", border: "1px solid #6ee7b7", color: "#065f46", fontSize: 11.5 }}>
                    {autofillBanner}
                  </div>
                )}

                {loading && (
                  <div style={{ alignSelf: "flex-start", padding: "8px 12px", borderRadius: 10, background: "#e2e8f0", color: "#475569", fontSize: 12 }}>
                    Thinking…
                  </div>
                )}
                {error && (
                  <div style={{ padding: "8px 10px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 11.5 }}>
                    {error}
                  </div>
                )}
                {voice.voiceError && (
                  <div style={{ fontSize: 11, color: "#b91c1c" }}>{voice.voiceError}</div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Input Bar */}
              <form
                onSubmit={handleSend}
                style={{
                  padding: "10px 10px 12px",
                  borderTop: "1px solid #e2e8f0",
                  background: "#ffffff",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {attachment && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, background: "#eff6ff", color: "#1e40af", padding: "4px 8px", borderRadius: 6 }}>
                    <span>📎 {attachment.name} (ephemeral — not saved to DB)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachment(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                      style={{ background: "none", border: "none", color: "#1e40af", cursor: "pointer", fontWeight: 700 }}
                    >
                      ✕
                    </button>
                  </div>
                )}
                {/* Table & Column Tagging Bar (populated live from user's authorized form schema) */}
                {Array.isArray(quickHelp?.sections_summary) && quickHelp.sections_summary.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    <select
                      aria-label="Tag a form table or section"
                      value={taggedSection}
                      onChange={(e) => {
                        setTaggedSection(e.target.value);
                        setTaggedColumn("");
                      }}
                      style={{
                        flex: 1,
                        minWidth: 135,
                        fontSize: 11,
                        padding: "4px 6px",
                        borderRadius: 6,
                        border: "1px solid #cbd5e1",
                        background: taggedSection ? "#eff6ff" : "#f8fafc",
                        color: "#1e293b",
                      }}
                    >
                      <option value="">📌 Tag a Table (Optional)</option>
                      {quickHelp.sections_summary.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                    {taggedSection && (() => {
                      const sec = quickHelp.sections_summary.find((s) => s.code === taggedSection);
                      const cols = Array.isArray(sec?.columns) ? sec.columns : [];
                      if (!cols.length) return null;
                      return (
                        <select
                          aria-label="Tag a specific column"
                          value={taggedColumn}
                          onChange={(e) => setTaggedColumn(e.target.value)}
                          style={{
                            flex: 1,
                            minWidth: 115,
                            fontSize: 11,
                            padding: "4px 6px",
                            borderRadius: 6,
                            border: "1px solid #cbd5e1",
                            background: taggedColumn ? "#eff6ff" : "#f8fafc",
                            color: "#1e293b",
                          }}
                        >
                          <option value="">All Columns</option>
                          {cols.map((c) => {
                            const cKey = typeof c === "string" ? c : c.key;
                            const cLabel = typeof c === "string" ? c : c.label || c.key;
                            return (
                              <option key={cKey} value={cKey}>
                                {cLabel}
                              </option>
                            );
                          })}
                        </select>
                      );
                    })()}
                    {taggedSection && (
                      <button
                        type="button"
                        onClick={() => {
                          setTaggedSection("");
                          setTaggedColumn("");
                        }}
                        title="Clear table/column tag"
                        style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 12, padding: "0 4px" }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {status?.doc_upload_enabled && (
                    <>
                      <input
                        ref={fileRef}
                        type="file"
                        accept=".pdf,.docx,.txt,.md"
                        style={{ display: "none" }}
                        onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                      />
                      <button
                        type="button"
                        disabled={!llmAvailable || loading}
                        onClick={() => fileRef.current?.click()}
                        title="Attach PDF/DOCX/TXT for ephemeral auto-fill extraction (never saved to DB)"
                        style={{
                          padding: "7px 8px",
                          borderRadius: 8,
                          border: "1px solid #cbd5e1",
                          background: "#f8fafc",
                          cursor: llmAvailable ? "pointer" : "not-allowed",
                          opacity: llmAvailable ? 1 : 0.5,
                          fontSize: 13,
                        }}
                      >
                        📎
                      </button>
                    </>
                  )}
                  {voice.supported && (
                    <button
                      type="button"
                      disabled={!llmAvailable || loading}
                      onClick={voice.toggle}
                      title={voice.listening ? "Stop voice dictation" : "Speak your question or entry"}
                      style={{
                        padding: "7px 9px",
                        borderRadius: 8,
                        border: voice.listening ? "1px solid #ef4444" : "1px solid #cbd5e1",
                        background: voice.listening ? "#fee2e2" : "#f8fafc",
                        color: voice.listening ? "#dc2626" : "#334155",
                        cursor: llmAvailable ? "pointer" : "not-allowed",
                        opacity: llmAvailable ? 1 : 0.5,
                        fontSize: 13,
                      }}
                    >
                      {voice.listening ? "⏹" : "🎤"}
                    </button>
                  )}
                  <input
                    type="text"
                    value={input}
                    disabled={!llmAvailable || loading}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      !llmAvailable
                        ? "AI features are not available right now."
                        : voice.listening
                          ? "Listening… speak now"
                          : "Ask how to fill a table or describe an entry…"
                    }
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 12.5,
                      outline: "none",
                      background: llmAvailable ? "#ffffff" : "#f1f5f9",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!llmAvailable || loading || !input.trim()}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "none",
                      background: llmAvailable && input.trim() ? "#2563eb" : "#cbd5e1",
                      color: "#ffffff",
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: llmAvailable && input.trim() ? "pointer" : "not-allowed",
                    }}
                  >
                    Send
                  </button>
                </div>
                <div style={{ fontSize: 10, color: "#64748b", textAlign: "center", lineHeight: 1.35, paddingTop: 2 }}>
                  AI responses may not always be accurate. Please verify important details or contact your HOD, HR, or System Administrator if you have doubts.
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
