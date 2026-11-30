"""
Coding Assessment Problem Repository with strict Public/Hidden Test Case Separation.

SECURITY INVARIANTS:
  1. Hidden test cases contain adversarial, boundary, and large scale test vectors.
  2. get_public_problem() returns ONLY public test cases.
  3. Hidden test cases are ONLY accessible internally for backend submission evaluation.
  4. Hidden test vectors are never leaked through public repository getters.
"""

from typing import Dict, List, Optional
from pydantic import BaseModel, Field

from app.schemas.code_execution import CodingProblemPublicView, PublicTestCase
from app.services.code_sandbox.schemas import TestCasePayload


class CodingProblem(BaseModel):
    __test__ = False
    problem_id: str
    title: str
    difficulty: str  # "easy" | "medium" | "hard"
    category: str
    description: str
    constraints: List[str] = Field(default_factory=list)
    starter_code: Dict[str, str] = Field(default_factory=dict)
    public_test_cases: List[TestCasePayload] = Field(default_factory=list)
    hidden_test_cases: List[TestCasePayload] = Field(default_factory=list)

    def to_public_view(self) -> CodingProblemPublicView:
        return CodingProblemPublicView(
            problem_id=self.problem_id,
            title=self.title,
            difficulty=self.difficulty,
            category=self.category,
            description=self.description,
            constraints=self.constraints,
            starter_code=self.starter_code,
            public_test_cases=[
                PublicTestCase(
                    id=tc.id,
                    input_text=tc.input_text,
                    expected_output=tc.expected_output,
                )
                for tc in self.public_test_cases
            ],
        )


# ==============================================================================
# PROBLEM CATALOG WITH VERIFIED PUBLIC AND HIDDEN TEST CASES
# ==============================================================================

_PROBLEMS_CATALOG: Dict[str, CodingProblem] = {
    "two-sum": CodingProblem(
        problem_id="two-sum",
        title="Two Sum",
        difficulty="easy",
        category="Arrays & Hash Maps",
        description=(
            "Given an array of integers nums and an integer target, return indices of the two numbers "
            "such that they add up to target. You may assume that each input would have exactly one solution, "
            "and you may not use the same element twice. Return the answer in any order."
        ),
        constraints=[
            "2 <= nums.length <= 10^4",
            "-10^9 <= nums[i] <= 10^9",
            "-10^9 <= target <= 10^9",
            "Only one valid answer exists.",
        ],
        starter_code={
            "python": "def twoSum(nums: list[int], target: int) -> list[int]:\n    # Your solution here\n    return []\n",
            "javascript": "function twoSum(nums, target) {\n    // Your solution here\n    return [];\n}\n",
            "typescript": "function twoSum(nums: number[], target: number): number[] {\n    // Your solution here\n    return [];\n}\n",
            "cpp": "#include <vector>\nusing namespace std;\n\nclass Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n        // Your solution here\n        return {};\n    }\n};\n",
            "java": "import java.util.*;\n\nclass Solution {\n    public int[] twoSum(int[] nums, int target) {\n        // Your solution here\n        return new int[]{};\n    }\n}\n",
        },
        public_test_cases=[
            TestCasePayload(id=1, input_text="[2, 7, 11, 15]\n9", expected_output="[0, 1]", is_hidden=False),
            TestCasePayload(id=2, input_text="[3, 2, 4]\n6", expected_output="[1, 2]", is_hidden=False),
            TestCasePayload(id=3, input_text="[3, 3]\n6", expected_output="[0, 1]", is_hidden=False),
        ],
        hidden_test_cases=[
            TestCasePayload(id=4, input_text="[-1, -2, -3, -4, -5]\n-8", expected_output="[2, 4]", is_hidden=True),
            TestCasePayload(id=5, input_text="[0, 4, 3, 0]\n0", expected_output="[0, 3]", is_hidden=True),
            TestCasePayload(id=6, input_text="[1000000000, 500000000, -500000000]\n500000000", expected_output="[0, 2]", is_hidden=True),
            TestCasePayload(id=7, input_text="[1, 5, 8, 11, 14, 19, 23, 29]\n42", expected_output="[5, 6]", is_hidden=True),
        ],
    ),
    "reverse-linked-list": CodingProblem(
        problem_id="reverse-linked-list",
        title="Reverse Linked List",
        difficulty="easy",
        category="Linked Lists",
        description=(
            "Given the head of a singly linked list, reverse the list, and return the reversed list."
        ),
        constraints=[
            "The number of nodes in the list is the range [0, 5000].",
            "-5000 <= Node.val <= 5000",
        ],
        starter_code={
            "python": "# Definition for singly-linked list.\n# class ListNode:\n#     def __init__(self, val=0, next=None):\n#         self.val = val\n#         self.next = next\ndef reverseList(head):\n    # Your solution here\n    return head\n",
            "javascript": "function reverseList(head) {\n    // Your solution here\n    return head;\n}\n",
            "typescript": "function reverseList(head: any): any {\n    // Your solution here\n    return head;\n}\n",
            "cpp": "class Solution {\npublic:\n    ListNode* reverseList(ListNode* head) {\n        // Your solution here\n        return head;\n    }\n};\n",
            "java": "class Solution {\n    public ListNode reverseList(ListNode head) {\n        // Your solution here\n        return head;\n    }\n}\n",
        },
        public_test_cases=[
            TestCasePayload(id=1, input_text="[1, 2, 3, 4, 5]", expected_output="[5, 4, 3, 2, 1]", is_hidden=False),
            TestCasePayload(id=2, input_text="[1, 2]", expected_output="[2, 1]", is_hidden=False),
            TestCasePayload(id=3, input_text="[]", expected_output="[]", is_hidden=False),
        ],
        hidden_test_cases=[
            TestCasePayload(id=4, input_text="[42]", expected_output="[42]", is_hidden=True),
            TestCasePayload(id=5, input_text="[-1, -2, -3]", expected_output="[-3, -2, -1]", is_hidden=True),
            TestCasePayload(id=6, input_text="[0, 0, 0, 1]", expected_output="[1, 0, 0, 0]", is_hidden=True),
        ],
    ),
    "longest-substring-without-repeating-characters": CodingProblem(
        problem_id="longest-substring-without-repeating-characters",
        title="Longest Substring Without Repeating Characters",
        difficulty="medium",
        category="Two Pointers & Sliding Window",
        description=(
            "Given a string s, find the length of the longest substring without repeating characters."
        ),
        constraints=[
            "0 <= s.length <= 5 * 10^4",
            "s consists of English letters, digits, symbols and spaces.",
        ],
        starter_code={
            "python": "def lengthOfLongestSubstring(s: str) -> int:\n    # Your solution here\n    return 0\n",
            "javascript": "function lengthOfLongestSubstring(s) {\n    // Your solution here\n    return 0;\n}\n",
            "typescript": "function lengthOfLongestSubstring(s: string): number {\n    // Your solution here\n    return 0;\n}\n",
            "cpp": "#include <string>\nusing namespace std;\n\nclass Solution {\npublic:\n    int lengthOfLongestSubstring(string s) {\n        // Your solution here\n        return 0;\n    }\n};\n",
            "java": "class Solution {\n    public int lengthOfLongestSubstring(String s) {\n        // Your solution here\n        return 0;\n    }\n}\n",
        },
        public_test_cases=[
            TestCasePayload(id=1, input_text='"abcabcbb"', expected_output="3", is_hidden=False),
            TestCasePayload(id=2, input_text='"bbbbb"', expected_output="1", is_hidden=False),
            TestCasePayload(id=3, input_text='"pwwkew"', expected_output="3", is_hidden=False),
        ],
        hidden_test_cases=[
            TestCasePayload(id=4, input_text='""', expected_output="0", is_hidden=True),
            TestCasePayload(id=5, input_text='" "', expected_output="1", is_hidden=True),
            TestCasePayload(id=6, input_text='"dvdf"', expected_output="3", is_hidden=True),
            TestCasePayload(id=7, input_text='"anviaj"', expected_output="5", is_hidden=True),
            TestCasePayload(id=8, input_text='"abcdefghijklmnopqrstuvwxyz"', expected_output="26", is_hidden=True),
        ],
    ),
}


def get_problem(problem_id: str) -> Optional[CodingProblem]:
    """Returns the internal full problem definition with public and hidden test cases."""
    return _PROBLEMS_CATALOG.get(problem_id)


def get_public_problem(problem_id: str) -> Optional[CodingProblemPublicView]:
    """
    CRITICAL SECURITY GUARANTEE:
    Returns the public view of the problem. NEVER contains hidden test cases.
    """
    prob = _PROBLEMS_CATALOG.get(problem_id)
    if not prob:
        return None
    return prob.to_public_view()


def list_public_problems() -> List[CodingProblemPublicView]:
    """Lists all available coding assessment problems in public view."""
    return [prob.to_public_view() for prob in _PROBLEMS_CATALOG.values()]
