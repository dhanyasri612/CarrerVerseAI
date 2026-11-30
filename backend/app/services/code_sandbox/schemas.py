"""
Data contracts and schemas for the isolated code execution sandbox engine.
"""

from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class SandboxLanguage(str, Enum):
    PYTHON = "python"
    JAVASCRIPT = "javascript"
    TYPESCRIPT = "typescript"
    CPP = "cpp"
    JAVA = "java"


class ExecutionStatus(str, Enum):
    ACCEPTED = "Accepted"
    WRONG_ANSWER = "Wrong Answer"
    TIME_LIMIT_EXCEEDED = "Time Limit Exceeded"
    MEMORY_LIMIT_EXCEEDED = "Memory Limit Exceeded"
    COMPILATION_ERROR = "Compilation Error"
    RUNTIME_ERROR = "Runtime Error"
    OUTPUT_LIMIT_EXCEEDED = "Output Limit Exceeded"
    INTERNAL_ERROR = "Internal Error"
    SERVICE_UNAVAILABLE = "Service Unavailable"


class SandboxExecutionLimits(BaseModel):
    """
    Strict resource and security quotas enforced on all candidate executions.
    """
    cpu_time_limit_seconds: float = Field(default=2.0, ge=0.5, le=10.0)
    wall_time_limit_seconds: float = Field(default=5.0, ge=1.0, le=15.0)
    memory_limit_mb: int = Field(default=128, ge=16, le=512)
    max_output_size_bytes: int = Field(default=65536, ge=1024, le=1048576)  # 64 KB default
    max_processes: int = Field(default=30, ge=1, le=100)
    network_enabled: bool = Field(default=False)  # MUST ALWAYS BE FALSE for untrusted candidate code


class TestCasePayload(BaseModel):
    __test__ = False  # Prevent pytest from attempting to collect as a test class
    id: int = 1
    input_text: str
    expected_output: str
    is_hidden: bool = False


class TestCaseExecutionResult(BaseModel):
    __test__ = False  # Prevent pytest from attempting to collect as a test class
    case_number: int
    input_text: str
    expected_output: str
    actual_output: Optional[str] = None
    passed: bool
    status: ExecutionStatus
    runtime_ms: int = 0
    memory_kb: int = 0
    stdout: Optional[str] = None
    stderr: Optional[str] = None
    compile_output: Optional[str] = None
    error_message: Optional[str] = None
    is_hidden: bool = False


class BatchExecutionResult(BaseModel):
    overall_status: ExecutionStatus
    passed_count: int
    total_count: int
    runtime_ms: int = 0
    memory_kb: int = 0
    results: List[TestCaseExecutionResult] = Field(default_factory=list)
    compilation_error: Optional[str] = None
    execution_message: Optional[str] = None
    sandbox_provider: str = "judge0"
