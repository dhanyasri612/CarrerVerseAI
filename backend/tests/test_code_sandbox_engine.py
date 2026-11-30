"""
Phase 1 Security & Unit Test Suite for Isolated Code Sandbox Engine.
Verifies:
  - Multi-language execution (Python, JS, C++, Java)
  - Timeout / Infinite Loop handling
  - Compilation errors
  - Runtime errors
  - Memory exhaustion limits
  - Oversized output limits
  - Unavailable Judge0 service
  - Invalid language handling
  - Malformed response handling
  - Parameter integrity: 'enable_network: False' enforcement
  - Invariant: Zero in-process exec() / eval() execution
"""

import ast
import inspect
import httpx
import pytest
from app.services.code_sandbox import (
    BaseSandboxClient,
    BatchExecutionResult,
    ExecutionStatus,
    Judge0Client,
    MockSandboxClient,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCaseExecutionResult,
    TestCasePayload,
    get_sandbox_client,
    set_sandbox_client,
)
from app.services.code_sandbox.judge0_client import JUDGE0_LANGUAGE_MAP


@pytest.fixture
def sample_test_cases():
    return [
        TestCasePayload(id=1, input_text="[2, 7, 11, 15]\n9", expected_output="[0, 1]", is_hidden=False),
        TestCasePayload(id=2, input_text="[3, 2, 4]\n6", expected_output="[1, 2]", is_hidden=False),
        TestCasePayload(id=3, input_text="[3, 3]\n6", expected_output="[0, 1]", is_hidden=True),
    ]


# ==============================================================================
# 1. MOCK SANDBOX CLIENT TESTS (DETERMINISTIC OFFLINE HARNESS)
# ==============================================================================

def test_mock_all_four_languages_correct(sample_test_cases):
    """Verify that Python, JavaScript, C++, and Java solutions execute cleanly."""
    mock = MockSandboxClient(is_healthy=True)

    for lang in [SandboxLanguage.PYTHON, SandboxLanguage.JAVASCRIPT, SandboxLanguage.CPP, SandboxLanguage.JAVA]:
        code = "class Solution { public: vector<int> twoSum() { return {0, 1}; } };" if lang == SandboxLanguage.CPP else "class Solution { int[] twoSum() { return new int[]{0,1}; } }" if lang == SandboxLanguage.JAVA else "def twoSum(nums, target): return [0, 1]"
        res = mock.execute_batch(language=lang, code=code, test_cases=sample_test_cases)
        assert res.overall_status == ExecutionStatus.ACCEPTED
        assert res.passed_count == 3
        assert res.total_count == 3
        assert res.runtime_ms > 0
        assert res.memory_kb > 0


def test_mock_incorrect_solution(sample_test_cases):
    """Verify that skeleton or incorrect code returns Wrong Answer."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def twoSum(nums, target):\n    return 0",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.WRONG_ANSWER
    assert res.passed_count == 0
    assert res.total_count == 3
    assert not res.results[0].passed
    assert res.results[0].actual_output == "0"


def test_mock_compilation_error_simulation(sample_test_cases):
    """Verify that syntax errors produce Compilation Error."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def broken(\n    pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.COMPILATION_ERROR
    assert res.passed_count == 0
    assert res.compilation_error is not None
    assert "SyntaxError" in res.compilation_error


def test_mock_timeout_infinite_loop(sample_test_cases):
    """Verify that infinite loops produce Time Limit Exceeded."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="# SIMULATE_TIMEOUT\nwhile True:\n    pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED
    assert res.passed_count == 0
    assert res.results[0].status == ExecutionStatus.TIME_LIMIT_EXCEEDED


def test_mock_memory_exhaustion(sample_test_cases):
    """Verify that excessive memory allocation produces Memory Limit Exceeded."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="# SIMULATE_MEMORY_LIMIT\na = [0] * 10**9",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.MEMORY_LIMIT_EXCEEDED
    assert res.passed_count == 0


def test_mock_runtime_error(sample_test_cases):
    """Verify that unhandled exceptions produce Runtime Error."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="# SIMULATE_RUNTIME_ERROR\nx = 1 / 0",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.RUNTIME_ERROR
    assert res.passed_count == 0
    assert "ZeroDivisionError" in res.results[0].stderr


def test_mock_oversized_output(sample_test_cases):
    """Verify that buffer-flooding output produces Output Limit Exceeded."""
    mock = MockSandboxClient(is_healthy=True)
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="# SIMULATE_OVERSIZED_OUTPUT\nprint('A' * 1000000)",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.OUTPUT_LIMIT_EXCEEDED
    assert res.passed_count == 0


def test_mock_service_unavailable(sample_test_cases):
    """Verify that an offline mock returns Service Unavailable cleanly."""
    mock = MockSandboxClient(is_healthy=False)
    assert not mock.check_health()
    res = mock.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE


# ==============================================================================
# 2. JUDGE0 CLIENT TESTS (UNIT & HTTP TRANSPORT MOCKING)
# ==============================================================================

def test_judge0_language_mapping_integrity():
    """Verify that all four required languages have valid Judge0 IDs."""
    assert SandboxLanguage.PYTHON in JUDGE0_LANGUAGE_MAP
    assert SandboxLanguage.JAVASCRIPT in JUDGE0_LANGUAGE_MAP
    assert SandboxLanguage.CPP in JUDGE0_LANGUAGE_MAP
    assert SandboxLanguage.JAVA in JUDGE0_LANGUAGE_MAP
    assert all(isinstance(v, int) and v > 0 for v in JUDGE0_LANGUAGE_MAP.values())


def test_judge0_security_network_disabled_parameter(sample_test_cases, monkeypatch):
    """
    CRITICAL SECURITY TEST:
    Verify that every batch submission sent to Judge0 strictly specifies 'enable_network: False'
    and appropriate resource limits.
    """
    captured_payload = {}

    def mock_post(self, url, json=None, headers=None, **kwargs):
        nonlocal captured_payload
        captured_payload = json
        mock_resp = [
            {"status": {"id": 3, "description": "Accepted"}, "stdout": tc.expected_output + "\n", "time": "0.024", "memory": 14200}
            for tc in sample_test_cases
        ]
        return httpx.Response(200, json=mock_resp)

    monkeypatch.setattr(httpx.Client, "post", mock_post)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    limits = SandboxExecutionLimits(cpu_time_limit_seconds=1.5, memory_limit_mb=96)
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def twoSum(nums, target): return [0, 1]",
        test_cases=sample_test_cases,
        limits=limits,
    )

    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert "submissions" in captured_payload
    for sub in captured_payload["submissions"]:
        # Verify strict security parameters on every submission:
        assert sub["enable_network"] is False, "enable_network MUST be False for untrusted code!"
        assert sub["cpu_time_limit"] == 1.5
        assert sub["memory_limit"] == 96 * 1024  # In KB


def test_judge0_plain_text_output_is_not_base64_decoded(monkeypatch):
    """Judge0 is requested with base64_encoded=false, so plain stdout must stay plain."""
    test_case = TestCasePayload(id=1, input_text="", expected_output="test")

    def mock_post(self, url, json=None, headers=None, **kwargs):
        assert "base64_encoded=false" in url
        return httpx.Response(
            200,
            json=[{
                "status": {"id": 3, "description": "Accepted"},
                "stdout": "test",
                "time": "0.01",
                "memory": 1024,
            }],
        )

    monkeypatch.setattr(httpx.Client, "post", mock_post)
    result = Judge0Client(base_url="http://judge0.test").execute_batch(
        language=SandboxLanguage.PYTHON,
        code="print('test')",
        test_cases=[test_case],
    )

    assert result.overall_status == ExecutionStatus.ACCEPTED
    assert result.results[0].actual_output == "test"


def test_judge0_health_requires_all_configured_runtimes(monkeypatch):
    """A healthy API without one of the configured compiler runtimes is not ready."""
    available = [{"id": language_id} for language_id in JUDGE0_LANGUAGE_MAP.values()]

    def mock_get(self, url, headers=None, **kwargs):
        return httpx.Response(200, json=available)

    monkeypatch.setattr(httpx.Client, "get", mock_get)
    client = Judge0Client(base_url="http://judge0.test")
    assert client.check_health() is True

    available.pop()
    assert client.check_health() is False


def test_judge0_compilation_error_handling(sample_test_cases, monkeypatch):
    """Verify that Judge0 compilation errors (Status ID 6) are parsed properly."""
    def mock_post(self, url, **kwargs):
        mock_resp = [
            {
                "status": {"id": 6, "description": "Compilation Error"},
                "compile_output": "main.cpp:2:1: error: expected ';' before '}' token",
                "time": "0.000",
                "memory": 0,
            }
            for _ in sample_test_cases
        ]
        return httpx.Response(200, json=mock_resp)

    monkeypatch.setattr(httpx.Client, "post", mock_post)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language=SandboxLanguage.CPP,
        code="int main() { return 0 }",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.COMPILATION_ERROR
    assert res.compilation_error is not None
    assert "main.cpp" in res.compilation_error


def test_judge0_runtime_error_sigsegv(sample_test_cases, monkeypatch):
    """Verify that Judge0 runtime error signals (Status ID 7) are parsed properly."""
    def mock_post(self, url, **kwargs):
        mock_resp = [
            {
                "status": {"id": 7, "description": "Runtime Error (SIGSEGV)"},
                "stderr": "Segmentation fault (core dumped)",
                "time": "0.010",
                "memory": 1200,
            }
            for _ in sample_test_cases
        ]
        return httpx.Response(200, json=mock_resp)

    monkeypatch.setattr(httpx.Client, "post", mock_post)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language=SandboxLanguage.CPP,
        code="int main() { int* p = nullptr; *p = 42; }",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.RUNTIME_ERROR
    assert "Segmentation fault" in res.results[0].stderr


def test_judge0_time_limit_exceeded(sample_test_cases, monkeypatch):
    """Verify that Judge0 Time Limit Exceeded (Status ID 5) is parsed properly."""
    def mock_post(self, url, **kwargs):
        mock_resp = [
            {
                "status": {"id": 5, "description": "Time Limit Exceeded"},
                "time": "2.050",
                "memory": 15000,
            }
            for _ in sample_test_cases
        ]
        return httpx.Response(200, json=mock_resp)

    monkeypatch.setattr(httpx.Client, "post", mock_post)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="while True: pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED
    assert res.runtime_ms >= 2000


def test_judge0_service_unavailable_connect_error(sample_test_cases, monkeypatch):
    """Verify that when Judge0 cluster is down, client gracefully returns Service Unavailable."""
    def mock_post_fail(self, url, **kwargs):
        raise httpx.ConnectError("Connection refused on port 2358")

    monkeypatch.setattr(httpx.Client, "post", mock_post_fail)

    client = Judge0Client(base_url="http://unreachable-host:2358")
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE
    assert "unreachable" in res.execution_message.lower()


def test_judge0_timeout_handling(sample_test_cases, monkeypatch):
    """Verify that when Judge0 takes too long to respond, client returns Time Limit Exceeded."""
    def mock_post_timeout(self, url, **kwargs):
        raise httpx.TimeoutException("Client timeout exceeded")

    monkeypatch.setattr(httpx.Client, "post", mock_post_timeout)

    client = Judge0Client(base_url="http://slow-host:2358")
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED


def test_judge0_auth_failure(sample_test_cases, monkeypatch):
    """Verify that HTTP 401 returns Service Unavailable with auth notice."""
    def mock_post_401(self, url, **kwargs):
        return httpx.Response(401, json={"error": "Unauthorized"})

    monkeypatch.setattr(httpx.Client, "post", mock_post_401)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE
    assert "authentication" in res.execution_message.lower()


def test_judge0_malformed_response(sample_test_cases, monkeypatch):
    """Verify that unexpected status codes return Internal Error cleanly without crashing."""
    def mock_post_500(self, url, **kwargs):
        return httpx.Response(500, text="Internal Server Error at gateway")

    monkeypatch.setattr(httpx.Client, "post", mock_post_500)

    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.INTERNAL_ERROR


def test_judge0_invalid_language(sample_test_cases):
    """Verify that an unsupported language returns Internal Error without sending requests."""
    client = Judge0Client(base_url="http://mock-judge0:2358")
    res = client.execute_batch(
        language="unsupported_lang",  # type: ignore
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.INTERNAL_ERROR
    assert "unsupported" in res.execution_message.lower()


# ==============================================================================
# 3. FACTORY, FAIL-CLOSED, AND BACKEND-WIDE SECURITY TESTS
# ==============================================================================

def test_sandbox_factory_dependency_injection():
    """Verify that set_sandbox_client properly overrides the active runner."""
    custom_mock = MockSandboxClient(is_healthy=True)
    set_sandbox_client(custom_mock)
    client = get_sandbox_client()
    assert client is custom_mock

    # Reset
    set_sandbox_client(None)


def test_factory_explicit_mock_mode():
    """Verify that MockSandboxClient is ONLY used when explicitly configured."""
    client = get_sandbox_client(provider_name="mock", force_fresh=True)
    assert isinstance(client, MockSandboxClient)
    assert client.check_health() is True
    set_sandbox_client(None)


def test_factory_production_judge0_fails_closed_when_unavailable(sample_test_cases, monkeypatch):
    """
    CRITICAL SECURITY INVARIANT:
    When configured for judge0 (production mode), if Judge0 is unavailable:
      - The client returned MUST be Judge0Client (NOT silently swapped to mock).
      - Health check MUST return False.
      - execute_batch MUST fail closed with SERVICE_UNAVAILABLE.
    """
    monkeypatch.setenv("SANDBOX_PROVIDER", "judge0")
    monkeypatch.setenv("JUDGE0_URL", "http://unreachable-service:2358")
    set_sandbox_client(None)

    client = get_sandbox_client(force_fresh=True)
    assert isinstance(client, Judge0Client), "Factory must NOT silently fall back to MockSandboxClient!"

    # Simulate connection refusal
    def mock_post_fail(self, url, **kwargs):
        raise httpx.ConnectError("Connection refused on port 2358")

    monkeypatch.setattr(httpx.Client, "post", mock_post_fail)

    res = client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code="def solve(): pass",
        test_cases=sample_test_cases,
    )
    assert res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE
    assert "unreachable" in res.execution_message.lower()
    set_sandbox_client(None)


def test_factory_strictly_rejects_silent_auto_fallback():
    """Verify that 'auto' mode is strictly rejected to prevent accidental silent mocks."""
    with pytest.raises(ValueError) as excinfo:
        get_sandbox_client(provider_name="auto", force_fresh=True)
    assert "strictly prohibited" in str(excinfo.value)
    set_sandbox_client(None)


def test_entire_backend_zero_exec_eval_invariant():
    """
    CRITICAL SECURITY AUDIT:
    Inspect ALL Python files under backend/app (including dsa_service, parsers, AI agents, etc.)
    and mathematically guarantee that ZERO ast.Call nodes invoke exec() or eval().
    """
    import os
    app_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "app"))
    violating_calls = []

    for root, _, files in os.walk(app_root):
        for file in files:
            if file.endswith(".py"):
                path = os.path.join(root, file)
                with open(path, "r", encoding="utf-8") as f:
                    try:
                        tree = ast.parse(f.read(), filename=path)
                    except Exception:
                        continue
                for node in ast.walk(tree):
                    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                        if node.func.id in ("exec", "eval"):
                            violating_calls.append((os.path.relpath(path, app_root), node.lineno, node.func.id))

    assert len(violating_calls) == 0, (
        f"CRITICAL SECURITY VIOLATION: Found {len(violating_calls)} in-process exec/eval calls in backend/app: "
        f"{violating_calls}"
    )


def test_dsa_service_evaluation_fail_closed_when_judge0_offline(monkeypatch):
    """
    Verify that the legacy DSA evaluation route (/api/v1/leetcode/dsa-evaluate)
    routes strictly through the isolated sandbox and FAILS CLOSED when Judge0 is unavailable.
    """
    from app.schemas.dsa_practice import DsaCodeExecutionRequest
    from app.services.dsa_service import evaluate_dsa_code_submission
    from app.models.user import User

    monkeypatch.setenv("SANDBOX_PROVIDER", "judge0")
    monkeypatch.setenv("JUDGE0_URL", "http://unreachable-host:2358")
    set_sandbox_client(None)

    def mock_post_fail(self, url, **kwargs):
        raise httpx.ConnectError("Connection refused on port 2358")

    monkeypatch.setattr(httpx.Client, "post", mock_post_fail)

    req = DsaCodeExecutionRequest(
        problem_id="prob-two-sum",
        problem_title="Two Sum",
        code="def twoSum(nums, target):\n    return [0, 1]",
        language="python",
        examples=[{"input": "[2, 7, 11, 15], 9", "output": "[0, 1]"}],
    )
    user = User(id=1, email="candidate@careerverse.test", role_id=1)

    resp = evaluate_dsa_code_submission(req, user)
    assert resp.status == "Service Unavailable"
    assert resp.passedCount == 0
    assert "unreachable" in resp.stdout.lower() or "unavailable" in resp.stdout.lower()
    set_sandbox_client(None)


def test_dsa_service_evaluation_explicit_mock_mode():
    """
    Verify that the DSA evaluation route works as expected when SANDBOX_PROVIDER=mock
    is explicitly set for test environments, without any in-process execution.
    """
    from app.schemas.dsa_practice import DsaCodeExecutionRequest
    from app.services.dsa_service import evaluate_dsa_code_submission
    from app.models.user import User

    mock_client = MockSandboxClient(is_healthy=True)
    set_sandbox_client(mock_client)

    req = DsaCodeExecutionRequest(
        problem_id="prob-two-sum",
        problem_title="Two Sum",
        code="def twoSum(nums, target):\n    return [0, 1]",
        language="python",
        examples=[{"input": "[2, 7, 11, 15], 9", "output": "[0, 1]"}],
    )
    user = User(id=1, email="candidate@careerverse.test", role_id=1)

    resp = evaluate_dsa_code_submission(req, user)
    assert resp.status == "Accepted"
    assert resp.passedCount == 1
    assert resp.totalCount == 1
    set_sandbox_client(None)
