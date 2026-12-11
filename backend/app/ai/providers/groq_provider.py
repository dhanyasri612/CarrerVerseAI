import random
import threading
import time
from typing import Any
import logging

from groq import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    Groq,
)

from app.ai.errors import (
    AIConfigurationError,
    AIProviderAuthenticationError,
    AIProviderError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
)
from app.ai.providers.base import ProviderResponse
from app.core.config import GROQ_API_KEY, GROQ_MAX_COMPLETION_TOKENS, GROQ_MODEL

logger = logging.getLogger("careerverse.ai")

# Circuit breaker & global request throttling for Groq provider
_CIRCUIT_LOCK = threading.Lock()
_CIRCUIT_OPEN_UNTIL = 0.0
_CIRCUIT_COOLDOWN_SECONDS = 15.0

_THROTTLE_LOCK = threading.Lock()
_LAST_REQUEST_TS = 0.0
_MIN_REQUEST_INTERVAL_SEC = 0.35


def _throttle_request() -> None:
    """Ensure global spacing between Groq API requests to prevent burst 429s."""
    global _LAST_REQUEST_TS
    with _THROTTLE_LOCK:
        now = time.monotonic()
        elapsed = now - _LAST_REQUEST_TS
        if elapsed < _MIN_REQUEST_INTERVAL_SEC:
            time.sleep(_MIN_REQUEST_INTERVAL_SEC - elapsed)
        _LAST_REQUEST_TS = time.monotonic()


def _extract_retry_after(exc: APIStatusError) -> float | None:
    try:
        headers = getattr(exc.response, "headers", None)
        if headers:
            ra = headers.get("retry-after") or headers.get("Retry-After")
            if ra is not None:
                return max(1.0, min(float(ra), 60.0))
    except Exception:
        pass
    return None


def _is_circuit_open() -> bool:
    with _CIRCUIT_LOCK:
        return time.monotonic() < _CIRCUIT_OPEN_UNTIL


def _trip_circuit(cooldown: float = _CIRCUIT_COOLDOWN_SECONDS) -> None:
    global _CIRCUIT_OPEN_UNTIL
    with _CIRCUIT_LOCK:
        _CIRCUIT_OPEN_UNTIL = max(_CIRCUIT_OPEN_UNTIL, time.monotonic() + cooldown)


def _reset_circuit() -> None:
    global _CIRCUIT_OPEN_UNTIL
    with _CIRCUIT_LOCK:
        _CIRCUIT_OPEN_UNTIL = 0.0


class GroqProvider:
    def __init__(self, api_key: str | None = GROQ_API_KEY, model: str = GROQ_MODEL):
        if not api_key:
            raise AIConfigurationError("GROQ_API_KEY is not configured")
        self.model = model
        self.client = Groq(api_key=api_key, max_retries=0, timeout=18.0)

    def _get_candidate_models(self) -> list[str]:
        models = [self.model, "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"]
        seen = set()
        deduped = []
        for m in models:
            if m and m not in seen:
                seen.add(m)
                deduped.append(m)
        return deduped

    def _call_with_observability(
        self,
        *,
        system_prompt: str,
        user_message: str,
        temperature: float | None = None,
        response_schema: dict[str, Any] | None = None,
        max_completion_tokens: int | None = None,
        preferred_model: str | None = None,
    ) -> ProviderResponse:
        if _is_circuit_open():
            logger.warning(
                "LLM_TELEMETRY provider=groq status=circuit_open fallback_decision=fast_fail"
            )
            raise AIProviderRateLimitError("Groq provider circuit breaker active (recent 429 quota limit).")

        candidate_models = self._get_candidate_models()
        if preferred_model:
            candidate_models = [preferred_model] + [m for m in candidate_models if m != preferred_model]

        last_status_code = None
        saw_429 = False
        last_timeout_exc: Exception | None = None
        last_error: Exception | None = None
        retry_count = 0
        start_total = time.monotonic()

        for idx, candidate in enumerate(candidate_models):
            call_start = time.monotonic()
            try:
                req_kwargs: dict[str, Any] = {
                    "model": candidate,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_message},
                    ],
                    "max_completion_tokens": max_completion_tokens or GROQ_MAX_COMPLETION_TOKENS,
                }
                if temperature is not None:
                    req_kwargs["temperature"] = temperature
                if response_schema is not None:
                    if isinstance(response_schema, dict) and "name" in response_schema and "schema" in response_schema:
                        req_kwargs["response_format"] = {
                            "type": "json_schema",
                            "json_schema": response_schema,
                        }
                    else:
                        req_kwargs["response_format"] = {"type": "json_object"}

                _throttle_request()
                completion = self.client.chat.completions.create(**req_kwargs)
                content = completion.choices[0].message.content if completion.choices else None
                latency_ms = int((time.monotonic() - call_start) * 1000)
                if content:
                    _reset_circuit()
                    logger.info(
                        "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=none fallback_decision=%s",
                        completion.model or candidate,
                        latency_ms,
                        retry_count,
                        "primary" if idx == 0 else f"model_fallback_{idx}",
                    )
                    return ProviderResponse(content=content, model=completion.model or candidate)
            except AuthenticationError as exc:
                logger.error("LLM_TELEMETRY provider=groq model=%s error_category=auth_error", candidate)
                raise AIProviderAuthenticationError("Groq authentication failed") from exc
            except APITimeoutError as exc:
                last_timeout_exc = exc
                last_error = exc
                retry_count += 1
                latency_ms = int((time.monotonic() - call_start) * 1000)
                logger.warning(
                    "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=timeout fallback_decision=next_model",
                    candidate, latency_ms, retry_count,
                )
            except APIConnectionError as exc:
                last_error = exc
                retry_count += 1
                logger.warning(
                    "LLM_TELEMETRY provider=groq model=%s retry_count=%d error_category=connection_error fallback_decision=next_model",
                    candidate, retry_count,
                )
            except APIStatusError as exc:
                last_status_code = exc.status_code
                last_error = exc
                latency_ms = int((time.monotonic() - call_start) * 1000)

                # Permanent errors (413 Payload Too Large, 400 Invalid Request, 404 Model Not Found):
                # Do NOT sleep/retry uselessly. Fail fast or move immediately to next model if model-specific.
                if exc.status_code == 413:
                    logger.warning(
                        "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=http_413_payload_too_large fallback_decision=abort_no_retry",
                        candidate, latency_ms, retry_count,
                    )
                    raise AIProviderRateLimitError("Groq payload too large (HTTP 413). Prompt requires compaction.") from exc
                if exc.status_code == 400 and "json_validate_failed" not in str(exc):
                    logger.warning(
                        "LLM_TELEMETRY provider=groq model=%s latency_ms=%d error_category=http_400_invalid_request fallback_decision=abort_no_retry",
                        candidate, latency_ms,
                    )
                    raise AIProviderError(f"Groq rejected invalid request (HTTP 400): {exc.message}") from exc

                retry_count += 1
                if exc.status_code in (429, 503):
                    if exc.status_code == 429:
                        saw_429 = True
                        retry_after = _extract_retry_after(exc)
                        msg_lower = str(exc).lower()
                        is_tpm_quota = "tokens per minute" in msg_lower or "tpm" in msg_lower or "rate_limit_exceeded" in msg_lower
                        if is_tpm_quota or retry_after is not None:
                            cooldown = retry_after or _CIRCUIT_COOLDOWN_SECONDS
                            _trip_circuit(cooldown=cooldown)
                            logger.warning(
                                "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=http_429_quota fallback_decision=trip_circuit_%.1fs_no_model_hammer",
                                candidate, latency_ms, retry_count, cooldown,
                            )
                            raise AIProviderRateLimitError(
                                f"Groq TPM/rate quota reached (HTTP 429). Retry after {int(cooldown)}s."
                            ) from exc
                    # Bounded jittered backoff (max 1.2s) before trying next model
                    jitter_sleep = min(0.4 + random.uniform(0.1, 0.6), 1.2)
                    logger.warning(
                        "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=http_%s fallback_decision=backoff_%.2fs_next_model",
                        candidate, latency_ms, retry_count, exc.status_code, jitter_sleep,
                    )
                    if idx < len(candidate_models) - 1:
                        time.sleep(jitter_sleep)
                    continue
                logger.warning(
                    "LLM_TELEMETRY provider=groq model=%s latency_ms=%d retry_count=%d error_category=http_%s fallback_decision=next_model",
                    candidate, latency_ms, retry_count, exc.status_code,
                )
            except Exception as exc:
                last_error = exc
                retry_count += 1
                logger.warning(
                    "LLM_TELEMETRY provider=groq model=%s retry_count=%d error_category=unexpected fallback_decision=next_model",
                    candidate, retry_count,
                )

        total_ms = int((time.monotonic() - start_total) * 1000)
        if saw_429 or last_status_code == 429:
            _trip_circuit()
            logger.error(
                "LLM_TELEMETRY provider=groq total_ms=%d retry_count=%d error_category=http_429_exhausted fallback_decision=circuit_tripped",
                total_ms, retry_count,
            )
            raise AIProviderRateLimitError("Groq provider rate limit reached (HTTP 429 / TPM quota).")
        if isinstance(last_error, APITimeoutError) or (last_timeout_exc is not None and last_status_code is None):
            raise AIProviderTimeoutError("Groq request timed out.") from (last_timeout_exc or last_error)
        raise AIProviderError("All Groq model candidates failed.")

    def generate(
        self,
        *,
        system_prompt: str,
        user_message: str,
        response_schema: dict[str, Any] | None = None,
        max_completion_tokens: int | None = None,
        preferred_model: str | None = None,
        **kwargs: Any,
    ) -> ProviderResponse:
        return self._call_with_observability(
            system_prompt=system_prompt,
            user_message=user_message,
            response_schema=response_schema,
            max_completion_tokens=max_completion_tokens,
            preferred_model=preferred_model,
        )

    def generate_text(
        self,
        *,
        system_prompt: str,
        user_message: str,
        temperature: float = 0.2,
        max_completion_tokens: int | None = None,
        preferred_model: str | None = None,
        **kwargs: Any,
    ) -> ProviderResponse:
        """Generates natural language response without JSON schema constraints."""
        return self._call_with_observability(
            system_prompt=system_prompt,
            user_message=user_message,
            temperature=temperature,
            max_completion_tokens=max_completion_tokens,
            preferred_model=preferred_model,
        )

    def transcribe_audio(
        self,
        *,
        audio_file_path: str,
        language: str | None = None,
        prompt: str | None = None,
    ) -> str:
        """Transcribe audio file to text using Groq Whisper."""
        try:
            with open(audio_file_path, "rb") as audio_file:
                transcript = self.client.audio.transcriptions.create(
                    file=audio_file,
                    model="whisper-large-v3-turbo",
                    language=language,
                    prompt=prompt,
                    response_format="text",
                )
            return transcript.strip()
        except Exception as exc:
            logger.error("Groq Whisper transcription failed: %s", exc)
            raise AIProviderError(f"Speech-to-text transcription failed: {exc}") from exc
