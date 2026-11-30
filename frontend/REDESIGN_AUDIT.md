# CareerVerse Frontend Redesign Audit

## Scope and baseline

The frontend is a React 19 application built with Vite 8 and React Router 7. It is
JavaScript/JSX rather than TypeScript. The entry point is `src/main.jsx`; routing and
provider composition live in `src/App.jsx`. This audit records the frontend baseline
and implementation progress completed so far.

The working tree already contains in-progress interview and backend changes. Those
changes are preserved and should be treated as the baseline for later phases. The
backend must remain outside the scope of this frontend redesign.

## Implementation progress

- **Phase 1 — audit:** complete.
- **Answer Coach slice:** active interview questions now request guidance in the
  selected language and show the interviewer expectation, a short outline, key
  concepts, and available candidate evidence before expansion. Detailed guidance
  and the optional sample remain behind the disclosure control. The request keeps
  `includeCodeSolution: false`; it does not write into the candidate response.
- **Theme foundation:** the live studio no longer pins itself to the dark/forest
  palette. Its interview tokens now derive from the active shared theme, including
  surfaces, text, borders, accents, and semantic colors. Remaining hard-coded
  component colors and full visual verification across all seven themes are still
  outstanding.
- **Remaining:** the application shell, dashboard, other workspaces, remaining
  interview theme hard-coding, interview layout variants, history, and route-by-route
  browser verification have not yet been redesigned or signed off.

## Route inventory

| Route | Current screen / behavior | Access and notes |
|---|---|---|
| `/` | Landing page | Public |
| `/login` | Login | Public-only; authenticated users are redirected |
| `/register` | Registration | Public-only; authenticated users are redirected |
| `/dashboard` | Reimagined dashboard | Protected; shared `LayoutReimagined` |
| `/profile` | Candidate profile and evidence dossier | Protected; shared layout |
| `/resume` | Resume upload and analysis | Protected; shared layout |
| `/career-discovery` | Career options / navigator | Protected; shared layout |
| `/skill-gap` | Skill-gap analysis | Protected; shared layout |
| `/career-roadmap` | Learning roadmap | Protected; shared layout |
| `/career-quiz` | Career assessment | Protected; shared layout |
| `/ai/intelligence` | Career intelligence report | Protected; shared layout |
| `/dsa-practice` | DSA practice and coding workbench | Protected; shared layout |
| `/question-bank` | Question bank and history-related flows | Protected; shared layout |
| `/ai/interview` | Interview setup and live interview | Protected; standalone experience |
| `/interview` | Interview alias | Declared both standalone and as a nested alias |
| `/ai/teaching`, `/teaching` | Teaching Studio | Protected; standalone |
| `/teaching/repositories`, `/ai/teaching/repositories` | Repository learning | Protected; standalone |
| `/teaching/coding-profile`, `/ai/teaching/coding-profile` | Coding-profile learning | Protected; standalone |
| `/teaching/resume-skills`, `/ai/teaching/resume-skills` | Resume-skill learning | Protected; standalone |
| `/ai/teaching-studio` | Redirect to `/ai/teaching` | Route alias |
| `/resume-analysis` | Resume analysis mode | Protected legacy route via `IntelligencePage` |
| `/recommendations` | Recommendations mode | Protected legacy route via `IntelligencePage` |
| `/github` | GitHub analysis mode | Protected legacy route via `IntelligencePage` |
| `/resume-improvement` | Resume improvement mode | Protected legacy route via `IntelligencePage` |
| `/ai/recommend` | AI recommendations mode | Protected legacy route via `AIPage` |
| `/ai/skill-gap` | AI skill-gap mode | Protected legacy route via `AIPage` |
| `/ai/question-bank`, `/questions` | Redirect to `/question-bank` | Route aliases |
| `/dsa` | Redirect to `/dsa-practice` | Route alias |
| `/career-navigator`, `/navigator`, `/discovery` | Redirect to `/career-discovery` | Route aliases |
| `/quiz` | Redirect to `/career-quiz` | Route alias |
| `/roadmap` | Redirect to `/career-roadmap` | Route alias |
| `*` | Redirect to `/` | Unknown routes |

There is no dedicated onboarding or settings route in the router. Question history
and evaluation details are currently interview-related flows/components rather than
their own registered route. GitHub, resume recommendations, and improvement screens
are modes of shared page components, not independent pages.

## Architecture and dependencies

- **Providers:** `ThemeProvider`, `AIActivityProvider`, and `AuthProvider` wrap the
  router in `src/App.jsx`.
- **Application shell:** most authenticated pages use `LayoutReimagined`; interview
  and teaching routes use standalone layouts. `components/Layout.jsx` is a second,
  older shell and is not the active shell in `App.jsx`.
- **Services:** `services/api.js` and `careerService.js` centralize API access;
  authentication and resume helpers also exist in `authService.js` and
  `resumeService.js`. Resume, GitHub, LeetCode, HackerRank, profile, career,
  interview, coding execution, evaluation, and teaching calls are represented in
  `careerService.js`.
- **State:** React context is used for authentication, themes, and AI activity;
  pages also own substantial local workflow state.
- **Interview:** `InterviewPage.jsx` owns session orchestration and imports
  `LiveInterviewStudio`, `InterviewModeSelection`, proctoring, speech services,
  Answer Coach, Socratic hints, and evaluation feedback. Monaco is provided by
  `@monaco-editor/react`.
- **Visualization:** custom roadmap components and inline visualizations are used;
  no dedicated charting dependency is declared.
- **Dependencies:** React, React DOM, React Router, Vite, Axios, Monaco Editor,
  Lucide icons, Marked, Vitest, Testing Library, Playwright, and Oxlint are already
  present. No new UI or chart dependency is justified by the audit.

## Theme architecture

`context/ThemeContext.jsx` defines seven persisted theme IDs: Paper Iris, Midnight
Nebula, Clay Sunrise, Moss Graphite, Ocean Mist, Cinema Night, and Mono Graphite.
`design-system/themes.css` maps shared semantic `--cv-*` tokens for those palettes.
The theme picker in `LayoutReimagined` reads the `THEMES` list, so it can present all
seven without duplicating theme data.

The interview also defines a separate `--iv-*` palette in
`styles/interviewDesignSystem.css`. The live studio applies a fixed `dark` theme and
`data-studio="live"`/`.studio-dark-theme` styling. As a result, its visuals do not
currently follow the user's selected global theme, despite the interview CSS header
claiming support for all seven. Some interview/report components also use fixed
color literals, which must be replaced or mapped before theme parity is complete.

## UX and implementation findings

1. **Several styling systems overlap.** Global styles load `index.css`,
   `reimagined.css`, `App.css`, and `ai8b.css`; route-level styles add large
   page-specific files. There is a parallel `cv-*` design-system layer and an
   interview-specific `iv-*` layer.
2. **The global shell and standalone workspaces are inconsistent.** The active
   shell is editorial and chapter-based, while interview and teaching use separate
   structures. The inactive `Layout.jsx` has its own navigation and six-item theme
   list, which can mislead future maintenance.
3. **Large components make redesign risky.** `InterviewPage.jsx`,
   `LiveInterviewStudio.jsx`, `DsaPracticePage.jsx`, and Teaching Studio pages
   contain thousands of lines. Layout work should separate view composition from
   session/API behavior incrementally, not replace these screens wholesale.
4. **The live interview should be split by question task.** It already detects
   coding versus explicit non-coding questions and conditionally renders the
   workbench. That behavior is a useful foundation for distinct technical, DSA,
   and behavioral workspace layouts; preserve this detection and session logic.
5. **Answer Coach, Socratic hints, and evaluation are already implemented as
   components.** They include API loading/error states or data-grounded dimensions,
   but their styling currently relies on inline declarations and interview-only
   tokens. Reuse these components and preserve their API semantics.
6. **Several secondary routes are easy to miss.** The README page catalog is not
   fully aligned with `App.jsx`; route discovery should be driven by the router,
   including aliases, legacy modes, and standalone Teaching pages.
7. **A visual-reference archive is available** at
   `../careerverse_all_themes_all_screens.zip`. Its listing contains 19 screenshots
   for each of the seven theme folders and a separate `live_interview_studio`
   collection. The archive's images have not yet been visually reviewed, so
   screenshot-based comparisons remain outstanding.

## Validation baseline

- `cd frontend && npm run build`: **passes**. Vite reports a minified JavaScript
  chunk of about 1.31 MB, above its 500 kB advisory threshold.
- `cd frontend && npm test`: **not clean before redesign**. The pre-change run
  reported 25 test files passing and one failing (216 passed, 1 failed); the existing
  failure is in `src/test/monthlyStreakTracker.test.jsx` because it cannot find
  “Binary Tree Maximum Path Sum”.
- After the Answer Coach change, the focused Answer Coach/workbench tests pass
  (9 tests). The full suite reports 26 files passing and one failing (219 passed,
  1 failed); it remains the same `monthlyStreakTracker.test.jsx` failure. The
  previous `scrollIntoView` unhandled exception did not recur in this run.
- Targeted Oxlint on the new Answer Coach component, its translations, and its tests
  passes. The interview page/component files also contain pre-existing lint warnings.
- The focused Answer Coach/workbench tests now live in
  `src/components/AnswerCoachingPanel.test.jsx` so the test file is not hidden by
  the repository's ignored `src/test/` directory rule.
- Reference-image review, actual-app screenshots, responsive route coverage, and
  the browser console/network have not yet been verified.

## Recommended implementation order

1. Establish one semantic token source and connect all seven themes to both the
   shared application shell and interview/teaching workspaces.
2. Refine the authenticated shell and route navigation without changing route
   behavior or API calls.
3. Redesign the live interview first, retaining session restoration, language,
   proctoring, adaptive follow-ups, candidate evidence, answer submission, and
   coding sandbox contracts.
4. Apply task-specific layouts to dashboard, profile/resume, career intelligence,
   DSA practice, Teaching Studio, evaluation, and history.
5. Add route-level browser verification and screenshot capture across themes and
   required viewport sizes; then address performance and test regressions.

