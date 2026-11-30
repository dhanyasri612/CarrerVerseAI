"""
Data contracts for isolated code execution, test-case management,
and strict public/hidden test case separation.

SECURITY INVARIANTS:
  1. Hidden test inputs and expected outputs must NEVER be included in response models.
  2. Hidden results are represented strictly as aggregate counts and safe status summaries.
  3. PublicTestCaseResult contains test vector data only for non-hidden test cases.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class PublicTestCase(BaseModel):
    __test__ = False
    id: int
    input_text: str
    expected_output: str


class CodingProblemPublicView(BaseModel):
    __test__ = False
    problem_id: str
    title: str
    difficulty: str  # "easy" | "medium" | "hard"
    category: str
    description: str
    constraints: List[str] = Field(default_factory=list)
    starter_code: Dict[str, str] = Field(default_factory=dict)
    public_test_cases: List[PublicTestCase] = Field(default_factory=list)


class CodeRunRequest(BaseModel):
    __test__ = False
    session_id: str = Field(..., description="ID of the active interview session")
    problem_id: str = Field(..., description="ID of the coding challenge")
    code: str = Field(..., description="Candidate source code")
    language: str = Field(default="python", description="Language: python, javascript, typescript, cpp, java")
    custom_input: Optional[str] = Field(default=None, description="Optional custom test vector input")


class PublicTestCaseResult(BaseModel):
    __test__ = False
    case_number: int
    input_text: str
    expected_output: str
    actual_output: Optional[str] = None
    passed: bool
    status: str
    runtime_ms: int = 0
    memory_kb: int = 0
    compile_output: Optional[str] = None
    stderr: Optional[str] = None
    error_message: Optional[str] = None


class CodeRunResponse(BaseModel):
    __test__ = False
    status: str  # "Accepted" | "Wrong Answer" | "Compilation Error" | "Time Limit Exceeded" | "Memory Limit Exceeded" | "Runtime Error" | "Service Unavailable"
    passed_count: int
    total_count: int
    results: List[PublicTestCaseResult] = Field(default_factory=list)
    runtime_ms: int = 0
    memory_kb: int = 0
    stdout: Optional[str] = None
    compilation_error: Optional[str] = None
    sandbox_provider: str = "judge0"


class CodeSubmitRequest(BaseModel):
    __test__ = False
    session_id: str = Field(..., description="ID of the active interview session")
    problem_id: str = Field(..., description="ID of the coding challenge")
    code: str = Field(..., description="Candidate source code")
    language: str = Field(default="python", description="Language: python, javascript, typescript, cpp, java")
    submission_token: Optional[str] = Field(default=None, description="Optional client idempotency token")


class HiddenTestSummary(BaseModel):
    """
    CRITICAL SECURITY CONTRACT:
    Candidate-facing summary of hidden test results.
    Never exposes exact passed/total counts, individual failure indices,
    inputs, expected outputs, or actual outputs.
    """
    __test__ = False
    all_passed: bool
    status: str  # "Passed" | "Failed"


class CyraCodingFeedback(BaseModel):
    """
    Pedagogical feedback and adaptive Socratic action determined by Cyra Vance
    grounded strictly in Judge0 sandbox execution evidence.
    """
    __test__ = False
    action: str = Field(..., description="probe_compilation, probe_algorithm, probe_edge_cases, probe_optimization, or advance_and_escalate")
    cyra_message: str = Field(..., description="Socratic prompt from Cyra grounded in execution results")
    target_concept: str = Field(..., description="Target technical competency concept")
    detected_gap: Optional[str] = Field(default=None, description="Identified technical gap added to adaptive_state['unresolved_gaps']")
    resolved_concept: Optional[str] = Field(default=None, description="Resolved technical concept added to adaptive_state['covered_concepts']")
    difficulty_adjustment: str = Field(default="maintain", description="maintain, escalate, or de-escalate")
    candidate_proficiency_tier: str = Field(default="mid", description="junior, mid, senior, or staff")
    follow_up_depth: int = Field(default=0, description="Current Socratic follow-up depth (0-2)")
    is_follow_up_needed: bool = Field(default=False, description="Whether another follow-up is needed before advancing")
    educational_guidance: Optional[str] = Field(default=None, description="Guidance provided when candidate reaches follow-up depth limit")
    complexity_analysis: Optional[Dict[str, Any]] = Field(default=None, description="Static AST and execution complexity analysis")


class CodeSubmitResponse(BaseModel):
    __test__ = False
    status: str  # "Accepted" | "Wrong Answer" | "Compilation Error" | "Time Limit Exceeded" | "Memory Limit Exceeded" | "Runtime Error" | "Service Unavailable"
    passed_public_count: int
    total_public_count: int
    public_results: List[PublicTestCaseResult] = Field(default_factory=list)
    hidden_summary: HiddenTestSummary
    all_passed: bool
    runtime_ms: int = 0
    memory_kb: int = 0
    stdout: Optional[str] = None
    compilation_error: Optional[str] = None
    sandbox_provider: str = "judge0"
    cyra_feedback: Optional[CyraCodingFeedback] = Field(default=None, description="Adaptive Socratic feedback from Cyra Vance")
    submitted_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat())
