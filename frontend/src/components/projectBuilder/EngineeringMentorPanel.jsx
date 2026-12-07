import React from "react";
import { Bot } from "lucide-react";
import ProjectMentorTab from "./ProjectMentorTab";

/**
 * On-demand slide-over AI Engineering Mentor drawer.
 * Keeps ProjectMentorTab mounted even when closed so active threads and messages persist cleanly
 * without consuming permanent column width on the Plan Room workspace.
 */
export default function EngineeringMentorPanel({
  project,
  activeSectionLabel,
  open,
  onOpen,
  onClose,
  initialPrompt,
  onInitialPromptConsumed,
  onMentorInteraction,
}) {
  return (
    <>
      {!open && (
        <button
          type="button"
          className="cvpb-mentor-fab"
          onClick={onOpen}
          data-testid="pb-mentor-fab"
        >
          <Bot size={16} />
          <span>Ask AI Mentor</span>
        </button>
      )}

      {/* Keep ProjectMentorTab mounted across open/close toggles so chat state persists */}
      <div
        className="cvpb-mentor-drawer-backdrop"
        style={open ? undefined : { display: "none" }}
        onClick={onClose}
        data-testid="pb-mentor-drawer-backdrop"
      >
        <div
          className="cvpb-mentor-drawer"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="AI Engineering Mentor Drawer"
        >
          <ProjectMentorTab
            project={project}
            activeSectionLabel={activeSectionLabel}
            onToggleCollapse={onClose}
            onCloseMobile={onClose}
            initialPrompt={initialPrompt}
            onInitialPromptConsumed={onInitialPromptConsumed}
            onMentorInteraction={onMentorInteraction}
          />
        </div>
      </div>
    </>
  );
}
