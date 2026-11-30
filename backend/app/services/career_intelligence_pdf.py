import html
import io
from typing import Any, Dict, List

import fitz  # PyMuPDF


def _esc(val: Any) -> str:
    return html.escape(str(val if val is not None else ""))


def _bar_row_html(label: str, current: int, expected: int, status: str) -> str:
    cur = max(0, min(100, int(current or 0)))
    exp = max(0, min(100, int(expected or 70)))
    color = "#10b981" if status == "On Track" else ("#f59e0b" if status == "Moderate Gap" else "#ef4444")
    return f"""
    <tr>
      <td style="width:28%; font-weight:600;">{_esc(label)}</td>
      <td style="width:44%;">
        <div style="background:#e2e8f0; height:10px; border-radius:4px; position:relative;">
          <div style="background:{color}; width:{cur}%; height:10px; border-radius:4px;"></div>
        </div>
        <span style="font-size:8.5pt; color:#475569;">Observed: {cur}% / Benchmark: {exp}%</span>
      </td>
      <td style="width:28%; color:{color}; font-weight:600;">{_esc(status)}</td>
    </tr>
    """


def _build_report_html(report_row: Dict[str, Any]) -> str:
    rep = report_row.get("report") or {}
    student = rep.get("student") or {}
    ev = rep.get("profile_evidence") or {}
    exec_sum = rep.get("executive_summary") or {}
    role_readiness = rep.get("role_readiness") or {}
    skill_gaps = rep.get("skill_gaps") or []
    recs = rep.get("recommendations") or []
    plan = rep.get("plan_30_60_90") or {}
    dsa = ev.get("dsa_summary") or {}
    iv = ev.get("interview_summary") or {}

    student_name = student.get("name") or "CareerVerse Student"
    target_role = rep.get("target_role") or report_row.get("target_role") or "Software Engineer"
    gen_date = (rep.get("generated_at") or report_row.get("created_at") or "")[:10]

    sources_rows = "".join(
        f"""
        <tr>
          <td><strong>{_esc(s.get('source'))}</strong></td>
          <td>{_esc(s.get('information'))}</td>
          <td style="color:{'#059669' if s.get('available') else '#dc2626'}; font-weight:600;">{_esc(s.get('status'))}</td>
          <td>{_esc((s.get('last_updated') or 'N/A')[:10])}</td>
          <td>{_esc(s.get('summary'))}</td>
        </tr>
        """
        for s in (ev.get("connected_sources") or [])
    )

    conf_rows = "".join(
        f"""
        <tr>
          <td><strong>{_esc(c.get('category'))}</strong></td>
          <td><strong>{_esc(c.get('confidence'))}</strong></td>
          <td>{_esc(c.get('reason'))}</td>
        </tr>
        """
        for c in (ev.get("confidence_by_category") or [])
    )

    skill_bar_rows = "".join(
        _bar_row_html(
            g.get("domain", ""),
            g.get("current_level_pct", 0),
            g.get("expected_level_pct", 70),
            g.get("gap_status", ""),
        )
        for g in skill_gaps
    )

    role_rows = "".join(
        f"""
        <tr>
          <td><strong>{_esc(r.get('role'))}</strong>{' (Target)' if r.get('is_target_role') else ''}</td>
          <td><strong>{_esc(r.get('readiness_label'))}</strong></td>
          <td>{_esc(', '.join((r.get('matching_skills') or [])[:5]) or 'None verified')}</td>
          <td>{_esc(', '.join((r.get('missing_skills') or [])[:4]) or 'None')}</td>
        </tr>
        """
        for r in (role_readiness.get("roles") or [])
    )

    rec_blocks = "".join(
        f"""
        <div class="card">
          <div class="card-title">{idx}. {_esc(r.get('title'))} <span class="badge">{_esc(r.get('priority'))} Priority</span></div>
          <p><strong>Why Recommended:</strong> {_esc(r.get('why'))}</p>
          <p><strong>Supporting Evidence:</strong> {_esc(r.get('supporting_evidence'))} <em>(Source: {_esc(r.get('evidence_source'))}, Freshness: {_esc(r.get('freshness'))}, Confidence: {_esc(r.get('confidence'))})</em></p>
          <p><strong>Next Step:</strong> {_esc(r.get('next_step'))} · <em>{_esc(r.get('estimated_effort'))}</em></p>
          <p class="muted"><strong>Limitations:</strong> {_esc(r.get('limitations'))}</p>
        </div>
        """
        for idx, r in enumerate(recs, 1)
    )

    def _plan_table(title: str, items: List[Dict[str, Any]]) -> str:
        rows = "".join(
            f"""
            <tr>
              <td>{_esc(t.get('priority'))}</td>
              <td>{_esc(t.get('description'))}</td>
              <td>{_esc(t.get('related_skill'))}</td>
              <td>{_esc(t.get('expected_outcome'))}</td>
            </tr>
            """
            for t in (items or [])
        )
        return f"""
        <h3>{_esc(title)}</h3>
        <table>
          <thead><tr><th>Priority</th><th>Task</th><th>Skill</th><th>Expected Outcome</th></tr></thead>
          <tbody>{rows}</tbody>
        </table>
        """

    strengths_li = "".join(f"<li>{_esc(s)}</li>" for s in (exec_sum.get("key_strengths") or []))
    dev_li = "".join(f"<li>{_esc(s)}</li>" for s in (exec_sum.get("major_development_areas") or []))
    missing_li = "".join(f"<li>{_esc(m)}</li>" for m in (rep.get("missing_information") or [])) or "<li>All primary CareerVerse data sources are connected.</li>"

    return f"""
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body {{ font-family: Helvetica, Arial, sans-serif; color: #0f172a; font-size: 9.5pt; line-height: 1.45; }}
        .cover {{ padding: 48px 24px; background: #0f172a; color: #ffffff; border-radius: 8px; margin-bottom: 24px; page-break-after: always; }}
        .brand {{ color: #a78bfa; font-size: 11pt; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }}
        .cover h1 {{ font-size: 24pt; margin: 16px 0 8px 0; color: #ffffff; }}
        .cover-meta {{ margin-top: 28px; padding-top: 16px; border-top: 1px solid #334155; font-size: 10.5pt; color: #cbd5e1; }}
        h2 {{ color: #4f46e5; font-size: 13pt; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 4px; margin-top: 18px; margin-bottom: 8px; }}
        h3 {{ color: #1e293b; font-size: 10.5pt; margin-top: 12px; margin-bottom: 6px; }}
        table {{ width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 8.5pt; }}
        th, td {{ border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }}
        th {{ background: #f1f5f9; color: #0f172a; font-weight: bold; }}
        .card {{ border: 1px solid #cbd5e1; border-left: 4px solid #6366f1; padding: 8px 10px; margin-bottom: 10px; border-radius: 4px; page-break-inside: avoid; }}
        .card-title {{ font-weight: bold; font-size: 10pt; margin-bottom: 4px; color: #1e293b; }}
        .badge {{ background: #eef2ff; color: #4338ca; padding: 2px 6px; border-radius: 4px; font-size: 8pt; }}
        .muted {{ color: #64748b; font-size: 8.5pt; }}
        ul {{ margin: 4px 0 10px 18px; padding: 0; }}
        li {{ margin-bottom: 3px; }}
      </style>
    </head>
    <body>
      <!-- 1. Cover Page -->
      <div class="cover">
        <div class="brand">CareerVerse AI · Career Strategy &amp; Readiness Center</div>
        <h1>Evidence-Based Career Intelligence Report</h1>
        <p style="font-size: 11.5pt; color: #e2e8f0;">Verified Multi-Source Profile Analysis, Readiness Assessment &amp; 30/60/90-Day Roadmap</p>
        <div class="cover-meta">
          <p><strong>Candidate:</strong> {_esc(student_name)}</p>
          <p><strong>Target Role:</strong> {_esc(target_role)}</p>
          <p><strong>Generated On:</strong> {_esc(gen_date)}</p>
          <p><strong>Methodology:</strong> {_esc(rep.get('methodology_version', 'v2.0'))} · Profile Completeness: {_esc(ev.get('profile_completeness_pct', 0))}% · Evidence Coverage: {_esc(ev.get('evidence_coverage_pct', 0))}%</p>
        </div>
      </div>

      <!-- 2. Executive Summary -->
      <h2>1. Executive Summary</h2>
      <p>{_esc(exec_sum.get('overview', ''))}</p>
      <h3>Key Verified Strengths</h3>
      <ul>{strengths_li}</ul>
      <h3>Major Development Areas</h3>
      <ul>{dev_li}</ul>

      <!-- 3. Profile Evidence -->
      <h2>2. Profile Evidence &amp; Connected Sources</h2>
      <table>
        <thead><tr><th>Source</th><th>Scope</th><th>Status</th><th>Last Updated</th><th>Observed Evidence</th></tr></thead>
        <tbody>{sources_rows}</tbody>
      </table>

      <!-- 4. Profile Completeness and Confidence -->
      <h2>3. Profile Completeness &amp; Data Confidence</h2>
      <p><strong>Profile Completeness:</strong> {_esc(ev.get('profile_completeness_pct', 0))}% &nbsp;|&nbsp;
         <strong>Evidence Coverage:</strong> {_esc(ev.get('evidence_coverage_pct', 0))}% &nbsp;|&nbsp;
         <strong>Verified Items:</strong> {_esc(ev.get('verified_items_count', 0))} &nbsp;|&nbsp;
         <strong>Unverified Items:</strong> {_esc(ev.get('unverified_items_count', 0))}</p>
      <p class="muted">{_esc(ev.get('confidence_methodology_note', ''))}</p>
      <table>
        <thead><tr><th>Analysis Category</th><th>Confidence</th><th>Basis</th></tr></thead>
        <tbody>{conf_rows}</tbody>
      </table>

      <!-- 5. Technical Skill Assessment -->
      <h2>4. Technical Skill Assessment &amp; Gap Breakdown</h2>
      <table>
        <thead><tr><th>Domain</th><th>Observed vs. Benchmark</th><th>Status</th></tr></thead>
        <tbody>{skill_bar_rows}</tbody>
      </table>

      <!-- 6. Career Role Alignment -->
      <h2>5. Career Role Alignment</h2>
      <p class="muted">{_esc((role_readiness.get('rubric') or {}).get('limitations', ''))}</p>
      <table>
        <thead><tr><th>Role</th><th>Readiness</th><th>Matching Competencies</th><th>Missing Competencies</th></tr></thead>
        <tbody>{role_rows}</tbody>
      </table>

      <!-- 7. DSA and Problem-Solving Analysis -->
      <h2>6. DSA &amp; Problem-Solving Analysis</h2>
      <p><strong>LeetCode Solved:</strong> {_esc(dsa.get('leetcode_total', 0))} (Easy: {_esc(dsa.get('easy', 0))}, Medium: {_esc(dsa.get('medium', 0))}, Hard: {_esc(dsa.get('hard', 0))}) &nbsp;|&nbsp;
         <strong>HackerRank Solved:</strong> {_esc(dsa.get('hackerrank_total', 0))} &nbsp;|&nbsp;
         <strong>Adaptive DSA Attempts:</strong> {_esc(dsa.get('adaptive_attempts', 0))}</p>
      <p><strong>Topic Strengths:</strong> {_esc(', '.join(dsa.get('strong_topics') or []) or 'Insufficient data')} &nbsp;|&nbsp;
         <strong>Weak / Target Areas:</strong> {_esc(', '.join(dsa.get('weak_topics') or []) or 'Insufficient data')}</p>

      <!-- 8. Interview Performance -->
      <h2>7. Mock Interview Performance</h2>
      <p><strong>Completed Sessions:</strong> {_esc(iv.get('completed_count', 0))} &nbsp;|&nbsp;
         <strong>Average Score:</strong> {_esc(iv.get('average_score') if iv.get('average_score') is not None else 'Unavailable')}</p>
      <p><strong>Observed Strengths:</strong> {_esc(', '.join(iv.get('strengths') or []) or 'No completed mock interview feedback yet')}</p>
      <p><strong>Improvement Areas:</strong> {_esc(', '.join(iv.get('weaknesses') or []) or 'Complete a mock interview to unlock feedback')}</p>

      <!-- 9. Personalized Career Recommendations -->
      <h2>8. Personalized Career Recommendations</h2>
      {rec_blocks}

      <!-- 10. 30/60/90-Day Development Roadmap -->
      <h2>9. 30 / 60 / 90-Day Development Roadmap</h2>
      {_plan_table('First 30 Days — Foundations & Immediate Gaps', plan.get('30_days', []))}
      {_plan_table('Next 60 Days — Projects & System Depth', plan.get('60_days', []))}
      {_plan_table('Next 90 Days — Interview Readiness & Reassessment', plan.get('90_days', []))}

      <!-- 11 & 12. Conclusion, Evidence Sources & Limitations -->
      <h2>10. Conclusion &amp; Next Steps</h2>
      <p>{_esc(rep.get('conclusion', ''))}</p>

      <h2>11. Evidence Sources &amp; Limitations</h2>
      <h3>Unavailable / Missing Data Sources</h3>
      <ul>{missing_li}</ul>
    </body>
    </html>
    """


def render_career_report_pdf(report_row: Dict[str, Any]) -> bytes:
    """Render a multi-page branded A4 PDF using PyMuPDF Story + DocumentWriter."""
    html_str = _build_report_html(report_row)
    story = fitz.Story(html=html_str)
    mediabox = fitz.paper_rect("a4")
    where = fitz.Rect(36, 48, mediabox.width - 36, mediabox.height - 48)

    buf = io.BytesIO()
    writer = fitz.DocumentWriter(buf)
    more = 1
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev, None)
        writer.end_page()
    writer.close()

    # Stamp clean footer with page numbers on pages 2..N
    raw_bytes = buf.getvalue()
    doc = fitz.open(stream=raw_bytes, filetype="pdf")
    total = len(doc)
    for idx in range(total):
        page = doc[idx]
        if idx > 0:
            footer_rect = fitz.Rect(36, mediabox.height - 32, mediabox.width - 36, mediabox.height - 14)
            page.insert_textbox(
                footer_rect,
                f"CareerVerse AI · Evidence-Based Career Intelligence Report          Page {idx + 1} of {total}",
                fontsize=8,
                color=(0.45, 0.50, 0.58),
                align=fitz.TEXT_ALIGN_CENTER,
            )
    out = doc.tobytes()
    doc.close()
    return out
