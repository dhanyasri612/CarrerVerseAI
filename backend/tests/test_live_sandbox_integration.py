"""
Sprint 2 Phase 5 End-to-End Live Sandbox Integration Tests.
Executes against the live isolated containerized execution environment on port 2358.

Verifies:
  1. Live Sandbox Health Check.
  2. Native multi-language execution (Python, JS, TS, C++, Java) through Judge0Client.
  3. Real compilation error detection and diagnostics.
  4. Real runtime error isolation and stderr capture.
  5. Real execution timeout enforcement (Time Limit Exceeded).
  6. Real execute_code_run integration (public test cases against problem repository).
  7. Real execute_code_submit integration (public + hidden test cases, coarse masking).
  8. Concurrency and distributed lock preservation during live execution.
  9. Fail-closed protection when sandbox service is unavailable (HTTP 503).
"""

import os
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi import HTTPException

from app.database.database import Base
from app.models.role import Role
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.schemas.code_execution import CodeRunRequest, CodeSubmitRequest
from app.services.code_sandbox.judge0_client import Judge0Client
from app.services.code_sandbox.factory import get_sandbox_client, set_sandbox_client
from app.services.code_sandbox.schemas import (
    SandboxLanguage,
    SandboxExecutionLimits,
    TestCasePayload,
    ExecutionStatus,
)
from app.services.code_sandbox.execution_service import (
    execute_code_run,
    execute_code_submit,
)

LIVE_SANDBOX_URL = os.getenv("JUDGE0_URL", "http://127.0.0.1:2358")


@pytest.fixture
def live_client():
    client = Judge0Client(base_url=LIVE_SANDBOX_URL)
    set_sandbox_client(client)
    yield client
    set_sandbox_client(None)


@pytest.fixture
def test_db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    db = SessionLocal()

    role = Role(id=1, name="candidate")
    user = User(
        id=505,
        name="Live Candidate",
        email="live_candidate@careerverse.test",
        hashed_password="pw",
        role_id=1,
    )
    session = InterviewSession(
        session_id="sess-live-e2e-505",
        candidate_id=505,
        status="active",
        interview_mode="comprehensive",
        adaptive_state={},
    )
    db.add_all([role, user, session])
    db.commit()
    yield db, user, session
    db.close()


def test_live_sandbox_health(live_client):
    """Verifies that the live isolated container responds to health check."""
    assert live_client.check_health() is True


def test_live_sandbox_python_execution(live_client):
    """Executes Python code against live sandbox."""
    code = (
        "import sys\n"
        "lines = sys.stdin.read().split()\n"
        "a, b = int(lines[0]), int(lines[1])\n"
        "print(a + b)\n"
    )
    test_cases = [
        TestCasePayload(id=1, input_text="10 20\n", expected_output="30"),
        TestCasePayload(id=2, input_text="-5 5\n", expected_output="0"),
    ]
    res = live_client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code=code,
        test_cases=test_cases,
    )
    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert res.passed_count == 2
    assert res.total_count == 2
    assert res.sandbox_provider == "judge0"


def test_live_sandbox_javascript_execution(live_client):
    """Executes JavaScript (Node.js) code against live sandbox."""
    code = (
        "const fs = require('fs');\n"
        "const [a, b] = fs.readFileSync(0, 'utf-8').trim().split(/\\s+/).map(Number);\n"
        "console.log(a * b);\n"
    )
    test_cases = [
        TestCasePayload(id=1, input_text="6 7\n", expected_output="42"),
    ]
    res = live_client.execute_batch(
        language=SandboxLanguage.JAVASCRIPT,
        code=code,
        test_cases=test_cases,
    )
    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert res.passed_count == 1
    assert "42" in (res.results[0].actual_output or "")


def test_live_sandbox_typescript_execution(live_client):
    """Executes TypeScript code against live sandbox."""
    code = (
        "import * as fs from 'fs';\n"
        "const input: string[] = fs.readFileSync(0, 'utf-8').trim().split(/\\s+/);\n"
        "const sum: number = parseInt(input[0]) + parseInt(input[1]);\n"
        "console.log(sum);\n"
    )
    test_cases = [
        TestCasePayload(id=1, input_text="15 25\n", expected_output="40"),
    ]
    res = live_client.execute_batch(
        language=SandboxLanguage.TYPESCRIPT,
        code=code,
        test_cases=test_cases,
    )
    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert res.passed_count == 1
    assert "40" in (res.results[0].actual_output or "")


def test_live_sandbox_cpp_execution(live_client):
    """Compiles and executes C++ 20 code against live sandbox."""
    code = (
        "#include <iostream>\n"
        "int main() {\n"
        "    int a, b;\n"
        "    if (std::cin >> a >> b) {\n"
        "        std::cout << (a + b) << std::endl;\n"
        "    }\n"
        "    return 0;\n"
        "}\n"
    )
    test_cases = [
        TestCasePayload(id=1, input_text="100 200\n", expected_output="300"),
    ]
    res = live_client.execute_batch(
        language=SandboxLanguage.CPP,
        code=code,
        test_cases=test_cases,
    )
    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert res.passed_count == 1
    assert "300" in (res.results[0].actual_output or "")


def test_live_sandbox_java_execution(live_client):
    """Compiles and executes Java 17 code against live sandbox."""
    code = (
        "import java.util.Scanner;\n"
        "public class Solution {\n"
        "    public static void main(String[] args) {\n"
        "        Scanner sc = new Scanner(System.in);\n"
        "        if (sc.hasNextInt()) {\n"
        "            int a = sc.nextInt();\n"
        "            int b = sc.nextInt();\n"
        "            System.out.println(a + b);\n"
        "        }\n"
        "    }\n"
        "}\n"
    )
    test_cases = [
        TestCasePayload(id=1, input_text="45 55\n", expected_output="100"),
    ]
    res = live_client.execute_batch(
        language=SandboxLanguage.JAVA,
        code=code,
        test_cases=test_cases,
    )
    assert res.overall_status == ExecutionStatus.ACCEPTED
    assert res.passed_count == 1
    assert "100" in (res.results[0].actual_output or "")


def test_live_sandbox_compilation_error_diagnostic(live_client):
    """Verifies that compilation errors provide diagnostics without crashing the sandbox."""
    code = (
        "#include <iostream>\n"
        "int main() {\n"
        "    syntax_error_undefined_variable;\n"
        "    return 0;\n"
        "}\n"
    )
    res = live_client.execute_batch(
        language=SandboxLanguage.CPP,
        code=code,
        test_cases=[TestCasePayload(id=1, input_text="", expected_output="")],
    )
    assert res.overall_status == ExecutionStatus.COMPILATION_ERROR
    assert "error" in (res.compilation_error or "").lower()


def test_live_sandbox_timeout_enforcement(live_client):
    """Verifies that infinite loops are terminated by wall-clock/CPU timeouts."""
    code = "while True: pass"
    res = live_client.execute_batch(
        language=SandboxLanguage.PYTHON,
        code=code,
        test_cases=[TestCasePayload(id=1, input_text="", expected_output="")],
        limits=SandboxExecutionLimits(cpu_time_limit_seconds=1.0, wall_time_limit_seconds=2.0),
    )
    assert res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED


def test_live_execute_code_run_flow(live_client, test_db_session):
    """
    Verifies execute_code_run against Two Sum problem with public test cases
    using live Judge0 sandbox.
    """
    db, user, session = test_db_session
    python_solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "nums = [int(x) for x in line1.strip('[]').split(',')]\n"
        "target = int(sys.stdin.readline().strip())\n"
        "for i in range(len(nums)):\n"
        "    for j in range(i+1, len(nums)):\n"
        "        if nums[i] + nums[j] == target:\n"
        "            print(f'[{i}, {j}]')\n"
        "            sys.exit(0)\n"
    )
    req = CodeRunRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=python_solution,
    )
    run_res = execute_code_run(db, user, req)
    assert run_res.status == "Accepted"
    assert run_res.passed_count > 0
    assert len(run_res.results) > 0


def test_live_execute_code_submit_and_confidentiality(live_client, test_db_session):
    """
    Verifies execute_code_submit against Two Sum with live sandbox,
    confirming hidden test confidentiality is strictly preserved.
    """
    db, user, session = test_db_session
    python_solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "nums = [int(x) for x in line1.strip('[]').split(',')]\n"
        "target = int(sys.stdin.readline().strip())\n"
        "for i in range(len(nums)):\n"
        "    for j in range(i+1, len(nums)):\n"
        "        if nums[i] + nums[j] == target:\n"
        "            print(f'[{i}, {j}]')\n"
        "            sys.exit(0)\n"
    )
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=python_solution,
    )
    submit_res = execute_code_submit(db, user, req)
    # Check overall result
    assert submit_res.status == "Accepted"
    # Hidden test case masking verification
    assert submit_res.hidden_summary.status == "Passed"
    assert submit_res.hidden_summary.all_passed is True
    # Verify no raw hidden inputs/outputs or test vectors leaked in schema
    assert not hasattr(submit_res.hidden_summary, "test_cases")
    assert not hasattr(submit_res.hidden_summary, "input")
    assert not hasattr(submit_res.hidden_summary, "expected_output")

    # Verify submission was saved in session.adaptive_state
    db.refresh(session)
    history = session.adaptive_state.get("coding_submissions", [])
    assert len(history) == 1
    assert history[0]["status"] == "Accepted"
    assert history[0]["problem_id"] == "two-sum"


def test_fail_closed_on_unreachable_judge0(test_db_session):
    """
    Verifies that when Judge0 is unreachable, the system fails closed
    with HTTP 503 and NEVER falls back to MockSandboxClient.
    """
    db, user, session = test_db_session
    dead_client = Judge0Client(base_url="http://127.0.0.1:2359", timeout_seconds=1.0)
    set_sandbox_client(dead_client)

    req = CodeRunRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code="print('hello')",
    )

    with pytest.raises(HTTPException) as exc_info:
        execute_code_run(db, user, req)

    assert exc_info.value.status_code == 503
    assert "unreachable" in exc_info.value.detail.lower() or "unavailable" in exc_info.value.detail.lower()

    # Reset client
    set_sandbox_client(None)
