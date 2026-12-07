from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.career_copilot import CopilotMessage
from app.models.user import User
from app.schemas.career_copilot import (
    CopilotChatRequest,
    CopilotChatResponse,
    CopilotConversationDetail,
    CopilotConversationMessageRequest,
    CopilotConversationSummary,
    CopilotMessageItem,
)
from app.services.career_copilot.conversation_service import (
    delete_conversation,
    get_owned_conversation,
    list_conversations,
)
from app.services.career_copilot.copilot_service import handle_copilot_chat

router = APIRouter(
    prefix="/api/v1/career-copilot",
    tags=["CareerVerse Copilot"],
)


@router.post("/chat", response_model=CopilotChatResponse)
def copilot_chat(
    payload: CopilotChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send a question to CareerVerse Copilot (new or existing conversation)."""
    return handle_copilot_chat(
        db=db,
        user=current_user,
        message=payload.message,
        conversation_id=payload.conversation_id,
        language=payload.language or "en",
        context_preferences=payload.context_preferences,
    )


@router.get("/conversations", response_model=List[CopilotConversationSummary])
def list_copilot_conversations(
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List Copilot conversations owned by the authenticated student."""
    return list_conversations(db=db, user=current_user, limit=limit, offset=offset)


@router.get("/conversations/{conversation_id}", response_model=CopilotConversationDetail)
def get_copilot_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch full conversation history owned by the authenticated student."""
    conv = get_owned_conversation(db=db, user=current_user, conversation_id=conversation_id)
    messages = (
        db.query(CopilotMessage)
        .filter(
            CopilotMessage.conversation_id == conv.id,
            CopilotMessage.user_id == current_user.id,
        )
        .order_by(CopilotMessage.created_at.asc())
        .all()
    )
    return CopilotConversationDetail(
        id=conv.id,
        title=conv.title,
        language=conv.language,
        summary_text=conv.summary_text,
        last_intent=conv.last_intent,
        message_count=conv.message_count,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        messages=[CopilotMessageItem.model_validate(m) for m in messages],
    )


@router.delete("/conversations/{conversation_id}")
def delete_copilot_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete an owned Copilot conversation and its persisted messages."""
    return delete_conversation(db=db, user=current_user, conversation_id=conversation_id)


@router.post("/conversations/{conversation_id}/messages", response_model=CopilotChatResponse)
def post_copilot_conversation_message(
    conversation_id: str,
    payload: CopilotConversationMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Append a follow-up message to an owned Copilot conversation."""
    return handle_copilot_chat(
        db=db,
        user=current_user,
        message=payload.message,
        conversation_id=conversation_id,
        language=payload.language or "en",
        context_preferences=payload.context_preferences,
    )
