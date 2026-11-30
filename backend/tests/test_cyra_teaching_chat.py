from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.ai.errors import AIRequestTooLargeError
from app.ai.providers import factory
from app.models.user import User
from app.routers.ai import CyraChatRequest, post_cyra_chat


class CapturingProvider:
    def __init__(self, content, finish_reason=None):
        self.content = content
        self.finish_reason = finish_reason
        self.calls = []

    def generate_text(self, *, system_prompt, user_message, max_completion_tokens=None):
        self.calls.append({
            "system_prompt": system_prompt,
            "user_message": user_message,
            "max_completion_tokens": max_completion_tokens,
        })
        return SimpleNamespace(content=self.content, finish_reason=self.finish_reason)


def test_initial_teaching_prompt_is_complete_and_preserves_chat_history(monkeypatch):
    provider = CapturingProvider("## What the question means\nA complete lesson.")
    monkeypatch.setattr(factory, "get_model_provider", lambda: provider)
    body = CyraChatRequest(
        message="I don't know. Please teach me.",
        current_question="How do database indexes speed up SELECT queries?",
        role="Backend Engineer",
        language="tanglish",
        teaching_mode=True,
        teaching_step=1,
        chat_history=[
            {"role": "candidate", "text": "I am not familiar with this."},
            {"role": "cyra", "text": "We can learn it together."},
        ],
    )

    response = post_cyra_chat(body, current_user=User(id=20))

    assert response["reply"] == provider.content
    prompt = provider.calls[0]["system_prompt"]
    user_message = provider.calls[0]["user_message"]
    assert "complete, polished model interview answer" in prompt
    assert "Practical Example" in prompt
    assert "Common Mistakes" in prompt
    assert "Never advance to another interview question" in prompt
    assert "Never use Tamil script" in prompt
    assert "Every heading and explanatory sentence must be Tanglish, not English." in prompt
    assert "Candidate: I am not familiar with this." in user_message
    assert "Cyra: We can learn it together." in user_message


def test_empty_cyra_response_is_an_explicit_gateway_error(monkeypatch):
    provider = CapturingProvider("")
    monkeypatch.setattr(factory, "get_model_provider", lambda: provider)
    body = CyraChatRequest(message="Explain this again", current_question="What is an index?")

    with pytest.raises(HTTPException) as exc_info:
        post_cyra_chat(body, current_user=User(id=20))

    assert exc_info.value.status_code == 502
    assert "empty response" in exc_info.value.detail.lower()


def test_truncated_cyra_response_is_rejected_with_retryable_error(monkeypatch):
    provider = CapturingProvider("Partial explanation", finish_reason="length")
    monkeypatch.setattr(factory, "get_model_provider", lambda: provider)

    with pytest.raises(HTTPException) as exc_info:
        post_cyra_chat(
            CyraChatRequest(message="Explain this again", current_question="What is an index?"),
            current_user=User(id=20),
        )

    assert exc_info.value.status_code == 502
    assert "cut off" in exc_info.value.detail.lower()
    assert "retry" in exc_info.value.detail.lower()


def test_oversized_cyra_request_has_actionable_client_error(monkeypatch):
    class OversizedProvider:
        def generate_text(self, **_kwargs):
            raise AIRequestTooLargeError("request exceeds provider limit")

    monkeypatch.setattr(factory, "get_model_provider", lambda: OversizedProvider())

    with pytest.raises(HTTPException) as exc_info:
        post_cyra_chat(
            CyraChatRequest(message="Explain this again", current_question="What is an index?"),
            current_user=User(id=20),
        )

    assert exc_info.value.status_code == 413
    assert "shorten your message" in exc_info.value.detail.lower()


def test_follow_up_chat_uses_selected_language_and_evaluation_evidence(monkeypatch):
    provider = CapturingProvider("உங்கள் பதிலில் lookup benefit உள்ளது; storage trade-off-ஐயும் விளக்குங்கள்.")
    monkeypatch.setattr(factory, "get_model_provider", lambda: provider)
    body = CyraChatRequest(
        message="What should I have added?",
        current_question="How do database indexes speed up SELECT queries?",
        candidate_answer="An index helps find rows faster.",
        evaluation_summary="The answer explained lookup speed but missed the storage trade-off.",
        language="ta",
        chat_history=[
            {"role": "candidate", "text": "I think indexes are like a shortcut."},
            {"role": "cyra", "text": "That is a useful starting point."},
        ],
    )

    response = post_cyra_chat(body, current_user=User(id=20))

    assert response["reply"] == provider.content
    prompt = provider.calls[0]["system_prompt"]
    user_message = provider.calls[0]["user_message"]
    assert "Reply in natural Tamil using Tamil script" in prompt
    assert "avoid unnecessary English sentences" in prompt
    assert "Candidate Answer:\nAn index helps find rows faster." in user_message
    assert "Evaluation Summary:\nThe answer explained lookup speed but missed the storage trade-off." in user_message
    assert "Cyra: That is a useful starting point." in user_message
