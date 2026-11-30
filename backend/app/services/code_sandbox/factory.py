"""
Factory and dependency injection for isolated code execution sandboxes.
Ensures zero untrusted code runs inside the FastAPI application process.

Security invariants:
  1. Default provider is 'judge0' (production mode).
  2. If Judge0 is down or unavailable, the system fails closed with
     ExecutionStatus.SERVICE_UNAVAILABLE. It NEVER silently falls back to MockSandboxClient.
  3. MockSandboxClient is ONLY used when SANDBOX_PROVIDER=mock is explicitly configured.
  4. Any implicit or legacy 'auto' mode is strictly rejected to prevent accidental silent mocks.
"""

import logging
import os
from typing import Optional
from app.services.code_sandbox.base import BaseSandboxClient
from app.services.code_sandbox.judge0_client import Judge0Client
from app.services.code_sandbox.mock_client import MockSandboxClient

logger = logging.getLogger("careerverse.sandbox.factory")

_CURRENT_SANDBOX_CLIENT: Optional[BaseSandboxClient] = None


def validate_sandbox_configuration(provider: Optional[str] = None) -> None:
    """
    Guarantees that SANDBOX_PROVIDER=mock cannot be activated in a production environment.
    Fails fast at startup or factory resolution.
    """
    env = os.getenv("ENVIRONMENT", os.getenv("APP_ENV", "development")).strip().lower()
    active_provider = (provider or os.getenv("SANDBOX_PROVIDER", "judge0")).strip().lower()
    if env in ("production", "prod") and active_provider == "mock":
        raise RuntimeError(
            "FATAL SECURITY CONFIGURATION ERROR: SANDBOX_PROVIDER=mock cannot be used in a production environment. "
            "Production must use SANDBOX_PROVIDER=judge0 and fail closed when Judge0 is unavailable."
        )


def get_sandbox_client(
    provider_name: Optional[str] = None,
    force_fresh: bool = False,
) -> BaseSandboxClient:
    """
    Returns an isolated code execution sandbox client.

    Guarantees:
      - Default is 'judge0'. Fails closed if Judge0 is unreachable.
      - 'mock' mode must be explicitly configured (e.g. SANDBOX_PROVIDER=mock).
      - Startup/resolution fails if mock mode is configured in production.
      - Never silently falls back from Judge0 to Mock in production.
      - Never runs untrusted candidate code in the FastAPI process.
    """
    global _CURRENT_SANDBOX_CLIENT
    if _CURRENT_SANDBOX_CLIENT is not None and not force_fresh:
        return _CURRENT_SANDBOX_CLIENT

    provider = (provider_name or os.getenv("SANDBOX_PROVIDER", "judge0")).lower().strip()
    validate_sandbox_configuration(provider)

    if provider == "mock":
        client = MockSandboxClient(is_healthy=True)
    elif provider == "judge0":
        client = Judge0Client()
    else:
        raise ValueError(
            f"Invalid SANDBOX_PROVIDER '{provider}'. SANDBOX_PROVIDER must be explicitly "
            f"configured as 'judge0' or 'mock'. Silent automatic fallback to mock execution "
            f"in production is strictly prohibited."
        )

    if not force_fresh:
        _CURRENT_SANDBOX_CLIENT = client
    return client


def set_sandbox_client(client: Optional[BaseSandboxClient]) -> None:
    """Explicitly inject a sandbox client (useful for unit test fixtures)."""
    global _CURRENT_SANDBOX_CLIENT
    _CURRENT_SANDBOX_CLIENT = client
