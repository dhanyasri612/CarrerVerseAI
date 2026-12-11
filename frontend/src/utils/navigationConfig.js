import { useCallback, useState } from "react";
import {
  BookOpen,
  Brain,
  Code2,
  Compass,
  FileText,
  FolderGit2,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  Map,
  Mic,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  User,
  MessageSquare,
} from "lucide-react";

export const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Career Copilot", href: "/career-copilot", icon: Sparkles },
      { label: "Project Builder", href: "/project-builder", icon: FolderGit2 },
    ],
  },
  {
    label: "Career Intelligence",
    items: [
      { label: "Career Intelligence", href: "/ai/intelligence", icon: Brain },
      { label: "Career Progress", href: "/career-progress", icon: TrendingUp },
      { label: "Skill Verification", href: "/skill-verification", icon: ShieldCheck },
      { label: "Skill Gap Analysis", href: "/skill-gap", icon: Target },
      { label: "Career Discovery", href: "/career-discovery", icon: Compass },
      { label: "Learning Roadmap", href: "/career-roadmap", icon: Map },
    ],
  },
  {
    label: "Interview & Learning",
    items: [
      { label: "Mock Interviews", href: "/ai/interview", icon: Mic },
      { label: "Communication Coach", href: "/communication-coach", icon: MessageSquare },
      { label: "DSA Practice", href: "/dsa-practice", icon: Code2 },
      { label: "Adaptive Practice", href: "/dsa-practice/adaptive", icon: Brain },
      { label: "Teaching Studio", href: "/ai/teaching", icon: GraduationCap },
      { label: "Question Bank", href: "/question-bank", icon: Layers },
      { label: "History", href: "/question-bank?view=sessions", icon: History },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Profile", href: "/profile", icon: User },
    ],
  },
];

export const SIDEBAR_PRIMARY = [
  ...NAV_GROUPS[0].items,
  ...NAV_GROUPS[1].items,
  ...NAV_GROUPS[2].items,
];

export const SIDEBAR_SECONDARY = [...NAV_GROUPS[3].items];

export const CHAPTERS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item, idx) => ({ ...item, number: `0${idx + 1}`, key: item.href }))
);

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("cv_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cv_sidebar_collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  return [collapsed, toggleCollapsed];
}
