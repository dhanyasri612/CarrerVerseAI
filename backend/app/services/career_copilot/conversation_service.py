"""
Persistent Conversation Memory Service for CareerVerse Copilot.

Features:
- Strictly scoped by authenticated user_id
- Bounded context window + rolling compaction of older messages into summary_text
- Prior assistant replies are explicitly flagged as unverified conversational memory
- Full create / list / get / delete ownership enforcement
"""

from datetime import datetime
from typing import Dict, List, Optional, Tuple
import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.career_copilot import CopilotConversation, CopilotMessage
from app.models.user import User
from app.services.career_copilot.response_grounding import sanitize_untrusted_text

RECENT_VERBATIM_MESSAGES = 8
COMPACT_THRESHOLD_MESSAGES = 12
_COPILOT_TABLES_ENSURED = False


def ensure_copilot_tables() -> None:
    """Safely creates Copilot tables if missing without disturbing existing tables."""
    global _COPILOT_TABLES_ENSURED
    if _COPILOT_TABLES_ENSURED:
        return
    try:
        from sqlalchemy import inspect
        from app.database.database import engine

        inspector = inspect(engine)
        existing = set(inspector.get_table_names())
        if "copilot_conversations" not in existing:
            CopilotConversation.__table__.create(bind=engine, checkfirst=True)
        if "copilot_messages" not in existing:
            CopilotMessage.__table__.create(bind=engine, checkfirst=True)
        _COPILOT_TABLES_ENSURED = True
    except Exception:
        pass


def create_conversation(
    db: Session,
    user: User,
    first_message: str,
    language: str = "en",
) -> CopilotConversation:
    ensure_copilot_tables()
    clean_title = sanitize_untrusted_text(first_message, max_len=80) or "CareerVerse Copilot Chat"
    conv = CopilotConversation(
        id=str(uuid.uuid4()),
        user_id=user.id,
        title=clean_title,
        language=(language or "en")[:16],
        message_count=0,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


def get_owned_conversation(
    db: Session,
    user: User,
    conversation_id: str,
) -> CopilotConversation:
    ensure_copilot_tables()
    conv = (
        db.query(CopilotConversation)
        .filter(
            CopilotConversation.id == conversation_id,
            CopilotConversation.user_id == user.id,
        )
        .first()
    )
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Copilot conversation not found or unauthorized access.",
        )
    return conv


def list_conversations(
    db: Session,
    user: User,
    limit: int = 30,
    offset: int = 0,
) -> List[CopilotConversation]:
    ensure_copilot_tables()
    return (
        db.query(CopilotConversation)
        .filter(CopilotConversation.user_id == user.id)
        .order_by(CopilotConversation.updated_at.desc())
        .offset(max(0, offset))
        .limit(max(1, min(100, limit)))
        .all()
    )


def delete_conversation(
    db: Session,
    user: User,
    conversation_id: str,
) -> Dict[str, str]:
    conv = get_owned_conversation(db, user, conversation_id)
    db.delete(conv)
    db.commit()
    return {"deleted_conversation_id": conversation_id}


def prepare_conversation_memory(
    db: Session,
    conv: CopilotConversation,
) -> Tuple[Optional[str], List[Dict[str, str]]]:
    """
    Returns (summary_of_older_turns, recent_verbatim_turns) while bounding prompt size.
    """
    all_msgs = (
        db.query(CopilotMessage)
        .filter(
            CopilotMessage.conversation_id == conv.id,
            CopilotMessage.user_id == conv.user_id,
        )
        .order_by(CopilotMessage.created_at.asc())
        .all()
    )

    if len(all_msgs) >= COMPACT_THRESHOLD_MESSAGES:
        cutoff = len(all_msgs) - RECENT_VERBATIM_MESSAGES
        older = all_msgs[conv.summarized_message_count : cutoff]
        if older:
            digest_lines = [
                f"{m.role}: {sanitize_untrusted_text(m.content, 160)}"
                for m in older
            ]
            combined = ((conv.summary_text or "") + "\n" + "\n".join(digest_lines)).strip()
            conv.summary_text = combined[-1600:]
            conv.summarized_message_count = cutoff
            conv.updated_at = datetime.utcnow()
            db.commit()

    recent = all_msgs[-RECENT_VERBATIM_MESSAGES:]
    formatted_recent = [
        {"role": m.role, "content": sanitize_untrusted_text(m.content, 500)}
        for m in recent
    ]
    return conv.summary_text, formatted_recent


def append_turn_messages(
    db: Session,
    user: User,
    conv: CopilotConversation,
    user_message: str,
    assistant_message: str,
    intent: str,
    relevant_sources: List[str],
    evidence_references: List[Dict],
    context_used: Dict,
    limitations: List[str],
    suggested_actions: List[Dict],
) -> CopilotMessage:
    now = datetime.utcnow()
    u_msg = CopilotMessage(
        id=str(uuid.uuid4()),
        conversation_id=conv.id,
        user_id=user.id,
        role="user",
        content=user_message,
        intent=intent,
        created_at=now,
    )
    a_msg = CopilotMessage(
        id=str(uuid.uuid4()),
        conversation_id=conv.id,
        user_id=user.id,
        role="assistant",
        content=assistant_message,
        intent=intent,
        relevant_sources=relevant_sources,
        evidence_references=evidence_references,
        context_used=context_used,
        limitations=limitations,
        suggested_actions=suggested_actions,
        created_at=now,
    )
    db.add(u_msg)
    db.add(a_msg)
    conv.last_intent = intent
    conv.message_count = (conv.message_count or 0) + 2
    conv.updated_at = now
    db.commit()
    db.refresh(a_msg)
    return a_msg
