"""
Judge0 CE API Client for isolated code execution.
Guarantees candidate code is executed in an isolated Judge0 worker sandbox,
completely decoupled from the FastAPI backend process.
"""

import logging
import os
import time
from typing import Any, Dict, List, Optional
import httpx

from app.services.code_sandbox.base import BaseSandboxClient
from app.services.code_sandbox.schemas import (
    BatchExecutionResult,
    ExecutionStatus,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCaseExecutionResult,
    TestCasePayload,
)

logger = logging.getLogger("careerverse.sandbox.judge0")

# Standard Judge0 Language IDs
# 71: Python (3.8.1) / 92: Python (3.11.2)
# 63: JavaScript (Node.js 12.14.0) / 93: JavaScript (Node.js 18.15.0)
# 74: TypeScript (3.7.4) / 94: TypeScript (5.0.3)
# 54: C++ (GCC 9.2.0) / 76: C++ (Clang 7.0.1)
# 62: Java (OpenJDK 13.0.1) / 91: Java (OpenJDK 17.0.6)
JUDGE0_LANGUAGE_MAP: Dict[SandboxLanguage, int] = {
    SandboxLanguage.PYTHON: int(os.getenv("JUDGE0_PYTHON_LANG_ID", "71")),
    SandboxLanguage.JAVASCRIPT: int(os.getenv("JUDGE0_JS_LANG_ID", "63")),
    SandboxLanguage.TYPESCRIPT: int(os.getenv("JUDGE0_TS_LANG_ID", "74")),
    SandboxLanguage.CPP: int(os.getenv("JUDGE0_CPP_LANG_ID", "54")),
    SandboxLanguage.JAVA: int(os.getenv("JUDGE0_JAVA_LANG_ID", "62")),
}

# Status ID mapping from Judge0 documentation
JUDGE0_STATUS_MAP: Dict[int, ExecutionStatus] = {
    1: ExecutionStatus.INTERNAL_ERROR,  # In Queue
    2: ExecutionStatus.INTERNAL_ERROR,  # Processing
    3: ExecutionStatus.ACCEPTED,
    4: ExecutionStatus.WRONG_ANSWER,
    5: ExecutionStatus.TIME_LIMIT_EXCEEDED,
    6: ExecutionStatus.COMPILATION_ERROR,
    7: ExecutionStatus.RUNTIME_ERROR,   # SIGSEGV
    8: ExecutionStatus.OUTPUT_LIMIT_EXCEEDED,  # SIGXFSZ
    9: ExecutionStatus.RUNTIME_ERROR,   # SIGFPE
    10: ExecutionStatus.RUNTIME_ERROR,  # SIGABRT
    11: ExecutionStatus.RUNTIME_ERROR,  # NZEC
    12: ExecutionStatus.RUNTIME_ERROR,  # Other
    13: ExecutionStatus.INTERNAL_ERROR,
    14: ExecutionStatus.INTERNAL_ERROR,
}


def _decode_judge0_text(raw: Optional[str]) -> str:
    """Returns plain-text Judge0 fields; requests explicitly disable base64 encoding."""
    return str(raw) if raw else ""


def _truncate_output(text: Optional[str], max_len: int = 16384) -> Optional[str]:
    """Truncates oversized output strings to prevent buffer bloat."""
    if not text:
        return text
    if len(text) > max_len:
        return text[:max_len] + f"\n... [Truncated: exceeded {max_len} bytes]"
    return text


class Judge0Client(BaseSandboxClient):
    """
    Client for Judge0 CE / remote sandbox instances.
    Enforces strict CPU, memory, process and network isolation parameters.
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout_seconds: float = 12.0,
    ):
        self.base_url = (base_url or os.getenv("JUDGE0_URL", "http://localhost:2358")).rstrip("/")
        self.api_key = api_key or os.getenv("JUDGE0_API_KEY")
        self.timeout_seconds = timeout_seconds

    def _get_headers(self) -> Dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if self.api_key:
            headers["X-Auth-Token"] = self.api_key
            headers["X-RapidAPI-Key"] = self.api_key
        return headers

    def check_health(self) -> bool:
        """Checks that Judge0 responds and exposes every configured runtime."""
        try:
            with httpx.Client(timeout=3.0) as client:
                response = client.get(f"{self.base_url}/languages", headers=self._get_headers())
                if response.status_code != 200:
                    return False
                language_rows = response.json()
                available_ids = {
                    int(row["id"])
                    for row in language_rows
                    if isinstance(row, dict) and row.get("id") is not None
                }
                required_ids = set(JUDGE0_LANGUAGE_MAP.values())
                missing_ids = required_ids - available_ids
                if missing_ids:
                    logger.warning("Judge0 is missing configured language IDs: %s", sorted(missing_ids))
                    return False
                return True
        except Exception as e:
            logger.debug("Judge0 health check failed: %s", e)
            return False

    def execute_batch(
        self,
        *,
        language: SandboxLanguage,
        code: str,
        test_cases: List[TestCasePayload],
        limits: Optional[SandboxExecutionLimits] = None,
    ) -> BatchExecutionResult:
        limits = limits or SandboxExecutionLimits()
        lang_id = JUDGE0_LANGUAGE_MAP.get(language)
        if not lang_id:
            return BatchExecutionResult(
                overall_status=ExecutionStatus.INTERNAL_ERROR,
                passed_count=0,
                total_count=len(test_cases),
                execution_message=f"Unsupported language for Judge0: '{language}'",
                sandbox_provider="judge0",
            )

        if not test_cases:
            return BatchExecutionResult(
                overall_status=ExecutionStatus.ACCEPTED,
                passed_count=0,
                total_count=0,
                sandbox_provider="judge0",
            )

        # Build batch submissions payload
        # Explicitly enforce no network, strict memory and cpu caps per test case
        submissions = []
        for tc in test_cases:
            sub = {
                "source_code": code,
                "language_id": lang_id,
                "stdin": tc.input_text,
                "expected_output": tc.expected_output,
                "cpu_time_limit": limits.cpu_time_limit_seconds,
                "wall_time_limit": limits.wall_time_limit_seconds,
                "memory_limit": limits.memory_limit_mb * 1024,  # KB
                "max_file_size": limits.max_output_size_bytes // 1024,  # KB
                "max_processes_and_or_threads": limits.max_processes,
                "enable_network": False,  # CRITICAL SECURITY PARAMETER: Disable socket creation
            }
            submissions.append(sub)

        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                # 1. Post batch submission with wait=true (synchronous execution)
                post_url = f"{self.base_url}/submissions/batch?base64_encoded=false&wait=true"
                response = client.post(
                    post_url,
                    json={"submissions": submissions},
                    headers=self._get_headers(),
                )

                if response.status_code in (401, 403):
                    return BatchExecutionResult(
                        overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                        passed_count=0,
                        total_count=len(test_cases),
                        execution_message="Judge0 authentication error: Invalid or missing API key.",
                        sandbox_provider="judge0",
                    )

                if response.status_code in (429, 502, 503, 504):
                    return BatchExecutionResult(
                        overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                        passed_count=0,
                        total_count=len(test_cases),
                        execution_message=f"Judge0 execution cluster unavailable (HTTP {response.status_code}).",
                        sandbox_provider="judge0",
                    )

                if response.status_code not in (200, 201):
                    return BatchExecutionResult(
                        overall_status=ExecutionStatus.INTERNAL_ERROR,
                        passed_count=0,
                        total_count=len(test_cases),
                        execution_message=f"Judge0 unexpected response (HTTP {response.status_code}): {response.text[:200]}",
                        sandbox_provider="judge0",
                    )

                raw_results = response.json()
                pending_results = []
                if isinstance(raw_results, dict):
                    pending_results = raw_results.get("submissions", [])
                    if not pending_results:
                        return BatchExecutionResult(
                            overall_status=ExecutionStatus.INTERNAL_ERROR,
                            passed_count=0,
                            total_count=len(test_cases),
                            execution_message="Judge0 did not return execution results.",
                            sandbox_provider="judge0",
                        )
                elif isinstance(raw_results, list):
                    pending_results = raw_results
                else:
                    return BatchExecutionResult(
                        overall_status=ExecutionStatus.INTERNAL_ERROR,
                        passed_count=0,
                        total_count=len(test_cases),
                        execution_message="Judge0 returned an unsupported execution response.",
                        sandbox_provider="judge0",
                    )

                tokens = [
                    item.get("token")
                    for item in pending_results
                    if isinstance(item, dict)
                    and item.get("token")
                ]
                has_pending_results = any(
                    isinstance(item, dict) and item.get("status", {}).get("id") in (1, 2)
                    for item in pending_results
                )
                if has_pending_results and tokens:
                    raw_results = self._poll_tokens(client, tokens)
                else:
                    raw_results = pending_results

                if not raw_results or (
                    has_pending_results
                    and any(item.get("status", {}).get("id") in (1, 2) for item in raw_results if isinstance(item, dict))
                ):
                    return BatchExecutionResult(
                        overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                        passed_count=0,
                        total_count=len(test_cases),
                        execution_message="Judge0 did not finish the submitted jobs before the gateway timeout. Please retry.",
                        sandbox_provider="judge0",
                    )

        except httpx.ConnectError:
            logger.warning("Could not connect to Judge0 at %s. Service is down or unconfigured.", self.base_url)
            return BatchExecutionResult(
                overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                passed_count=0,
                total_count=len(test_cases),
                execution_message="Judge0 execution service is unreachable from the backend. Verify JUDGE0_URL and ensure the runner is started.",
                sandbox_provider="judge0",
            )
        except httpx.TimeoutException:
            logger.warning("Judge0 HTTP request timed out after %s seconds.", self.timeout_seconds)
            return BatchExecutionResult(
                overall_status=ExecutionStatus.TIME_LIMIT_EXCEEDED,
                passed_count=0,
                total_count=len(test_cases),
                execution_message="Sandbox execution gateway timed out.",
                sandbox_provider="judge0",
            )
        except httpx.RequestError as exc:
            logger.warning("Judge0 request failed: %s", exc)
            return BatchExecutionResult(
                overall_status=ExecutionStatus.SERVICE_UNAVAILABLE,
                passed_count=0,
                total_count=len(test_cases),
                execution_message="Judge0 could not be reached from the backend. Verify JUDGE0_URL and ensure the runner is started.",
                sandbox_provider="judge0",
            )
        except Exception as exc:
            logger.error("Unexpected error in Judge0 client: %s", exc)
            return BatchExecutionResult(
                overall_status=ExecutionStatus.INTERNAL_ERROR,
                passed_count=0,
                total_count=len(test_cases),
                execution_message=f"Sandbox client error: {str(exc)}",
                sandbox_provider="judge0",
            )

        # Parse test results
        parsed_results: List[TestCaseExecutionResult] = []
        max_time_ms = 0
        max_memory_kb = 0
        overall_status = ExecutionStatus.ACCEPTED
        compilation_error = None

        for idx, tc in enumerate(test_cases):
            res_item = raw_results[idx] if idx < len(raw_results) else {}
            status_obj = res_item.get("status", {})
            status_id = status_obj.get("id", 13)
            case_status = JUDGE0_STATUS_MAP.get(status_id, ExecutionStatus.INTERNAL_ERROR)

            stdout = _truncate_output(_decode_judge0_text(res_item.get("stdout")))
            stderr = _truncate_output(_decode_judge0_text(res_item.get("stderr")))
            compile_output = _truncate_output(_decode_judge0_text(res_item.get("compile_output")))

            time_val = res_item.get("time")
            try:
                time_ms = int(float(time_val) * 1000) if time_val is not None else 0
            except (ValueError, TypeError):
                time_ms = 0

            mem_val = res_item.get("memory")
            try:
                mem_kb = int(mem_val) if mem_val is not None else 0
            except (ValueError, TypeError):
                mem_kb = 0

            max_time_ms = max(max_time_ms, time_ms)
            max_memory_kb = max(max_memory_kb, mem_kb)

            passed = (case_status == ExecutionStatus.ACCEPTED)
            # Backend Independent Output Validation:
            # Guarantees that any disparity between actual stdout and expected_output
            # is strictly marked as WRONG_ANSWER, independent of sandbox exit-code reporting.
            if tc.expected_output is not None and stdout is not None:
                if stdout.strip() != tc.expected_output.strip():
                    passed = False
                    if case_status == ExecutionStatus.ACCEPTED:
                        case_status = ExecutionStatus.WRONG_ANSWER

            if not passed and overall_status == ExecutionStatus.ACCEPTED:
                overall_status = case_status

            if case_status == ExecutionStatus.COMPILATION_ERROR and not compilation_error:
                compilation_error = compile_output or stderr or "Compilation failed."

            error_msg = None
            if case_status != ExecutionStatus.ACCEPTED:
                error_msg = status_obj.get("description") or case_status.value

            parsed_results.append(
                TestCaseExecutionResult(
                    case_number=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                    actual_output=(stdout or "").strip(),
                    passed=passed,
                    status=case_status,
                    runtime_ms=time_ms,
                    memory_kb=mem_kb,
                    stdout=stdout,
                    stderr=stderr,
                    compile_output=compile_output,
                    error_message=error_msg,
                    is_hidden=tc.is_hidden,
                )
            )

        passed_count = sum(1 for r in parsed_results if r.passed)
        if passed_count == len(parsed_results) and len(parsed_results) > 0:
            overall_status = ExecutionStatus.ACCEPTED

        return BatchExecutionResult(
            overall_status=overall_status,
            passed_count=passed_count,
            total_count=len(parsed_results),
            runtime_ms=max_time_ms,
            memory_kb=max_memory_kb,
            results=parsed_results,
            compilation_error=compilation_error,
            sandbox_provider="judge0",
        )

    def _poll_tokens(self, client: httpx.Client, tokens: List[str]) -> List[Dict[str, Any]]:
        """Polls Judge0 for asynchronous batch completions."""
        tokens_param = ",".join(tokens)
        poll_url = f"{self.base_url}/submissions/batch?tokens={tokens_param}&base64_encoded=false"
        start_time = time.time()
        while time.time() - start_time < self.timeout_seconds:
            res = client.get(poll_url, headers=self._get_headers())
            if res.status_code == 200:
                data = res.json()
                subs = data if isinstance(data, list) else data.get("submissions", [])
                if subs and all(s.get("status", {}).get("id") not in (1, 2) for s in subs):
                    return subs
            time.sleep(0.5)
        return []
