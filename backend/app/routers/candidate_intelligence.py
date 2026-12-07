from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.schemas.candidate_intelligence import UnifiedProfileResponse
from app.services.unified_profile_service import build_unified_candidate_profile
from app.ai.knowledge_graph.neo4j_client import _normalize_neo4j_value, neo4j_client
from app.ai.knowledge_graph.graph_queries import candidate_graph_queries
from app.services.skill_intelligence_service import _norm_key, canonicalize_skill_name, classify_skill_category, get_skill_intelligence


router = APIRouter(
    prefix="/candidate-intelligence",
    tags=["Candidate Intelligence"]
)


@router.get(
    "/unified-profile",
    response_model=UnifiedProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Unified Candidate Profile and Skill Intelligence",
    description="Aggregates candidate intelligence across basic profile, candidate profile, resumes, GitHub, LinkedIn, LeetCode, HackerRank, and certifications."
)
def get_unified_candidate_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
) -> UnifiedProfileResponse:
    """
    Get unified profile and multi-source skill intelligence for the currently authenticated user.
    """
    try:
        return build_unified_candidate_profile(db=db, current_user=current_user)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to build unified candidate profile: {str(e)}"
        )


_REL_DISPLAY_MAP = {
    "HAS_SKILL": "HAS_SKILL",
    "HAS_PROJECT": "HAS_PROJECT",
    "USES_TECHNOLOGY": "USES_TECH",
    "HAS_CERTIFICATION": "HAS_CERT",
    "HAS_EDUCATION": "HAS_EDU",
    "HAS_EXPERIENCE": "HAS_EXP",
    "REQUIRES": "REQUIRES",
    "DEMONSTRATES": "DEMONSTRATES",
}

_CANONICAL_TYPES = [
    "Candidate",
    "Skill",
    "Concept",
    "Project",
    "Technology",
    "Certification",
    "Education",
    "Experience",
]


def _pick_node_type(labels: List[str]) -> str:
    for canonical in _CANONICAL_TYPES:
        if canonical in (labels or []):
            return canonical
    return (labels[0] if labels else "Skill")


def _node_display_label(node_type: str, props: Dict[str, Any], candidate_id: int) -> str:
    if node_type == "Candidate":
        name = props.get("name") or props.get("full_name") or f"Candidate {candidate_id}"
        return f"Candidate: {candidate_id}\n{name}"
    if node_type == "Skill":
        return f"Skill:\n{props.get('name') or 'Unknown'}"
    if node_type == "Concept":
        return f"Concept:\n{props.get('name') or 'Concept'}"
    if node_type == "Project":
        return f"Project:\n{props.get('title') or props.get('name') or 'Project'}"
    if node_type == "Technology":
        return f"Tech:\n{props.get('name') or 'Technology'}"
    if node_type == "Certification":
        return f"Cert:\n{props.get('name') or 'Certification'}"
    if node_type == "Education":
        deg = props.get("degree") or props.get("institution") or "Degree"
        return f"Education:\n{deg}"
    if node_type == "Experience":
        role = props.get("role") or props.get("company") or "Experience"
        return f"Experience:\n{role}"
    return str(props.get("name") or props.get("title") or node_type)


def _node_short_name(node_type: str, props: Dict[str, Any], candidate_id: int) -> str:
    if node_type == "Candidate":
        return props.get("name") or props.get("full_name") or f"Candidate {candidate_id}"
    return str(
        props.get("name")
        or props.get("title")
        or props.get("degree")
        or props.get("role")
        or props.get("company")
        or node_type
    )


def _build_neo4j_graph_payload(candidate_id: int, fallback_name: str) -> Dict[str, Any] | None:
    if not neo4j_client.is_available():
        return None

    stats_rows = neo4j_client.execute_query(
        """
        MATCH (n)
        WITH count(n) AS total_nodes
        OPTIONAL MATCH ()-[r]->()
        RETURN total_nodes, count(r) AS total_relationships
        """
    )
    total_db_nodes = int(stats_rows[0].get("total_nodes", 0)) if stats_rows else 0
    total_db_rels = int(stats_rows[0].get("total_relationships", 0)) if stats_rows else 0

    rows = neo4j_client.execute_query(
        """
        MATCH (c:Candidate {candidate_id: $candidate_id})
        OPTIONAL MATCH (c)-[r1]->(n1)
        OPTIONAL MATCH (n1)-[r2]->(n2)
        WHERE n2 IS NULL OR NOT n2:Candidate OR n2.candidate_id = $candidate_id
        RETURN elementId(c) AS c_id,
               labels(c) AS c_labels,
               properties(c) AS c_props,
               elementId(n1) AS n1_id,
               labels(n1) AS n1_labels,
               properties(n1) AS n1_props,
               type(r1) AS r1_type,
               properties(r1) AS r1_props,
               elementId(n2) AS n2_id,
               labels(n2) AS n2_labels,
               properties(n2) AS n2_props,
               type(r2) AS r2_type,
               properties(r2) AS r2_props
        """,
        {"candidate_id": int(candidate_id)},
    )
    if not rows:
        return None

    nodes_map: Dict[str, Dict[str, Any]] = {}
    edges_map: Dict[str, Dict[str, Any]] = {}

    def _upsert_node(raw_id: Any, labels: List[str], props: Dict[str, Any]):
        if not raw_id:
            return None
        nid = str(raw_id)
        if nid not in nodes_map:
            ntype = _pick_node_type(labels or [])
            clean_props = _normalize_neo4j_value(dict(props or {}))
            if ntype == "Candidate" and not clean_props.get("name"):
                clean_props["name"] = fallback_name
            nodes_map[nid] = {
                "id": nid,
                "type": ntype,
                "name": _node_short_name(ntype, clean_props, candidate_id),
                "label": _node_display_label(ntype, clean_props, candidate_id),
                "properties": clean_props,
            }
        return nid

    def _upsert_edge(src: str | None, tgt: str | None, rel_type: str | None, rel_props: Dict[str, Any]):
        if not src or not tgt or not rel_type:
            return
        props = _normalize_neo4j_value(dict(rel_props or {}))
        base = _REL_DISPLAY_MAP.get(rel_type, rel_type)
        is_gap = bool(props.get("is_gap"))
        display_rel = f"{base} (gap)" if (rel_type == "HAS_SKILL" and is_gap) else base
        key = f"{src}->{tgt}:{display_rel}"
        if key not in edges_map:
            edges_map[key] = {
                "id": key,
                "source": src,
                "target": tgt,
                "type": rel_type,
                "label": display_rel,
                "is_gap": is_gap,
                "properties": props,
            }

    for row in rows:
        cid = _upsert_node(row.get("c_id"), row.get("c_labels") or ["Candidate"], row.get("c_props") or {})
        n1_id = _upsert_node(row.get("n1_id"), row.get("n1_labels") or [], row.get("n1_props") or {})
        if cid and n1_id and row.get("r1_type"):
            _upsert_edge(cid, n1_id, row.get("r1_type"), row.get("r1_props") or {})
        n2_id = _upsert_node(row.get("n2_id"), row.get("n2_labels") or [], row.get("n2_props") or {})
        if n1_id and n2_id and row.get("r2_type"):
            _upsert_edge(n1_id, n2_id, row.get("r2_type"), row.get("r2_props") or {})

    if len(nodes_map) <= 1 and len(edges_map) == 0:
        return None

    return {
        "candidate_id": candidate_id,
        "source": "neo4j",
        "nodes": list(nodes_map.values()),
        "edges": list(edges_map.values()),
        "stats": {
            "subgraph_nodes": len(nodes_map),
            "subgraph_edges": len(edges_map),
            "total_db_nodes": total_db_nodes,
            "total_db_relationships": total_db_rels,
        },
    }


def _build_fallback_graph_payload(candidate_id: int, fallback_name: str) -> Dict[str, Any]:
    subgraph = candidate_graph_queries.get_candidate_subgraph(candidate_id)
    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []
    seen_nodes = set()
    seen_edges = set()

    def _add_node(nid: str, ntype: str, name: str, label: str, props: Dict[str, Any]):
        if nid in seen_nodes:
            return
        seen_nodes.add(nid)
        nodes.append({
            "id": nid,
            "type": ntype,
            "name": name,
            "label": label,
            "properties": props,
        })

    def _add_edge(src: str, tgt: str, rel_type: str, label: str, is_gap: bool = False):
        key = f"{src}->{tgt}:{label}"
        if key in seen_edges:
            return
        seen_edges.add(key)
        edges.append({
            "id": key,
            "source": src,
            "target": tgt,
            "type": rel_type,
            "label": label,
            "is_gap": is_gap,
            "properties": {},
        })

    cand_name = (subgraph.candidate.name if subgraph and subgraph.candidate and subgraph.candidate.name else fallback_name)
    cand_id = f"candidate:{candidate_id}"
    _add_node(
        cand_id,
        "Candidate",
        cand_name,
        f"Candidate: {candidate_id}\n{cand_name}",
        {"candidate_id": candidate_id, "name": cand_name},
    )

    if subgraph:
        for s in subgraph.skills:
            sid = f"skill:{s.name.lower()}"
            _add_node(
                sid,
                "Skill",
                s.name,
                f"Skill:\n{s.name}",
                {
                    "name": s.name,
                    "category": s.category,
                    "confidence_score": s.confidence_score,
                    "sources": s.sources,
                },
            )
            _add_edge(cand_id, sid, "HAS_SKILL", "HAS_SKILL")

        for idx, p in enumerate(subgraph.projects):
            pid = f"project:{getattr(p, 'project_id', None) or getattr(p, 'id', None) or idx}"
            _add_node(
                pid,
                "Project",
                p.title,
                f"Project:\n{p.title}",
                {"title": p.title, "source": p.source, "url": p.url},
            )
            _add_edge(cand_id, pid, "HAS_PROJECT", "HAS_PROJECT")
            for tech in (p.technologies or []):
                tid = f"tech:{tech.lower()}"
                _add_node(tid, "Technology", tech, f"Tech:\n{tech}", {"name": tech})
                _add_edge(pid, tid, "USES_TECHNOLOGY", "USES_TECH")

        for idx, c in enumerate(subgraph.certifications):
            cid = f"cert:{getattr(c, 'cert_id', None) or getattr(c, 'id', None) or idx}"
            c_issuer = getattr(c, "issuer", None) or getattr(c, "issuing_organization", None)
            _add_node(cid, "Certification", c.name, f"Cert:\n{c.name}", {"name": c.name, "issuer": c_issuer})
            _add_edge(cand_id, cid, "HAS_CERTIFICATION", "HAS_CERT")

        for idx, ed in enumerate(subgraph.education):
            edid = f"edu:{getattr(ed, 'education_id', None) or getattr(ed, 'id', None) or idx}"
            label_name = ed.degree or ed.institution or "Degree"
            _add_node(edid, "Education", label_name, f"Education:\n{label_name}", {"degree": ed.degree, "institution": ed.institution})
            _add_edge(cand_id, edid, "HAS_EDUCATION", "HAS_EDU")

        for idx, ex in enumerate(subgraph.experience):
            exid = f"exp:{getattr(ex, 'experience_id', None) or getattr(ex, 'id', None) or idx}"
            label_name = ex.role or ex.company or "Experience"
            _add_node(exid, "Experience", label_name, f"Experience:\n{label_name}", {"role": ex.role, "company": ex.company})
            _add_edge(cand_id, exid, "HAS_EXPERIENCE", "HAS_EXP")

    return {
        "candidate_id": candidate_id,
        "source": "sql_fallback",
        "nodes": nodes,
        "edges": edges,
        "stats": {
            "subgraph_nodes": len(nodes),
            "subgraph_edges": len(edges),
            "total_db_nodes": len(nodes),
            "total_db_relationships": len(edges),
        },
    }


def _enrich_graph_with_skill_intelligence(
    payload: Dict[str, Any],
    db: Session,
    current_user: User,
) -> Dict[str, Any]:
    intel = get_skill_intelligence(db=db, user_id=current_user.id, target_role=None, refresh=False)
    intel_skills = intel.get("skills") or []
    intel_by_name = {
        _norm_key(s.get("name")): s
        for s in intel_skills
        if s.get("name")
    }

    nodes = list(payload.get("nodes") or [])
    edges = list(payload.get("edges") or [])
    node_ids = {n["id"] for n in nodes}
    edge_keys = {f"{e.get('source')}->{e.get('target')}:{e.get('type')}" for e in edges}
    cand_node = next((n for n in nodes if n.get("type") == "Candidate"), None)
    cand_id = cand_node["id"] if cand_node else f"candidate:{current_user.id}"

    def _add_enriched_edge(src: str, tgt: str, rel_type: str, label: str, is_gap: bool = False):
        key = f"{src}->{tgt}:{rel_type}"
        if key in edge_keys:
            return
        edge_keys.add(key)
        edges.append({
            "id": f"{src}->{tgt}:{label}",
            "source": src,
            "target": tgt,
            "type": rel_type,
            "label": label,
            "is_gap": is_gap,
            "properties": {},
        })

    # Normalize existing Skill nodes with full structured evidence & category
    seen_skill_names = set()
    for node in nodes:
        if node.get("type") != "Skill":
            continue
        sname = canonicalize_skill_name(str(node.get("name") or "").strip())
        node["name"] = sname
        skey = _norm_key(sname)
        seen_skill_names.add(skey)
        props = dict(node.get("properties") or {})
        matched = intel_by_name.get(skey)

        raw_cat = (matched.get("category") if matched else None) or props.get("category")
        norm_cat = classify_skill_category(sname)
        if raw_cat and raw_cat not in ("General", "Skill", "Tools and Frameworks", "Programming Languages", "Generative AI and RAG", "Technical and Human Skills"):
            norm_cat = raw_cat
        if norm_cat == "Generative AI and RAG":
            norm_cat = "Generative AI"

        evidence_list = list(matched.get("sources") or []) if matched else []
        if not evidence_list and isinstance(props.get("sources"), list):
            for s in props["sources"]:
                if isinstance(s, dict) and s.get("source_type"):
                    evidence_list.append(s)

        dates = [str(ev.get("date")) for ev in evidence_list if ev.get("date")]
        last_verified = max(dates) if dates else None
        assessed_in_interview = any(
            "interview" in str(ev.get("source_type") or "").lower()
            for ev in evidence_list
        )
        only_profile = bool(evidence_list) and all(
            str(ev.get("source_type") or "").lower() in ("candidate profile", "profile")
            for ev in evidence_list
        )
        evidence_status = (
            matched.get("evidence_status")
            if matched and matched.get("evidence_status")
            else ("No evidence" if not evidence_list else ("Inferred" if only_profile else "Extracted"))
        )

        props["category"] = norm_cat
        props["evidence"] = evidence_list
        props["sources"] = evidence_list
        props["evidence_count"] = len(evidence_list)
        props["independent_source_count"] = matched.get("independent_source_count", 0) if matched else len({e.get("source_type") for e in evidence_list if e.get("source_type")})
        props["assessed_in_interview"] = assessed_in_interview
        props["evidence_status"] = evidence_status
        props["proficiency"] = matched.get("proficiency") if matched else None
        props["proficiency_label"] = matched.get("proficiency_label", "Not assessed") if matched else "Not assessed"
        props["confidence"] = matched.get("confidence") if (matched and evidence_list) else "Insufficient evidence"
        props["confidence_explanation"] = (
            matched.get("confidence_explanation")
            if (matched and evidence_list)
            else "No source-level evidence recorded yet."
        )
        props["recommended_action"] = (
            matched.get("recommended_action")
            if matched
            else f"Demonstrate {sname} in a CareerVerse mock interview or link a repository/resume."
        )
        props["status"] = matched.get("status") if matched else evidence_status
        props["last_verified"] = last_verified
        props["demonstrated_concepts"] = matched.get("demonstrated_concepts") or [] if matched else []
        node["properties"] = props

    # Add evidenced skills from skill_intelligence not yet in Neo4j graph
    for skey, s in intel_by_name.items():
        if skey in seen_skill_names or s.get("status") == "verified_gap":
            continue
        sname = s["name"]
        sid = f"skill:{skey}"
        if sid in node_ids:
            continue
        node_ids.add(sid)
        ev_list = list(s.get("sources") or [])
        dates = [str(ev.get("date")) for ev in ev_list if ev.get("date")]
        cat = classify_skill_category(sname)
        if cat == "Generative AI and RAG":
            cat = "Generative AI"
        assessed_in_interview = any(
            "interview" in str(ev.get("source_type") or "").lower()
            for ev in ev_list
        )
        only_profile = bool(ev_list) and all(
            str(ev.get("source_type") or "").lower() in ("candidate profile", "profile")
            for ev in ev_list
        )
        ev_status = s.get("evidence_status") or (
            "No evidence" if not ev_list else ("Inferred" if only_profile else "Extracted")
        )
        nodes.append({
            "id": sid,
            "type": "Skill",
            "name": sname,
            "label": f"Skill:\n{sname}",
            "properties": {
                "name": sname,
                "category": cat,
                "evidence": ev_list,
                "sources": ev_list,
                "evidence_count": len(ev_list),
                "independent_source_count": s.get("independent_source_count", 0),
                "assessed_in_interview": assessed_in_interview,
                "evidence_status": ev_status,
                "proficiency": s.get("proficiency"),
                "proficiency_label": s.get("proficiency_label", "Not assessed"),
                "confidence": s.get("confidence") if ev_list else "Insufficient evidence",
                "confidence_explanation": s.get("confidence_explanation"),
                "recommended_action": s.get("recommended_action"),
                "status": s.get("status"),
                "last_verified": max(dates) if dates else None,
                "demonstrated_concepts": s.get("demonstrated_concepts") or [],
            },
        })
        _add_enriched_edge(cand_id, sid, "HAS_SKILL", "HAS_SKILL")

    # Connect existing HAS_SKILL for any skill node still missing a candidate edge
    skill_by_norm: Dict[str, Dict[str, Any]] = {}
    for n in nodes:
        if n.get("type") == "Skill":
            skill_by_norm[_norm_key(canonicalize_skill_name(str(n.get("name") or "")))] = n
            _add_enriched_edge(cand_id, n["id"], "HAS_SKILL", "HAS_SKILL")

    # Connect Project -> Skill (DEMONSTRATES) and Technology -> Skill (RELATED_TO)
    tech_by_id = {n["id"]: n for n in nodes if n.get("type") == "Technology"}
    for tid, tnode in tech_by_id.items():
        canon_tech = canonicalize_skill_name(str(tnode.get("name") or ""))
        matched_skill = skill_by_norm.get(_norm_key(canon_tech))
        if matched_skill:
            _add_enriched_edge(tid, matched_skill["id"], "RELATED_TO", "RELATED_TO")

    for e in list(edges):
        if e.get("type") == "USES_TECHNOLOGY" and e.get("target") in tech_by_id:
            tech_name = str(tech_by_id[e["target"]].get("name") or "")
            canon_tech = canonicalize_skill_name(tech_name)
            matched_skill = skill_by_norm.get(_norm_key(canon_tech))
            if matched_skill:
                _add_enriched_edge(e["source"], matched_skill["id"], "DEMONSTRATES", "DEMONSTRATES")

    # Connect DSA topic skills -> BELONGS_TO -> Data Structures and Algorithms
    dsa_root = skill_by_norm.get(_norm_key("Data Structures and Algorithms"))
    if dsa_root:
        for n in nodes:
            if (
                n.get("type") == "Skill"
                and n["id"] != dsa_root["id"]
                and (n.get("properties") or {}).get("category") == "Data Structures and Algorithms"
            ):
                _add_enriched_edge(n["id"], dsa_root["id"], "BELONGS_TO", "BELONGS_TO")

    # Connect Certification -> VERIFIES -> Skill when certificate title/name matches a skill
    cert_nodes = [n for n in nodes if n.get("type") == "Certification"]
    for cnode in cert_nodes:
        cname_low = str(cnode.get("name") or "").lower()
        for skey, snode in skill_by_norm.items():
            if len(skey) >= 3 and skey in cname_low:
                _add_enriched_edge(cnode["id"], snode["id"], "VERIFIES", "VERIFIES")

    # Add Interview Assessment nodes from real Interview Evaluation evidence records
    interview_nodes_added: Dict[str, str] = {}
    for n in list(nodes):
        if n.get("type") != "Skill":
            continue
        ev_list = (n.get("properties") or {}).get("evidence") or []
        for ev in ev_list:
            if not isinstance(ev, dict):
                continue
            if "interview" not in str(ev.get("source_type") or "").lower():
                continue
            title = str(ev.get("title") or "Interview Assessment").strip()
            iv_key = _norm_key(title)
            iv_id = interview_nodes_added.get(iv_key)
            if not iv_id:
                iv_id = f"interview:{iv_key}"
                interview_nodes_added[iv_key] = iv_id
                if iv_id not in node_ids:
                    node_ids.add(iv_id)
                    nodes.append({
                        "id": iv_id,
                        "type": "Interview Assessment",
                        "name": title,
                        "label": f"Interview:\n{title}",
                        "properties": {
                            "title": title,
                            "excerpt": ev.get("excerpt"),
                            "date": ev.get("date"),
                            "link": ev.get("link"),
                            "source_type": ev.get("source_type"),
                        },
                    })
                _add_enriched_edge(cand_id, iv_id, "ASSESSED_ON", "ASSESSED_ON")
            _add_enriched_edge(iv_id, n["id"], "ASSESSED_ON", "ASSESSED_ON")

    payload["nodes"] = nodes
    payload["edges"] = edges
    payload["available_sources"] = intel.get("available_sources") or []
    payload["unavailable_sources"] = intel.get("unavailable_sources") or []
    payload["stats"] = {
        **(payload.get("stats") or {}),
        "subgraph_nodes": len(nodes),
        "subgraph_edges": len(edges),
    }
    return payload


@router.get(
    "/knowledge-graph",
    status_code=status.HTTP_200_OK,
    summary="Get Candidate Neo4j Knowledge Graph Subgraph",
    description="Returns the candidate's live Neo4j subgraph (Candidate, Skill, Concept, Project, Technology, Certification, Education, Experience nodes and edges) enriched with structured skill evidence, falling back cleanly to SQL profile data if Neo4j is offline.",
)
def get_candidate_knowledge_graph(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    fallback_name = getattr(current_user, "full_name", None) or getattr(current_user, "email", f"Candidate {current_user.id}")
    try:
        neo4j_payload = _build_neo4j_graph_payload(current_user.id, fallback_name)
        base_payload = neo4j_payload if neo4j_payload else _build_fallback_graph_payload(current_user.id, fallback_name)
        return _enrich_graph_with_skill_intelligence(base_payload, db=db, current_user=current_user)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load candidate knowledge graph: {str(e)}",
        )
