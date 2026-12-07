from datetime import datetime
import uuid

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from app.database.database import Base


class CopilotConversation(Base):
    """Persistent conversation container strictly owned by an authenticated student."""

    __tablename__ = "copilot_conversations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False, default="CareerVerse Copilot Chat")
    language = Column(String(16), nullable=False, default="en")
    summary_text = Column(Text, nullable=True)
    summarized_message_count = Column(Integer, nullable=False, default=0)
    last_intent = Column(String(64), nullable=True)
    message_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, index=True)

    user = relationship("User")
    messages = relationship(
        "CopilotMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="CopilotMessage.created_at.asc()",
    )


class CopilotMessage(Base):
    """Stores individual user and assistant turns along with grounded source references."""

    __tablename__ = "copilot_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    conversation_id = Column(
        String(36),
        ForeignKey("copilot_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(24), nullable=False)  # "user" | "assistant"
    content = Column(Text, nullable=False)
    intent = Column(String(64), nullable=True)
    relevant_sources = Column(JSON, nullable=False, default=list)
    evidence_references = Column(JSON, nullable=False, default=list)
    context_used = Column(JSON, nullable=False, default=dict)
    limitations = Column(JSON, nullable=False, default=list)
    suggested_actions = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    conversation = relationship("CopilotConversation", back_populates="messages")
