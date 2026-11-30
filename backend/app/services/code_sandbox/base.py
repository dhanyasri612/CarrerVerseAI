"""
Base interface and contract for isolated code execution sandboxes.
Ensures zero candidate code runs inside the FastAPI application process.
"""

from abc import ABC, abstractmethod
from typing import List, Optional
from app.services.code_sandbox.schemas import (
    BatchExecutionResult,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCasePayload,
)


class BaseSandboxClient(ABC):
    """
    Abstract interface for executing candidate code in an external, isolated sandbox.
    Any concrete implementation MUST guarantee:
      1. Zero execution inside the host web server Python process (no exec/eval/local subprocess).
      2. Strict enforcement of execution timeouts and resource caps.
      3. Disabling of network access.
      4. Safe handling of service timeouts and down-time.
    """

    @abstractmethod
    def check_health(self) -> bool:
        """Verify whether the sandbox execution service is reachable and functional."""
        pass

    @abstractmethod
    def execute_batch(
        self,
        *,
        language: SandboxLanguage,
        code: str,
        test_cases: List[TestCasePayload],
        limits: Optional[SandboxExecutionLimits] = None,
    ) -> BatchExecutionResult:
        """
        Execute candidate code against a list of test cases in the isolated sandbox.
        """
        pass
