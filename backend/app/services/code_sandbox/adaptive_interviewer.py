"""
Adaptive Coding Interviewer Reasoning Engine for Cyra Vance (Sprint 2 Phase 3).

Aligns candidate coding submissions with Sprint 1 Socratic Multi-Turn Adaptive Engine:
  1. Compilation Error -> Probes syntax, types, imports, or language mechanics.
  2. Incorrect Output (Public) -> Probes algorithmic logic and execution tracing.
  3. Hidden Edge-Case Failure -> Probes boundary conditions without revealing hidden test data.
  4. Correct but Inefficient -> Probes time/space complexity optimization.
  5. Correct and Optimal -> Acknowledges demonstrated competency, resolves gaps, escalates difficulty.

Sprint 1 Invariants:
  - Max 2 follow-ups per core question/coding challenge.
  - Early-exit progression upon gap resolution or demonstrated mastery.
  - Educational guidance provided if candidate struggles across 2 follow-ups.
  - Difficulty tier progression: junior -> mid -> senior -> staff.
  - Strict confidentiality: Zero disclosure of hidden test cases, inputs, or outputs.
"""

import ast
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.code_execution import CyraCodingFeedback, PublicTestCaseResult
from app.services.code_sandbox.problem_repository import CodingProblem
from app.services.code_sandbox.schemas import BatchExecutionResult, ExecutionStatus

logger = logging.getLogger("careerverse.code_sandbox.adaptive_interviewer")


TIER_ORDER = ["junior", "mid", "senior", "staff"]


def analyze_solution_complexity(
    code: str,
    language: str,
    problem_id: str,
    runtime_ms: int = 0,
) -> Dict[str, Any]:
    """
    Performs static AST and heuristic analysis of candidate source code to estimate
    asymptotic time and space complexity without running code in-process.
    """
    clean_code = (code or "").strip()
    lang = (language or "python").lower()

    has_nested_loops = False
    uses_hash_map = False

    # 1. AST analysis for Python
    if "python" in lang:
        try:
            tree = ast.parse(clean_code)
            for node in ast.walk(tree):
                if isinstance(node, (ast.For, ast.While)):
                    for child in ast.walk(node):
                        if child is not node and isinstance(child, (ast.For, ast.While)):
                            has_nested_loops = True
                            break
                if isinstance(node, (ast.Dict, ast.Set, ast.DictComp, ast.SetComp)):
                    uses_hash_map = True
                if isinstance(node, ast.Call):
                    func_id = getattr(node.func, "id", "")
                    if func_id in ("dict", "set", "defaultdict", "Counter"):
                        uses_hash_map = True
        except Exception:
            pass

    # 2. Heuristic regex fallback for other languages (C++, Java, JavaScript, TypeScript)
    if not has_nested_loops:
        nested_patterns = [
            r"for\s*\([^)]*\)\s*\{[^}]*for\s*\(",
            r"for\s+.*:\s*\n\s+for\s+.*:",
            r"while\s*\([^)]*\)\s*\{[^}]*while\s*\(",
            r"for\s*\([^)]*\)\s*\{[^}]*while\s*\(",
        ]
        for pattern in nested_patterns:
            if re.search(pattern, clean_code, re.DOTALL):
                has_nested_loops = True
                break

    if not uses_hash_map:
        map_patterns = [
            r"\b(Map|HashMap|unordered_map|dict|set|HashSet)\b",
            r"\{\s*\}",
            r"\bnew\s+Map\b",
        ]
        for pattern in map_patterns:
            if re.search(pattern, clean_code):
                uses_hash_map = True
                break

    # 3. Problem-specific complexity baselines
    if problem_id == "two-sum":
        if has_nested_loops or not uses_hash_map:
            return {
                "estimated_time": "O(n²)",
                "estimated_space": "O(1)",
                "is_optimal": False,
                "target_optimal_time": "O(n)",
                "target_optimal_space": "O(n)",
                "reason": "Nested iteration detected over the array without hash map indexing.",
            }
        else:
            return {
                "estimated_time": "O(n)",
                "estimated_space": "O(n)",
                "is_optimal": True,
                "target_optimal_time": "O(n)",
                "target_optimal_space": "O(n)",
                "reason": "Single linear pass with hash map complement lookup.",
            }

    elif problem_id == "reverse-linked-list":
        return {
            "estimated_time": "O(n)",
            "estimated_space": "O(1)",
            "is_optimal": True,
            "target_optimal_time": "O(n)",
            "target_optimal_space": "O(1)",
            "reason": "Linear traversal with constant pointers.",
        }

    elif problem_id == "longest-substring-without-repeating-characters":
        if has_nested_loops:
            return {
                "estimated_time": "O(n²)",
                "estimated_space": "O(n)",
                "is_optimal": False,
                "target_optimal_time": "O(n)",
                "target_optimal_space": "O(min(m, n))",
                "reason": "Nested loops checking all substring slices.",
            }
        else:
            return {
                "estimated_time": "O(n)",
                "estimated_space": "O(min(m, n))",
                "is_optimal": True,
                "target_optimal_time": "O(n)",
                "target_optimal_space": "O(min(m, n))",
                "reason": "Linear scan with sliding window / set lookups.",
            }

    # Generic fallback
    return {
        "estimated_time": "O(n²)" if has_nested_loops else "O(n)",
        "estimated_space": "O(n)" if uses_hash_map else "O(1)",
        "is_optimal": not has_nested_loops,
        "target_optimal_time": "O(n)",
        "target_optimal_space": "O(n)",
        "reason": "Static control flow inspection.",
    }


def evaluate_coding_submission_for_cyra(
    problem: CodingProblem,
    batch_res: BatchExecutionResult,
    public_results: List[PublicTestCaseResult],
    all_public_passed: bool,
    all_hidden_passed: bool,
    code: str,
    language: str,
    current_adaptive_state: Dict[str, Any],
) -> Tuple[CyraCodingFeedback, Dict[str, Any]]:
    """
    Evaluates sandbox execution evidence and determines Cyra's pedagogical response
    and state updates, adhering strictly to Sprint 1 adaptive interviewer behavior.
    """
    adaptive_state = dict(current_adaptive_state or {})
    unresolved_gaps = list(adaptive_state.get("unresolved_gaps", []))
    covered_concepts = list(adaptive_state.get("covered_concepts", []))
    current_tier = adaptive_state.get("proficiency_tier", "mid")
    consecutive_strong = int(adaptive_state.get("consecutive_strong", 0))
    consecutive_struggling = int(adaptive_state.get("consecutive_struggling", 0))
    current_fu_depth = int(adaptive_state.get("follow_up_depth", 0))
    seen_followup_topics = list(adaptive_state.get("coding_followup_topics", []))

    cur_tier_idx = TIER_ORDER.index(current_tier) if current_tier in TIER_ORDER else 1
    next_tier = current_tier

    all_tests_passed = all_public_passed and all_hidden_passed

    # Static complexity analysis
    complexity = analyze_solution_complexity(
        code=code,
        language=language,
        problem_id=problem.problem_id,
        runtime_ms=batch_res.runtime_ms,
    )

    action: str
    cyra_message: str
    target_concept: str
    detected_gap: Optional[str] = None
    resolved_concept: Optional[str] = None
    diff_adjustment: str = "maintain"
    educational_guidance: Optional[str] = None
    is_follow_up_needed: bool = True
    next_fu_depth: int = current_fu_depth

    # ==========================================================================
    # SCENARIO 1: COMPILATION ERROR
    # ==========================================================================
    if batch_res.overall_status == ExecutionStatus.COMPILATION_ERROR:
        action = "probe_compilation"
        target_concept = f"{problem.category} - Language Syntax & Compilation"
        detected_gap = target_concept

        # Sanitize compiler message (first 2 lines only)
        raw_err = (batch_res.compilation_error or "Syntax or type mismatch encountered during compilation.").strip()
        first_line_err = raw_err.split("\n")[0][:120]

        cyra_message = (
            f"I noticed a compilation/syntax error in your {language} implementation: `{first_line_err}`. "
            f"In an interview, solid grasp of language mechanics is fundamental. "
            f"Walk me through what caused this syntax or type issue, and how you would adjust your imports or declarations."
        )

        consecutive_struggling += 1
        consecutive_strong = 0
        next_fu_depth = current_fu_depth + 1

    # ==========================================================================
    # SCENARIO 2: INCORRECT PUBLIC OUTPUT (WRONG ANSWER / RUNTIME ERROR)
    # ==========================================================================
    elif not all_public_passed:
        action = "probe_algorithm"
        target_concept = f"{problem.category} - Algorithmic Logic & Invariants"
        detected_gap = target_concept

        # Find first failing public test case (public test inputs/outputs are safe to reference)
        first_failed = next((r for r in public_results if not r.passed), None)
        if first_failed:
            inp_summary = first_failed.input_text.replace("\n", " ").strip()
            cyra_message = (
                f"Your solution did not produce the expected output on sample Case #{first_failed.case_number} "
                f"with input `{inp_summary}`. Expected `{first_failed.expected_output}`, but got `{first_failed.actual_output or 'None'}`. "
                f"Walk me through your execution logic step-by-step: where did the algorithm's state diverge from what you intended?"
            )
        else:
            cyra_message = (
                f"Your implementation encountered a runtime or logical mismatch on the sample test cases for {problem.title}. "
                f"Let's trace your loop invariants and state updates: what assumptions might not hold for all sample cases?"
            )

        consecutive_struggling += 1
        consecutive_strong = 0
        next_fu_depth = current_fu_depth + 1

    # ==========================================================================
    # SCENARIO 3: HIDDEN EDGE-CASE FAILURE
    # (Public test cases passed, but hidden test cases failed)
    # ==========================================================================
    elif all_public_passed and not all_hidden_passed:
        action = "probe_edge_cases"
        target_concept = f"{problem.category} - Boundary & Edge Cases"
        detected_gap = target_concept

        # CRITICAL CONFIDENTIALITY GUARANTEE: Never reveal hidden input values or expected outputs!
        cyra_message = (
            f"You successfully passed all public sample cases for {problem.title}—good progress! "
            f"However, your submission failed against hidden boundary test conditions. "
            f"Without looking at specific test cases, consider {problem.category}: "
            f"what edge conditions—such as empty structures, negative values, duplicates, zero boundaries, or large inputs—"
            f"could break your current logic?"
        )

        consecutive_struggling += 1
        consecutive_strong = 0
        next_fu_depth = current_fu_depth + 1

    # ==========================================================================
    # SCENARIO 4: CORRECT BUT INEFFICIENT SOLUTION
    # (All tests passed, but asymptotic complexity is suboptimal)
    # ==========================================================================
    elif all_tests_passed and not complexity["is_optimal"]:
        action = "probe_optimization"
        target_concept = f"{problem.category} - Asymptotic Optimization"
        detected_gap = target_concept

        est_time = complexity["estimated_time"]
        target_time = complexity["target_optimal_time"]

        cyra_message = (
            f"Your solution produces correct outputs across all test cases—well done! "
            f"However, your implementation appears to run in {est_time} time due to nested iterations. "
            f"In top-tier engineering interviews, scalability is key. "
            f"How can we trade space for time using an auxiliary data structure to optimize this to {target_time} runtime?"
        )

        # Mild positive progress, but room for optimization
        consecutive_strong = max(1, consecutive_strong)
        next_fu_depth = current_fu_depth + 1

    # ==========================================================================
    # SCENARIO 5: CORRECT AND OPTIMAL SOLUTION
    # (All passed, optimal complexity)
    # ==========================================================================
    else:
        action = "advance_and_escalate"
        target_concept = f"{problem.category} - Algorithmic Mastery"
        resolved_concept = problem.category

        est_time = complexity["estimated_time"]

        cyra_message = (
            f"Outstanding work! Your solution is functionally correct and achieves optimal {est_time} time complexity "
            f"with clean edge-case handling. You've demonstrated clear mastery of {problem.category}."
        )

        consecutive_strong += 1
        consecutive_struggling = 0
        diff_adjustment = "escalate"
        is_follow_up_needed = False
        next_fu_depth = 0

        # Escalate proficiency tier if performing strongly
        if cur_tier_idx < len(TIER_ORDER) - 1:
            next_tier = TIER_ORDER[cur_tier_idx + 1]

    # ==========================================================================
    # SPRINT 1 SOCRATIC MULTI-TURN LIMITS & EARLY-EXIT CONTROLLER
    # ==========================================================================

    # 1. Early-exit upon demonstrated mastery or resolving previous gap on Follow-up 1
    if action == "advance_and_escalate":
        is_follow_up_needed = False
        next_fu_depth = 0
        if resolved_concept and resolved_concept not in covered_concepts:
            covered_concepts.append(resolved_concept)
        # Remove any related gaps from unresolved_gaps
        unresolved_gaps = [g for g in unresolved_gaps if problem.category.lower() not in g.lower()]

    # 2. Enforce Max 2 follow-ups per problem
    elif next_fu_depth >= 2:
        # Candidate reached follow-up depth limit (2 follow-ups exhausted)
        is_follow_up_needed = False
        next_fu_depth = 0
        diff_adjustment = "maintain"

        # De-escalate proficiency tier if repeatedly struggling
        if consecutive_struggling >= 2 and cur_tier_idx > 0:
            next_tier = TIER_ORDER[cur_tier_idx - 1]
            diff_adjustment = "de-escalate"

        # Provide educational guidance explaining the optimal solution framework
        educational_guidance = (
            f"Mastery Insight for {problem.title} ({problem.category}): "
            f"The optimal solution requires {complexity.get('target_optimal_time', 'O(n)')} time. "
            f"Always consider pre-indexing elements in a hash map or utilizing two pointers to avoid nested O(n²) loops, "
            f"and guard against edge cases (empty inputs, negative bounds) at the start of your method."
        )

    else:
        # Normal follow-up progression (depth 1 of 2)
        is_follow_up_needed = True

    # Track knowledge gaps
    if detected_gap and detected_gap not in unresolved_gaps and detected_gap not in covered_concepts:
        unresolved_gaps.append(detected_gap)

    # Track follow-up topic to prevent repetitive inquiries
    if target_concept not in seen_followup_topics:
        seen_followup_topics.append(target_concept)

    # Update state dict
    adaptive_state["unresolved_gaps"] = unresolved_gaps
    adaptive_state["covered_concepts"] = covered_concepts
    adaptive_state["proficiency_tier"] = next_tier
    adaptive_state["consecutive_strong"] = consecutive_strong
    adaptive_state["consecutive_struggling"] = consecutive_struggling
    adaptive_state["follow_up_depth"] = next_fu_depth
    adaptive_state["probing_concept"] = target_concept if is_follow_up_needed else None
    adaptive_state["coding_followup_topics"] = seen_followup_topics
    if educational_guidance:
        adaptive_state["educational_guidance"] = educational_guidance

    feedback = CyraCodingFeedback(
        action=action,
        cyra_message=cyra_message,
        target_concept=target_concept,
        detected_gap=detected_gap,
        resolved_concept=resolved_concept,
        difficulty_adjustment=diff_adjustment,
        candidate_proficiency_tier=next_tier,
        follow_up_depth=next_fu_depth,
        is_follow_up_needed=is_follow_up_needed,
        educational_guidance=educational_guidance,
        complexity_analysis=complexity,
    )

    return feedback, adaptive_state
