import React, { useEffect, useState } from "react";
import { ErrorState } from "../AsyncState";
import { generateProjectPlan, getApiError } from "../../services/projectBuilderService";
import EngineeringPlanOutline, { PLAN_SECTIONS } from "./EngineeringPlanOutline";
import PlanSectionContent from "./PlanSectionContent";
import EngineeringMentorPanel from "./EngineeringMentorPanel";

function loadCompletedMap(projectId) {
  if (!projectId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`cvpb_plan_understood_${projectId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function PlanRoom({
  project,
  onProjectUpdated,
  mentorOpen,
  onOpenMentor,
  onCloseMentor,
  mentorSeedPrompt,
  onConsumeMentorSeed,
  onTriggerMentorPrompt,
  onEnterBuildRoom,
}) {
  const [activeSection, setActiveSection] = useState("system_architecture");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [completedSections, setCompletedSections] = useState(() => loadCompletedMap(project?.id));
  const [generating, setGenerating] = useState(false);
  const [planError, setPlanError] = useState(null);

  useEffect(() => {
    setCompletedSections(loadCompletedMap(project?.id));
  }, [project?.id]);

  const plan = project?.latest_plan || null;
  const activeSecMeta = PLAN_SECTIONS.find((s) => s.id === activeSection) || PLAN_SECTIONS[0];

  const handleToggleSectionComplete = (sectionId) => {
    setCompletedSections((prev) => {
      const next = { ...prev, [sectionId]: !prev[sectionId] };
      if (!next[sectionId]) delete next[sectionId];
      try {
        if (project?.id && typeof window !== "undefined") {
          window.localStorage.setItem(`cvpb_plan_understood_${project.id}`, JSON.stringify(next));
        }
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleGeneratePlan = async (regenerate = false, additionalConstraints = "") => {
    if (generating) return;
    setGenerating(true);
    setPlanError(null);
    try {
      const updated = await generateProjectPlan(project.id, {
        regenerate,
        additionalConstraints: additionalConstraints?.trim() || null,
      });
      onProjectUpdated(updated);
    } catch (err) {
      setPlanError(getApiError(err, "Unable to generate project engineering plan."));
    } finally {
      setGenerating(false);
    }
  };

  const handleAskMentorFromPlan = (seedText, suggestedMode = "guidance") => {
    onOpenMentor();
    onTriggerMentorPrompt(seedText, suggestedMode);
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      {planError && (
        <div className="cvpb-room-container" style={{ paddingBottom: 0 }}>
          <ErrorState message={planError} onRetry={() => setPlanError(null)} />
        </div>
      )}

      <div className={`cvpb-plan-layout ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <EngineeringPlanOutline
          project={project}
          plan={plan}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          completedSections={completedSections}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          mobileOpen={mobileOutlineOpen}
          onCloseMobile={() => setMobileOutlineOpen(false)}
          generating={generating}
          onGeneratePlan={handleGeneratePlan}
        />

        <PlanSectionContent
          project={project}
          plan={plan}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          isCompleted={Boolean(completedSections[activeSection])}
          onToggleComplete={handleToggleSectionComplete}
          onAskMentor={handleAskMentorFromPlan}
          onGeneratePlan={handleGeneratePlan}
          generating={generating}
          onOpenMobileOutline={() => setMobileOutlineOpen(true)}
          onEnterBuildRoom={onEnterBuildRoom}
        />
      </div>

      <EngineeringMentorPanel
        project={project}
        activeSectionLabel={`${activeSecMeta.num} ${activeSecMeta.label}`}
        open={mentorOpen}
        onOpen={onOpenMentor}
        onClose={onCloseMentor}
        initialPrompt={mentorSeedPrompt}
        onInitialPromptConsumed={onConsumeMentorSeed}
        onMentorInteraction={() => onProjectUpdated(project, { refreshSilent: true })}
      />
    </div>
  );
}
