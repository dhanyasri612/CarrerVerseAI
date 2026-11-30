"""
CareerVerse DSA Learning Studio Service (Full Catalogue + Honest Classification).

- Syncs complete LeetCode catalogue (GraphQL problemsetQuestionList, 4,000+ problems)
- Syncs complete HackerRank catalogue across tracks (algorithms, data-structures, mathematics, sql, ai, python, java, cpp)
- Enriches problems with curated descriptions/test cases from dsa_catalog
- Reconciles candidate solved identifiers (LeetCode recent_submissions, CareerVerse sandbox, User Import)
- Classifies each problem strictly as:
    - "solved" (verified solved record)
    - "unsolved" (ONLY when full solved history is verified/imported)
    - "unknown" (when only partial history or aggregate stats are available)
- Provides server-side paginated queries across thousands of problems
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.dsa_studio import (
    CandidateProblemStatus,
    PlatformProblemCatalogue,
    PlatformSyncLog,
)
from app.models.hackerrank_profile import HackerRankProfile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.teaching_progress import TeachingProgress
from app.models.user import User
from app.services.code_sandbox.factory import get_sandbox_client
from app.services.dsa_catalog import get_all_curated_dsa_problems

logger = logging.getLogger(__name__)

CANONICAL_TOPICS = [
    "Arrays & Hash Maps",
    "Two Pointers",
    "Sliding Window",
    "Stack",
    "Binary Search",
    "Linked Lists",
    "Trees",
    "Tries",
    "Heap & Priority Queue",
    "Backtracking",
    "Graphs",
    "Dynamic Programming",
    "Greedy Algorithms",
    "Intervals",
    "Bit Manipulation",
    "Math & Geometry",
    "SQL & Databases",
    "Other",
]

SUPPORTED_SANDBOX_LANGUAGES = [
    {"id": "python", "label": "Python 3", "monaco": "python"},
    {"id": "java", "label": "Java 17", "monaco": "java"},
    {"id": "cpp", "label": "C++", "monaco": "cpp"},
    {"id": "javascript", "label": "JavaScript", "monaco": "javascript"},
    {"id": "typescript", "label": "TypeScript", "monaco": "typescript"},
]

_HR_TRACKS = [
    ("algorithms", "Algorithms"),
    ("data-structures", "Data Structures"),
    ("mathematics", "Math & Geometry"),
    ("sql", "SQL & Databases"),
    ("ai", "Artificial Intelligence"),
    ("python", "Python"),
    ("java", "Java"),
    ("cpp", "C++"),
]


def _normalize_slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")


def _map_tags_to_canonical_topic(tags: List[str], fallback: str = "Other") -> str:
    joined = " ".join(t.lower() for t in (tags or []))
    if "sliding window" in joined:
        return "Sliding Window"
    if "two pointers" in joined:
        return "Two Pointers"
    if "binary search" in joined:
        return "Binary Search"
    if "linked list" in joined:
        return "Linked Lists"
    if "trie" in joined:
        return "Tries"
    if "heap" in joined or "priority queue" in joined:
        return "Heap & Priority Queue"
    if "backtracking" in joined:
        return "Backtracking"
    if "dynamic programming" in joined or "memoization" in joined:
        return "Dynamic Programming"
    if "graph" in joined or "topological" in joined or "union find" in joined or "shortest path" in joined or "breadth-first" in joined or "depth-first" in joined:
        return "Graphs"
    if "tree" in joined:
        return "Trees"
    if "stack" in joined or "monotonic stack" in joined:
        return "Stack"
    if "greedy" in joined:
        return "Greedy Algorithms"
    if "interval" in joined or "merge intervals" in joined:
        return "Intervals"
    if "bit manipulation" in joined:
        return "Bit Manipulation"
    if "database" in joined or "sql" in joined:
        return "SQL & Databases"
    if "array" in joined or "hash" in joined or "string" in joined:
        return "Arrays & Hash Maps"
    if "math" in joined or "geometry" in joined or "number theory" in joined:
        return "Math & Geometry"
    return fallback


# ---------------------------------------------------------------------------
# Catalogue Upsert & External Platform Sync
# ---------------------------------------------------------------------------

def _upsert_catalogue_batch(db: Session, rows: List[Dict[str, Any]]) -> int:
    if not rows:
        return 0
    existing = {
        (r.platform, r.external_id): r
        for r in db.query(PlatformProblemCatalogue).all()
    }
    count = 0
    for item in rows:
        key = (item["platform"], str(item["external_id"]))
        rec = existing.get(key)
        if rec:
            rec.title = item["title"]
            rec.slug = item["slug"]
            rec.difficulty = item["difficulty"]
            rec.topic = item["topic"]
            rec.topics_json = item.get("topics_json")
            rec.domain = item.get("domain")
            rec.url = item.get("url")
            if item.get("description") and not rec.description:
                rec.description = item["description"]
            if item.get("examples_json") and not rec.examples_json:
                rec.examples_json = item["examples_json"]
            if item.get("constraints_json") and not rec.constraints_json:
                rec.constraints_json = item["constraints_json"]
            if item.get("hints_json") and not rec.hints_json:
                rec.hints_json = item["hints_json"]
            if item.get("starter_code_json") and not rec.starter_code_json:
                rec.starter_code_json = item["starter_code_json"]
            if item.get("test_cases_json") and not rec.test_cases_json:
                rec.test_cases_json = item["test_cases_json"]
            rec.updated_at = datetime.utcnow()
        else:
            rec = PlatformProblemCatalogue(
                platform=item["platform"],
                external_id=str(item["external_id"]),
                slug=item["slug"],
                title=item["title"],
                difficulty=item["difficulty"],
                topic=item["topic"],
                topics_json=item.get("topics_json"),
                domain=item.get("domain"),
                url=item.get("url"),
                description=item.get("description"),
                examples_json=item.get("examples_json"),
                constraints_json=item.get("constraints_json"),
                hints_json=item.get("hints_json"),
                starter_code_json=item.get("starter_code_json"),
                test_cases_json=item.get("test_cases_json"),
                provenance=item.get("provenance", "api_sync"),
            )
            db.add(rec)
            existing[key] = rec
        count += 1
    db.commit()
    return count


def sync_leetcode_full_catalogue(db: Session, max_pages: int = 45) -> Dict[str, Any]:
    """Fetches full LeetCode problem catalogue via public GraphQL problemsetQuestionList."""
    query = """
    query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
      problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
        total: totalNum
        questions: data {
          questionFrontendId
          title
          titleSlug
          difficulty
          topicTags { name slug }
        }
      }
    }
    """
    headers = {
        "Content-Type": "application/json",
        "Referer": "https://leetcode.com/problemset/",
        "User-Agent": "Mozilla/5.0",
    }
    limit = 100
    skip = 0
    total_reported = 0
    collected: List[Dict[str, Any]] = []

    for _ in range(max_pages):
        try:
            resp = httpx.post(
                "https://leetcode.com/graphql",
                json={
                    "query": query,
                    "variables": {"categorySlug": "all-code-essentials", "skip": skip, "limit": limit, "filters": {}},
                },
                headers=headers,
                timeout=15.0,
            )
            if resp.status_code != 200:
                break
            data = (resp.json().get("data") or {}).get("problemsetQuestionList") or {}
            total_reported = int(data.get("total") or total_reported)
            questions = data.get("questions") or []
            if not questions:
                break
            for q in questions:
                tags = [t.get("name", "") for t in (q.get("topicTags") or []) if t.get("name")]
                slug = q.get("titleSlug") or _normalize_slug(q.get("title") or "")
                fid = str(q.get("questionFrontendId") or slug)
                collected.append({
                    "platform": "LeetCode",
                    "external_id": fid,
                    "slug": slug,
                    "title": q.get("title") or slug,
                    "difficulty": q.get("difficulty") or "Medium",
                    "topic": _map_tags_to_canonical_topic(tags, "Arrays & Hash Maps"),
                    "topics_json": tags,
                    "domain": "LeetCode",
                    "url": f"https://leetcode.com/problems/{slug}/",
                    "provenance": "leetcode_graphql_catalogue",
                })
            skip += len(questions)
            if skip >= total_reported or len(questions) < limit:
                break
        except Exception as exc:
            logger.warning("LeetCode catalogue page skip=%s failed: %s", skip, exc)
            break

    upserted = _upsert_catalogue_batch(db, collected)
    return {"total_reported": total_reported, "fetched": len(collected), "upserted": upserted}


def sync_hackerrank_full_catalogue(db: Session, max_per_track: int = 250) -> Dict[str, Any]:
    """Fetches full HackerRank challenge catalogue across supported public tracks."""
    headers = {"User-Agent": "Mozilla/5.0"}
    collected: List[Dict[str, Any]] = []
    seen_slugs: set[str] = set()

    for track_slug, track_label in _HR_TRACKS:
        offset = 0
        limit = 50
        while offset < max_per_track:
            try:
                url = f"https://www.hackerrank.com/rest/contests/master/tracks/{track_slug}/challenges?offset={offset}&limit={limit}"
                resp = httpx.get(url, headers=headers, timeout=12.0)
                if resp.status_code != 200:
                    break
                payload = resp.json()
                models = payload.get("models") or []
                if not models:
                    break
                for m in models:
                    slug = m.get("slug") or _normalize_slug(m.get("name") or "")
                    if not slug or slug in seen_slugs:
                        continue
                    seen_slugs.add(slug)
                    diff = str(m.get("difficulty_name") or "Medium").capitalize()
                    if diff not in ("Easy", "Medium", "Hard"):
                        diff = "Medium"
                    tags = [track_label, str(m.get("track", {}).get("name") or "")]
                    topic = _map_tags_to_canonical_topic(
                        tags + [m.get("name") or ""],
                        "SQL & Databases" if track_slug == "sql" else ("Math & Geometry" if track_slug == "mathematics" else "Arrays & Hash Maps"),
                    )
                    collected.append({
                        "platform": "HackerRank",
                        "external_id": slug,
                        "slug": slug,
                        "title": m.get("name") or slug,
                        "difficulty": diff,
                        "topic": topic,
                        "topics_json": [t for t in tags if t],
                        "domain": track_label,
                        "url": f"https://www.hackerrank.com/challenges/{slug}/problem",
                        "description": m.get("preview") or None,
                        "provenance": f"hackerrank_track_{track_slug}",
                    })
                offset += len(models)
                total_track = int(payload.get("total") or 0)
                if offset >= total_track or len(models) < limit:
                    break
            except Exception as exc:
                logger.warning("HackerRank track=%s offset=%s failed: %s", track_slug, offset, exc)
                break

    upserted = _upsert_catalogue_batch(db, collected)
    return {"fetched": len(collected), "upserted": upserted}


def _enrich_with_curated_catalog(db: Session) -> None:
    """Enriches matching LeetCode/HackerRank records with curated descriptions, examples, starter code & tests."""
    curated_rows: List[Dict[str, Any]] = []
    for p in get_all_curated_dsa_problems():
        slug = _normalize_slug(p.title)
        existing = (
            db.query(PlatformProblemCatalogue)
            .filter(PlatformProblemCatalogue.platform == p.platform, PlatformProblemCatalogue.slug == slug)
            .first()
        )
        if existing:
            if not existing.description:
                existing.description = p.description
            if not existing.examples_json:
                existing.examples_json = [e.model_dump() for e in (p.examples or [])]
            if not existing.constraints_json:
                existing.constraints_json = getattr(p, "constraints", []) or []
            if not existing.hints_json:
                existing.hints_json = getattr(p, "hints", []) or []
            if not existing.starter_code_json:
                existing.starter_code_json = getattr(p, "starter_code", {}) or {}
            if not existing.test_cases_json:
                existing.test_cases_json = [
                    tc.model_dump() if hasattr(tc, "model_dump") else tc
                    for tc in (getattr(p, "test_cases", []) or [])
                ]
        else:
            curated_rows.append({
                "platform": p.platform,
                "external_id": p.id,
                "slug": slug,
                "title": p.title,
                "difficulty": p.difficulty,
                "topic": _map_tags_to_canonical_topic([p.topic], "Arrays & Hash Maps"),
                "topics_json": [p.topic],
                "domain": p.platform,
                "url": p.canonical_url,
                "description": p.description,
                "examples_json": [e.model_dump() for e in (p.examples or [])],
                "constraints_json": getattr(p, "constraints", []) or [],
                "hints_json": getattr(p, "hints", []) or [],
                "starter_code_json": getattr(p, "starter_code", {}) or {},
                "test_cases_json": [
                    tc.model_dump() if hasattr(tc, "model_dump") else tc
                    for tc in (getattr(p, "test_cases", []) or [])
                ],
                "provenance": "curated_catalog",
            })
    db.commit()
    if curated_rows:
        _upsert_catalogue_batch(db, curated_rows)


def _ensure_catalogue_seeded(db: Session) -> None:
    total = db.query(func.count(PlatformProblemCatalogue.id)).scalar() or 0
    if total < 100:
        sync_leetcode_full_catalogue(db, max_pages=45)
        sync_hackerrank_full_catalogue(db, max_per_track=200)
        _enrich_with_curated_catalog(db)


# ---------------------------------------------------------------------------
# Candidate Solved Identifiers & Honest Classification
# ---------------------------------------------------------------------------

def reconcile_candidate_statuses(db: Session, user: User) -> Dict[str, Any]:
    """
    Matches verified solved identifiers from LeetCode recent_submissions,
    existing CandidateProblemStatus (user imports / sandbox passes), and
    records PlatformSyncLog with honest history_completeness.
    """
    lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
    hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()

    # Build slug -> catalogue id map using scalars only (fast — avoids loading full ORM rows)
    lc_slug_to_id: Dict[str, int] = {
        slug: pid
        for slug, pid in db.query(
            PlatformProblemCatalogue.slug, PlatformProblemCatalogue.id
        ).filter(PlatformProblemCatalogue.platform == "LeetCode").all()
    }
    # Load only user's existing solved problem_ids for LeetCode to check duplicates
    existing_lc_solved_ids = {
        pid
        for (pid,) in db.query(CandidateProblemStatus.problem_id)
        .filter(
            CandidateProblemStatus.user_id == user.id,
            CandidateProblemStatus.platform == "LeetCode",
            CandidateProblemStatus.status == "solved",
        )
        .all()
    }

    # 1. Reconcile LeetCode recent_submissions (only new ones)
    if lc and lc.recent_submissions:
        new_statuses = []
        for sub in lc.recent_submissions:
            slug = _normalize_slug(sub.get("titleSlug") or sub.get("title") or "")
            cat_id = lc_slug_to_id.get(slug)
            if not cat_id or cat_id in existing_lc_solved_ids:
                continue
            new_statuses.append(CandidateProblemStatus(
                user_id=user.id,
                platform="LeetCode",
                problem_id=cat_id,
                status="solved",
                solved_source="leetcode_recent",
                revision_status="Not Revised",
            ))
            existing_lc_solved_ids.add(cat_id)
        if new_statuses:
            db.bulk_save_objects(new_statuses)
            db.commit()

    # 2. Compute per-platform counts & completeness
    summaries: Dict[str, Any] = {}
    for plat, profile in [("LeetCode", lc), ("HackerRank", hr)]:
        cat_count = (
            db.query(func.count(PlatformProblemCatalogue.id))
            .filter(PlatformProblemCatalogue.platform == plat)
            .scalar()
            or 0
        )
        verified_solved = (
            db.query(func.count(CandidateProblemStatus.id))
            .filter(
                CandidateProblemStatus.user_id == user.id,
                CandidateProblemStatus.platform == plat,
                CandidateProblemStatus.status == "solved",
            )
            .scalar()
            or 0
        )
        reported_solved = int(profile.total_solved or 0) if profile else 0

        if not profile:
            completeness = "not_connected"
            sync_status = "not_connected"
            provenance = "No account connected"
        elif reported_solved == 0 or verified_solved >= reported_solved:
            completeness = "full"
            sync_status = "full_history"
            provenance = "Verified solved identifiers reconcile with reported count"
        elif verified_solved > 0:
            completeness = "partial"
            sync_status = "partial_history"
            provenance = (
                f"Public API exposes recent submissions ({verified_solved} verified) out of "
                f"{reported_solved} reported solved; remaining problems are marked Unknown until imported."
            )
        else:
            completeness = "aggregate_only"
            sync_status = "aggregate_only"
            provenance = (
                f"Public profile reports {reported_solved} solved across domains without individual problem slugs; "
                "catalogue problems are marked Unknown until imported or solved here."
            )

        unsolved_count = max(0, cat_count - verified_solved) if completeness == "full" else 0
        unknown_count = max(0, cat_count - verified_solved) if completeness != "full" else 0

        # Log sync provenance
        log_row = PlatformSyncLog(
            user_id=user.id,
            platform=plat,
            sync_status=sync_status,
            history_completeness=completeness,
            catalogue_count=cat_count,
            verified_solved_count=verified_solved,
            reported_solved_count=reported_solved,
            provenance=provenance,
        )
        db.add(log_row)

        summaries[plat.lower()] = {
            "connected": bool(profile),
            "username": profile.username if profile else None,
            "last_synced": profile.updated_at.isoformat() if profile and profile.updated_at else None,
            "catalogue_count": cat_count,
            "verified_solved": verified_solved,
            "reported_solved": reported_solved,
            "unsolved_count": unsolved_count,
            "unknown_count": unknown_count,
            "history_completeness": completeness,
            "sync_status": sync_status,
            "provenance": provenance,
            "easy_solved": getattr(profile, "easy_solved", 0) or 0,
            "medium_solved": getattr(profile, "medium_solved", 0) or 0,
            "hard_solved": getattr(profile, "hard_solved", 0) or 0,
            "acceptance_rate": getattr(profile, "acceptance_rate", None),
            "domain_statistics": getattr(profile, "domain_statistics", {}) or {},
        }

    db.commit()
    return summaries


def _parse_solved_import_rows(platform: str, raw_input: str) -> tuple[List[Dict[str, Any]], List[str]]:
    """
    Parses CSV, JSON, or newline/comma-separated slugs/URLs into structured records.
    Returns (parsed_records, parse_errors).
    """
    txt = (raw_input or "").strip()
    if not txt:
        return [], ["Input is empty. Upload a CSV/JSON file or paste problem slugs/URLs."]

    records: List[Dict[str, Any]] = []
    errors: List[str] = []

    # 1. JSON format
    if txt.startswith("[") or txt.startswith("{"):
        try:
            parsed = json.loads(txt)
            items = parsed if isinstance(parsed, list) else (
                parsed.get("solved")
                or parsed.get("stat_status_pairs")
                or parsed.get("submissions")
                or parsed.get("problems")
                or parsed.get("challenges")
                or []
            )
            if not isinstance(items, list):
                return [], ["JSON must be an array or an object containing 'solved', 'submissions', or 'stat_status_pairs'."]

            for item in items:
                if isinstance(item, str):
                    records.append({"raw": item, "slug": _normalize_slug(item), "status": "Accepted"})
                elif isinstance(item, dict):
                    stat = item.get("stat") if isinstance(item.get("stat"), dict) else item
                    slug = (
                        stat.get("question__title_slug")
                        or stat.get("titleSlug")
                        or stat.get("slug")
                        or stat.get("challenge_slug")
                        or ""
                    )
                    ext_id = str(stat.get("questionFrontendId") or stat.get("frontend_question_id") or stat.get("challenge_id") or stat.get("id") or "")
                    title = str(stat.get("question__title") or stat.get("title") or stat.get("name") or stat.get("challenge_title") or "")
                    status_val = str(item.get("status_display") or item.get("status") or item.get("submission_status") or item.get("completion_status") or "Accepted")
                    # LeetCode /api/problems/all uses status: "ac"
                    if status_val.lower() == "ac":
                        status_val = "Accepted"
                    records.append({
                        "raw": slug or ext_id or title,
                        "external_id": ext_id,
                        "slug": _normalize_slug(slug or title),
                        "title": title,
                        "difficulty": str(item.get("difficulty") or stat.get("difficulty") or ""),
                        "domain": str(item.get("domain") or ""),
                        "topics": item.get("topic_tags") or item.get("topics") or [],
                        "status": status_val,
                        "date": str(item.get("submission_date") or item.get("completion_date") or item.get("timestamp") or ""),
                    })
            return records, errors
        except json.JSONDecodeError as exc:
            errors.append(f"Invalid JSON syntax: {exc}")
            return [], errors

    # 2. CSV format (detect header row)
    first_line = txt.splitlines()[0].lower()
    if "," in first_line and any(h in first_line for h in ("slug", "title", "id", "challenge", "problem", "status")):
        try:
            reader = csv.DictReader(io.StringIO(txt))
            for row in reader:
                norm_row = {str(k or "").strip().lower(): str(v or "").strip() for k, v in row.items()}
                slug = (
                    norm_row.get("slug")
                    or norm_row.get("title_slug")
                    or norm_row.get("titleslug")
                    or norm_row.get("challenge_slug")
                    or ""
                )
                ext_id = norm_row.get("id") or norm_row.get("problem_id") or norm_row.get("challenge_id") or ""
                title = norm_row.get("title") or norm_row.get("problem_title") or norm_row.get("challenge_title") or ""
                url_val = norm_row.get("url") or ""
                if not slug and url_val:
                    m_u = re.search(r"(?:problems|challenges)/([^/]+)", url_val)
                    if m_u:
                        slug = m_u.group(1)
                status_val = norm_row.get("submission_status") or norm_row.get("completion_status") or norm_row.get("status") or "Accepted"
                records.append({
                    "raw": slug or ext_id or title,
                    "external_id": ext_id,
                    "slug": _normalize_slug(slug or title),
                    "title": title,
                    "difficulty": norm_row.get("difficulty") or "",
                    "domain": norm_row.get("domain") or "",
                    "topics": [t.strip() for t in (norm_row.get("topic_tags") or norm_row.get("topics") or "").split(";") if t.strip()],
                    "status": status_val,
                    "date": norm_row.get("submission_date") or norm_row.get("completion_date") or "",
                })
            return records, errors
        except Exception as exc:
            errors.append(f"CSV parse error: {exc}")
            return [], errors

    # 3. Plain list (newline / comma / URL)
    for part in re.split(r"[\n,;]+", txt):
        p = part.strip()
        if not p:
            continue
        m_lc = re.search(r"leetcode\.com/problems/([^/?#]+)", p)
        m_hr = re.search(r"hackerrank\.com/challenges/([^/?#]+)", p)
        slug = m_lc.group(1) if m_lc else (m_hr.group(1) if m_hr else p)
        records.append({
            "raw": p,
            "external_id": p if p.isdigit() else "",
            "slug": _normalize_slug(slug),
            "title": "",
            "status": "Accepted",
        })
    return records, errors


def _evaluate_import_against_catalogue(db: Session, user: User, platform: str, raw_input: str) -> Dict[str, Any]:
    _ensure_catalogue_seeded(db)
    parsed, errors = _parse_solved_import_rows(platform, raw_input)
    if errors:
        return {
            "valid": False,
            "errors": errors,
            "total_parsed": 0,
            "matched_new": [],
            "duplicates_skipped": [],
            "unmatched": [],
            "manual_review": [],
        }

    cat_rows = db.query(PlatformProblemCatalogue).filter(PlatformProblemCatalogue.platform == platform).all()
    by_slug = {r.slug: r for r in cat_rows}
    by_ext = {r.external_id.lower(): r for r in cat_rows}
    by_title = {_normalize_slug(r.title): r for r in cat_rows}

    already_solved_ids = {
        s.problem_id
        for s in db.query(CandidateProblemStatus)
        .filter(
            CandidateProblemStatus.user_id == user.id,
            CandidateProblemStatus.platform == platform,
            CandidateProblemStatus.status == "solved",
        )
        .all()
    }

    matched_new: List[Dict[str, Any]] = []
    duplicates_skipped: List[Dict[str, Any]] = []
    unmatched: List[Dict[str, Any]] = []
    manual_review: List[Dict[str, Any]] = []
    seen_in_batch: set[int] = set()

    accepted_statuses = {"accepted", "ac", "solved", "completed", "pass", "passed", "true", "1", ""}

    for row in parsed:
        st_str = str(row.get("status") or "").strip().lower()
        if st_str not in accepted_statuses:
            manual_review.append({
                "raw": row.get("raw"),
                "reason": f"Non-accepted status '{row.get('status')}'",
            })
            continue

        slug = row.get("slug") or ""
        ext_id = str(row.get("external_id") or "").strip().lower()
        title_slug = _normalize_slug(row.get("title") or "")
        cat = by_slug.get(slug) or (by_ext.get(ext_id) if ext_id else None) or (by_title.get(title_slug) if title_slug else None)

        if not cat:
            unmatched.append({"raw": row.get("raw"), "reason": f"Not found in {platform} catalogue"})
            continue

        if cat.id in already_solved_ids or cat.id in seen_in_batch:
            duplicates_skipped.append({"problem_id": cat.id, "title": cat.title, "slug": cat.slug})
            continue

        seen_in_batch.add(cat.id)
        matched_new.append({
            "problem_id": cat.id,
            "external_id": cat.external_id,
            "slug": cat.slug,
            "title": cat.title,
            "topic": cat.topic,
            "difficulty": cat.difficulty,
        })

    return {
        "valid": True,
        "errors": [],
        "total_parsed": len(parsed),
        "matched_new": matched_new,
        "duplicates_skipped": duplicates_skipped,
        "unmatched": unmatched,
        "manual_review": manual_review,
    }


def preview_solved_import(db: Session, user: User, platform: str, raw_input: str) -> Dict[str, Any]:
    res = _evaluate_import_against_catalogue(db, user, platform, raw_input)
    return {
        "valid": res["valid"],
        "errors": res["errors"],
        "platform": platform,
        "total_parsed": res["total_parsed"],
        "matched_new_count": len(res["matched_new"]),
        "duplicates_skipped_count": len(res["duplicates_skipped"]),
        "unmatched_count": len(res["unmatched"]),
        "manual_review_count": len(res["manual_review"]),
        "preview_rows": res["matched_new"][:30],
        "unmatched_samples": res["unmatched"][:15],
        "manual_review_samples": res["manual_review"][:15],
    }


def import_solved_identifiers(
    db: Session, user: User, platform: str, raw_input: str, mark_history_complete: bool = False
) -> Dict[str, Any]:
    """
    Validates, deduplicates, and upserts verified solved records against PlatformProblemCatalogue,
    preserving all existing revision progress and reconciling platform counts.
    """
    res = _evaluate_import_against_catalogue(db, user, platform, raw_input)
    if not res["valid"]:
        return {
            "valid": False,
            "errors": res["errors"],
            "imported_count": 0,
            "matched_count": 0,
            "duplicates_skipped_count": 0,
            "unmatched_count": 0,
            "manual_review_count": 0,
        }

    existing_statuses = {
        s.problem_id: s
        for s in db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.platform == platform)
        .all()
    }

    imported = 0
    for item in res["matched_new"]:
        pid = item["problem_id"]
        st = existing_statuses.get(pid)
        if st:
            st.status = "solved"
            st.solved_source = "user_import"
            # Preserve existing st.revision_status, st.revision_steps, st.saved_code!
        else:
            st = CandidateProblemStatus(
                user_id=user.id,
                platform=platform,
                problem_id=pid,
                status="solved",
                solved_source="user_import",
                revision_status="Not Revised",
            )
            db.add(st)
        imported += 1

    db.commit()
    # Fast inline counts — avoid expensive full reconcile on every import
    new_verified = (
        db.query(func.count(CandidateProblemStatus.id))
        .filter(
            CandidateProblemStatus.user_id == user.id,
            CandidateProblemStatus.platform == platform,
            CandidateProblemStatus.status == "solved",
        )
        .scalar() or 0
    )
    cat_count = (
        db.query(func.count(PlatformProblemCatalogue.id))
        .filter(PlatformProblemCatalogue.platform == platform)
        .scalar() or 0
    )
    lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
    hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()
    profile = lc if platform == "LeetCode" else hr
    reported = int(getattr(profile, "total_solved", 0) or 0)
    platform_summary = {
        platform.lower(): {
            "connected": bool(profile),
            "catalogue_count": cat_count,
            "verified_solved": new_verified,
            "reported_solved": reported,
        }
    }
    return {
        "valid": True,
        "errors": [],
        "platform": platform,
        "imported_count": imported,
        "matched_count": len(res["matched_new"]) + len(res["duplicates_skipped"]),
        "duplicates_skipped_count": len(res["duplicates_skipped"]),
        "unmatched_count": len(res["unmatched"]),
        "manual_review_count": len(res["manual_review"]),
        "unmatched_samples": res["unmatched"][:15],
        "platforms": platform_summary,
    }


# ---------------------------------------------------------------------------
# Dashboard, Paginated Explorer & Problem Detail
# ---------------------------------------------------------------------------

def get_dsa_studio_overview(db: Session, user: User) -> Dict[str, Any]:
    _ensure_catalogue_seeded(db)
    platforms = reconcile_candidate_statuses(db, user)

    # Aggregate topic counts across catalogue + candidate statuses
    all_probs = db.query(
        PlatformProblemCatalogue.id,
        PlatformProblemCatalogue.platform,
        PlatformProblemCatalogue.topic,
        PlatformProblemCatalogue.difficulty,
    ).all()
    status_rows = {
        r.problem_id: r
        for r in db.query(CandidateProblemStatus).filter(CandidateProblemStatus.user_id == user.id).all()
    }

    topic_map: Dict[str, Dict[str, Any]] = {
        t: {
            "topic": t,
            "total": 0,
            "solved": 0,
            "unsolved": 0,
            "unknown": 0,
            "revised": 0,
            "difficulty_dist": {"Easy": 0, "Medium": 0, "Hard": 0},
        }
        for t in CANONICAL_TOPICS
    }

    for pid, plat, topic, diff in all_probs:
        t_bucket = topic_map.get(topic) or topic_map["Other"]
        t_bucket["total"] += 1
        if diff in t_bucket["difficulty_dist"]:
            t_bucket["difficulty_dist"][diff] += 1

        st = status_rows.get(pid)
        plat_comp = platforms.get(plat.lower(), {}).get("history_completeness", "partial")
        if st and st.status == "solved":
            t_bucket["solved"] += 1
            if st.revision_status != "Not Revised":
                t_bucket["revised"] += 1
        elif plat_comp == "full":
            t_bucket["unsolved"] += 1
        else:
            t_bucket["unknown"] += 1

    topics_list = [v for v in topic_map.values() if v["total"] > 0]

    sandbox_healthy = False
    try:
        sandbox_healthy = bool(get_sandbox_client().check_health())
    except Exception:
        sandbox_healthy = False

    sync_logs = (
        db.query(PlatformSyncLog)
        .filter(PlatformSyncLog.user_id == user.id)
        .order_by(PlatformSyncLog.synced_at.desc())
        .limit(12)
        .all()
    )

    return {
        "platforms": platforms,
        "topics": topics_list,
        "sandbox_healthy": sandbox_healthy,
        "supported_languages": SUPPORTED_SANDBOX_LANGUAGES,
        "sync_logs": [
            {
                "id": l.id,
                "platform": l.platform,
                "sync_status": l.sync_status,
                "history_completeness": l.history_completeness,
                "catalogue_count": l.catalogue_count,
                "verified_solved_count": l.verified_solved_count,
                "reported_solved_count": l.reported_solved_count,
                "provenance": l.provenance,
                "synced_at": l.synced_at.isoformat() if l.synced_at else None,
            }
            for l in sync_logs
        ],
    }


def query_studio_problems(
    db: Session,
    user: User,
    platform: str = "all",
    topic: str = "all",
    difficulty: str = "all",
    status: str = "all",
    revision_status: str = "all",
    search: str = "",
    sort_by: str = "default",
    page: int = 1,
    page_size: int = 25,
) -> Dict[str, Any]:
    _ensure_catalogue_seeded(db)
    lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
    hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()

    # Determine completeness per platform without writing extra logs
    lc_verified = (
        db.query(func.count(CandidateProblemStatus.id))
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.platform == "LeetCode", CandidateProblemStatus.status == "solved")
        .scalar() or 0
    )
    hr_verified = (
        db.query(func.count(CandidateProblemStatus.id))
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.platform == "HackerRank", CandidateProblemStatus.status == "solved")
        .scalar() or 0
    )
    lc_full = bool(lc and (lc.total_solved == 0 or lc_verified >= (lc.total_solved or 0)))
    hr_full = bool(hr and (hr.total_solved == 0 or hr_verified >= (hr.total_solved or 0)))

    q = db.query(PlatformProblemCatalogue, CandidateProblemStatus).outerjoin(
        CandidateProblemStatus,
        (CandidateProblemStatus.problem_id == PlatformProblemCatalogue.id)
        & (CandidateProblemStatus.user_id == user.id),
    )

    if platform != "all":
        q = q.filter(PlatformProblemCatalogue.platform == platform)
    if topic != "all":
        q = q.filter(PlatformProblemCatalogue.topic == topic)
    if difficulty != "all":
        q = q.filter(PlatformProblemCatalogue.difficulty == difficulty)
    if search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                PlatformProblemCatalogue.title.ilike(like),
                PlatformProblemCatalogue.slug.ilike(like),
                PlatformProblemCatalogue.topic.ilike(like),
            )
        )

    if status == "solved":
        q = q.filter(CandidateProblemStatus.status == "solved")
    elif status == "unsolved":
        # Only problems from platforms with full history and not solved
        full_plats = []
        if lc_full:
            full_plats.append("LeetCode")
        if hr_full:
            full_plats.append("HackerRank")
        if not full_plats:
            return {"total": 0, "page": page, "page_size": page_size, "total_pages": 1, "items": []}
        q = q.filter(
            PlatformProblemCatalogue.platform.in_(full_plats),
            or_(CandidateProblemStatus.status.is_(None), CandidateProblemStatus.status != "solved"),
        )
    elif status == "unknown":
        partial_plats = []
        if not lc_full:
            partial_plats.append("LeetCode")
        if not hr_full:
            partial_plats.append("HackerRank")
        if not partial_plats:
            return {"total": 0, "page": page, "page_size": page_size, "total_pages": 1, "items": []}
        q = q.filter(
            PlatformProblemCatalogue.platform.in_(partial_plats),
            or_(CandidateProblemStatus.status.is_(None), CandidateProblemStatus.status != "solved"),
        )

    if revision_status != "all":
        if revision_status == "Not Revised":
            q = q.filter(
                or_(
                    CandidateProblemStatus.revision_status.is_(None),
                    CandidateProblemStatus.revision_status == "Not Revised",
                )
            )
        else:
            q = q.filter(CandidateProblemStatus.revision_status == revision_status)

    if sort_by == "title":
        q = q.order_by(PlatformProblemCatalogue.title.asc())
    elif sort_by == "difficulty":
        q = q.order_by(PlatformProblemCatalogue.difficulty.asc(), PlatformProblemCatalogue.id.asc())
    elif sort_by == "solved_first":
        q = q.order_by(CandidateProblemStatus.status.desc(), PlatformProblemCatalogue.id.asc())
    else:
        q = q.order_by(PlatformProblemCatalogue.id.asc())

    total = q.count()
    total_pages = max(1, (total + page_size - 1) // page_size)
    offset = (max(1, page) - 1) * page_size
    rows = q.offset(offset).limit(page_size).all()

    items: List[Dict[str, Any]] = []
    for cat, st in rows:
        is_full = lc_full if cat.platform == "LeetCode" else hr_full
        derived_status = (
            "solved"
            if (st and st.status == "solved")
            else ("unsolved" if is_full else "unknown")
        )
        items.append({
            "id": cat.id,
            "external_id": cat.external_id,
            "slug": cat.slug,
            "title": cat.title,
            "platform": cat.platform,
            "topic": cat.topic,
            "topics": cat.topics_json or [cat.topic],
            "difficulty": cat.difficulty,
            "domain": cat.domain,
            "url": cat.url,
            "status": derived_status,
            "solved": derived_status == "solved",
            "solved_source": st.solved_source if st else None,
            "revision_status": st.revision_status if st else "Not Revised",
            "revision_steps": st.revision_steps if st else {},
        })

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "items": items,
    }


def get_studio_problem_detail(db: Session, user: User, problem_id: int) -> Dict[str, Any]:
    cat = db.query(PlatformProblemCatalogue).filter(PlatformProblemCatalogue.id == problem_id).first()
    if not cat:
        return {}

    # Lazily hydrate description from LeetCode GraphQL if missing
    if not cat.description and cat.platform == "LeetCode":
        try:
            q = """query questionData($titleSlug: String!) {
              question(titleSlug: $titleSlug) { content exampleTestcases hints }
            }"""
            resp = httpx.post(
                "https://leetcode.com/graphql",
                json={"query": q, "variables": {"titleSlug": cat.slug}},
                headers={"Content-Type": "application/json", "Referer": f"https://leetcode.com/problems/{cat.slug}/", "User-Agent": "Mozilla/5.0"},
                timeout=8.0,
            )
            if resp.status_code == 200:
                qd = (resp.json().get("data") or {}).get("question") or {}
                if qd.get("content"):
                    # Strip HTML tags cleanly for readable markdown/text
                    clean = re.sub(r"<[^>]+>", "", qd["content"])
                    cat.description = clean[:4000]
                if qd.get("hints") and not cat.hints_json:
                    cat.hints_json = qd["hints"]
                db.commit()
        except Exception:
            pass

    st = (
        db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == user.id, CandidateProblemStatus.problem_id == cat.id)
        .first()
    )

    return {
        "id": cat.id,
        "external_id": cat.external_id,
        "slug": cat.slug,
        "title": cat.title,
        "platform": cat.platform,
        "topic": cat.topic,
        "topics": cat.topics_json or [cat.topic],
        "difficulty": cat.difficulty,
        "url": cat.url,
        "description": cat.description or f"Open `{cat.title}` on {cat.platform} ({cat.url}) or use Cyra AI Tutor to walk through the problem statement and constraints.",
        "examples": cat.examples_json or [],
        "constraints": cat.constraints_json or [],
        "hints": cat.hints_json or [],
        "starter_code": cat.starter_code_json or {},
        "test_cases": (cat.test_cases_json or [])[:2],
        "solved": bool(st and st.status == "solved"),
        "status": "solved" if (st and st.status == "solved") else "unknown",
        "solved_source": st.solved_source if st else None,
        "revision_status": st.revision_status if st else "Not Revised",
        "revision_steps": st.revision_steps if st else {},
        "saved_code": st.saved_code if st else {},
    }


def save_problem_revision_step(
    db: Session, user_id: int, problem_id: int, step_key: str, completed: bool = True
) -> Dict[str, Any]:
    cat = db.query(PlatformProblemCatalogue).filter(PlatformProblemCatalogue.id == problem_id).first()
    if not cat:
        return {}
    st = (
        db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == user_id, CandidateProblemStatus.problem_id == problem_id)
        .first()
    )
    if not st:
        st = CandidateProblemStatus(
            user_id=user_id,
            platform=cat.platform,
            problem_id=problem_id,
            status="solved",
            solved_source="manual_revision",
            revision_steps={},
        )
        db.add(st)
    steps = dict(st.revision_steps or {})
    steps[step_key] = bool(completed)
    st.revision_steps = steps
    done_cnt = sum(1 for v in steps.values() if v)
    st.revision_status = "Mastered" if done_cnt >= 4 else ("Revising" if done_cnt > 0 else "Not Revised")
    db.commit()
    return {
        "problem_id": problem_id,
        "revision_status": st.revision_status,
        "revision_steps": st.revision_steps,
    }


def execute_studio_code(
    db: Session,
    user_id: int,
    problem_id: int,
    language: str,
    source_code: str,
    custom_input: Optional[str] = None,
    mode: str = "run",
) -> Dict[str, Any]:
    cat = db.query(PlatformProblemCatalogue).filter(PlatformProblemCatalogue.id == problem_id).first()
    if not cat:
        return {"sandbox_executed": False, "passed": False, "message": "Problem not found."}

    code = (source_code or "").strip()
    if not code:
        return {"sandbox_executed": False, "passed": False, "message": "Write code before running."}

    # Persist code per language
    st = (
        db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == user_id, CandidateProblemStatus.problem_id == problem_id)
        .first()
    )
    if not st:
        st = CandidateProblemStatus(
            user_id=user_id,
            platform=cat.platform,
            problem_id=problem_id,
            status="unknown",
            saved_code={},
        )
        db.add(st)
    sc = dict(st.saved_code or {})
    sc[language] = code
    st.saved_code = sc
    st.last_attempted_at = datetime.utcnow()
    st.submissions_count = (st.submissions_count or 0) + 1

    try:
        client = get_sandbox_client()
        healthy = bool(client.check_health())
    except Exception:
        healthy = False

    if not healthy:
        db.commit()
        return {
            "sandbox_executed": False,
            "sandbox_healthy": False,
            "passed": False,
            "status": "service_unavailable",
            "message": "Code execution sandbox (Judge0 on port 2358) is offline. Live execution did not run.",
            "sample_results": [],
        }

    all_tests = list(cat.test_cases_json or [])
    visible = all_tests[:2]
    hidden = all_tests[2:]
    tests_to_run = [{"input": custom_input, "expected": ""}] if (custom_input and custom_input.strip()) else (visible or [{"input": "", "expected": ""}])

    sample_results: List[Dict[str, Any]] = []
    all_passed = True
    for idx, tc in enumerate(tests_to_run):
        stdin_v = str(tc.get("input") or tc.get("stdin") or "")
        exp_v = str(tc.get("expected_output") or tc.get("expected") or "").strip()
        try:
            res = client.execute_raw(language=language, source_code=code, stdin=stdin_v)
            actual = (getattr(res, "stdout", "") or "").strip()
            comp_err = getattr(res, "compile_output", None)
            run_err = getattr(res, "stderr", None)
            ok = bool(not comp_err and not run_err and (not exp_v or actual == exp_v))
            if not ok:
                all_passed = False
            sample_results.append({
                "case": idx + 1,
                "input": stdin_v,
                "expected": exp_v,
                "actual": actual,
                "compile_error": comp_err,
                "runtime_error": run_err,
                "time_ms": getattr(res, "time", None),
                "memory_kb": getattr(res, "memory", None),
                "passed": ok,
            })
        except Exception as exc:
            all_passed = False
            sample_results.append({"case": idx + 1, "input": stdin_v, "expected": exp_v, "runtime_error": str(exc), "passed": False})

    hidden_summary = None
    if mode == "submit" and hidden:
        h_pass = 0
        for tc in hidden:
            try:
                res = client.execute_raw(language=language, source_code=code, stdin=str(tc.get("input") or ""))
                actual = (getattr(res, "stdout", "") or "").strip()
                exp = str(tc.get("expected_output") or tc.get("expected") or "").strip()
                if not getattr(res, "compile_output", None) and not getattr(res, "stderr", None) and (not exp or actual == exp):
                    h_pass += 1
                else:
                    all_passed = False
            except Exception:
                all_passed = False
        hidden_summary = {"passed": h_pass, "total": len(hidden)}

    if mode == "submit" and all_passed:
        st.status = "solved"
        st.solved_source = "careerverse_sandbox"
    db.commit()

    return {
        "sandbox_executed": True,
        "sandbox_healthy": True,
        "passed": all_passed,
        "status": "accepted" if all_passed else "failed",
        "message": "Accepted! All tests passed." if all_passed else "Some tests failed.",
        "sample_results": sample_results,
        "hidden_summary": hidden_summary,
    }


def ask_studio_cyra_tutor(
    db: Session,
    user_id: int,
    problem_title: str,
    platform: str,
    topic: str,
    difficulty: str,
    is_solved: bool,
    revision_mode: Optional[str],
    language: str,
    code: str,
    test_result_summary: str,
    message: str,
    chat_history: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    if is_solved:
        role_instruction = (
            "This problem is ALREADY SOLVED. Act as a Senior Interview Revision Coach: "
            "ask the candidate to recall their approach, compare brute-force vs optimal, probe complexity & edge cases, "
            "or suggest an interview follow-up."
        )
    else:
        role_instruction = (
            "This problem is NOT YET VERIFIED SOLVED. Act as a Socratic DSA Teacher: "
            "teach from fundamentals, build intuition step-by-step, give incremental hints without revealing full code unless requested."
        )

    system_prompt = f"You are Cyra, CareerVerse's DSA AI Tutor.\n{role_instruction}\nUse clean Markdown."
    hist = "\n".join(f"{t.get('role', 'user').upper()}: {t.get('content', '')}" for t in (chat_history or [])[-6:])
    user_msg = (
        f"Problem: {problem_title} ({platform}, {difficulty}, Topic: {topic})\n"
        f"Status: {'SOLVED' if is_solved else 'UNSOLVED/UNKNOWN'}\n"
        f"Language: {language}\nLatest Execution: {test_result_summary or 'Not run'}\n"
        f"Code:\n{code[:2500] if code else 'Empty'}\n\nHistory:\n{hist}\n\nQuestion: {message}"
    )
    try:
        resp = get_model_provider().generate_text(system_prompt=system_prompt, user_message=user_msg, max_completion_tokens=900)
        return {"reply": resp.content}
    except Exception:
        return {
            "reply": f"### {problem_title} ({topic})\n\nFocus on the core `{topic}` invariant: what state do you need to track in one pass to avoid nested loops?"
        }
