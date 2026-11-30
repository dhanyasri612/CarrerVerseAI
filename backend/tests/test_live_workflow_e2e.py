"""
Sprint 2 Phase 5 End-to-End Live Workflow & Cyra Socratic Grounding Tests.

Demonstrates the complete live backend interview workflow:
  1. Active Interview Session Initialization.
  2. Candidate Run Code (Public Test Cases) against Two Sum problem -> Public test results.
  3. Candidate Submit Solution (Correct & Optimal) -> Accepted, Hidden Passed, DB submission persisted, Cyra action: advance_and_escalate.
  4. Candidate Submit Solution (Wrong Answer) -> Wrong Answer, Hidden Failed, DB submission persisted, Cyra action: probe_algorithm, gap detected.
  5. Candidate Submit Solution (Sample Hack Failing Hidden) -> Wrong Answer, Hidden Failed, Cyra action: probe_edge_cases without leaking test vectors.
"""

import os
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.database import Base
from app.models.role import Role
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.schemas.code_execution import CodeRunRequest, CodeSubmitRequest
from app.services.code_sandbox.judge0_client import Judge0Client
from app.services.code_sandbox.factory import set_sandbox_client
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
        id=707,
        name="Workflow Candidate",
        email="workflow_candidate@careerverse.test",
        hashed_password="pw",
        role_id=1,
    )
    session = InterviewSession(
        session_id="sess-workflow-live-707",
        candidate_id=707,
        status="active",
        interview_mode="comprehensive",
        adaptive_state={
            "proficiency_tier": "mid",
            "unresolved_gaps": [],
            "covered_concepts": [],
            "coding_submissions": [],
            "follow_up_depth": 0,
        },
    )
    db.add_all([role, user, session])
    db.commit()
    yield db, user, session
    db.close()


def test_full_workflow_correct_optimal_submission(live_client, test_db_session):
    """
    Workflow Steps 1-8:
      - Run Code on public cases
      - Submit Solution (optimal hash map solution)
      - Verify coarse hidden test status (Passed)
      - Verify authoritative database submission record
      - Verify Cyra Vance grounding (advance_and_escalate, concept resolved)
    """
    db, user, session = test_db_session

    optimal_python_solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "nums = [int(x) for x in line1.strip('[]').split(',')]\n"
        "target = int(sys.stdin.readline().strip())\n"
        "seen = {}\n"
        "for i, x in enumerate(nums):\n"
        "    diff = target - x\n"
        "    if diff in seen:\n"
        "        print(f'[{seen[diff]}, {i}]')\n"
        "        sys.exit(0)\n"
        "    seen[x] = i\n"
    )

    # 1. Candidate tests code via Run Code
    run_req = CodeRunRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=optimal_python_solution,
    )
    run_res = execute_code_run(db, user, run_req)
    assert run_res.status == "Accepted"
    assert run_res.passed_count == run_res.total_count

    # 2. Candidate submits code via Submit Solution
    sub_req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=optimal_python_solution,
    )
    sub_res = execute_code_submit(db, user, sub_req)
    assert sub_res.status == "Accepted"
    assert sub_res.all_passed is True
    assert sub_res.hidden_summary.status == "Passed"
    assert sub_res.hidden_summary.all_passed is True

    # 3. Verify Database Persistence
    db.refresh(session)
    submissions = session.adaptive_state.get("coding_submissions", [])
    assert len(submissions) == 1
    last_sub = submissions[0]
    assert last_sub["status"] == "Accepted"
    assert last_sub["all_passed"] is True
    assert last_sub["problem_id"] == "two-sum"

    # 4. Verify Cyra Socratic Feedback Grounding
    assert sub_res.cyra_feedback is not None
    assert sub_res.cyra_feedback.action == "advance_and_escalate"
    assert sub_res.cyra_feedback.resolved_concept == "Arrays & Hash Maps"
    assert sub_res.cyra_feedback.difficulty_adjustment == "escalate"


def test_full_workflow_wrong_answer_cyra_probing(live_client, test_db_session):
    """
    Workflow: Incorrect Submission (print('wrong'))
      - Submit Solution returns Wrong Answer
      - Coarse hidden summary: Failed
      - Database persists submission with status == "Wrong Answer"
      - Cyra Vance evaluates execution evidence, flags gap, and prompts Socratic algorithmic probing
    """
    db, user, session = test_db_session

    wrong_solution = "print('wrong')"
    sub_req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=wrong_solution,
    )
    sub_res = execute_code_submit(db, user, sub_req)

    assert sub_res.status == "Wrong Answer"
    assert sub_res.all_passed is False
    assert sub_res.hidden_summary.status == "Failed"
    assert sub_res.hidden_summary.all_passed is False

    # Verify Database Persistence
    db.refresh(session)
    submissions = session.adaptive_state.get("coding_submissions", [])
    assert len(submissions) == 1
    assert submissions[0]["status"] == "Wrong Answer"
    assert submissions[0]["cyra_action"] == "probe_algorithm"

    # Verify Cyra Socratic Grounding
    assert sub_res.cyra_feedback is not None
    assert sub_res.cyra_feedback.action == "probe_algorithm"
    assert "Algorithmic Logic" in sub_res.cyra_feedback.target_concept
    assert sub_res.cyra_feedback.is_follow_up_needed is True
    assert "diverge" in sub_res.cyra_feedback.cyra_message.lower() or "trace" in sub_res.cyra_feedback.cyra_message.lower()


def test_full_workflow_hidden_case_failure_cyra_edge_probing(live_client, test_db_session):
    """
    Workflow: Sample Hack (Passes public, fails hidden)
      - Submit Solution returns Wrong Answer
      - Coarse hidden summary: Failed
      - Database records submission
      - Cyra Vance evaluates execution evidence, recognizes public pass + hidden failure,
        and initiates Socratic boundary/edge-case probing WITHOUT revealing hidden test data.
    """
    db, user, session = test_db_session

    sample_hack_solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "if line1 == '[2, 7, 11, 15]':\n"
        "    print('[0, 1]')\n"
        "elif line1 == '[3, 2, 4]':\n"
        "    print('[1, 2]')\n"
        "elif line1 == '[3, 3]':\n"
        "    print('[0, 1]')\n"
        "else:\n"
        "    print('wrong')\n"
    )
    sub_req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=sample_hack_solution,
    )
    sub_res = execute_code_submit(db, user, sub_req)

    assert sub_res.status == "Wrong Answer"
    assert sub_res.passed_public_count == 3
    assert sub_res.hidden_summary.status == "Failed"

    # Verify Cyra Grounding on Hidden Failure
    assert sub_res.cyra_feedback is not None
    assert sub_res.cyra_feedback.action == "probe_edge_cases"
    assert "Boundary & Edge Cases" in sub_res.cyra_feedback.target_concept
    # Verify Cyra message explicitly prompts candidate to think about boundary conditions
    # WITHOUT leaking hidden inputs or test values
    msg = sub_res.cyra_feedback.cyra_message
    assert "hidden boundary" in msg.lower() or "edge conditions" in msg.lower()
    # Confirm no hidden test vectors leaked in message
    assert "1000000000" not in msg
    assert "[-1, -2, -3, -4, -5]" not in msg
    assert "[5, 6]" not in msg
