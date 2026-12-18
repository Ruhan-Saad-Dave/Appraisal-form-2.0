import { useEffect, useState } from "react";
import { subscribeToCrossTabReviewEvents } from "../services/reviewConcurrencySync";

/**
 * Real-time cross-tab concurrency banner.
 * Appears immediately in any OTHER open browser tab when a reviewer approves or
 * rejects an appraisal in Tab A, preventing accidental conflicting submissions from Tab B.
 */
export default function CrossTabReviewBanner() {
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    return subscribeToCrossTabReviewEvents((evt) => {
      setNotice(evt);
    });
  }, []);

  if (!notice) return null;

  const isReject = notice.decision === "rejected";
  const actionLabel = isReject ? "rejected" : "approved";
  const bg = isReject
    ? "linear-gradient(90deg, #991b1b, #b91c1c)"
    : "linear-gradient(90deg, #92400e, #b45309)";

  return (
    <div
      role="alert"
      style={{
        position: "sticky",
        top: 0,
        zIndex: 9998,
        background: bg,
        color: "#ffffff",
        padding: "10px 18px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        flexWrap: "wrap",
        boxShadow: "0 4px 16px rgba(0,0,0,0.28)",
        fontSize: "13px",
        lineHeight: 1.45,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: 240 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "2px 8px",
            borderRadius: "999px",
            background: "rgba(255,255,255,0.2)",
            fontWeight: 700,
            fontSize: "11px",
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            whiteSpace: "nowrap",
          }}
        >
          Updated in Another Tab
        </span>
        <span>
          Appraisal for <strong>{notice.subjectEmail}</strong> ({notice.academicYear}) was just{" "}
          <strong>{actionLabel}</strong> in another browser tab
          {notice.status ? ` (${notice.status})` : ""}. Please refresh this page before taking any action so older data is not submitted.
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            background: "#ffffff",
            color: isReject ? "#991b1b" : "#92400e",
            border: "none",
            borderRadius: "6px",
            padding: "6px 12px",
            fontWeight: 700,
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          Refresh Page
        </button>
        <button
          type="button"
          onClick={() => setNotice(null)}
          style={{
            background: "transparent",
            color: "#ffffff",
            border: "1px solid rgba(255,255,255,0.45)",
            borderRadius: "6px",
            padding: "5px 10px",
            fontWeight: 600,
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
