import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Flag,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { getFileUrl } from "../../../services/api";
import {
  flagResearchDocument,
  getFacultyVerifications,
  runResearchVerification,
  unflagResearchDocument,
} from "../../../services/verificationService";

const DEFAULT_FLAG_REASONS = [
  "Attachment Mismatch",
  "Unverified Publication",
  "Author Not Listed",
  "Suspected Predatory / Unlisted Venue",
  "Missing or Corrupt Proof",
  "Duplicate Entry",
  "Other",
];

function statusStyle(status, isFlagged) {
  if (isFlagged) {
    return { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c", label: "Flagged" };
  }
  if (status === "verified") {
    return { bg: "#ecfdf5", border: "#a7f3d0", text: "#047857", label: "Verified" };
  }
  if (status === "partial_match") {
    return { bg: "#fffbeb", border: "#fde68a", text: "#b45309", label: "Partial Match" };
  }
  if (status === "unverified") {
    return { bg: "#fef2f2", border: "#fecaca", text: "#dc2626", label: "Unverified" };
  }
  return { bg: "#f1f5f9", border: "#cbd5e1", text: "#475569", label: "Not Verified Yet" };
}

function barColor(score) {
  if (score >= 75) return "#10b981";
  if (score >= 45) return "#f59e0b";
  return "#ef4444";
}

function typeLabel(entryType) {
  const map = {
    journal: "Journal",
    book: "Book",
    conference: "Conference",
    patent: "Patent",
    project: "Project",
    award: "Award",
    dynamic_row: "Dynamic Entry",
    document: "Proof Doc",
  };
  return map[entryType] || entryType;
}

export default function ResearchVerificationPanel({ facultyEmail, academicYear }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [runningKey, setRunningKey] = useState(""); // "__all__" or entry_key
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [expandedKey, setExpandedKey] = useState("");

  // Inline reviewer flag form state
  const [flagTargetKey, setFlagTargetKey] = useState("");
  const [flagReason, setFlagReason] = useState(DEFAULT_FLAG_REASONS[0]);
  const [flagNote, setFlagNote] = useState("");
  const [flagSaving, setFlagSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!facultyEmail || !academicYear) return;
    setLoading(true);
    setError("");
    try {
      const res = await getFacultyVerifications(facultyEmail, academicYear);
      setData(res);
    } catch (err) {
      // Silently hide if user does not have reviewer permission (403)
      if (err?.response?.status === 403) {
        setData(null);
      } else {
        setError(err?.response?.data?.detail || "Unable to load research verification status.");
      }
    } finally {
      setLoading(false);
    }
  }, [facultyEmail, academicYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!facultyEmail || !academicYear) return null;
  if (!loading && !data && !error) return null;

  const items = data?.items || [];
  const summary = data?.summary || null;
  const flagOptions = data?.flag_reason_options || DEFAULT_FLAG_REASONS;

  async function handleVerifyAll() {
    setError("");
    setRunningKey("__all__");
    try {
      const res = await runResearchVerification({
        facultyEmail,
        academicYear,
        verifyAll: true,
      });
      setData(res);
    } catch (err) {
      setError(err?.response?.data?.detail || "Automated verification failed. Please try again.");
    } finally {
      setRunningKey("");
    }
  }

  async function handleVerifyOne(item) {
    setError("");
    setRunningKey(item.entry_key);
    try {
      const res = await runResearchVerification({
        facultyEmail,
        academicYear,
        entryType: item.entry_type,
        entryKey: item.entry_key,
        verifyAll: false,
      });
      setData(res);
      setExpandedKey(item.entry_key);
    } catch (err) {
      setError(err?.response?.data?.detail || "Verification failed for this entry.");
    } finally {
      setRunningKey("");
    }
  }

  async function handleConfirmFlag(item) {
    setFlagSaving(true);
    setError("");
    try {
      const res = await flagResearchDocument({
        facultyEmail,
        academicYear,
        entryType: item.entry_type,
        entryKey: item.entry_key,
        flagReason,
        flagNote,
      });
      setData((prev) => ({
        ...(prev || {}),
        summary: res.summary,
        items: res.items,
      }));
      setFlagTargetKey("");
      setFlagNote("");
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not flag this document.");
    } finally {
      setFlagSaving(false);
    }
  }

  async function handleClearFlag(item) {
    setFlagSaving(true);
    setError("");
    try {
      const res = await unflagResearchDocument({
        facultyEmail,
        academicYear,
        entryType: item.entry_type,
        entryKey: item.entry_key,
      });
      setData((prev) => ({
        ...(prev || {}),
        summary: res.summary,
        items: res.items,
      }));
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not clear flag on this document.");
    } finally {
      setFlagSaving(false);
    }
  }

  return (
    <section
      aria-label="Automated Research and Document Verification"
      style={{
        marginBottom: 18,
        borderRadius: 12,
        border: "1px solid #c7d2fe",
        background: "linear-gradient(180deg, #f8faff 0%, #ffffff 100%)",
        boxShadow: "0 2px 10px rgba(79,70,229,0.06)",
        overflow: "hidden",
      }}
    >
      {/* Header Strip */}
      <div
        style={{
          padding: "12px 16px",
          background: "linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%)",
          borderBottom: collapsed ? "none" : "1px solid #e0e7ff",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "#4f46e5",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1e1b4b" }}>
              Automated Research &amp; Proof Verification
            </div>
            <div style={{ fontSize: 11.5, color: "#475569" }}>
              Cross-checks entered details &amp; uploaded attachments against Crossref &amp; OpenAlex registries · Confidence scored 0–100%
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {summary && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11, fontWeight: 700 }}>
              <span style={{ padding: "3px 8px", borderRadius: 999, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" }}>
                ✓ {summary.verified_count} Verified
              </span>
              <span style={{ padding: "3px 8px", borderRadius: 999, background: "#fffbeb", color: "#b45309", border: "1px solid #fde68a" }}>
                ◐ {summary.partial_count} Partial
              </span>
              <span style={{ padding: "3px 8px", borderRadius: 999, background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" }}>
                🚩 {summary.flagged_count} Flagged
              </span>
              {summary.avg_confidence > 0 && (
                <span style={{ padding: "3px 8px", borderRadius: 999, background: "#eef2ff", color: "#3730a3", border: "1px solid #c7d2fe" }}>
                  Avg {summary.avg_confidence}%
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={loading || runningKey !== "" || items.length === 0}
            onClick={handleVerifyAll}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 8,
              border: "none",
              background: items.length === 0 ? "#cbd5e1" : "#4f46e5",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              cursor: loading || runningKey !== "" || items.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            <RefreshCw size={13} aria-hidden="true" />
            {runningKey === "__all__" ? "Verifying All…" : "Verify All Entries"}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "6px 9px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#fff",
              color: "#334155",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {collapsed ? "Show" : "Hide"}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div style={{ padding: "12px 16px" }}>
          {error && (
            <div
              style={{
                marginBottom: 10,
                padding: "8px 12px",
                borderRadius: 8,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {loading ? (
            <div style={{ fontSize: 12.5, color: "#64748b", padding: "10px 0" }}>
              Loading research entries &amp; proof verification records…
            </div>
          ) : items.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "#64748b", padding: "8px 0" }}>
              No research publications or uploaded proof documents found for this academic year.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {items.map((item) => {
                const st = statusStyle(item.status, item.is_flagged);
                const isExpanded = expandedKey === item.entry_key;
                const isFlagFormOpen = flagTargetKey === item.entry_key;
                const isBusy = runningKey === "__all__" || runningKey === item.entry_key;

                return (
                  <div
                    key={`${item.entry_type}-${item.entry_key}`}
                    style={{
                      borderRadius: 10,
                      border: item.is_flagged ? "1.5px solid #fca5a5" : "1px solid #e2e8f0",
                      background: item.is_flagged ? "#fffafa" : "#ffffff",
                      padding: "11px 13px",
                    }}
                  >
                    {/* Main Row */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ flex: "1 1 300px", minWidth: 240 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              textTransform: "uppercase",
                              padding: "2px 7px",
                              borderRadius: 6,
                              background: "#eef2ff",
                              color: "#4338ca",
                            }}
                          >
                            {typeLabel(item.entry_type)}
                          </span>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: st.bg,
                              border: `1px solid ${st.border}`,
                              color: st.text,
                            }}
                          >
                            {st.label}
                          </span>
                          {item.registry_source && item.registry_source !== "none" && (
                            <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 600 }}>
                              Source: {item.registry_source}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", lineHeight: 1.35 }}>
                          {item.title || "(Untitled entry)"}
                        </div>

                        <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3, display: "flex", gap: 10, flexWrap: "wrap" }}>
                          {item.venue_or_publisher && <span>Venue: <strong>{item.venue_or_publisher}</strong></span>}
                          {item.identifier && <span>ID/DOI: <code>{item.identifier}</code></span>}
                          {item.attachment_name ? (
                            item.attachment_file_url ? (
                              <a
                                href={getFileUrl(item.attachment_file_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#4f46e5", fontWeight: 600, textDecoration: "none" }}
                              >
                                <FileText size={12} /> {item.attachment_name}
                              </a>
                            ) : (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#334155" }}>
                                <FileText size={12} /> {item.attachment_name}
                              </span>
                            )
                          ) : (
                            <span style={{ color: "#dc2626", fontWeight: 600 }}>No proof attached</span>
                          )}
                        </div>
                      </div>

                      {/* Confidence Meter + Buttons */}
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ minWidth: 120 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                            <span>Confidence</span>
                            <span style={{ color: item.status === "pending" ? "#64748b" : barColor(item.confidence_score) }}>
                              {item.status === "pending" ? "—" : `${item.confidence_score}%`}
                            </span>
                          </div>
                          <div style={{ height: 7, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                            <div
                              style={{
                                width: `${item.status === "pending" ? 0 : item.confidence_score}%`,
                                height: "100%",
                                background: barColor(item.confidence_score),
                                transition: "width 0.3s ease",
                              }}
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyOne(item)}
                          style={{
                            padding: "5px 10px",
                            borderRadius: 7,
                            border: "1px solid #c7d2fe",
                            background: "#eef2ff",
                            color: "#3730a3",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: isBusy ? "not-allowed" : "pointer",
                          }}
                        >
                          {isBusy ? "Checking…" : "Auto-Verify"}
                        </button>

                        {item.is_flagged ? (
                          <button
                            type="button"
                            disabled={flagSaving}
                            onClick={() => handleClearFlag(item)}
                            style={{
                              padding: "5px 10px",
                              borderRadius: 7,
                              border: "1px solid #a7f3d0",
                              background: "#ecfdf5",
                              color: "#047857",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            ✓ Clear Flag
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setFlagTargetKey(isFlagFormOpen ? "" : item.entry_key);
                              setFlagReason(flagOptions[0] || DEFAULT_FLAG_REASONS[0]);
                              setFlagNote("");
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "5px 10px",
                              borderRadius: 7,
                              border: "1px solid #fecaca",
                              background: "#fef2f2",
                              color: "#b91c1c",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            <Flag size={12} /> Flag
                          </button>
                        )}

                        {Array.isArray(item.checks) && item.checks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedKey(isExpanded ? "" : item.entry_key)}
                            style={{
                              padding: "5px 8px",
                              borderRadius: 7,
                              border: "1px solid #e2e8f0",
                              background: "#f8fafc",
                              color: "#475569",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {isExpanded ? "Hide Details" : "Details"}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Active Reviewer Flag Banner */}
                    {item.is_flagged && (
                      <div
                        style={{
                          marginTop: 8,
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          fontSize: 11.5,
                          color: "#991b1b",
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                        }}
                      >
                        <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                        <div>
                          <strong>
                            Flagged by {(item.flagged_by_role || "Reviewer").toUpperCase()} ({item.flagged_by}):
                          </strong>{" "}
                          {item.flag_reason}
                          {item.flag_note && <div style={{ marginTop: 2, color: "#7f1d1d" }}>{item.flag_note}</div>}
                        </div>
                      </div>
                    )}

                    {/* Inline Reviewer Flag Form */}
                    {isFlagFormOpen && (
                      <div
                        style={{
                          marginTop: 9,
                          padding: "10px 12px",
                          borderRadius: 8,
                          background: "#fff7ed",
                          border: "1px solid #fed7aa",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: "#9a3412" }}>
                          Flag this document / research entry for audit &amp; review follow-up:
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <select
                            aria-label="Flag Reason"
                            value={flagReason}
                            onChange={(e) => setFlagReason(e.target.value)}
                            style={{
                              padding: "6px 9px",
                              borderRadius: 7,
                              border: "1px solid #fdba74",
                              fontSize: 12,
                              background: "#fff",
                              color: "#0f172a",
                            }}
                          >
                            {flagOptions.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Optional reviewer note (e.g., author name missing on attached PDF)"
                            value={flagNote}
                            onChange={(e) => setFlagNote(e.target.value)}
                            maxLength={500}
                            style={{
                              flex: 1,
                              minWidth: 220,
                              padding: "6px 10px",
                              borderRadius: 7,
                              border: "1px solid #fdba74",
                              fontSize: 12,
                              background: "#fff",
                              color: "#0f172a",
                            }}
                          />
                          <button
                            type="button"
                            disabled={flagSaving}
                            onClick={() => handleConfirmFlag(item)}
                            style={{
                              padding: "6px 12px",
                              borderRadius: 7,
                              border: "none",
                              background: "#dc2626",
                              color: "#fff",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {flagSaving ? "Flagging…" : "Confirm Flag"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setFlagTargetKey("")}
                            style={{
                              padding: "6px 10px",
                              borderRadius: 7,
                              border: "1px solid #cbd5e1",
                              background: "#fff",
                              color: "#475569",
                              fontSize: 12,
                              cursor: "pointer",
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Expandable Check-by-Check Breakdown */}
                    {isExpanded && Array.isArray(item.checks) && item.checks.length > 0 && (
                      <div
                        style={{
                          marginTop: 9,
                          padding: "10px 12px",
                          borderRadius: 8,
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", color: "#475569", letterSpacing: 0.5 }}>
                          Verification Breakdown ({item.confidence_score}/100)
                        </div>
                        {item.checks.map((chk, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: 10,
                              fontSize: 11.5,
                              color: "#1e293b",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                              {chk.passed ? (
                                <CheckCircle2 size={14} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                              ) : (
                                <XCircle size={14} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
                              )}
                              <div>
                                <strong>{chk.check}:</strong> {chk.detail}
                              </div>
                            </div>
                            <span style={{ fontWeight: 700, color: chk.passed ? "#059669" : "#64748b", whiteSpace: "nowrap" }}>
                              +{chk.points}/{chk.max_points}
                            </span>
                          </div>
                        ))}
                        {item.registry_match?.url && (
                          <div style={{ marginTop: 4, paddingTop: 6, borderTop: "1px solid #e2e8f0", fontSize: 11.5 }}>
                            <a
                              href={item.registry_match.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#4f46e5", fontWeight: 700, textDecoration: "none" }}
                            >
                              <ExternalLink size={12} /> View Official Registry Record ({item.registry_match.source})
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
