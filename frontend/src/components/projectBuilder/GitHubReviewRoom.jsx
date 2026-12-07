import React from "react";
import { ShieldCheck } from "lucide-react";
import GithubReviewTab from "./GithubReviewTab";

export default function GitHubReviewRoom({
  project,
  onReviewComplete,
  onAskMentorAboutReview,
}) {
  return (
    <div className="cvpb-room-container" data-testid="pb-review-room">
      <div className="cvpb-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <span className="cvpb-badge violet">Room 4 · Repository Verification</span>
          <h2 style={{ margin: "4px 0 0", fontSize: "1.08rem" }}>Read-Only GitHub Engineering Review</h2>
        </div>
        <span className="cvpb-badge success" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <ShieldCheck size={12} /> Read-Only Inspection · Never Modifies Repository Files
        </span>
      </div>

      <GithubReviewTab
        project={project}
        onReviewComplete={onReviewComplete}
        onAskMentorAboutReview={onAskMentorAboutReview}
      />
    </div>
  );
}
