"""CareerVerse Copilot — Global Personal AI Career Companion service package."""

from app.services.career_copilot.copilot_service import handle_copilot_chat

run_copilot_chat = handle_copilot_chat

__all__ = ["handle_copilot_chat", "run_copilot_chat"]
