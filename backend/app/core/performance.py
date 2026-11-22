"""
Performance tracking and structured instrumentation for interview operations.
Records execution metrics, LLM calls, cache utilization, and durations with zero PII leakage.
"""
import time
import json
import logging
from collections import deque
from datetime import datetime, timezone
from threading import Lock
from typing import Any, Dict, List, Optional

logger = logging.getLogger("careerverse.performance")

_MAX_PERFORMANCE_RECORDS = 1000
_METRICS_LOCK = Lock()
_PERFORMANCE_RECORDS: deque = deque(maxlen=_MAX_PERFORMANCE_RECORDS)


class InterviewPerformanceTracker:
    """
    Context manager for timing and logging structured metrics for interview operations.
    Thread-safe and multi-worker compatible.
    """

    def __init__(
        self,
        operation_name: str,
        session_id: Optional[str] = None,
        candidate_id: Optional[int] = None,
        track: Optional[str] = None,
        cached: bool = False,
    ):
        self.operation_name = operation_name
        self.session_id = session_id or "unknown"
        self.candidate_id = candidate_id
        self.track = track
        self.cached = cached
        self.start_time: float = 0.0
        self.end_time: float = 0.0
        self.duration_ms: float = 0.0
        self.llm_provider: Optional[str] = None
        self.llm_model: Optional[str] = None
        self.llm_calls_count: int = 0
        self.retry_count: int = 0
        self.status: str = "success"
        self.error_message: Optional[str] = None
        self.metadata: Dict[str, Any] = {}

    def __enter__(self):
        self.start_time = time.perf_counter()
        return self

    def set_llm_info(
        self,
        provider: str,
        model: Optional[str] = None,
        calls_count: int = 1,
        retry_count: int = 0,
    ):
        self.llm_provider = provider
        self.llm_model = model
        self.llm_calls_count = calls_count
        self.retry_count = retry_count

    def set_cached(self, cached: bool = True):
        self.cached = cached

    def add_metadata(self, key: str, value: Any):
        self.metadata[key] = value

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.end_time = time.perf_counter()
        self.duration_ms = round((self.end_time - self.start_time) * 1000, 2)

        if exc_type is not None:
            self.status = "failed"
            self.error_message = str(exc_val)
        else:
            self.status = "success"

        record = {
            "session_id": self.session_id,
            "candidate_id": self.candidate_id,
            "operation": self.operation_name,
            "track": self.track,
            "duration_ms": self.duration_ms,
            "cached": self.cached,
            "llm_provider": self.llm_provider,
            "llm_model": self.llm_model,
            "llm_calls": self.llm_calls_count,
            "retry_count": self.retry_count,
            "status": self.status,
            "error": self.error_message,
            "metadata": self.metadata,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        with _METRICS_LOCK:
            _PERFORMANCE_RECORDS.append(record)

        # Structured log (safe - zero PII or credentials)
        logger.info(
            "INTERVIEW_PERF session=%s op=%s dur=%.2fms cached=%s llm=%s model=%s status=%s",
            self.session_id,
            self.operation_name,
            self.duration_ms,
            self.cached,
            self.llm_provider or "none",
            self.llm_model or "none",
            self.status,
        )

        return False  # Do not suppress exceptions


def get_recent_performance_metrics(
    session_id: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    """Retrieve recent structured performance records for auditing and telemetry."""
    with _METRICS_LOCK:
        records = list(_PERFORMANCE_RECORDS)

    if session_id:
        records = [r for r in records if r.get("session_id") == session_id]

    return records[-limit:]


def clear_performance_metrics():
    """Clear metric buffer (used in benchmarks and test resets)."""
    with _METRICS_LOCK:
        _PERFORMANCE_RECORDS.clear()
