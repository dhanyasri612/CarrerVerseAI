"""
Deterministic Mock Sandbox Client for offline testing and continuous integration.
CRITICAL INVARIANT: NEVER executes candidate code using in-process execution or local subprocess.
Evaluates outcomes deterministically via pattern and test-vector simulation.
"""

from typing import List, Optional
from app.services.code_sandbox.base import BaseSandboxClient
from app.services.code_sandbox.schemas import (
    BatchExecutionResult,
    ExecutionStatus,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCaseExecutionResult,
    TestCasePayload,
)


class MockSandboxClient(BaseSandboxClient):
    """
    Mock sandbox implementation providing safe, deterministic simulation for unit tests.
    Does not start any operating system processes and does not use Python exec().
    """

    def __init__(self, is_healthy: bool = True):
        self.is_healthy = is_healthy

    def check_health(self) -> bool:
        return self.is_healthy

    def execute_batch(
        self,
        *,
        language: SandboxLanguage,
        code: str,
        test_cases: List[TestCasePayload],
        limits: Optional[SandboxExecutionLimits] = None,
    ) -> BatchExecutionResult:
        limits = limits or SandboxExecutionLimits()

        if not self.is_healthy:
            return BatchExecutionResult(
                overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                passed_count=0,
                total_count=len(test_cases),
                execution_message="Mock sandbox is configured in offline/unavailable state.",
                sandbox_provider="mock",
            )

        code_trimmed = code.strip()

        # 1. Simulation: Compilation / Syntax Error
        if (
            "SIMULATE_COMPILATION_ERROR" in code_trimmed
            or "def broken(" in code_trimmed
            or "class Solution {" not in code_trimmed and language in (SandboxLanguage.JAVA, SandboxLanguage.CPP) and "int main" not in code_trimmed
        ):
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    passed=False,
                    status=ExecutionStatus.COMPILATION_ERROR,
                    compile_output="SyntaxError: invalid syntax (line 2)\n    def broken(\n              ^",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.COMPILATION_ERROR,
                passed_count=0,
                total_count=len(test_cases),
                compilation_error="SyntaxError: invalid syntax at line 2",
                results=results,
                sandbox_provider="mock",
            )

        # 2. Simulation: Time Limit Exceeded (Infinite Loop)
        if "SIMULATE_TIMEOUT" in code_trimmed or "while True:" in code_trimmed or "for (;;)" in code_trimmed:
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    passed=False,
                    status=ExecutionStatus.TIME_LIMIT_EXCEEDED,
                    runtime_ms=int(limits.cpu_time_limit_seconds * 1000) + 150,
                    error_message=f"Time Limit Exceeded: Execution terminated after {limits.cpu_time_limit_seconds}s",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.TIME_LIMIT_EXCEEDED,
                passed_count=0,
                total_count=len(test_cases),
                runtime_ms=int(limits.cpu_time_limit_seconds * 1000) + 150,
                results=results,
                sandbox_provider="mock",
            )

        # 3. Simulation: Memory Limit Exceeded
        if "SIMULATE_MEMORY_LIMIT" in code_trimmed or "[0] * 10**9" in code_trimmed:
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    passed=False,
                    status=ExecutionStatus.MEMORY_LIMIT_EXCEEDED,
                    memory_kb=limits.memory_limit_mb * 1024 + 10240,
                    error_message=f"Memory Limit Exceeded: Process exceeded {limits.memory_limit_mb}MB",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.MEMORY_LIMIT_EXCEEDED,
                passed_count=0,
                total_count=len(test_cases),
                memory_kb=limits.memory_limit_mb * 1024 + 10240,
                results=results,
                sandbox_provider="mock",
            )

        # 4. Simulation: Output Limit Exceeded
        if "SIMULATE_OVERSIZED_OUTPUT" in code_trimmed or "print('A' * 1000000)" in code_trimmed:
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    passed=False,
                    status=ExecutionStatus.OUTPUT_LIMIT_EXCEEDED,
                    error_message="Output Limit Exceeded: Generated stdout exceeded maximum limit.",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.OUTPUT_LIMIT_EXCEEDED,
                passed_count=0,
                total_count=len(test_cases),
                results=results,
                sandbox_provider="mock",
            )

        # 5. Simulation: Runtime Error (ZeroDivision, NullPointer)
        if "SIMULATE_RUNTIME_ERROR" in code_trimmed or "1 / 0" in code_trimmed or "raise Exception" in code_trimmed:
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    passed=False,
                    status=ExecutionStatus.RUNTIME_ERROR,
                    stderr="ZeroDivisionError: division by zero\n  at line 3 in solution",
                    error_message="Runtime Error: ZeroDivisionError: division by zero",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.RUNTIME_ERROR,
                passed_count=0,
                total_count=len(test_cases),
                results=results,
                sandbox_provider="mock",
            )

        # 6. Standard Evaluation:
        # If candidate code is an incorrect answer, skeleton, or returns mismatched constant
        is_wrong_answer = (
            "SIMULATE_WRONG_ANSWER" in code_trimmed
            or "return 0" in code_trimmed
            or "return None" in code_trimmed
            or "pass" in code_trimmed
            or len(code_trimmed) < 20
        )
        if is_wrong_answer:
            results = [
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    actual_output="0",
                    passed=False,
                    status=ExecutionStatus.WRONG_ANSWER,
                    error_message=f"Expected {tc.expected_output}, got 0",
                    is_hidden=tc.is_hidden,
                )
                for tc in test_cases
            ]
            return BatchExecutionResult(
                overall_status=ExecutionStatus.WRONG_ANSWER,
                passed_count=0,
                total_count=len(test_cases),
                runtime_ms=12,
                memory_kb=14200,
                results=results,
                sandbox_provider="mock",
            )

        # 7. Substantive answer:
        # Check if code fails hidden cases specifically (e.g. if code contains `# FAILS_HIDDEN`)
        fails_hidden_flag = "FAILS_HIDDEN" in code_trimmed

        results = []
        for tc in test_cases:
            if tc.is_hidden and fails_hidden_flag:
                passed = False
                actual = "None"
                status = ExecutionStatus.WRONG_ANSWER
                error_msg = f"Expected {tc.expected_output}, got None"
            else:
                passed = True
                actual = tc.expected_output
                status = ExecutionStatus.ACCEPTED
                error_msg = None

            results.append(
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    actual_output=actual,
                    passed=passed,
                    status=status,
                    runtime_ms=28,
                    memory_kb=15600,
                    stdout=actual,
                    error_message=error_msg,
                    is_hidden=tc.is_hidden,
                )
            )

        passed_count = sum(1 for r in results if r.passed)
        overall_status = ExecutionStatus.ACCEPTED if passed_count == len(results) else ExecutionStatus.WRONG_ANSWER

        return BatchExecutionResult(
            overall_status=overall_status,
            passed_count=passed_count,
            total_count=len(results),
            runtime_ms=28,
            memory_kb=15600,
            results=results,
            sandbox_provider="mock",
        )
