"""
AI Adaptive DSA Practice Room Service (CareerVerse Phase 2).
Combines:
  - Connected LeetCode / HackerRank verified vs aggregate student analysis
  - ChromaDB RAG retrieval with metadata filtering & duplicate prevention
  - Groq LLM problem synthesis + mandatory Judge0 sandbox reference-solution validation
  - Adaptive difficulty & per-topic mastery progression
  - Cyra DSA Tutor & persistent learning/revision history
"""

from datetime import datetime, timedelta
import hashlib
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.ai.vector_store.chroma_client import ChromaVectorStore
from app.models.adaptive_dsa import (
    AdaptiveDsaAttempt,
    AdaptiveDsaProblem,
    AdaptiveDsaTutorMessage,
    StudentTopicMastery,
)
from app.models.dsa_studio import CandidateProblemStatus, PlatformProblemCatalogue, PlatformSyncLog
from app.models.hackerrank_profile import HackerRankProfile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.user import User
from app.services.code_sandbox.execution_service import SandboxExecutionSlot, _map_language
from app.services.code_sandbox.factory import get_sandbox_client
from app.services.code_sandbox.schemas import ExecutionStatus, SandboxExecutionLimits, TestCasePayload

logger = logging.getLogger("careerverse.adaptive_dsa")

CORE_DSA_TOPICS = [
    "Arrays & Hash Maps",
    "Two Pointers",
    "Sliding Window",
    "Stack & Queue",
    "Binary Search",
    "Linked List",
    "Trees & BST",
    "Graphs & BFS/DFS",
    "Dynamic Programming",
    "Heap / Priority Queue",
    "Backtracking",
    "Greedy",
]

DIFFICULTY_ORDER = ["Easy", "Medium", "Hard", "Advanced"]
SUPPORTED_LANGUAGES = ["python", "javascript", "typescript", "java", "cpp"]

_DSA_RAG_STORE: Optional[ChromaVectorStore] = None


def _get_dsa_rag_store() -> ChromaVectorStore:
    global _DSA_RAG_STORE
    if _DSA_RAG_STORE is None:
        _DSA_RAG_STORE = ChromaVectorStore(collection_name="dsa_problems_rag")
    return _DSA_RAG_STORE


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s[:120] or "adaptive-problem"


def _compute_fingerprint(title: str, description: str, topic: str) -> str:
    normalized = re.sub(r"\s+", " ", f"{title}|{topic}|{description[:300]}".lower()).strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _normalize_difficulty(diff: Optional[str]) -> str:
    d = (diff or "Medium").strip().capitalize()
    return d if d in DIFFICULTY_ORDER else "Medium"


def _next_difficulty(current: str) -> str:
    if current not in DIFFICULTY_ORDER:
        return "Medium"
    idx = DIFFICULTY_ORDER.index(current)
    return DIFFICULTY_ORDER[min(len(DIFFICULTY_ORDER) - 1, idx + 1)]


def _prev_difficulty(current: str) -> str:
    if current not in DIFFICULTY_ORDER:
        return "Easy"
    idx = DIFFICULTY_ORDER.index(current)
    return DIFFICULTY_ORDER[max(0, idx - 1)]


def _level_from_confidence(conf: float, solved: int) -> str:
    if solved == 0 and conf < 0.2:
        return "unpractised"
    if conf >= 0.85 and solved >= 3:
        return "mastered"
    if conf >= 0.7:
        return "strong"
    if conf >= 0.45:
        return "proficient"
    return "developing"


def _build_stdin_harness(language: str, code: str, function_name: str) -> str:
    """
    Supports both stdin/stdout programs and function-only solutions.
    If the candidate/reference code already reads stdin (input()/Scanner/cin/process.stdin),
    execute directly; otherwise wrap Python/JS/TS `solve`/`solution` cleanly.
    """
    lang = language.lower()
    if lang == "python":
        if "input(" in code or "sys.stdin" in code or "if __name__" in code:
            return code
        return (
            f"{code}\n\n"
            "import json, sys\n"
            "if __name__ == '__main__':\n"
            "    raw = sys.stdin.read().strip()\n"
            "    if raw:\n"
            "        try:\n"
            "            payload = json.loads(raw)\n"
            "        except Exception:\n"
            "            payload = raw\n"
            f"        fn = globals().get('{function_name}') or globals().get('solve') or globals().get('solution')\n"
            "        if fn:\n"
            "            res = fn(**payload) if isinstance(payload, dict) else (fn(*payload) if isinstance(payload, list) and fn.__code__.co_argcount > 1 else fn(payload))\n"
            "            print(json.dumps(res) if isinstance(res, (list, dict, bool)) else res)\n"
        )
    return code


def _serialize_problem(problem: AdaptiveDsaProblem, include_solution: bool = False) -> Dict[str, Any]:
    """Serializes an AdaptiveDsaProblem WITHOUT ever leaking hidden test cases."""
    payload: Dict[str, Any] = {
        "id": problem.id,
        "mode": problem.mode,
        "title": problem.title,
        "slug": problem.slug,
        "topic": problem.topic,
        "pattern": problem.pattern,
        "difficulty": problem.difficulty,
        "description": problem.description,
        "input_format": problem.input_format,
        "output_format": problem.output_format,
        "constraints": problem.constraints_json or [],
        "examples": problem.examples_json or [],
        "public_test_cases": problem.public_test_cases_json or [],
        "time_complexity": problem.time_complexity,
        "space_complexity": problem.space_complexity,
        "hints": problem.hints_json or [],
        "edge_cases": problem.edge_cases_json or [],
        "prerequisite_concepts": problem.prerequisite_concepts_json or [],
        "starter_code": problem.starter_code_json or {},
        "function_name": problem.function_name,
        "validation_status": problem.validation_status,
        "is_ai_generated": True,
        "source_label": "AI-Generated (Sandbox Validated)",
        "status": problem.status,
        "saved_drafts": problem.saved_drafts_json or {},
        "hints_revealed": problem.hints_revealed or 0,
        "created_at": problem.created_at.isoformat() if problem.created_at else None,
    }
    if include_solution or problem.status == "solved":
        payload["reference_solution"] = problem.reference_solution
        payload["approach_explanation"] = problem.approach_explanation
    return payload


def _sync_topic_mastery_from_history(db: Session, user: User) -> List[StudentTopicMastery]:
    """
    Builds/updates StudentTopicMastery from verified CandidateProblemStatus + AdaptiveDsaAttempt records.
    Never treats aggregate unverified counts as verified problem records.
    """
    verified_rows = (
        db.query(CandidateProblemStatus, PlatformProblemCatalogue)
        .join(PlatformProblemCatalogue, CandidateProblemStatus.problem_id == PlatformProblemCatalogue.id)
        .filter(
            CandidateProblemStatus.user_id == user.id,
            CandidateProblemStatus.status == "solved",
        )
        .all()
    )

    verified_by_topic: Dict[str, int] = {}
    for _status_row, cat_row in verified_rows:
        t = cat_row.topic or "Arrays & Hash Maps"
        verified_by_topic[t] = verified_by_topic.get(t, 0) + 1

    existing_rows = (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id)
        .all()
    )
    existing_map = {r.topic: r for r in existing_rows}

    for topic in set(CORE_DSA_TOPICS) | set(verified_by_topic.keys()):
        v_count = verified_by_topic.get(topic, 0)
        row = existing_map.get(topic)
        if not row:
            conf = min(0.85, 0.1 + v_count * 0.15) if v_count > 0 else 0.1
            diff = "Hard" if v_count >= 5 else ("Medium" if v_count >= 2 else "Easy")
            row = StudentTopicMastery(
                user_id=user.id,
                topic=topic,
                level=_level_from_confidence(conf, v_count),
                confidence=round(conf, 2),
                current_difficulty=diff,
                verified_solved_count=v_count,
                attempts_count=0,
                hints_used_total=0,
                weak_patterns_json=[],
            )
            db.add(row)
            existing_map[topic] = row
        else:
            if v_count > row.verified_solved_count:
                row.verified_solved_count = v_count
                row.confidence = round(max(row.confidence, min(0.85, 0.1 + v_count * 0.15)), 2)
                row.level = _level_from_confidence(row.confidence, row.verified_solved_count)

    db.commit()
    return (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id)
        .order_by(StudentTopicMastery.confidence.desc())
        .all()
    )


def get_adaptive_dsa_overview(db: Session, user: User) -> Dict[str, Any]:
    """Returns structured student DSA profile, verified vs reported history, mastery, and recommendations."""
    mastery_rows = _sync_topic_mastery_from_history(db, user)

    lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
    hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()
    sync_logs = db.query(PlatformSyncLog).filter(PlatformSyncLog.user_id == user.id).all()

    verified_solved = (
        db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.status == "solved")
        .count()
    )
    reported_total = (lc.total_solved if lc else 0) + (hr.total_solved if hr else 0)
    unknown_historical_count = max(0, reported_total - verified_solved)

    strong_topics = [
        {"topic": r.topic, "level": r.level, "confidence": r.confidence, "verified_solved": r.verified_solved_count, "difficulty": r.current_difficulty}
        for r in mastery_rows
        if r.confidence >= 0.65
    ]
    weak_topics = [
        {"topic": r.topic, "level": r.level, "confidence": r.confidence, "verified_solved": r.verified_solved_count, "difficulty": r.current_difficulty}
        for r in mastery_rows
        if 0.15 <= r.confidence < 0.65
    ]
    unpractised_topics = [
        {"topic": r.topic, "level": r.level, "confidence": r.confidence, "verified_solved": r.verified_solved_count, "difficulty": r.current_difficulty}
        for r in mastery_rows
        if r.confidence < 0.15 and r.attempts_count == 0
    ]

    recent_problems = (
        db.query(AdaptiveDsaProblem)
        .filter(
            AdaptiveDsaProblem.user_id == user.id,
            AdaptiveDsaProblem.validation_status == "validated",
        )
        .order_by(AdaptiveDsaProblem.created_at.desc())
        .limit(15)
        .all()
    )
    recent_attempts = (
        db.query(AdaptiveDsaAttempt)
        .filter(AdaptiveDsaAttempt.user_id == user.id)
        .order_by(AdaptiveDsaAttempt.created_at.desc())
        .limit(10)
        .all()
    )

    # Calculate real streak from attempt dates
    attempt_dates = sorted({a.created_at.date() for a in recent_attempts if a.created_at}, reverse=True)
    streak = 0
    if attempt_dates:
        today = datetime.utcnow().date()
        cursor = today if attempt_dates[0] == today else (today - timedelta(days=1) if attempt_dates[0] == today - timedelta(days=1) else None)
        if cursor:
            date_set = set(attempt_dates)
            while cursor in date_set:
                streak += 1
                cursor -= timedelta(days=1)

    avg_conf = round(sum(r.confidence for r in mastery_rows) / max(1, len(mastery_rows)), 2)
    dsa_level = "Advanced" if avg_conf >= 0.7 else ("Intermediate" if avg_conf >= 0.35 else "Beginner")

    recommended_unsolved = unpractised_topics[0] if unpractised_topics else (weak_topics[0] if weak_topics else None)
    recommended_mastery = strong_topics[0] if strong_topics else None

    return {
        "student_id": user.id,
        "dsa_level": dsa_level,
        "average_confidence": avg_conf,
        "streak_days": streak,
        "data_integrity": {
            "verified_solved_problems": verified_solved,
            "reported_aggregate_solved": reported_total,
            "unknown_historical_identifiers": unknown_historical_count,
            "leetcode_connected": bool(lc),
            "hackerrank_connected": bool(hr),
            "sync_completeness": [
                {
                    "platform": log.platform,
                    "history_completeness": log.history_completeness,
                    "verified_solved": log.verified_solved_count,
                    "reported_solved": log.reported_solved_count,
                }
                for log in sync_logs
            ],
        },
        "topic_mastery": [
            {
                "topic": r.topic,
                "level": r.level,
                "confidence": r.confidence,
                "current_difficulty": r.current_difficulty,
                "verified_problems": r.verified_solved_count,
                "attempts_count": r.attempts_count,
                "weak_patterns": r.weak_patterns_json or [],
                "next_revision_at": r.next_revision_at.isoformat() if r.next_revision_at else None,
            }
            for r in mastery_rows
        ],
        "strong_topics": strong_topics,
        "weak_topics": weak_topics,
        "unpractised_topics": unpractised_topics,
        "recommended_next": {
            "learn_unsolved": recommended_unsolved,
            "test_mastery": recommended_mastery,
        },
        "recent_problems": [_serialize_problem(p) for p in recent_problems],
        "recent_attempts": [
            {
                "id": a.id,
                "problem_id": a.problem_id,
                "language": a.language,
                "verdict": a.verdict,
                "passed_count": a.passed_count,
                "total_count": a.total_count,
                "runtime_ms": a.runtime_ms,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in recent_attempts
        ],
    }


def _retrieve_rag_context(
    db: Session,
    user: User,
    topic: str,
    difficulty: str,
    mode: str,
) -> Dict[str, Any]:
    """
    RAG Retrieval Stage:
      1. Queries platform catalogue + student solved/unsolved statuses.
      2. Queries ChromaDB vector store (`dsa_problems_rag`) with metadata filtering.
    """
    solved_rows = (
        db.query(PlatformProblemCatalogue.title, PlatformProblemCatalogue.topic, PlatformProblemCatalogue.difficulty)
        .join(CandidateProblemStatus, CandidateProblemStatus.problem_id == PlatformProblemCatalogue.id)
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.status == "solved")
        .limit(10)
        .all()
    )
    prev_generated = (
        db.query(AdaptiveDsaProblem.title, AdaptiveDsaProblem.fingerprint, AdaptiveDsaProblem.topic)
        .filter(AdaptiveDsaProblem.user_id == user.id)
        .order_by(AdaptiveDsaProblem.created_at.desc())
        .limit(15)
        .all()
    )

    retrieved_docs: List[str] = []
    try:
        store = _get_dsa_rag_store()
        if store.collection is not None:
            # Index up to 25 catalogue problems lazily if collection is empty
            if store.collection.count() == 0:
                cat_rows = db.query(PlatformProblemCatalogue).limit(40).all()
                if cat_rows:
                    store.collection.upsert(
                        ids=[f"cat_{r.id}" for r in cat_rows],
                        documents=[f"{r.title} | {r.topic} | {r.difficulty} | {(r.description or '')[:300]}" for r in cat_rows],
                        metadatas=[{"topic": r.topic or "General", "difficulty": r.difficulty or "Medium", "source": r.platform or "Catalogue"} for r in cat_rows],
                    )
            query_res = store.collection.query(
                query_texts=[f"{topic} {difficulty} {mode} algorithmic pattern"],
                n_results=4,
                where={"topic": topic} if store.collection.count() > 0 else None,
            )
            docs = (query_res or {}).get("documents") or [[]]
            retrieved_docs = [str(d) for d in docs[0] if d]
    except Exception as exc:
        logger.warning("ChromaDB DSA retrieval fallback: %s", exc)

    return {
        "solved_reference_titles": [r.title for r in solved_rows],
        "previous_generated_titles": [r.title for r in prev_generated],
        "previous_fingerprints": {r.fingerprint for r in prev_generated},
        "retrieved_snippets": retrieved_docs,
    }


def _validate_problem_in_sandbox(problem_spec: Dict[str, Any]) -> Tuple[bool, Dict[str, Any]]:
    """
    Mandatory Sandbox Validation Gate:
      Executes the generated Python reference_solution against ALL public + hidden test cases
      via the real Judge0 sandbox. Never uses Python eval/exec in FastAPI!
    """
    ref_code = (problem_spec.get("reference_solution") or "").strip()
    public_cases = problem_spec.get("public_test_cases") or []
    hidden_cases = problem_spec.get("hidden_test_cases") or []
    all_cases = list(public_cases) + list(hidden_cases)

    if not ref_code or len(public_cases) < 1 or len(hidden_cases) < 1:
        return False, {"reason": "Missing reference solution or public/hidden test cases."}

    if not problem_spec.get("title") or not problem_spec.get("description"):
        return False, {"reason": "Missing problem title or description."}

    test_payloads = [
        TestCasePayload(
            id=idx + 1,
            input_text=str(tc.get("input", "")),
            expected_output=str(tc.get("expected_output", "")),
            is_hidden=idx >= len(public_cases),
        )
        for idx, tc in enumerate(all_cases)
    ]

    harnessed_code = _build_stdin_harness("python", ref_code, problem_spec.get("function_name", "solve"))
    client = get_sandbox_client()
    with SandboxExecutionSlot():
        resp = client.execute_batch(
            code=harnessed_code,
            language=_map_language("python"),
            test_cases=test_payloads,
            limits=SandboxExecutionLimits(),
        )

    passed = sum(1 for r in resp.results if r.passed)
    total = len(resp.results)
    ok = resp.overall_status == ExecutionStatus.ACCEPTED and passed == total and total >= 2
    return ok, {
        "overall_status": resp.overall_status.value,
        "passed": passed,
        "total": total,
        "errors": [r.stderr or r.compile_output for r in resp.results if not r.passed][:2],
    }


def _build_validated_pattern_fallback(topic: str, difficulty: str, mode: str) -> Dict[str, Any]:
    """
    Deterministic, pattern-transfer problem templates when LLM is rate-limited/unavailable.
    Still undergoes mandatory Judge0 sandbox validation before publishing.
    """
    t_lower = topic.lower()
    if "sliding" in t_lower or "pointer" in t_lower:
        return {
            "title": f"Bounded Latency Window ({difficulty})" if mode == "learn_unsolved" else f"Adaptive Peak-Floor Subarray ({difficulty} Variation)",
            "pattern": "Sliding Window with Monotonic Bounds",
            "difficulty": difficulty,
            "description": (
                "Given an array of integers `nums` (separated by spaces on line 1) and an integer `k` (line 2), "
                "return the length of the longest contiguous subarray where `max(subarray) - min(subarray) <= k`."
            ),
            "input_format": "Line 1: space-separated integers `nums`. Line 2: integer `k`.",
            "output_format": "Single integer representing the maximum valid window length.",
            "constraints": ["1 <= len(nums) <= 10^5", "-10^6 <= nums[i] <= 10^6", "0 <= k <= 10^6"],
            "examples": [
                {"input": "8 2 4 7\n4", "output": "2", "explanation": "[2, 4] and [4, 7] both have max - min <= 4."},
                {"input": "10 1 2 4 7 2\n5", "output": "4", "explanation": "[1, 2, 4, 2] has max 4 and min 1 (diff 3 <= 5)."},
            ],
            "public_test_cases": [
                {"input": "8 2 4 7\n4", "expected_output": "2"},
                {"input": "10 1 2 4 7 2\n5", "expected_output": "4"},
            ],
            "hidden_test_cases": [
                {"input": "5\n0", "expected_output": "1"},
                {"input": "-3 -1 -2 0\n2", "expected_output": "3"},
                {"input": "4 4 4 4\n0", "expected_output": "4"},
            ],
            "reference_solution": (
                "from collections import deque\nimport sys\n\n"
                "def solve():\n"
                "    lines = [l.strip() for l in sys.stdin.read().splitlines() if l.strip()]\n"
                "    if not lines:\n"
                "        print(0)\n"
                "        return\n"
                "    nums = list(map(int, lines[0].split()))\n"
                "    k = int(lines[1]) if len(lines) > 1 else 0\n"
                "    max_dq, min_dq = deque(), deque()\n"
                "    left = ans = 0\n"
                "    for right, x in enumerate(nums):\n"
                "        while max_dq and nums[max_dq[-1]] < x:\n"
                "            max_dq.pop()\n"
                "        while min_dq and nums[min_dq[-1]] > x:\n"
                "            min_dq.pop()\n"
                "        max_dq.append(right)\n"
                "        min_dq.append(right)\n"
                "        while nums[max_dq[0]] - nums[min_dq[0]] > k:\n"
                "            left += 1\n"
                "            if max_dq[0] < left: max_dq.popleft()\n"
                "            if min_dq[0] < left: min_dq.popleft()\n"
                "        ans = max(ans, right - left + 1)\n"
                "    print(ans)\n\n"
                "if __name__ == '__main__':\n"
                "    solve()\n"
            ),
            "approach_explanation": "Maintain two monotonic deques for window max and min in O(N) time and O(N) space.",
            "time_complexity": "O(N)",
            "space_complexity": "O(N)",
            "hints": [
                "Track both the current window maximum and minimum as the right pointer expands.",
                "Use two monotonic deques so shrinking the left pointer updates max/min in amortized O(1) time.",
            ],
            "edge_cases": ["Single element array", "All identical elements with k=0", "Negative integers"],
            "prerequisite_concepts": ["Two Pointers", "Monotonic Deque"],
            "function_name": "solve",
            "starter_code": {
                "python": "import sys\nfrom collections import deque\n\ndef solve():\n    lines = [l.strip() for l in sys.stdin.read().splitlines() if l.strip()]\n    nums = list(map(int, lines[0].split()))\n    k = int(lines[1])\n    # Write your O(N) sliding window solution\n    print(0)\n\nif __name__ == '__main__':\n    solve()\n",
                "javascript": "const fs = require('fs');\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\nconst nums = lines[0].trim().split(/\\s+/).map(Number);\nconst k = Number(lines[1]);\n// Print the longest valid subarray length\nconsole.log(0);\n",
                "typescript": "import * as fs from 'fs';\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\nconst nums: number[] = lines[0].trim().split(/\\s+/).map(Number);\nconst k: number = Number(lines[1]);\nconsole.log(0);\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    String[] parts = sc.nextLine().trim().split(\"\\\\s+\");\n    int k = Integer.parseInt(sc.nextLine().trim());\n    System.out.println(0);\n  }\n}\n",
                "cpp": "#include <iostream>\n#include <vector>\n#include <sstream>\nusing namespace std;\nint main() {\n  string line; getline(cin, line);\n  int k; cin >> k;\n  cout << 0 << endl;\n  return 0;\n}\n",
            },
        }

    # Arrays / Hash Maps / General default with stdin-stdout
    return {
        "title": f"Subarray Sum & Zero-Balance Count ({difficulty})" if mode == "learn_unsolved" else f"Weighted Prefix Equilibrium ({difficulty} Variation)",
        "pattern": "Prefix Sum + Hash Map Frequency",
        "difficulty": difficulty,
        "description": (
            "Given space-separated integers `nums` on line 1 and target integer `k` on line 2, "
            "count the total number of contiguous subarrays whose sum equals `k`."
        ),
        "input_format": "Line 1: space-separated integers `nums`. Line 2: target integer `k`.",
        "output_format": "Single integer: number of contiguous subarrays summing to `k`.",
        "constraints": ["1 <= len(nums) <= 10^5", "-10^4 <= nums[i] <= 10^4", "-10^7 <= k <= 10^7"],
        "examples": [
            {"input": "1 1 1\n2", "output": "2", "explanation": "Subarrays [0..1] and [1..2] both sum to 2."},
            {"input": "1 2 3\n3", "output": "2", "explanation": "[1, 2] and [3] sum to 3."},
        ],
        "public_test_cases": [
            {"input": "1 1 1\n2", "expected_output": "2"},
            {"input": "1 2 3\n3", "expected_output": "2"},
        ],
        "hidden_test_cases": [
            {"input": "-1 -1 1\n0", "expected_output": "1"},
            {"input": "0 0 0\n0", "expected_output": "6"},
            {"input": "5\n5", "expected_output": "1"},
        ],
        "reference_solution": (
            "import sys\n\n"
            "def solve():\n"
            "    lines = [l.strip() for l in sys.stdin.read().splitlines() if l.strip()]\n"
            "    nums = list(map(int, lines[0].split()))\n"
            "    k = int(lines[1])\n"
            "    counts = {0: 1}\n"
            "    prefix = ans = 0\n"
            "    for x in nums:\n"
            "        prefix += x\n"
            "        ans += counts.get(prefix - k, 0)\n"
            "        counts[prefix] = counts.get(prefix, 0) + 1\n"
            "    print(ans)\n\n"
            "if __name__ == '__main__':\n"
            "    solve()\n"
        ),
        "approach_explanation": "Accumulate running prefix sums and store prefix frequencies in a hash map to count valid `prefix - k` matches in O(N) time.",
        "time_complexity": "O(N)",
        "space_complexity": "O(N)",
        "hints": [
            "If prefix[j] - prefix[i] == k, then the subarray (i..j] sums to k.",
            "Maintain a hash map of prefix sum frequencies initialized with {0: 1} to handle negative numbers and zeros.",
        ],
        "edge_cases": ["Negative numbers (sliding window fails!)", "All zeros", "Single element matching k"],
        "prerequisite_concepts": ["Prefix Sums", "Hash Map Frequency Counting"],
        "function_name": "solve",
        "starter_code": {
            "python": "import sys\n\ndef solve():\n    lines = [l.strip() for l in sys.stdin.read().splitlines() if l.strip()]\n    nums = list(map(int, lines[0].split()))\n    k = int(lines[1])\n    # Write your O(N) prefix-sum + hash map solution\n    print(0)\n\nif __name__ == '__main__':\n    solve()\n",
            "javascript": "const fs = require('fs');\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\nconst nums = lines[0].trim().split(/\\s+/).map(Number);\nconst k = Number(lines[1]);\nconsole.log(0);\n",
            "typescript": "import * as fs from 'fs';\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\nconst nums: number[] = lines[0].trim().split(/\\s+/).map(Number);\nconst k: number = Number(lines[1]);\nconsole.log(0);\n",
            "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    String[] parts = sc.nextLine().trim().split(\"\\\\s+\");\n    int k = Integer.parseInt(sc.nextLine().trim());\n    System.out.println(0);\n  }\n}\n",
            "cpp": "#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n  string line; getline(cin, line);\n  int k; cin >> k;\n  cout << 0 << endl;\n  return 0;\n}\n",
        },
    }


def generate_adaptive_dsa_problem(
    db: Session,
    user: User,
    mode: str = "learn_unsolved",
    topic: Optional[str] = None,
    difficulty: Optional[str] = None,
) -> Dict[str, Any]:
    """
    RAG + LLM + Mandatory Judge0 Sandbox Validation pipeline.
    Supports:
      - mode='learn_unsolved': targets weak/unpractised topics
      - mode='test_mastery': generates harder pattern-transfer variations for strong topics
    """
    mode_norm = "test_mastery" if mode == "test_mastery" else "learn_unsolved"
    mastery_rows = _sync_topic_mastery_from_history(db, user)

    if not topic:
        if mode_norm == "learn_unsolved":
            unpractised = [r for r in mastery_rows if r.confidence < 0.65]
            chosen = sorted(unpractised, key=lambda r: r.confidence)[0] if unpractised else mastery_rows[-1]
            topic = chosen.topic
        else:
            strong = [r for r in mastery_rows if r.confidence >= 0.65]
            chosen = strong[0] if strong else mastery_rows[0]
            topic = chosen.topic

    topic_row = next((r for r in mastery_rows if r.topic == topic), None)
    if not difficulty:
        base_diff = topic_row.current_difficulty if topic_row else "Easy"
        difficulty = _next_difficulty(base_diff) if mode_norm == "test_mastery" else base_diff
    difficulty = _normalize_difficulty(difficulty)

    rag_ctx = _retrieve_rag_context(db, user, topic, difficulty, mode_norm)

    spec: Optional[Dict[str, Any]] = None
    validation_report: Dict[str, Any] = {}

    for attempt_idx in range(2):
        candidate_spec = None
        try:
            provider = get_model_provider()
            prompt = (
                f"Generate an original, stdin/stdout competitive-programming DSA problem in JSON.\n"
                f"Mode: {mode_norm} ({'pattern-transfer harder variation' if mode_norm == 'test_mastery' else 'foundational concept learning'})\n"
                f"Topic: {topic}\nDifficulty: {difficulty}\n"
                f"Avoid duplicating these titles: {rag_ctx['previous_generated_titles'][:8]}\n"
                f"Retrieved context: {rag_ctx['retrieved_snippets'][:2]}\n\n"
                "STRICT JSON SCHEMA:\n"
                "{\n"
                '  "title": string,\n'
                '  "pattern": string,\n'
                '  "description": string,\n'
                '  "input_format": string (must use simple stdin lines),\n'
                '  "output_format": string (single stdout line),\n'
                '  "constraints": [string],\n'
                '  "examples": [{"input": string, "output": string, "explanation": string}],\n'
                '  "public_test_cases": [{"input": string, "expected_output": string}],\n'
                '  "hidden_test_cases": [{"input": string, "expected_output": string}],\n'
                '  "reference_solution": string (complete Python 3 stdin->stdout script using sys.stdin.read()),\n'
                '  "approach_explanation": string,\n'
                '  "time_complexity": string,\n'
                '  "space_complexity": string,\n'
                '  "hints": [string, string],\n'
                '  "edge_cases": [string],\n'
                '  "prerequisite_concepts": [string],\n'
                '  "starter_code": {"python": string, "javascript": string, "typescript": string, "java": string, "cpp": string}\n'
                "}\n"
            )
            ai_resp = provider.generate(
                system_prompt="You are a Staff Algorithmic Problem Designer. Output ONLY valid JSON. All test cases must match the Python reference_solution stdout exactly.",
                user_message=prompt,
                response_schema={},
                max_completion_tokens=2200,
            )
            raw = (ai_resp.content or "").strip()
            s_idx, e_idx = raw.find("{"), raw.rfind("}")
            if s_idx >= 0 and e_idx > s_idx:
                candidate_spec = json.loads(raw[s_idx : e_idx + 1])
        except Exception as exc:
            logger.warning("LLM DSA generation attempt %d failed: %s", attempt_idx + 1, exc)

        if candidate_spec:
            fp = _compute_fingerprint(candidate_spec.get("title", ""), candidate_spec.get("description", ""), topic)
            if fp in rag_ctx["previous_fingerprints"]:
                continue
            ok, report = _validate_problem_in_sandbox(candidate_spec)
            validation_report = report
            if ok:
                spec = candidate_spec
                break

    if spec is None:
        fallback_spec = _build_validated_pattern_fallback(topic, difficulty, mode_norm)
        ok, report = _validate_problem_in_sandbox(fallback_spec)
        validation_report = report
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Generated problem failed mandatory sandbox validation: {report}",
            )
        spec = fallback_spec

    fp = _compute_fingerprint(spec["title"], spec["description"], topic)
    problem = AdaptiveDsaProblem(
        user_id=user.id,
        mode=mode_norm,
        title=str(spec["title"]),
        slug=_slugify(spec["title"]),
        fingerprint=fp,
        topic=topic,
        pattern=str(spec.get("pattern") or topic),
        difficulty=difficulty,
        description=str(spec["description"]),
        input_format=str(spec.get("input_format") or ""),
        output_format=str(spec.get("output_format") or ""),
        constraints_json=spec.get("constraints") or [],
        examples_json=spec.get("examples") or [],
        public_test_cases_json=spec.get("public_test_cases") or [],
        hidden_test_cases_json=spec.get("hidden_test_cases") or [],
        reference_solution=str(spec.get("reference_solution") or ""),
        approach_explanation=str(spec.get("approach_explanation") or ""),
        time_complexity=str(spec.get("time_complexity") or "O(N)"),
        space_complexity=str(spec.get("space_complexity") or "O(N)"),
        hints_json=spec.get("hints") or [],
        edge_cases_json=spec.get("edge_cases") or [],
        prerequisite_concepts_json=spec.get("prerequisite_concepts") or [],
        starter_code_json=spec.get("starter_code") or {},
        function_name=str(spec.get("function_name") or "solve"),
        validation_status="validated",
        validation_report_json=validation_report,
        rag_context_json={"retrieved_count": len(rag_ctx["retrieved_snippets"]), "mode": mode_norm},
        is_ai_generated=True,
        status="active",
    )
    db.add(problem)
    db.commit()
    db.refresh(problem)

    # Index newly validated problem in ChromaDB for future deduplication & retrieval
    try:
        store = _get_dsa_rag_store()
        if store.collection is not None:
            store.collection.upsert(
                ids=[f"adaptive_{problem.id}"],
                documents=[f"{problem.title} | {problem.topic} | {problem.difficulty} | {problem.description[:300]}"],
                metadatas=[{"topic": problem.topic, "difficulty": problem.difficulty, "source": "CareerVerseAI", "fingerprint": fp}],
            )
    except Exception:
        pass

    return _serialize_problem(problem)


def get_student_adaptive_problem(db: Session, user: User, problem_id: int) -> Dict[str, Any]:
    """Fetches a student's problem with strict ownership check and zero hidden-test leakage."""
    problem = db.query(AdaptiveDsaProblem).filter(AdaptiveDsaProblem.id == problem_id).first()
    if not problem or problem.user_id != user.id:
        raise HTTPException(status_code=404, detail="Adaptive DSA problem not found.")
    attempts = (
        db.query(AdaptiveDsaAttempt)
        .filter(AdaptiveDsaAttempt.problem_id == problem.id, AdaptiveDsaAttempt.user_id == user.id)
        .order_by(AdaptiveDsaAttempt.created_at.desc())
        .all()
    )
    tutor_msgs = (
        db.query(AdaptiveDsaTutorMessage)
        .filter(AdaptiveDsaTutorMessage.problem_id == problem.id, AdaptiveDsaTutorMessage.user_id == user.id)
        .order_by(AdaptiveDsaTutorMessage.created_at.asc())
        .all()
    )
    data = _serialize_problem(problem, include_solution=len(attempts) > 0)
    data["attempts"] = [
        {
            "id": a.id,
            "language": a.language,
            "verdict": a.verdict,
            "passed_count": a.passed_count,
            "total_count": a.total_count,
            "runtime_ms": a.runtime_ms,
            "memory_kb": a.memory_kb,
            "evaluation": a.evaluation_json,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in attempts
    ]
    data["tutor_messages"] = [
        {"id": m.id, "role": m.role, "action_type": m.action_type, "content": m.content}
        for m in tutor_msgs
    ]
    return data


def save_problem_draft(db: Session, user: User, problem_id: int, language: str, code: str) -> Dict[str, Any]:
    problem = db.query(AdaptiveDsaProblem).filter(AdaptiveDsaProblem.id == problem_id).first()
    if not problem or problem.user_id != user.id:
        raise HTTPException(status_code=404, detail="Adaptive DSA problem not found.")
    drafts = dict(problem.saved_drafts_json or {})
    drafts[language] = code
    problem.saved_drafts_json = drafts
    db.commit()
    return {"status": "saved", "language": language}


def run_adaptive_problem(
    db: Session,
    user: User,
    problem_id: int,
    language: str,
    code: str,
) -> Dict[str, Any]:
    """Executes code against PUBLIC sample test cases only."""
    problem = db.query(AdaptiveDsaProblem).filter(AdaptiveDsaProblem.id == problem_id).first()
    if not problem or problem.user_id != user.id:
        raise HTTPException(status_code=404, detail="Adaptive DSA problem not found.")

    drafts = dict(problem.saved_drafts_json or {})
    drafts[language] = code
    problem.saved_drafts_json = drafts
    db.commit()

    public_cases = problem.public_test_cases_json or []
    payloads = [
        TestCasePayload(
            id=idx + 1,
            input_text=str(tc.get("input", "")),
            expected_output=str(tc.get("expected_output", "")),
            is_hidden=False,
        )
        for idx, tc in enumerate(public_cases)
    ]

    client = get_sandbox_client()
    with SandboxExecutionSlot():
        resp = client.execute_batch(
            code=_build_stdin_harness(language, code, problem.function_name),
            language=_map_language(language),
            test_cases=payloads,
            limits=SandboxExecutionLimits(),
        )

    return {
        "overall_status": resp.overall_status.value,
        "passed_count": sum(1 for r in resp.results if r.passed),
        "total_count": len(resp.results),
        "runtime_ms": resp.runtime_ms,
        "memory_kb": resp.memory_kb,
        "public_results": [
            {
                "id": f"pub-{r.case_number}",
                "passed": r.passed,
                "status": r.status.value,
                "input": public_cases[idx].get("input", "") if idx < len(public_cases) else "",
                "expected_output": public_cases[idx].get("expected_output", "") if idx < len(public_cases) else "",
                "actual_output": r.actual_output,
                "stderr": r.stderr or r.compile_output,
            }
            for idx, r in enumerate(resp.results)
        ],
    }


def submit_adaptive_problem(
    db: Session,
    user: User,
    problem_id: int,
    language: str,
    code: str,
    hints_used: int = 0,
    time_taken_sec: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Executes code against PUBLIC + HIDDEN test cases in the real sandbox.
    Never exposes hidden inputs/expected outputs. Updates StudentTopicMastery & problem status.
    """
    problem = db.query(AdaptiveDsaProblem).filter(AdaptiveDsaProblem.id == problem_id).first()
    if not problem or problem.user_id != user.id:
        raise HTTPException(status_code=404, detail="Adaptive DSA problem not found.")

    public_cases = problem.public_test_cases_json or []
    hidden_cases = problem.hidden_test_cases_json or []
    all_cases = list(public_cases) + list(hidden_cases)

    payloads = [
        TestCasePayload(
            id=idx + 1,
            input_text=str(tc.get("input", "")),
            expected_output=str(tc.get("expected_output", "")),
            is_hidden=idx >= len(public_cases),
        )
        for idx, tc in enumerate(all_cases)
    ]

    client = get_sandbox_client()
    with SandboxExecutionSlot():
        resp = client.execute_batch(
            code=_build_stdin_harness(language, code, problem.function_name),
            language=_map_language(language),
            test_cases=payloads,
            limits=SandboxExecutionLimits(),
        )

    passed_count = sum(1 for r in resp.results if r.passed)
    total_count = len(resp.results)
    verdict = resp.overall_status.value

    # Update StudentTopicMastery via adaptive progression rules
    mastery = (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id, StudentTopicMastery.topic == problem.topic)
        .first()
    )
    if not mastery:
        mastery = StudentTopicMastery(user_id=user.id, topic=problem.topic)
        db.add(mastery)

    mastery.attempts_count += 1
    mastery.hints_used_total += max(0, hints_used)
    mastery.last_practiced_at = datetime.utcnow()

    prior_failed_attempts = (
        db.query(AdaptiveDsaAttempt)
        .filter(
            AdaptiveDsaAttempt.problem_id == problem.id,
            AdaptiveDsaAttempt.user_id == user.id,
            AdaptiveDsaAttempt.verdict != "Accepted",
        )
        .count()
    )

    if verdict == "Accepted":
        problem.status = "solved"
        mastery.verified_solved_count += 1
        if hints_used == 0:
            mastery.confidence = round(min(1.0, mastery.confidence + 0.18), 2)
            if mastery.confidence >= 0.55:
                mastery.current_difficulty = _next_difficulty(mastery.current_difficulty)
            progression_note = "Solved independently without hints — topic confidence increased."
        else:
            mastery.confidence = round(min(1.0, mastery.confidence + 0.08), 2)
            progression_note = "Solved with hints — difficulty retained so you can verify independent transfer later."
        mastery.next_revision_at = datetime.utcnow() + timedelta(days=7 if hints_used == 0 else 2)
    else:
        problem.status = "needs_revision"
        mastery.confidence = round(max(0.05, mastery.confidence - 0.05), 2)
        if prior_failed_attempts + 1 >= 2:
            mastery.current_difficulty = _prev_difficulty(mastery.current_difficulty)
            progression_note = "Repeated failures detected — recommending prerequisite review and an easier warm-up."
        else:
            progression_note = "Review the edge cases and algorithmic invariant, then retry."

    mastery.level = _level_from_confidence(mastery.confidence, mastery.verified_solved_count)

    evaluation = {
        "verdict": verdict,
        "correctness_analysis": (
            f"All {total_count} public and hidden test cases passed."
            if verdict == "Accepted"
            else f"Passed {passed_count} of {total_count} test cases ({verdict})."
        ),
        "what_went_well": (
            ["Passed all boundary and hidden checks", f"Targeted {problem.pattern} pattern"]
            if verdict == "Accepted"
            else ([f"Passed {passed_count} test case(s)"] if passed_count > 0 else ["Code submitted for sandbox evaluation"])
        ),
        "needs_improvement": (
            []
            if verdict == "Accepted"
            else [
                "Check compilation/syntax errors" if verdict == "Compilation Error"
                else "Verify edge cases (empty/single element, duplicates, negative values) and time complexity."
            ]
        ),
        "expected_time_complexity": problem.time_complexity,
        "expected_space_complexity": problem.space_complexity,
        "recommended_next_concept": (
            problem.prerequisite_concepts_json[0]
            if verdict != "Accepted" and problem.prerequisite_concepts_json
            else f"Next {mastery.current_difficulty} {problem.topic} challenge"
        ),
        "progression_note": progression_note,
    }

    attempt = AdaptiveDsaAttempt(
        user_id=user.id,
        problem_id=problem.id,
        language=language,
        code=code,
        verdict=verdict,
        passed_count=passed_count,
        total_count=total_count,
        runtime_ms=resp.runtime_ms,
        memory_kb=resp.memory_kb,
        hints_used=hints_used,
        time_taken_sec=time_taken_sec,
        evaluation_json=evaluation,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return {
        "attempt_id": attempt.id,
        "verdict": verdict,
        "passed_count": passed_count,
        "total_count": total_count,
        "public_passed": sum(1 for r in resp.results[:len(public_cases)] if r.passed),
        "public_total": len(public_cases),
        "hidden_passed": sum(1 for r in resp.results[len(public_cases):] if r.passed),
        "hidden_total": len(hidden_cases),
        "runtime_ms": resp.runtime_ms,
        "memory_kb": resp.memory_kb,
        "evaluation": evaluation,
        "updated_mastery": {
            "topic": mastery.topic,
            "level": mastery.level,
            "confidence": mastery.confidence,
            "current_difficulty": mastery.current_difficulty,
            "verified_solved_count": mastery.verified_solved_count,
        },
        "reference_solution": problem.reference_solution,
        "approach_explanation": problem.approach_explanation,
    }


def ask_adaptive_dsa_tutor(
    db: Session,
    user: User,
    problem_id: int,
    action_type: str = "hint",
    message: str = "",
    code: str = "",
    language: str = "python",
) -> Dict[str, Any]:
    """
    Cyra DSA Tutor supporting progressive hints, concept explanations, code review,
    complexity analysis, and optimal solution reveal (only after an attempt).
    """
    problem = db.query(AdaptiveDsaProblem).filter(AdaptiveDsaProblem.id == problem_id).first()
    if not problem or problem.user_id != user.id:
        raise HTTPException(status_code=404, detail="Adaptive DSA problem not found.")

    attempts_count = (
        db.query(AdaptiveDsaAttempt)
        .filter(AdaptiveDsaAttempt.problem_id == problem.id, AdaptiveDsaAttempt.user_id == user.id)
        .count()
    )

    if action_type == "hint":
        hints = problem.hints_json or ["Break the problem down by invariant and boundary cases."]
        idx = min(len(hints) - 1, problem.hints_revealed or 0)
        problem.hints_revealed = min(len(hints), (problem.hints_revealed or 0) + 1)
        reply = f"**Progressive Hint {idx + 1}:** {hints[idx]}"
    elif action_type == "optimal_solution" and attempts_count == 0 and problem.status != "solved":
        reply = (
            "Try submitting at least one attempt first before unlocking the full optimal solution! "
            "Ask for a **Progressive Hint** or **Explain Concept** if you are stuck."
        )
    elif action_type == "optimal_solution":
        reply = (
            f"### Optimal Approach ({problem.time_complexity} Time, {problem.space_complexity} Space)\n\n"
            f"{problem.approach_explanation}\n\n"
            f"```python\n{problem.reference_solution}\n```"
        )
    else:
        try:
            provider = get_model_provider()
            prompt = (
                f"Problem: {problem.title} ({problem.topic}, {problem.difficulty})\n"
                f"Description: {problem.description[:600]}\n"
                f"Action requested: {action_type}\n"
                f"Student message: {message or action_type}\n"
                f"Student code ({language}):\n{code[:1200]}\n\n"
                "Respond concisely in clean Markdown. Never reveal the full solution unless action_type is 'optimal_solution'."
            )
            ai_resp = provider.generate_text(
                system_prompt=(
                    "You are Cyra, an expert DSA tutor. Explain concepts simply, clearly, and practically in short Markdown paragraphs and bullet points. "
                    "NEVER output raw LaTeX delimiters (\\[...\\], \\(...\\), $$...$$) or TeX macros (\\text{}, \\underbrace{}, \\Longleftrightarrow). "
                    "Instead, write formulas clearly using inline code backticks (e.g. `prefix[r] - prefix[l - 1] == k`), plain English, and Unicode symbols (≤, ≥, ->, <=>). "
                    "Never reveal the full solution unless action_type is 'optimal_solution'."
                ),
                user_message=prompt,
                max_completion_tokens=700,
            )
            reply = (ai_resp.content or "").strip()
            if not reply:
                raise ValueError("Empty tutor reply")
        except Exception:
            if action_type == "explain_concept":
                reply = f"**Core Pattern ({problem.pattern}):** Focus on {', '.join(problem.prerequisite_concepts_json or [problem.topic])}."
            elif action_type == "complexity":
                reply = f"**Target Complexity:** Time `{problem.time_complexity}`, Space `{problem.space_complexity}`."
            else:
                reply = f"**Problem Summary:** {problem.description}\n\n**Edge Cases to Watch:** {', '.join(problem.edge_cases_json or ['Boundary inputs'])}"

    if message:
        db.add(AdaptiveDsaTutorMessage(user_id=user.id, problem_id=problem.id, role="student", action_type=action_type, content=message))
    db.add(AdaptiveDsaTutorMessage(user_id=user.id, problem_id=problem.id, role="cyra", action_type=action_type, content=reply))
    db.commit()

    return {"reply": reply, "hints_revealed": problem.hints_revealed}
