"""
Thread-safe, candidate-isolated caching layer for interview evidence,
candidate context, and session state. Eliminates redundant database,
vector store, and knowledge graph queries across interview turns.
"""
import time
from threading import Lock
from typing import Any, Dict, Optional, Tuple


class BoundedTTLCache:
    """Thread-safe bounded in-memory cache with per-item TTL expiration."""

    def __init__(self, maxsize: int = 500, default_ttl_seconds: int = 3600):
        self._cache: Dict[str, Tuple[Any, float]] = {}
        self._maxsize = maxsize
        self._default_ttl = default_ttl_seconds
        self._lock = Lock()

    def get(self, key: str) -> Optional[Any]:
        with self._lock:
            entry = self._cache.get(key)
            if not entry:
                return None
            val, expires_at = entry
            if time.time() > expires_at:
                del self._cache[key]
                return None
            return val

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None):
        with self._lock:
            if len(self._cache) >= self._maxsize:
                # Evict oldest 20% or expired entries
                now = time.time()
                expired = [k for k, (_, exp) in self._cache.items() if now > exp]
                for k in expired:
                    del self._cache[k]
                if len(self._cache) >= self._maxsize:
                    # Drop oldest entry by arbitrary pop
                    oldest_key = next(iter(self._cache))
                    del self._cache[oldest_key]

            ttl = ttl_seconds if ttl_seconds is not None else self._default_ttl
            self._cache[key] = (value, time.time() + ttl)

    def delete(self, key: str):
        with self._lock:
            self._cache.pop(key, None)

    def clear(self):
        with self._lock:
            self._cache.clear()

    def size(self) -> int:
        with self._lock:
            return len(self._cache)


# Global singletons
_CANDIDATE_CACHE = BoundedTTLCache(maxsize=1000, default_ttl_seconds=3600)  # 1 hour
_SESSION_CACHE = BoundedTTLCache(maxsize=1000, default_ttl_seconds=7200)    # 2 hours


class InterviewCacheManager:
    """
    Manages candidate evidence and session context caching with strict isolation.
    """

    @staticmethod
    def get_candidate_evidence(candidate_id: int) -> Optional[Dict[str, Any]]:
        """Retrieve cached candidate profile evidence if fresh."""
        key = f"candidate_evidence:{int(candidate_id)}"
        return _CANDIDATE_CACHE.get(key)

    @staticmethod
    def set_candidate_evidence(
        candidate_id: int,
        evidence: Dict[str, Any],
        ttl_seconds: int = 3600,
    ):
        """Store verified candidate profile evidence with candidate-specific key."""
        key = f"candidate_evidence:{int(candidate_id)}"
        _CANDIDATE_CACHE.set(key, evidence, ttl_seconds=ttl_seconds)

    @staticmethod
    def invalidate_candidate_evidence(candidate_id: int):
        """Invalidate cached evidence when candidate profile or integrations are updated."""
        key = f"candidate_evidence:{int(candidate_id)}"
        _CANDIDATE_CACHE.delete(key)

    @staticmethod
    def get_session_context(session_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve active session evidence context."""
        key = f"session_ctx:{session_id}"
        return _SESSION_CACHE.get(key)

    @staticmethod
    def set_session_context(
        session_id: str,
        context_data: Dict[str, Any],
        ttl_seconds: int = 7200,
    ):
        """Store active session evidence context."""
        key = f"session_ctx:{session_id}"
        _SESSION_CACHE.set(key, context_data, ttl_seconds=ttl_seconds)

    @staticmethod
    def delete_session_context(session_id: str):
        """Remove session context upon completion or cancellation."""
        key = f"session_ctx:{session_id}"
        _SESSION_CACHE.delete(key)

    @classmethod
    def invalidate_session_context(cls, session_id: str):
        """Alias for delete_session_context."""
        cls.delete_session_context(session_id)

    @staticmethod
    def clear_all():
        """Reset all caches for benchmarking and test teardowns."""
        _CANDIDATE_CACHE.clear()
        _SESSION_CACHE.clear()
