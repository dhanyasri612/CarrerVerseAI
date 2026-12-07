import React from "react";
import {
  Award,
  BarChart3,
  Check,
  Compass,
  GitBranch,
  Hammer,
  Layers,
} from "lucide-react";

export const JOURNEY_ROOMS = [
  { id: "recommendation", step: 1, label: "Recommendation", icon: Compass, requiresProject: false },
  { id: "plan", step: 2, label: "Plan Room", icon: Layers, requiresProject: true },
  { id: "build", step: 3, label: "Build Room", icon: Hammer, requiresProject: true },
  { id: "review", step: 4, label: "GitHub Review", icon: GitBranch, requiresProject: true },
  { id: "progress", step: 5, label: "Progress", icon: BarChart3, requiresProject: true },
  { id: "showcase", step: 6, label: "Showcase", icon: Award, requiresProject: true },
];

export default function ProjectJourneyNavigation({
  activeRoom,
  onSelectRoom,
  selectedProject,
}) {
  const hasProject = Boolean(selectedProject);
  const prog = selectedProject?.progress || {};
  const completedRooms = new Set();
  if (hasProject) completedRooms.add("recommendation");
  if (selectedProject?.latest_plan) completedRooms.add("plan");
  if ((prog.completed_tasks || 0) > 0 && (prog.completed_tasks || 0) >= (prog.total_tasks || 1)) {
    completedRooms.add("build");
  }
  if ((prog.github_reviews_count || 0) > 0) completedRooms.add("review");
  if (selectedProject?.status === "completed") {
    completedRooms.add("progress");
    completedRooms.add("showcase");
  }

  return (
    <nav className="cvpb-journey-nav" aria-label="Project Journey Rooms" data-testid="pb-journey-nav">
      {JOURNEY_ROOMS.map((room) => {
        const Icon = room.icon;
        const isActive = activeRoom === room.id;
        const isDone = !isActive && completedRooms.has(room.id);
        const disabled = room.requiresProject && !hasProject;

        return (
          <button
            key={room.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectRoom(room.id)}
            className={`cvpb-room-pill ${isActive ? "active" : ""} ${isDone ? "completed" : ""}`}
            title={
              disabled
                ? "Select or create a project first to enter this room"
                : `Open ${room.label}`
            }
            data-testid={`pb-room-nav-${room.id}`}
          >
            <span className="cvpb-room-step-num">
              {isDone ? <Check size={11} /> : room.step}
            </span>
            <Icon size={13} />
            <span>{room.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
