import React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Code2,
  Eye,
  Info,
  Maximize2,
  Mic,
  ShieldCheck,
} from "lucide-react";

const STATUS_META = {
  "No notable events detected": { tone: "success", icon: CheckCircle2 },
  "Minor interruptions": { tone: "warn", icon: AlertTriangle },
  "Review recommended": { tone: "danger", icon: AlertTriangle },
  "Incomplete monitoring data": { tone: "accent", icon: Info },
};

function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${rem}s`;
}

export default function ProctoringReportPanel({ report }) {
  if (!report) {
    return (
      <div className="iv-proctor-report-card">
        <p style={{ margin: 0, color: "var(--cv-text-muted)" }}>
          No proctoring telemetry record was found for this session.
        </p>
      </div>
    );
  }

  const statusText = report.report_status || "No notable events detected";
  const meta = STATUS_META[statusText] || STATUS_META["Incomplete monitoring data"];
  const StatusIcon = meta.icon;
  const timeline = Array.isArray(report.timeline) ? report.timeline : [];

  return (
    <div className="iv-proctor-report-wrap" data-testid="proctoring-report-panel">
      {/* Transparent Status Banner */}
      <div className={`iv-proctor-report-banner ${meta.tone}`}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <StatusIcon size={20} />
          <div>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Monitoring Status · {(report.proctoring_mode || "standard").toUpperCase()} MODE
            </div>
            <div style={{ fontSize: "1.15rem", fontWeight: 800 }}>{statusText}</div>
          </div>
        </div>
        <div style={{ textAlign: "right", fontSize: "0.78rem" }}>
          <div>Coverage: <strong>{report.monitoring_coverage_pct ?? 100}%</strong></div>
          <div>Duration: <strong>{formatDuration(report.monitoring_duration_seconds)}</strong></div>
        </div>
      </div>

      {/* Metadata & Availability Cards */}
      <div className="iv-proctor-report-grid">
        <div className="iv-proctor-report-metric">
          <span><ShieldCheck size={14} /> Session ID</span>
          <strong style={{ fontSize: "0.78rem", wordBreak: "break-all" }}>{report.session_id}</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Camera size={14} /> Camera Availability</span>
          <strong>{report.camera_availability || "Unknown"}</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Mic size={14} /> Microphone Availability</span>
          <strong>{report.mic_availability || "Unknown"}</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Clock size={14} /> Monitoring Window</span>
          <strong style={{ fontSize: "0.76rem" }}>
            {report.interview_start_time ? new Date(report.interview_start_time).toLocaleString() : "—"}
          </strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Maximize2 size={14} /> Fullscreen Exits</span>
          <strong>{report.fullscreen_interruptions ?? 0}</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Info size={14} /> Tab / Focus Events</span>
          <strong>{report.tab_switch_events ?? 0}</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Eye size={14} /> Presence / Multi-Face</span>
          <strong>{report.presence_events ?? 0} absent · {report.multiple_face_events ?? 0} multi</strong>
        </div>
        <div className="iv-proctor-report-metric">
          <span><Code2 size={14} /> Coding &amp; Ack Events</span>
          <strong>{report.coding_activity_events ?? 0} coding · {report.warning_acknowledgements ?? 0} ack</strong>
        </div>
      </div>

      {/* Technical Issues & Unavailable Periods */}
      {((report.technical_issues_reported || []).length > 0 || (report.unavailable_periods || []).length > 0) && (
        <div className="iv-proctor-report-card">
          <h4 style={{ margin: "0 0 8px", fontSize: "0.9rem", fontWeight: 800 }}>
            Interruptions, Unavailable Periods &amp; Reported Issues
          </h4>
          {(report.technical_issues_reported || []).map((iss, i) => (
            <div key={i} className="iv-proctor-timeline-row">
              <strong>[{iss.category}]</strong>
              <span>{iss.description}</span>
              <span style={{ color: "var(--cv-text-muted)", fontSize: "0.72rem" }}>
                {iss.reported_at ? new Date(iss.reported_at).toLocaleTimeString() : ""}
              </span>
            </div>
          ))}
          {(report.unavailable_periods || []).map((p, i) => (
            <div key={`p-${i}`} className="iv-proctor-timeline-row">
              <strong>{p.type}</strong>
              <span>Reason: {p.reason || "temporary interruption"}</span>
              <span style={{ color: "var(--cv-text-muted)", fontSize: "0.72rem" }}>
                {p.started_at ? new Date(p.started_at).toLocaleTimeString() : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Event Timeline */}
      <div className="iv-proctor-report-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
          <h4 style={{ margin: 0, fontSize: "0.92rem", fontWeight: 800 }}>
            Telemetry Event Log ({timeline.length})
          </h4>
          <span style={{ fontSize: "0.74rem", color: "var(--cv-text-muted)" }}>
            Retention: {report.retention_policy?.retention_days || 30} days · Local processing only
          </span>
        </div>

        {timeline.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--cv-text-muted)" }}>
            No monitoring interruptions or alerts recorded during this session.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {timeline.map((evt) => (
              <div key={evt.event_id} className="iv-proctor-timeline-row">
                <span className={`iv-proctor-sev-badge ${evt.rule_severity || evt.severity}`}>
                  {evt.rule_severity || evt.severity}
                </span>
                <span style={{ fontWeight: 600 }}>{evt.event_type.replace(/_/g, " ")}</span>
                <span style={{ color: "var(--cv-text-muted)", fontSize: "0.76rem", marginLeft: "auto" }}>
                  {evt.acknowledged ? "Acknowledged · " : ""}
                  {evt.created_at ? new Date(evt.created_at).toLocaleTimeString() : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Explicit Human Review & Anti-Misconduct Disclaimer */}
      <div className="iv-proctor-report-card" style={{ borderStyle: "dashed" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "0.8rem", color: "var(--cv-text-muted)", lineHeight: 1.5 }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div>
            <strong>Fairness &amp; Human Review Policy:</strong> {report.human_review_notice} {report.disclaimer}
          </div>
        </div>
      </div>
    </div>
  );
}
