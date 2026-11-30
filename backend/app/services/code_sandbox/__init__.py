"""
Isolated Code Execution Sandbox Service for CareerVerse.
Decouples code execution from the FastAPI application server.
"""

from app.services.code_sandbox.base import BaseSandboxClient
from app.services.code_sandbox.factory import get_sandbox_client, set_sandbox_client
from app.services.code_sandbox.judge0_client import Judge0Client
from app.services.code_sandbox.mock_client import MockSandboxClient
from app.services.code_sandbox.schemas import (
    BatchExecutionResult,
    ExecutionStatus,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCaseExecutionResult,
    TestCasePayload,
)

__all__ = [
    "BaseSandboxClient",
    "Judge0Client",
    "MockSandboxClient",
    "get_sandbox_client",
    "set_sandbox_client",
    "BatchExecutionResult",
    "ExecutionStatus",
    "SandboxExecutionLimits",
    "SandboxLanguage",
    "TestCaseExecutionResult",
    "TestCasePayload",
]
