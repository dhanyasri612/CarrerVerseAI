"""
LangGraph-orchestrated CareerVerse Copilot Service.

Pipeline:
1. Per-user sliding-window rate limiting
2. route_intent -> classify intent & determine minimal relevant sources
3. retrieve_context -> owner-scoped SQL + ChromaDB + Neo4j retrieval
4. prepare_memory -> bounded conversation window & rolling summary
5. generate_grounded_reply -> evidence-grounded LLM call with deterministic fallback
6. Persist conversation turns & return structured response with provenance
"""

from collections import deque
from dataclasses import dataclass, field
import logging
import os
import threading
import time
from typing import Any, Deque, Dict, List, Optional, TypedDict

from fastapi import HTTPException, status
from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.career_copilot import CopilotConversation
from app.models.user import User
from app.schemas.career_copilot import (
    CopilotChatResponse,
    CopilotContextPreferences,
    EvidenceReference,
    SuggestedFutureAction,
)
from app.services.career_copilot.context_retriever import (
    RetrievedStudentContext,
    retrieve_student_context,
)
from app.services.career_copilot.conversation_service import (
    append_turn_messages,
    create_conversation,
    get_owned_conversation,
    prepare_conversation_memory,
)
from app.services.career_copilot.intent_router import IntentPlan, classify_copilot_intent
from app.services.career_copilot.response_grounding import (
    COPILOT_SYSTEM_PROMPT,
    build_deterministic_grounded_fallback,
    build_future_actions,
    sanitize_output_text,
    sanitize_untrusted_text,
)

logger = logging.getLogger("careerverse.copilot.service")

RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("COPILOT_RATE_LIMIT_WINDOW_SEC", "60"))
RATE_LIMIT_MAX_REQUESTS = int(os.getenv("COPILOT_RATE_LIMIT_MAX_REQUESTS", "30"))

_rate_lock = threading.Lock()
_user_request_buckets: Dict[int, Deque[float]] = {}


def reset_rate_limits() -> None:
    """Clears in-memory rate-limit buckets (used by unit tests)."""
    with _rate_lock:
        _user_request_buckets.clear()


def enforce_copilot_rate_limit(user_id: int) -> None:
    """Enforces a sliding-window per-user rate limit on Copilot chat requests."""
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    with _rate_lock:
        bucket = _user_request_buckets.setdefault(int(user_id), deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_MAX_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="CareerVerse Copilot rate limit exceeded. Please wait briefly before sending more messages.",
            )
        bucket.append(now)


class CopilotGraphState(TypedDict, total=False):
    user_id: int
    message: str
    language: str
    preferences: Optional[CopilotContextPreferences]
    intent_plan: IntentPlan
    retrieved: RetrievedStudentContext
    memory_summary: Optional[str]
    recent_turns: List[Dict[str, str]]
    assistant_message: str
    llm_fallback_used: bool
    suggested_actions: List[SuggestedFutureAction]


def _build_user_prompt(
    message: str,
    language: str,
    intent_plan: IntentPlan,
    retrieved: RetrievedStudentContext,
    memory_summary: Optional[str],
    recent_turns: List[Dict[str, str]],
) -> str:
    context_lines = retrieved.context_blocks or [
        "No matching student records were retrieved across the selected sources."
    ]
    limitations_lines = retrieved.limitations or ["None detected for selected sources."]
    memory_block = (
        f"Conversation Summary (unverified past dialog):\n{sanitize_untrusted_text(memory_summary, 900)}"
        if memory_summary
        else "Conversation Summary: None"
    )
    turns_block = (
        "\n".join(
            f"- {turn['role']} (unverified conversation history): {turn['content']}"
            for turn in recent_turns
        )
        if recent_turns
        else "None"
    )

    return (
        f"STUDENT QUESTION (Language={language}):\n{message}\n\n"
        f"CLASSIFIED INTENT: {intent_plan.intent}\n"
        f"TOPIC FILTERS: {intent_plan.topic_filters or ['general']}\n"
        f"TARGET ROLE HINT: {intent_plan.target_role_hint or 'Not specified'}\n\n"
        f"<student_context_data>\n"
        f"SOURCES QUERIED: {retrieved.sources_queried}\n"
        f"PROVENANCE COUNTS: {retrieved.provenance_counts}\n\n"
        f"EVIDENCE RECORDS:\n" + "\n".join(context_lines) + "\n\n"
        f"DATA GAPS & LIMITATIONS:\n" + "\n".join(f"- {lim}" for lim in limitations_lines) + "\n\n"
        f"{memory_block}\n\n"
        f"RECENT CONVERSATION TURNS:\n{turns_block}\n"
        f"</student_context_data>\n\n"
        "Respond strictly using verified/retrieved evidence above, clearly separating verified execution/repository data from AI-generated assessments, self-reported data, and missing data."
    )


def _create_copilot_workflow(db: Session, user: User, conv: CopilotConversation):
    def node_route_intent(state: CopilotGraphState) -> CopilotGraphState:
        prefs = state.get("preferences")
        plan = classify_copilot_intent(
            message=state["message"],
            preferred_sources=prefs.preferred_sources if prefs else None,
            excluded_sources=prefs.excluded_sources if prefs else None,
            explicit_target_role=prefs.target_role if prefs else None,
        )
        return {"intent_plan": plan}

    def node_retrieve_context(state: CopilotGraphState) -> CopilotGraphState:
        prefs = state.get("preferences")
        plan = state["intent_plan"]
        retrieved = retrieve_student_context(
            db=db,
            user=user,
            message=state["message"],
            intent_plan=plan,
            include_semantic=prefs.include_semantic_search if prefs else True,
            include_graph=prefs.include_knowledge_graph if prefs else True,
        )
        return {"retrieved": retrieved}

    def node_prepare_memory(state: CopilotGraphState) -> CopilotGraphState:
        summary_text, recent_turns = prepare_conversation_memory(db, conv)
        return {
            "memory_summary": summary_text,
            "recent_turns": recent_turns,
        }

    def node_generate_reply(state: CopilotGraphState) -> CopilotGraphState:
        plan = state["intent_plan"]
        retrieved = state["retrieved"]
        suggested = build_future_actions(
            action_types=plan.suggested_future_action_types,
            topic_filters=plan.topic_filters,
            target_role=plan.target_role_hint,
        )

        # If personal data was required and NO records exist at all, avoid hallucination risk
        # by letting the LLM explain gaps honestly or falling back deterministically.
        prompt_text = _build_user_prompt(
            message=state["message"],
            language=state["language"],
            intent_plan=plan,
            retrieved=retrieved,
            memory_summary=state.get("memory_summary"),
            recent_turns=state.get("recent_turns", []),
        )

        fallback_used = False
        reply_text = ""
        try:
            provider = get_model_provider()
            resp = provider.generate_text(
                system_prompt=COPILOT_SYSTEM_PROMPT,
                user_message=prompt_text,
                max_completion_tokens=1400,
            )
            raw_content = getattr(resp, "content", "") if resp is not None else ""
            reply_text = sanitize_output_text(raw_content)
        except Exception as exc:
            logger.warning("Copilot LLM provider failure, using grounded fallback: %s", exc)
            reply_text = ""

        if not reply_text:
            fallback_used = True
            limitations = list(retrieved.limitations)
            limitations.append(
                "LLM generation failed or returned empty output; returning deterministic grounded evidence summary."
            )
            retrieved.limitations = limitations
            reply_text = build_deterministic_grounded_fallback(
                message=state["message"],
                intent=plan.intent,
                evidence_refs=retrieved.evidence_references,
                limitations=limitations,
            )

        return {
            "assistant_message": reply_text,
            "llm_fallback_used": fallback_used,
            "suggested_actions": suggested,
        }

    graph = StateGraph(CopilotGraphState)
    graph.add_node("route_intent", node_route_intent)
    graph.add_node("retrieve_context", node_retrieve_context)
    graph.add_node("prepare_memory", node_prepare_memory)
    graph.add_node("generate_reply", node_generate_reply)

    graph.add_edge(START, "route_intent")
    graph.add_edge("route_intent", "retrieve_context")
    graph.add_edge("retrieve_context", "prepare_memory")
    graph.add_edge("prepare_memory", "generate_reply")
    graph.add_edge("generate_reply", END)

    return graph.compile()


def handle_copilot_chat(
    db: Session,
    user: User,
    message: str,
    conversation_id: Optional[str] = None,
    language: str = "en",
    context_preferences: Optional[CopilotContextPreferences] = None,
) -> CopilotChatResponse:
    """Executes one complete authenticated CareerVerse Copilot turn."""
    enforce_copilot_rate_limit(user.id)

    clean_message = (message or "").strip()
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message cannot be empty.",
        )

    lang = (language or "en").strip()[:16] or "en"
    if conversation_id:
        conv = get_owned_conversation(db, user, conversation_id)
    else:
        conv = create_conversation(db, user, first_message=clean_message, language=lang)

    workflow = _create_copilot_workflow(db=db, user=user, conv=conv)
    final_state: CopilotGraphState = workflow.invoke(
        {
            "user_id": user.id,
            "message": clean_message,
            "language": lang,
            "preferences": context_preferences,
        }
    )

    plan: IntentPlan = final_state["intent_plan"]
    retrieved: RetrievedStudentContext = final_state["retrieved"]
    suggested_actions: List[SuggestedFutureAction] = final_state.get("suggested_actions", [])
    assistant_text: str = final_state["assistant_message"]
    fallback_used: bool = bool(final_state.get("llm_fallback_used", False))

    # Deduplicate limitations cleanly preserving order
    seen_lim = set()
    unique_limitations: List[str] = []
    for item in retrieved.limitations:
        if item not in seen_lim:
            seen_lim.add(item)
            unique_limitations.append(item)

    context_used = {
        "sources_queried": retrieved.sources_queried,
        "sources_skipped": retrieved.sources_skipped,
        "provenance_counts": retrieved.provenance_counts,
        "topic_filters": plan.topic_filters,
        "target_role_hint": plan.target_role_hint,
        "memory_turns_used": len(final_state.get("recent_turns", [])),
        "has_rolling_summary": bool(final_state.get("memory_summary")),
        "llm_fallback_used": fallback_used,
    }

    evidence_dicts = [ref.model_dump() for ref in retrieved.evidence_references]
    action_dicts = [act.model_dump() for act in suggested_actions]

    saved_assistant = append_turn_messages(
        db=db,
        user=user,
        conv=conv,
        user_message=clean_message,
        assistant_message=assistant_text,
        intent=plan.intent,
        relevant_sources=retrieved.relevant_sources,
        evidence_references=evidence_dicts,
        context_used=context_used,
        limitations=unique_limitations,
        suggested_actions=action_dicts,
    )

    return CopilotChatResponse(
        assistant_message=assistant_text,
        conversation_id=conv.id,
        message_id=saved_assistant.id,
        intent=plan.intent,
        relevant_sources=retrieved.relevant_sources,
        evidence_references=retrieved.evidence_references,
        context_used=context_used,
        limitations=unique_limitations,
        suggested_actions=suggested_actions,
    )
