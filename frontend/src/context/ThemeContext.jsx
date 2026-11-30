import React, { createContext, useContext, useEffect, useState } from "react";

export const THEMES = [
  {
    id: "light",
    name: "Light Mode",
    personality: "Clean & Focused",
    description: "Clean white and soft neutral surfaces, deep charcoal typography, restrained teal accent",
    mode: "light",
    preview: { bg: "#F8FAFC", surface: "#FFFFFF", accent: "#0D9488", text: "#0F172A" },
  },
  {
    id: "dark",
    name: "Dark Mode",
    personality: "Deep Slate & Teal",
    description: "Deep slate navy surfaces, soft white typography, restrained teal accent",
    mode: "dark",
    preview: { bg: "#0B111A", surface: "#131C2B", accent: "#14B8A6", text: "#F1F5F9" },
  },
];

const ALIASES = {
  light: "light",
  paper: "light",
  "paper-iris": "light",
  "paper-ink": "light",
  editorial: "light",
  clay: "light",
  "clay-sunrise": "light",
  "clay-poster": "light",
  ocean: "light",
  "ocean-mist": "light",
  mono: "light",
  "mono-graphite": "light",
  dark: "dark",
  black: "dark",
  "black-cobalt": "dark",
  midnight: "dark",
  "midnight-nebula": "dark",
  botanical: "dark",
  "botanical-moss": "dark",
  graphite: "dark",
  "moss-graphite": "dark",
  cinema: "dark",
  "cinema-night": "dark",
};

const ThemeContext = createContext({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
  themes: THEMES,
  currentThemeMeta: THEMES[0],
});

const THEME_STORAGE_KEY = "careerverse_theme_preference_v2";

function resolveThemeId(raw) {
  if (!raw) return null;
  const key = String(raw).trim().toLowerCase();
  const resolved = ALIASES[key] || key;
  return resolved === "light" || resolved === "dark" ? resolved : null;
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    try {
      if (typeof window !== "undefined") {
        const queryTheme = resolveThemeId(new URLSearchParams(window.location.search).get("theme"));
        if (queryTheme) return queryTheme;
      }
      const saved = resolveThemeId(localStorage.getItem(THEME_STORAGE_KEY));
      if (saved) return saved;
    } catch {
      // localStorage not accessible
    }
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  });

  const setTheme = (newTheme) => {
    const resolved = resolveThemeId(newTheme);
    if (resolved) {
      setThemeState(resolved);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, resolved);
      } catch {
        // storage quota / unavailable
      }
    }
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const currentThemeMeta = THEMES.find((t) => t.id === theme) || THEMES[0];

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-color-mode", theme);
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, themes: THEMES, currentThemeMeta }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
