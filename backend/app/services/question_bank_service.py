"""
Question Bank Service

Aggregates real interview questions across:
1. Personalized profile-grounded questions (strictly from actual Resume, GitHub,
   LeetCode/HackerRank, Target Role, and Past Interview performance — never fabricated).
2. Real DSA & Coding catalogue from PlatformProblemCatalogue & coding problem repository.
3. Curated General Question Bank across all 7 categories:
   Technical, DSA, HR / Behavioral, System Design, Resume Based, GitHub Based, Project Based.

Every question provides three distinct, independent pedagogical sections:
- hints: List[str] (progressive clues without revealing the full answer)
- expected_answer: str (complete, direct, technically accurate answer with code/tables)
- detailed_explanation: str (step-by-step concepts, real-world usage, common mistakes, follow-ups)

Every question also carries honest provenance & source classification:
- VERIFIED PAST INTERVIEW
- REPORTED INTERVIEW QUESTION
- COMMON INTERVIEW QUESTION
- AI-GENERATED PRACTICE QUESTION
"""

from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.candidate_profile import CandidateProfile
from app.models.resume import Resume
from app.models.parsed_resume import ParsedResume
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.leetcode_profile import LeetCodeProfile
from app.models.hackerrank_profile import HackerRankProfile
from app.models.interview_session import InterviewSession
from app.models.dsa_studio import PlatformProblemCatalogue, CandidateProblemStatus
from app.models.question_bank import SavedQuestion
from app.services.code_sandbox.problem_repository import list_public_problems


SOURCE_VERIFIED = "VERIFIED PAST INTERVIEW"
SOURCE_REPORTED = "REPORTED INTERVIEW QUESTION"
SOURCE_COMMON = "COMMON INTERVIEW QUESTION"
SOURCE_AI_GENERATED = "AI-GENERATED PRACTICE QUESTION"

ALL_SOURCE_CLASSIFICATIONS = [
    SOURCE_VERIFIED,
    SOURCE_REPORTED,
    SOURCE_COMMON,
    SOURCE_AI_GENERATED,
]


_CORE_GENERAL_QUESTIONS: List[Dict[str, Any]] = [
    # ── TECHNICAL ──────────────────────────────────────────────────────────
    {
        "question_id": "qb-tech-001",
        "question": "Explain the difference between a process and a thread in an operating system, and when you would choose one over the other.",
        "hints": [
            "Think about how memory address spaces and OS resources are isolated vs shared.",
            "Compare the cost of context switching and inter-process communication (IPC) vs shared-memory synchronization.",
        ],
        "expected_answer": (
            "A **process** is an independent program in execution with its own isolated virtual address space, file descriptors, and OS resources. "
            "A **thread** is the smallest unit of execution inside a process; threads within the same process share heap memory, code, and open files while maintaining separate stacks and registers.\n\n"
            "| Dimension | Process | Thread |\n"
            "| --- | --- | --- |\n"
            "| Memory Space | Isolated virtual address space | Shares heap & globals; private stack |\n"
            "| Context Switch | Expensive (TLB/page-table flush) | Fast (same address space) |\n"
            "| Communication | IPC (pipes, sockets, shared mem) | Direct shared memory (needs locks) |\n"
            "| Fault Isolation | Crash stays isolated | Unhandled crash kills whole process |\n\n"
            "**When to choose:** Use **processes** for fault isolation, security sandboxing, or CPU-bound parallelism (e.g., bypassing Python's GIL). "
            "Use **threads** for low-overhead concurrency, shared-state I/O workers, or keeping a UI responsive."
        ),
        "detailed_explanation": (
            "**Step-by-step breakdown:**\n"
            "1. **OS Scheduling:** Modern kernels schedule threads (kernel-level threads) on CPU cores. A single-threaded process has one execution stream; a multi-threaded process can run across multiple cores simultaneously.\n"
            "2. **Why context switches differ:** Switching processes requires updating the MMU page tables and flushing CPU caches/TLB, whereas switching threads in the same process only swaps CPU registers and the stack pointer.\n"
            "3. **Common mistakes:** Assuming threads are always faster—excessive lock contention or false sharing can make multi-threaded code slower than multi-process code.\n"
            "4. **Follow-up:** How do coroutines/async tasks differ from OS threads?"
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Easy",
        "technology_role": "Operating Systems",
    },
    {
        "question_id": "qb-tech-002",
        "question": "Explain the concept of database normalization (1NF, 2NF, 3NF) with a concrete schema example, and when denormalization makes sense.",
        "hints": [
            "Recall the three anomalies normalization prevents: insertion, update, and deletion anomalies.",
            "Think about partial dependencies (2NF) vs transitive dependencies (3NF).",
        ],
        "expected_answer": (
            "**Normalization** organizes relational tables to eliminate redundant data and prevent update/insert/delete anomalies:\n"
            "- **1NF (First Normal Form):** Every column holds atomic values (no repeating groups or comma-separated lists) and each row is unique.\n"
            "- **2NF (Second Normal Form):** Satisfies 1NF and has no *partial dependency*—every non-key attribute depends on the entire primary key.\n"
            "- **3NF (Third Normal Form):** Satisfies 2NF and has no *transitive dependency*—non-key attributes depend *only* on the primary key, not on other non-key attributes.\n\n"
            "**Concrete SQL Example:**\n"
            "```sql\n"
            "-- Unnormalized: Orders(order_id, customer_name, customer_email)\n"
            "-- 3NF Split:\n"
            "CREATE TABLE customers (id INT PRIMARY KEY, name TEXT, email TEXT);\n"
            "CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT REFERENCES customers(id));\n"
            "```\n\n"
            "**When to denormalize:** In read-heavy analytics, dashboards, or high-throughput feeds where eliminating multi-table `JOIN`s dramatically lowers p99 read latency and write-time duplication can be managed safely."
        ),
        "detailed_explanation": (
            "**Why 3NF matters in practice:**\n"
            "1. Without 3NF, updating a customer's email requires updating every historical order row; missing one causes inconsistent state.\n"
            "2. **Real-world balance:** OLTP systems (banking, e-commerce checkout) stay normalized in 3NF/BCNF for integrity, while OLAP warehouses (star/snowflake schemas) or materialized views intentionally denormalize for fast aggregations.\n"
            "3. **Common mistake:** Treating denormalization as the default before measuring actual `JOIN` cost or adding proper indexes."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "SQL & Databases",
    },
    {
        "question_id": "qb-tech-003",
        "question": "Describe the MVC architecture and its advantages and trade-offs in a modern web application.",
        "hints": [
            "Break down the responsibilities of Model, View, and Controller.",
            "Consider what happens to Controllers as an application grows large.",
        ],
        "expected_answer": (
            "**MVC (Model-View-Controller)** separates an application into three decoupled layers:\n"
            "- **Model:** Encapsulates domain data, validation rules, and persistence.\n"
            "- **View:** Renders the UI presentation from model state without embedding business logic.\n"
            "- **Controller:** Receives user/HTTP requests, validates input, invokes Model/Service operations, and selects the View or JSON response.\n\n"
            "**Advantages:** Clean separation of concerns, parallel frontend/backend work, and straightforward unit testing of domain logic.\n"
            "**Trade-offs:** In large apps, business logic often leaks into controllers ('fat controllers'), and bidirectional Model-View updates can become hard to trace—which is why modern SPAs favor unidirectional data flow (e.g., React) and backends add a dedicated Service/Repository layer."
        ),
        "detailed_explanation": (
            "**Practical application:**\n"
            "1. Server-rendered frameworks (Django MTV, Ruby on Rails, Spring MVC) follow MVC closely.\n"
            "2. **Best practice:** Keep controllers thin—delegate orchestration to a Service layer and DB queries to a Repository/ORM layer.\n"
            "3. **Common mistake:** Putting SQL queries directly inside Views or templates."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Full-Stack",
    },
    {
        "question_id": "qb-tech-004",
        "question": "What are the key differences between REST and GraphQL, and how do you decide which to use for a new API?",
        "hints": [
            "Compare endpoint structure, payload flexibility (over-fetching/under-fetching), and HTTP caching.",
            "Think about operational concerns like N+1 queries in GraphQL.",
        ],
        "expected_answer": (
            "| Dimension | REST | GraphQL |\n"
            "| --- | --- | --- |\n"
            "| Endpoints | Multiple resource URLs (`/users/1`) | Single schema endpoint (`/graphql`) |\n"
            "| Data Fetching | Fixed response shape (risk of over/under-fetching) | Client specifies exact fields needed |\n"
            "| HTTP Caching | Native GET + CDN/ETag caching | Harder (usually POST; needs normalized client cache) |\n"
            "| Typing & Introspection | Optional (OpenAPI/Swagger) | Built-in strongly typed schema |\n\n"
            "**Decision guide:** Choose **REST** for public APIs, simple CRUD, file uploads, and CDN edge caching. "
            "Choose **GraphQL** when multiple clients (mobile, web) need different views of deeply nested graphs, while protecting against N+1 queries using `DataLoader` batching and query-depth limits."
        ),
        "detailed_explanation": (
            "**Step-by-step reasoning:**\n"
            "1. Over-fetching happens when `/users/1` returns 40 fields but a mobile card only needs `name` and `avatar`.\n"
            "2. Under-fetching happens when rendering a dashboard requires 5 sequential REST calls.\n"
            "3. **Common mistake:** Exposing unrestricted GraphQL schemas without query complexity limits, allowing malicious nested queries to DoS the server."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Backend APIs",
    },
    {
        "question_id": "qb-tech-005",
        "question": "How does React's reconciliation algorithm (Virtual DOM diffing) work, and why are stable keys critical in lists?",
        "hints": [
            "Consider why general tree diffing is O(n^3) and what two assumptions React makes to achieve O(n).",
            "Think about what happens to component state when you insert an item at index 0 using array indices as keys.",
        ],
        "expected_answer": (
            "React's **reconciliation** compares the previous Virtual DOM tree with the new one in **O(n)** time using two heuristics:\n"
            "1. **Different element types produce different trees:** Replacing `<div>` with `<span>` unmounts the old subtree and mounts a fresh one.\n"
            "2. **Stable `key` props identify siblings across renders:** In lists, React matches elements by `key` so insertions, deletions, or reorders only move/update changed nodes.\n\n"
            "```jsx\n"
            "// Bad: index key breaks input state when prepending items\n"
            "{items.map((item, idx) => <Row key={idx} item={item} />)}\n\n"
            "// Good: stable unique ID preserves identity\n"
            "{items.map((item) => <Row key={item.id} item={item} />)}\n"
            "```"
        ),
        "detailed_explanation": (
            "**Why index keys cause subtle bugs:**\n"
            "1. If you prepend a new item to the start of an array, every existing item's index shifts by +1. React thinks `key=0` is the same component instance and reuses its local `useState` (like checkbox or input text) for the wrong data item.\n"
            "2. **Common mistake:** Using `Math.random()` as a `key`, which forces React to unmount and remount every row on every render."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "React",
    },
    {
        "question_id": "qb-tech-006",
        "question": "Explain ACID properties in relational databases and how isolation levels prevent dirty, non-repeatable, and phantom reads.",
        "hints": [
            "Recall Atomicity, Consistency, Isolation, Durability.",
            "Map the four ANSI SQL isolation levels to the three read phenomena.",
        ],
        "expected_answer": (
            "**ACID** guarantees reliable transaction processing:\n"
            "- **Atomicity:** All operations in a transaction succeed together or roll back completely.\n"
            "- **Consistency:** Transactions transition the database from one valid constraint-preserving state to another.\n"
            "- **Isolation:** Concurrent transactions execute without corrupting each other's intermediate state.\n"
            "- **Durability:** Committed changes survive crashes via Write-Ahead Logging (WAL).\n\n"
            "| Isolation Level | Dirty Read | Non-Repeatable Read | Phantom Read |\n"
            "| --- | --- | --- | --- |\n"
            "| Read Uncommitted | Possible | Possible | Possible |\n"
            "| Read Committed | Prevented | Possible | Possible |\n"
            "| Repeatable Read | Prevented | Prevented | Possible (prevented in MVCC Postgres) |\n"
            "| Serializable | Prevented | Prevented | Prevented |"
        ),
        "detailed_explanation": (
            "**Read Phenomena Explained:**\n"
            "1. **Dirty Read:** Reading uncommitted changes from another transaction that later rolls back.\n"
            "2. **Non-Repeatable Read:** Reading the same row twice within one transaction and seeing different values because another transaction committed an update.\n"
            "3. **Phantom Read:** Re-running a `WHERE` range query and seeing newly inserted/deleted rows.\n"
            "4. **Real-world note:** PostgreSQL defaults to `Read Committed` and implements `Repeatable Read` via MVCC snapshots."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Hard",
        "technology_role": "SQL & Databases",
    },
    {
        "question_id": "qb-tech-007",
        "question": "How does Python's Global Interpreter Lock (GIL) affect multithreading vs multiprocessing for CPU-bound and I/O-bound workloads?",
        "hints": [
            "Think about what the GIL locks: Python bytecode execution vs OS I/O waits.",
            "Compare `threading` / `asyncio` vs `multiprocessing`.",
        ],
        "expected_answer": (
            "The **GIL** is a mutex in CPython that allows only one thread to execute Python bytecode at a time, protecting CPython's reference-counted memory.\n"
            "- **I/O-bound workloads** (HTTP calls, DB queries, file reads): Threads release the GIL while waiting on OS I/O, so `threading` or `asyncio` provides high concurrency.\n"
            "- **CPU-bound workloads** (number crunching, image processing): Threads contend on the GIL and effectively run serially on one core; use **`multiprocessing`** (separate processes, each with its own Python interpreter and GIL) or C-extensions like NumPy that release the GIL.\n\n"
            "```python\n"
            "from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor\n"
            "# I/O-bound: ThreadPoolExecutor(max_workers=16)\n"
            "# CPU-bound: ProcessPoolExecutor()\n"
            "```"
        ),
        "detailed_explanation": (
            "**Key nuances:**\n"
            "1. `multiprocessing` incurs higher memory and IPC serialization (pickling) overhead than threads.\n"
            "2. **Common mistake:** Using `threading` for heavy CPU loops in Python and wondering why CPU usage stays at 100% of a single core."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Python",
    },
    {
        "question_id": "qb-tech-008",
        "question": "What happens under the hood from the moment you type a URL in the browser until the page finishes rendering?",
        "hints": [
            "Trace the path through DNS, TCP/TLS, HTTP, and the browser's Critical Rendering Path.",
        ],
        "expected_answer": (
            "1. **URL Parse & Cache Check:** Browser checks HSTS list and local caches.\n"
            "2. **DNS Resolution:** Resolves domain to IP via browser/OS/router/recursive DNS.\n"
            "3. **TCP + TLS Handshake:** Establishes a reliable TCP connection (SYN, SYN-ACK, ACK) and negotiates TLS keys for HTTPS.\n"
            "4. **HTTP Request/Response:** Browser sends `GET /`; server/CDN returns HTML (and headers/status).\n"
            "5. **Critical Rendering Path:** Browser parses HTML into the **DOM**, CSS into the **CSSOM**, merges them into the **Render Tree**, computes **Layout** (box geometry), **Paints** pixels, and **Composites** GPU layers."
        ),
        "detailed_explanation": (
            "**Performance bottlenecks to know:**\n"
            "1. Render-blocking `<script>` tags pause HTML parsing unless marked `defer` or `async`.\n"
            "2. Large CSS blocks First Contentful Paint because the Render Tree requires both DOM and CSSOM.\n"
            "3. **Follow-up:** How do HTTP/2 multiplexing and CDNs reduce latency in steps 3 and 4?"
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Networking & Web",
    },
    {
        "question_id": "qb-tech-009",
        "question": "Explain JWT authentication vs session-based authentication, including token revocation and XSS/CSRF mitigation.",
        "hints": [
            "Compare where state lives (server-side store vs signed client token).",
            "Think about how `HttpOnly` cookies vs `localStorage` behave against XSS and CSRF.",
        ],
        "expected_answer": (
            "| Dimension | Session-Based Auth | JWT Auth |\n"
            "| --- | --- | --- |\n"
            "| State | Stateful (stored in Redis/DB) | Stateless (claims signed in token) |\n"
            "| Revocation | Instant (delete session key) | Hard before expiry (needs short TTL + denylist) |\n"
            "| Scaling | Requires shared session store | Any service verifies signature locally |\n\n"
            "**Security Mitigation:** Store auth tokens in **`HttpOnly; Secure; SameSite=Lax`** cookies rather than `localStorage` so JavaScript cannot read them (XSS protection), and pair with `SameSite` + CSRF tokens for state-changing requests."
        ),
        "detailed_explanation": (
            "**Production pattern:**\n"
            "1. Use short-lived Access JWTs (e.g., 15 min) paired with an `HttpOnly` Refresh Token stored/rotated in Redis so compromised accounts can still be revoked.\n"
            "2. **Common mistake:** Putting sensitive PII inside JWT payloads—JWTs are Base64-encoded (readable by anyone), not encrypted unless using JWE."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Security & Auth",
    },
    {
        "question_id": "qb-tech-010",
        "question": "How do B-Tree indexes speed up SQL queries, and what causes an index not to be used by the query planner?",
        "hints": [
            "Think about how a balanced multi-way tree supports O(log n) lookups and range scans.",
            "Consider leading-column rules on composite indexes and functions wrapped around columns.",
        ],
        "expected_answer": (
            "A **B-Tree index** stores sorted column keys in a balanced tree where leaf nodes are linked sequentially, allowing **O(log n)** equality lookups, range scans (`BETWEEN`, `>`), and sorted `ORDER BY` without scanning the full table.\n\n"
            "**Why an index may be skipped:**\n"
            "1. Wrapping the indexed column in a function: `WHERE LOWER(email) = 'a@b.com'` (not SARGable).\n"
            "2. Leading wildcard: `WHERE name LIKE '%son'`.\n"
            "3. Querying a non-leading column of a composite index `(a, b)` with `WHERE b = 5`.\n"
            "4. Low selectivity (e.g., boolean flag) or tiny tables where a sequential scan is faster."
        ),
        "detailed_explanation": (
            "**How to verify:** Run `EXPLAIN ANALYZE` in Postgres/MySQL to inspect `Index Scan` vs `Seq Scan`.\n"
            "**Fix example:** Create an expression index `CREATE INDEX idx_email_lower ON users (LOWER(email));` or rewrite range predicates cleanly."
        ),
        "category": "Technical",
        "interview_type": "Technical",
        "difficulty": "Hard",
        "technology_role": "SQL & Databases",
    },

    # ── DSA ────────────────────────────────────────────────────────────────
    {
        "question_id": "qb-dsa-001",
        "question": "What is a hash table, how does it handle collisions (chaining vs open addressing), and what is its amortized time complexity?",
        "hints": [
            "Think about how a hash function maps arbitrary keys to fixed array indices.",
            "Compare storing linked buckets at each slot vs probing for the next free slot.",
        ],
        "expected_answer": (
            "A **hash table** maps keys to array indices via `index = hash(key) % capacity`, achieving **O(1) amortized** insert, lookup, and delete (**O(n)** worst-case if all keys collide).\n\n"
            "| Collision Strategy | How It Works | Trade-off |\n"
            "| --- | --- | --- |\n"
            "| Separate Chaining | Each bucket holds a linked list/array of entries | Simple deletion; extra pointer memory |\n"
            "| Open Addressing | Probes next free slot (linear, quadratic, double hash) | Great CPU cache locality; sensitive to high load factor |\n\n"
            "When the **load factor** (`size / capacity`) exceeds a threshold (e.g., 0.75), the table resizes (usually 2x) and rehashes entries."
        ),
        "detailed_explanation": (
            "**Why amortized O(1):** Doubling capacity means resizing happens infrequently (`n` operations cost `O(n)` total across doublings).\n"
            "**Common mistake:** Using mutable objects (like Python `list`) as dictionary keys, which is disallowed because mutating changes the hash."
        ),
        "category": "DSA",
        "interview_type": "Coding",
        "difficulty": "Medium",
        "technology_role": "Algorithms",
    },
    {
        "question_id": "qb-dsa-002",
        "question": "Find the time and space complexity of binary search and explain why it is efficient compared to linear search.",
        "hints": [
            "How much of the search space is discarded after each comparison?",
            "Remember the precondition: the input must be monotonic/sorted.",
        ],
        "expected_answer": (
            "Binary search has **O(log n)** time complexity and **O(1)** space complexity (iterative).\n"
            "Because it compares the target with the middle element of a sorted array and halves the remaining range each step, searching 1,000,000 elements takes at most ~20 comparisons versus up to 1,000,000 for **O(n)** linear search.\n\n"
            "```python\n"
            "def binary_search(nums: list[int], target: int) -> int:\n"
            "    lo, hi = 0, len(nums) - 1\n"
            "    while lo <= hi:\n"
            "        mid = lo + (hi - lo) // 2\n"
            "        if nums[mid] == target:\n"
            "            return mid\n"
            "        if nums[mid] < target:\n"
            "            lo = mid + 1\n"
            "        else:\n"
            "            hi = mid - 1\n"
            "    return -1\n"
            "```"
        ),
        "detailed_explanation": (
            "**Overflow-safe midpoint:** Using `lo + (hi - lo) // 2` prevents integer overflow in fixed-width integer languages like Java/C++.\n"
            "**Common mistake:** Off-by-one infinite loops when updating `lo = mid` instead of `lo = mid + 1`."
        ),
        "category": "DSA",
        "interview_type": "Coding",
        "difficulty": "Easy",
        "technology_role": "Algorithms",
    },
    {
        "question_id": "qb-dsa-003",
        "question": "Compare BFS and DFS graph traversals in terms of memory usage, shortest-path guarantees, and cycle detection.",
        "hints": [
            "Compare Queue (FIFO) vs Stack/Recursion (LIFO).",
            "Which one explores graphs level-by-level?",
        ],
        "expected_answer": (
            "| Dimension | BFS (Breadth-First) | DFS (Depth-First) |\n"
            "| --- | --- | --- |\n"
            "| Data Structure | Queue (FIFO) | Stack / Recursion (LIFO) |\n"
            "| Memory Usage | O(V) width-bounded (high on wide trees) | O(H) height/depth-bounded |\n"
            "| Shortest Path | Guaranteed in unweighted graphs | Not guaranteed |\n"
            "| Best Use Cases | Shortest path, level-order, social hops | Topological sort, cycle detection, backtracking |"
        ),
        "detailed_explanation": (
            "**Cycle Detection:**\n"
            "- In an **undirected graph**, a cycle exists if BFS/DFS sees an already-visited neighbor that isn't the immediate parent.\n"
            "- In a **directed graph**, DFS tracks 3 states (`unvisited`, `visiting_in_stack`, `visited`); seeing a `visiting_in_stack` node proves a back-edge cycle."
        ),
        "category": "DSA",
        "interview_type": "Coding",
        "difficulty": "Medium",
        "technology_role": "Graphs & Trees",
    },
    {
        "question_id": "qb-dsa-004",
        "question": "Explain how Dynamic Programming differs from greedy algorithms and memoization, with an example problem where greedy fails.",
        "hints": [
            "Greedy makes a local choice without looking back; DP evaluates overlapping subproblems.",
            "Try making change for amount 6 using coins [1, 3, 4].",
        ],
        "expected_answer": (
            "**Greedy algorithms** commit to the locally best choice at each step without reconsidering. **Dynamic Programming (DP)** solves problems with *optimal substructure* and *overlapping subproblems* by caching subproblem results (**memoization** = top-down recursion + cache; **tabulation** = bottom-up iterative table).\n\n"
            "**Counterexample where Greedy fails:** Coin Change with `coins = [1, 3, 4]` and `amount = 6`.\n"
            "- Greedy picks `4 + 1 + 1` (3 coins).\n"
            "- DP finds `3 + 3` (**2 coins**).\n\n"
            "```python\n"
            "def coin_change(coins: list[int], amount: int) -> int:\n"
            "    dp = [amount + 1] * (amount + 1)\n"
            "    dp[0] = 0\n"
            "    for a in range(1, amount + 1):\n"
            "        for c in coins:\n"
            "            if a - c >= 0:\n"
            "                dp[a] = min(dp[a], 1 + dp[a - c])\n"
            "    return dp[amount] if dp[amount] <= amount else -1\n"
            "```"
        ),
        "detailed_explanation": (
            "**Complexity:** `O(amount * len(coins))` time and `O(amount)` space.\n"
            "**Rule of thumb:** Always verify the greedy-choice property with a small counterexample before assuming greedy works."
        ),
        "category": "DSA",
        "interview_type": "Coding",
        "difficulty": "Hard",
        "technology_role": "Dynamic Programming",
    },

    # ── HR / BEHAVIORAL ────────────────────────────────────────────────────
    {
        "question_id": "qb-hr-001",
        "question": "Tell me about a challenging technical problem you solved recently and how you approached debugging and resolving it.",
        "hints": [
            "Use the STAR structure: Situation, Task, Action, Result.",
            "Highlight systematic root-cause isolation rather than trial-and-error.",
        ],
        "expected_answer": (
            "**Structured Sample Response (adapt with your real project details):**\n"
            "1) **Situation:** During a feature release, [Service/Component] experienced [symptom, e.g., elevated p95 latency or intermittent failures under concurrent requests].\n"
            "2) **Task:** I owned reproducing the issue, identifying the root cause, and shipping a safe fix without regressions.\n"
            "3) **Action:** I isolated the problem by inspecting logs/metrics, writing a minimal failing test case, and tracing the bottleneck to [root cause, e.g., an unindexed query / race condition]. I evaluated two fixes, chose [chosen solution] for maintainability, and added regression tests.\n"
            "4) **Result:** The fix eliminated the failure mode and improved [measurable metric, e.g., response time or reliability]."
        ),
        "detailed_explanation": (
            "**What interviewers evaluate:**\n"
            "1. Clear problem framing and ownership ('I' vs 'we').\n"
            "2. Disciplined debugging methodology (reproduce -> isolate -> verify).\n"
            "3. Preventive follow-through (monitoring, alerts, or automated tests)."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Easy",
        "technology_role": "Behavioral & STAR",
    },
    {
        "question_id": "qb-hr-002",
        "question": "How do you handle tight deadlines and competing priorities across multiple deliverables in a project?",
        "hints": [
            "Focus on triage, stakeholder communication, and protecting core quality.",
        ],
        "expected_answer": (
            "**Direct Answer:** Prioritize deliverables by user impact, dependency order, and risk:\n"
            "1) **Triage & Scope:** Separate must-have MVP requirements from nice-to-have polish.\n"
            "2) **Communicate Early:** Align with stakeholders on trade-offs and realistic milestones before deadlines slip.\n"
            "3) **De-risk First:** Time-box unknowns and unblock dependent teammates early.\n"
            "4) **Protect Quality:** Keep automated tests and code review gates intact so speed doesn't create rework."
        ),
        "detailed_explanation": (
            "**Common mistake:** Silently working overtime on low-impact tasks or skipping tests, which leads to last-minute production bugs."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Easy",
        "technology_role": "Behavioral & STAR",
    },
    {
        "question_id": "qb-hr-003",
        "question": "Describe a time you disagreed with a teammate or technical lead on an architectural decision. How did you resolve it?",
        "hints": [
            "Show curiosity first, then objective criteria (benchmarks, prototypes, RFCs).",
        ],
        "expected_answer": (
            "**Structured Sample Response:**\n"
            "1) **Situation:** Our team was choosing between [Option A] and [Option B] for [feature/module].\n"
            "2) **Action:** I asked clarifying questions to understand the constraints behind their preference, then built a small benchmark / pros-cons comparison covering latency, complexity, and maintenance cost.\n"
            "3) **Result:** Reviewing the concrete trade-offs together helped us align on the best fit for our timeline, and we documented the decision in an ADR."
        ),
        "detailed_explanation": (
            "**Why this works:** Interviewers look for 'strong opinions, weakly held'—respectful, evidence-driven collaboration and 'disagree and commit' maturity."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Medium",
        "technology_role": "Leadership",
    },
    {
        "question_id": "qb-hr-004",
        "question": "Tell me about a production bug or mistake you made, how you discovered it, and what safeguards you put in place afterward.",
        "hints": [
            "Own the mistake directly, focus on rapid mitigation and systemic prevention.",
        ],
        "expected_answer": (
            "**Structured Sample Response:**\n"
            "1) **Ownership:** Acknowledge the mistake clearly (e.g., an unhandled edge case or missing migration guard) and how monitoring/testing surfaced it.\n"
            "2) **Mitigation:** Explain how you immediately rolled back or patched it to protect users.\n"
            "3) **Safeguards:** Detail the permanent guardrails added—such as integration tests, CI checks, feature flags, or alerting."
        ),
        "detailed_explanation": (
            "**Common mistake:** Saying 'I never really made a major mistake' or blaming QA/teammates."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Medium",
        "technology_role": "Ownership",
    },
    {
        "question_id": "qb-hr-005",
        "question": "Describe a situation where you had to learn an unfamiliar technology stack quickly to deliver a feature on time.",
        "hints": [
            "Describe a repeatable learning loop: official docs -> minimal vertical slice -> peer review.",
        ],
        "expected_answer": (
            "**Direct Answer:** Break rapid ramp-up into four steps:\n"
            "1) Read official architecture docs and existing codebase conventions to build a mental model.\n"
            "2) Build a minimal end-to-end vertical slice early to validate assumptions.\n"
            "3) Request early code review from someone experienced in the stack to catch idiomatic pitfalls.\n"
            "4) Document gotchas for the team while delivering the feature on schedule."
        ),
        "detailed_explanation": (
            "**Why interviewers ask this:** Engineering stacks evolve constantly; adaptability and structured self-learning predict long-term velocity."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Easy",
        "technology_role": "Adaptability",
    },
    {
        "question_id": "qb-hr-006",
        "question": "Give an example of how you mentored a peer or improved your team's engineering practices or code quality.",
        "hints": [
            "Highlight concrete practices (PR templates, linters, test coverage, pair programming) and team-wide impact.",
        ],
        "expected_answer": (
            "**Structured Sample Response:**\n"
            "1) **Situation:** Identify a recurring friction point (e.g., inconsistent PR quality, flaky tests, or onboarding gaps).\n"
            "2) **Action:** Introduced [practice, e.g., automated CI checks, shared component patterns, or structured pair-programming/code-review checklists].\n"
            "3) **Result:** Reduced review turnaround time and improved overall code consistency across the team."
        ),
        "detailed_explanation": (
            "**Tip:** Focus on force-multiplication—helping the whole team move faster and more safely."
        ),
        "category": "HR / Behavioral",
        "interview_type": "Behavioral",
        "difficulty": "Medium",
        "technology_role": "Leadership",
    },

    # ── SYSTEM DESIGN ──────────────────────────────────────────────────────
    {
        "question_id": "qb-sys-001",
        "question": "Design a scalable URL shortener service like Bit.ly supporting 100M daily active users, custom aliases, and click analytics.",
        "hints": [
            "Estimate read/write QPS and short-code length (Base62).",
            "Decouple fast 301/302 redirects from async click-analytics ingestion.",
        ],
        "expected_answer": (
            "**Architecture & Reasoning:**\n"
            "1) **ID & Short-Code Generation:** Use Base62 (`0-9, a-z, A-Z`) on a 64-bit distributed ID (Snowflake or pre-allocated key-range service). 7 Base62 chars yield `62^7 ≈ 3.5 trillion` unique URLs.\n"
            "2) **Storage & Caching:** Store `short_code -> {long_url, user_id, expires_at}` in a horizontally sharded DB (DynamoDB/Postgres). Put **Redis** in front for hot URLs (80/20 rule) to serve `GET /:code` -> `302 Found` in <10ms.\n"
            "3) **Custom Aliases:** Check uniqueness atomically via DB unique constraint.\n"
            "4) **Click Analytics:** Publish redirect events asynchronously to **Kafka** -> stream processor -> OLAP store (ClickHouse) so analytics never slow down redirects."
        ),
        "detailed_explanation": (
            "**301 vs 302 Redirect:**\n"
            "- `301 Moved Permanently` is cached by browsers, reducing server load but hiding repeat clicks from analytics.\n"
            "- `302 Found` routes through your server on each click, enabling accurate real-time analytics."
        ),
        "category": "System Design",
        "interview_type": "System Design",
        "difficulty": "Medium",
        "technology_role": "Distributed Systems",
    },
    {
        "question_id": "qb-sys-002",
        "question": "Design a distributed rate limiter for an API gateway using Redis, comparing token bucket vs sliding window algorithms.",
        "hints": [
            "Why must read-check-increment in Redis be atomic?",
            "Compare burst tolerance vs strict window-edge enforcement.",
        ],
        "expected_answer": (
            "Place the rate limiter at the API Gateway backed by **Redis** using atomic **Lua scripts** (avoiding race conditions between `GET` and `INCR`).\n\n"
            "| Algorithm | Burst Handling | Memory per User | Pros / Cons |\n"
            "| --- | --- | --- | --- |\n"
            "| Token Bucket | Allows controlled bursts up to capacity | O(1) (2 fields: tokens, timestamp) | Smooth refill, memory-efficient |\n"
            "| Sliding Window Counter | Prevents 2x boundary spikes | O(1) (2 counters: prev + curr window) | Accurate & low memory |\n"
            "| Sliding Window Log | Exact per-timestamp precision | O(N) timestamps in Redis ZSET | High memory at large scale |\n\n"
            "Return `429 Too Many Requests` with `Retry-After` and `X-RateLimit-Remaining` headers."
        ),
        "detailed_explanation": (
            "**Failure Mode:** Decide **fail-open** (allow traffic if Redis is down, prioritizing availability) vs **fail-closed** (block traffic, prioritizing DDoS protection)."
        ),
        "category": "System Design",
        "interview_type": "System Design",
        "difficulty": "Hard",
        "technology_role": "Distributed Systems",
    },
    {
        "question_id": "qb-sys-003",
        "question": "Design a real-time notification system supporting push, email, and in-app delivery with at-least-once guarantees.",
        "hints": [
            "Decouple producers from third-party provider latency using queues.",
            "How do you prevent duplicate notifications on retries?",
        ],
        "expected_answer": (
            "1) **Ingestion API:** Validates payload, checks user notification preferences & opt-outs, persists notification record, and assigns an **idempotency key**.\n"
            "2) **Channel Routing via Queue (Kafka/SQS):** Separate topics/queues for Push (APNs/FCM), Email (SES/SendGrid), and In-App (WebSocket gateway) so a slow email provider never blocks real-time push.\n"
            "3) **Reliability:** Channel workers use exponential backoff retries, **Dead Letter Queues (DLQ)** for poison messages, and deduplicate on `idempotency_key` before external dispatch."
        ),
        "detailed_explanation": (
            "**Key trade-off:** At-least-once delivery is achieved via queue acknowledgments after provider success; idempotency keys minimize user-facing duplicates."
        ),
        "category": "System Design",
        "interview_type": "System Design",
        "difficulty": "Medium",
        "technology_role": "Backend Architecture",
    },
    {
        "question_id": "qb-sys-004",
        "question": "How would you design a collaborative real-time document editor or live coding workspace with low-latency synchronization?",
        "hints": [
            "Think about concurrent edits from two users on the same line.",
            "Compare Operational Transformation (OT) vs CRDTs.",
        ],
        "expected_answer": (
            "1) **Transport:** Persistent **WebSockets** connecting clients to collaboration servers, backed by **Redis Pub/Sub** to fan out edits across server instances.\n"
            "2) **Conflict Resolution:** Use **CRDTs** (Conflict-free Replicated Data Types, e.g., Yjs/Automerge) for decentralized convergence or **OT** (Operational Transformation) with a central sequence authority so concurrent keystrokes never corrupt document state.\n"
            "3) **Persistence:** Append operations to an ordered log and periodically compact snapshots to object storage/DB for fast document reload."
        ),
        "detailed_explanation": (
            "**Presence & Cursors:** Ephemeral cursor positions travel over WebSockets without persisting to the DB, keeping storage overhead minimal."
        ),
        "category": "System Design",
        "interview_type": "System Design",
        "difficulty": "Hard",
        "technology_role": "Distributed Systems",
    },
    {
        "question_id": "qb-sys-005",
        "question": "Explain caching strategies (cache-aside, write-through, write-behind) and how you prevent cache stampedes.",
        "hints": [
            "Consider what happens when a hot key expires and 1,000 requests hit the DB simultaneously.",
        ],
        "expected_answer": (
            "| Strategy | Read / Write Path | Trade-off |\n"
            "| --- | --- | --- |\n"
            "| Cache-Aside | App checks cache; on miss loads DB & populates cache | Simple, resilient; brief stale/miss penalty |\n"
            "| Write-Through | App writes cache + DB synchronously | Strong consistency; higher write latency |\n"
            "| Write-Behind | App writes cache; async batch flushes to DB | Ultra-fast writes; risk of data loss on crash |\n\n"
            "**Preventing Cache Stampedes:**\n"
            "1) **Singleflight / Mutex Lock:** Only one request recomputes a missed key while others wait or serve stale.\n"
            "2) **Jittered TTLs:** Add random jitter to expiration times so keys don't expire together.\n"
            "3) **Probabilistic Early Expiration:** Refresh hot keys slightly before TTL expiry."
        ),
        "detailed_explanation": (
            "**Real-world example:** High-traffic product pages use cache-aside with Redis + jittered TTLs and singleflight coalescing."
        ),
        "category": "System Design",
        "interview_type": "System Design",
        "difficulty": "Medium",
        "technology_role": "Caching & Redis",
    },

    # ── RESUME / GITHUB / PROJECT BASELINE ─────────────────────────────────
    {
        "question_id": "qb-res-001",
        "question": "Walk me through the most impactful technical project on your resume, focusing on your individual contributions and measurable outcomes.",
        "hints": [
            "Keep the intro to 30 seconds, then dive into your specific engineering ownership.",
        ],
        "expected_answer": (
            "**Direct Answer Framework:**\n"
            "1) **Context:** State the problem, target users, and core stack in 2 sentences.\n"
            "2) **Individual Ownership:** Detail the exact components you built (e.g., API endpoints, database schema, caching, or UI state) and one difficult technical trade-off.\n"
            "3) **Verified Outcome:** Share concrete results observed in testing or production (latency, accuracy, throughput, or reliability)."
        ),
        "detailed_explanation": (
            "**Common mistake:** Spending 4 minutes summarizing what the whole team built without clarifying your own code and decisions."
        ),
        "category": "Resume Based",
        "interview_type": "Behavioral",
        "difficulty": "Easy",
        "technology_role": "Resume Deep Dive",
    },
    {
        "question_id": "qb-res-002",
        "question": "Which technology listed on your resume are you most confident in, and what is a subtle pitfall or limitation of using it in production?",
        "hints": [
            "Pick a primary skill and discuss a real operational edge case (e.g., memory, concurrency, or scaling).",
        ],
        "expected_answer": (
            "**Direct Answer Example (Python/FastAPI or React):**\n"
            "- **FastAPI / Python:** Async endpoints excel at I/O concurrency, but blocking synchronous calls (like un-offloaded CPU work or sync DB drivers) inside `async def` routes block the entire event loop. Mitigation: offload blocking work to thread/process pools or use true async drivers.\n"
            "- **React:** Unmemoized context values or unstable inline props at top-level providers can trigger cascading re-renders across large trees. Mitigation: split contexts, memoize selectors, and profile with React DevTools."
        ),
        "detailed_explanation": (
            "**Why this matters:** Knowing *limitations* of your favorite tool proves real production experience rather than tutorial familiarity."
        ),
        "category": "Resume Based",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Resume Deep Dive",
    },
    {
        "question_id": "qb-git-001",
        "question": "Walk through the folder structure and module boundaries of your primary GitHub repository. Why did you organize it that way?",
        "hints": [
            "Explain separation between routes/controllers, domain services, models, and UI.",
        ],
        "expected_answer": (
            "**Direct Answer:** A maintainable repository separates concerns into clear layers:\n"
            "1) **Transport / Routers:** Request parsing, auth guards, and HTTP status mapping.\n"
            "2) **Services / Domain Logic:** Pure business rules and orchestration, decoupled from HTTP so they can be unit-tested directly.\n"
            "3) **Models / Repositories:** Database schemas and query helpers.\n"
            "4) **Frontend Components vs Services:** Reusable UI components separated from API client modules."
        ),
        "detailed_explanation": (
            "**Benefit:** Clear boundaries prevent circular imports and make swapping a database or external API straightforward."
        ),
        "category": "GitHub Based",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Code Architecture",
    },
    {
        "question_id": "qb-git-002",
        "question": "How do you manage code quality, automated testing, and pull request reviews in your GitHub workflow?",
        "hints": [
            "Cover branch protection, CI checks, and review criteria.",
        ],
        "expected_answer": (
            "**Direct Answer:** Enforce quality through automated gates and disciplined PR habits:\n"
            "1) **Small, Focused PRs** against protected `main` branches.\n"
            "2) **Automated CI:** Run linters, type/build checks, and unit/integration tests on every push.\n"
            "3) **Review Focus:** Check edge cases, error handling, security, and maintainability—not just formatting."
        ),
        "detailed_explanation": (
            "**Tip:** Automated formatting/linting removes style bikeshedding from PR reviews so humans focus on architecture and correctness."
        ),
        "category": "GitHub Based",
        "interview_type": "Technical",
        "difficulty": "Easy",
        "technology_role": "Git & CI/CD",
    },
    {
        "question_id": "qb-proj-001",
        "question": "If your flagship project had to scale to 10x its current traffic tomorrow, what would break first and how would you re-architect it?",
        "hints": [
            "Look at single-instance bottlenecks: DB connections, synchronous heavy tasks, and uncached reads.",
        ],
        "expected_answer": (
            "**Direct Answer:** Typically, the first bottlenecks at 10x load are:\n"
            "1) **Database Reads & Connection Limits:** Add composite indexes, connection pooling (PgBouncer), read replicas, and Redis caching for hot queries.\n"
            "2) **Synchronous Heavy Work:** Move slow AI/file/email jobs onto background worker queues (Celery/Redis/SQS).\n"
            "3) **Stateless App Scaling:** Keep session/cache state external in Redis so multiple app replicas scale horizontally behind a load balancer."
        ),
        "detailed_explanation": (
            "**Observability first:** Always instrument p95/p99 latency and DB slow-query logs before optimizing blindly."
        ),
        "category": "Project Based",
        "interview_type": "System Design",
        "difficulty": "Hard",
        "technology_role": "Architecture",
    },
    {
        "question_id": "qb-proj-002",
        "question": "Describe a key database or API design trade-off you made in one of your projects and what you would do differently today.",
        "hints": [
            "Explain the original constraint, the chosen trade-off, and the concrete improvement.",
        ],
        "expected_answer": (
            "**Direct Answer:** A common real-world trade-off is choosing **offset pagination** or **JSON blob columns** for fast initial delivery, then evolving to **cursor-based pagination** and **indexed relational columns** once dataset size grows so filtering and sorting remain fast under scale."
        ),
        "detailed_explanation": (
            "**Why cursor pagination wins at scale:** `OFFSET 10000` forces the DB to scan and discard 10,000 rows, whereas `WHERE id > last_seen_id LIMIT 20` uses an index seek in O(log n)."
        ),
        "category": "Project Based",
        "interview_type": "Technical",
        "difficulty": "Medium",
        "technology_role": "Full-Stack",
    },
]


# Exact solutions for the coding sandbox repository problems
_SANDBOX_PROBLEM_SOLUTIONS: Dict[str, Dict[str, Any]] = {
    "two-sum": {
        "hints": [
            "A brute-force nested loop takes O(n^2). Can you trade O(n) space to look up the complement in O(1)?",
            "As you iterate through `nums`, check if `target - num` has already been seen in a hash map.",
        ],
        "expected_answer": (
            "Use a single-pass **hash map** (`seen: value -> index`) to look up `target - num` in O(1) time.\n\n"
            "```python\n"
            "def twoSum(nums: list[int], target: int) -> list[int]:\n"
            "    seen = {}\n"
            "    for i, num in enumerate(nums):\n"
            "        comp = target - num\n"
            "        if comp in seen:\n"
            "            return [seen[comp], i]\n"
            "        seen[num] = i\n"
            "    return []\n"
            "```\n\n"
            "**Complexity:** Time `O(n)`, Space `O(n)`."
        ),
        "detailed_explanation": (
            "**Step-by-step:**\n"
            "1. Checking `comp in seen` *before* inserting `seen[num] = i` guarantees we never use the same element twice (even when `target = 2 * num`).\n"
            "2. **Common mistake:** Sorting the array loses original indices unless you store `(value, original_index)` pairs (which also increases time to `O(n log n)`)."
        ),
    },
    "reverse-linked-list": {
        "hints": [
            "Keep three pointers (`prev`, `curr`, `nxt`) so you don't lose the rest of the list when reversing `curr.next`.",
        ],
        "expected_answer": (
            "Reverse pointers iteratively in-place using `prev` and `curr`:\n\n"
            "```python\n"
            "def reverseList(head):\n"
            "    prev, curr = None, head\n"
            "    while curr:\n"
            "        nxt = curr.next\n"
            "        curr.next = prev\n"
            "        prev = curr\n"
            "        curr = nxt\n"
            "    return prev\n"
            "```\n\n"
            "**Complexity:** Time `O(n)`, Space `O(1)`."
        ),
        "detailed_explanation": (
            "**Why save `nxt` first:** Overwriting `curr.next = prev` breaks the forward link; saving `nxt = curr.next` preserves traversal.\n"
            "**Follow-up:** A recursive version takes `O(n)` call-stack space."
        ),
    },
    "longest-substring-without-repeating-characters": {
        "hints": [
            "Maintain a sliding window `[left, right]` with a map of each character's last seen index.",
            "When you see a duplicate inside the current window, jump `left` directly past its previous index.",
        ],
        "expected_answer": (
            "Use a **Sliding Window** with a `last_seen` dictionary:\n\n"
            "```python\n"
            "def lengthOfLongestSubstring(s: str) -> int:\n"
            "    last_seen = {}\n"
            "    left = best = 0\n"
            "    for right, ch in enumerate(s):\n"
            "        if ch in last_seen and last_seen[ch] >= left:\n"
            "            left = last_seen[ch] + 1\n"
            "        last_seen[ch] = right\n"
            "        best = max(best, right - left + 1)\n"
            "    return best\n"
            "```\n\n"
            "**Complexity:** Time `O(n)`, Space `O(min(n, charset))`."
        ),
        "detailed_explanation": (
            "**Key guard:** `last_seen[ch] >= left` ensures we never move `left` backward for characters seen before the current window.\n"
            "**Common mistake:** Resetting the window to `right` instead of `last_seen[ch] + 1` (fails on `'abba'`)."
        ),
    },
}


# Topic-grounded algorithmic solutions for DSA Catalogue items
_TOPIC_SOLUTIONS: Dict[str, Dict[str, Any]] = {
    "Arrays & Hash Maps": {
        "hints": [
            "Check if storing seen values, frequencies, or prefix sums in a hash map eliminates a nested loop.",
            "Verify edge cases: empty array, duplicates, and negative numbers.",
        ],
        "expected_answer": (
            "Most **Arrays & Hash Maps** problems optimize from `O(n^2)` brute force to **`O(n)` time, `O(n)` space** by indexing elements or prefix sums in a hash map for `O(1)` lookups:\n\n"
            "```python\n"
            "# Canonical Prefix-Sum / Frequency Map Pattern\n"
            "def solve_with_map(nums: list[int], target: int) -> int:\n"
            "    counts = {0: 1}\n"
            "    prefix = ans = 0\n"
            "    for x in nums:\n"
            "        prefix += x\n"
            "        ans += counts.get(prefix - target, 0)\n"
            "        counts[prefix] = counts.get(prefix, 0) + 1\n"
            "    return ans\n"
            "```"
        ),
        "detailed_explanation": (
            "**Why it works:** Recording state in a hash map turns repeated linear scans into constant-time queries.\n"
            "**Common mistakes:** Forgetting to initialize base state (like `counts[0] = 1`) or mutating keys."
        ),
    },
    "Two Pointers": {
        "hints": [
            "Consider sorting or exploiting existing order so two indices (`left`, `right`) can move monotonically.",
        ],
        "expected_answer": (
            "Use **Two Pointers** (`left = 0`, `right = n - 1` or fast/slow pointers) to achieve **`O(n)` time** (or `O(n log n)` if sorting first) and **`O(1)` extra space**:\n\n"
            "```python\n"
            "def two_pointers_pair(nums: list[int], target: int) -> bool:\n"
            "    nums.sort()\n"
            "    l, r = 0, len(nums) - 1\n"
            "    while l < r:\n"
            "        s = nums[l] + nums[r]\n"
            "        if s == target:\n"
            "            return True\n"
            "        if s < target:\n"
            "            l += 1\n"
            "        else:\n"
            "            r -= 1\n"
            "    return False\n"
            "```"
        ),
        "detailed_explanation": (
            "**Core invariant:** Moving `l` right strictly increases the sum; moving `r` left strictly decreases it, so no valid pair is skipped."
        ),
    },
    "Sliding Window": {
        "hints": [
            "Expand the right pointer to include new elements; shrink the left pointer only when the window invariant breaks.",
        ],
        "expected_answer": (
            "Maintain a dynamic **Sliding Window** `[left, right]` in **`O(n)` time** (each element enters and leaves the window at most once):\n\n"
            "```python\n"
            "def max_window(nums: list[int], k: int) -> int:\n"
            "    left = curr = best = 0\n"
            "    for right, val in enumerate(nums):\n"
            "        curr += val\n"
            "        while curr > k and left <= right:\n"
            "            curr -= nums[left]\n"
            "            left += 1\n"
            "        best = max(best, right - left + 1)\n"
            "    return best\n"
            "```"
        ),
        "detailed_explanation": (
            "**When Sliding Window applies:** Contiguous subarray/substring problems with a monotonic constraint (e.g., positive numbers or distinct character counts)."
        ),
    },
    "Binary Search": {
        "hints": [
            "Identify a monotonic predicate `is_valid(mid)` to binary search either on indices or the answer space.",
        ],
        "expected_answer": (
            "Apply **Binary Search** to reduce search time from `O(n)` to **`O(log n)`** (or `O(n log R)` when searching an answer range):\n\n"
            "```python\n"
            "def lower_bound(nums: list[int], target: int) -> int:\n"
            "    lo, hi = 0, len(nums)\n"
            "    while lo < hi:\n"
            "        mid = lo + (hi - lo) // 2\n"
            "        if nums[mid] < target:\n"
            "            lo = mid + 1\n"
            "        else:\n"
            "            hi = mid\n"
            "    return lo\n"
            "```"
        ),
        "detailed_explanation": (
            "**Key tip:** Define half-open `[lo, hi)` or closed `[lo, hi]` bounds consistently to avoid off-by-one infinite loops."
        ),
    },
    "Dynamic Programming": {
        "hints": [
            "Define the DP state `dp[i]` clearly, write the recurrence transition, and initialize base cases.",
        ],
        "expected_answer": (
            "Model the problem with **Dynamic Programming** by caching overlapping subproblems:\n\n"
            "```python\n"
            "def solve_dp(nums: list[int]) -> int:\n"
            "    prev2 = prev1 = 0\n"
            "    for x in nums:\n"
            "        prev2, prev1 = prev1, max(prev1, prev2 + x)\n"
            "    return prev1\n"
            "```\n\n"
            "**Complexity:** `O(n)` time, `O(1)` space with rolling state compression."
        ),
        "detailed_explanation": (
            "**Step-by-step:** Start with top-down memoization (`@lru_cache`), then convert to bottom-up tabulation and compress dimensions if only the previous 1–2 rows are needed."
        ),
    },
    "SQL & Databases": {
        "hints": [
            "Consider window functions (`ROW_NUMBER()`, `RANK()`), `GROUP BY` + `HAVING`, and proper `JOIN` types.",
        ],
        "expected_answer": (
            "Use declarative **SQL** with `JOIN`s, aggregations, or window functions to compute results in a single pass:\n\n"
            "```sql\n"
            "WITH ranked AS (\n"
            "  SELECT id, department_id, salary,\n"
            "         DENSE_RANK() OVER (PARTITION BY department_id ORDER BY salary DESC) AS rnk\n"
            "  FROM employees\n"
            ")\n"
            "SELECT id, department_id, salary FROM ranked WHERE rnk <= 3;\n"
            "```"
        ),
        "detailed_explanation": (
            "**Common mistake:** Filtering window functions inside `WHERE` (must use a CTE/subquery first because `WHERE` runs before `SELECT` window evaluation)."
        ),
    },
}

_DEFAULT_DSA_SOLUTION: Dict[str, Any] = {
    "hints": [
        "Start by stating a clear brute-force solution and identify the repeated work.",
        "Select the appropriate data structure (stack, queue, heap, tree, or graph) to optimize the bottleneck.",
    ],
    "expected_answer": (
        "Optimize from brute-force by matching the problem structure to its core algorithmic pattern:\n\n"
        "```python\n"
        "from collections import deque\n\n"
        "def bfs_shortest_path(adj: dict, start, target) -> int:\n"
        "    q = deque([(start, 0)])\n"
        "    visited = {start}\n"
        "    while q:\n"
        "        node, dist = q.popleft()\n"
        "        if node == target:\n"
        "            return dist\n"
        "        for nxt in adj.get(node, []):\n"
        "            if nxt not in visited:\n"
        "                visited.add(nxt)\n"
        "                q.append((nxt, dist + 1))\n"
        "    return -1\n"
        "```\n\n"
        "**Complexity:** `O(V + E)` time and `O(V)` space."
    ),
    "detailed_explanation": (
        "**Execution checklist:**\n"
        "1. Validate base cases (empty input, single element, disconnected components).\n"
        "2. Track visited state before enqueuing to avoid duplicate work.\n"
        "3. State exact Time and Space complexity in terms of input bounds."
    ),
}


def _solution_for_dsa_topic(topic: Optional[str]) -> Dict[str, Any]:
    t = (topic or "").strip()
    if t in _TOPIC_SOLUTIONS:
        return _TOPIC_SOLUTIONS[t]
    t_low = t.lower()
    for k, v in _TOPIC_SOLUTIONS.items():
        if k.lower() in t_low or t_low in k.lower():
            return v
    return _DEFAULT_DSA_SOLUTION


def _normalize_category_from_item(mode_or_cat: str) -> str:
    m = (mode_or_cat or "").lower()
    if "dsa" in m or "coding" in m or "algo" in m or "leetcode" in m or "hackerrank" in m:
        return "DSA"
    if "github" in m or "repo" in m:
        return "GitHub Based"
    if "resume" in m:
        return "Resume Based"
    if "project" in m:
        return "Project Based"
    if "behavior" in m or "star" in m or "hr" in m:
        return "HR / Behavioral"
    if "system" in m or "arch" in m or "design" in m:
        return "System Design"
    return "Technical"


def _build_personalized_questions(db: Session, current_user: User) -> Dict[str, Any]:
    """
    Generate personalized practice questions strictly from real DB records for current_user.
    Never fabricates profile evidence, company names, or fake interview histories.
    """
    items: List[Dict[str, Any]] = []
    seen_ids = set()

    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == current_user.id).first()
    resume = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.id.desc())
        .first()
    )
    parsed_resume = None
    if resume:
        parsed_resume = db.query(ParsedResume).filter(ParsedResume.resume_id == resume.id).first()

    gh_profile = db.query(GitHubProfile).filter(GitHubProfile.user_id == current_user.id).first()
    gh_repos: List[GitHubRepository] = []
    if gh_profile:
        gh_repos = (
            db.query(GitHubRepository)
            .filter(GitHubRepository.github_profile_id == gh_profile.id)
            .order_by(GitHubRepository.stars.desc(), GitHubRepository.updated_at.desc())
            .limit(5)
            .all()
        )

    lc_profile = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == current_user.id).first()
    hr_profile = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == current_user.id).first()

    resume_skills: List[str] = []
    resume_projects: List[Any] = []
    if parsed_resume:
        if isinstance(parsed_resume.skills, list):
            resume_skills = [str(s).strip() for s in parsed_resume.skills if s]
        elif isinstance(parsed_resume.skills, dict):
            for v in parsed_resume.skills.values():
                if isinstance(v, list):
                    resume_skills.extend([str(s).strip() for s in v if s])
        if isinstance(parsed_resume.projects, list):
            resume_projects = parsed_resume.projects

    if not resume_skills and profile and isinstance(profile.skills, list):
        resume_skills = [str(s).strip() for s in profile.skills if s]
    if not resume_projects and profile and isinstance(profile.projects, list):
        resume_projects = profile.projects

    # 1. Project-Based Personalized Practice Questions (from real ParsedResume)
    ignored_headings = {"project", "projects", "summary", "experience", "education", "skills", "certifications"}
    for idx, proj in enumerate(resume_projects[:6]):
        proj_name = proj.get("name") or proj.get("title") if isinstance(proj, dict) else str(proj)
        if not proj_name:
            continue
        proj_clean = proj_name.strip().lstrip("•-* ").strip()
        if len(proj_clean) < 4 or proj_clean.lower() in ignored_headings:
            continue
        proj_name = proj_clean[:100]
        qid = f"pers-proj-{idx + 1}"
        if qid not in seen_ids:
            seen_ids.add(qid)
            primary_tech = resume_skills[0] if resume_skills else "Full-Stack"
            items.append({
                "question_id": qid,
                "question": f"In your project '{proj_name}', what were the key architectural decisions, data flow bottlenecks, and how did you validate correctness?",
                "hints": [
                    f"Identify the core components in '{proj_name}' (client/API/storage) and why you chose that architecture.",
                    "Pinpoint the slowest or highest-risk operation and explain how you tested or validated edge cases.",
                ],
                "expected_answer": (
                    f"A complete architectural answer for **'{proj_name}'** covers three concrete areas grounded in your implementation:\n"
                    f"1) **System Boundaries & Stack ({primary_tech}):** Separating request/UI handling from business logic and persistence keeps modules independently testable.\n"
                    "2) **Data Flow & Bottleneck Mitigation:** Bound expensive operations (such as model inference, external API calls, or database queries) with input validation, indexes, caching, or asynchronous processing.\n"
                    "3) **Correctness Validation:** Verify end-to-end behavior with automated unit/integration tests, explicit error handling for malformed inputs, and reproducible test cases."
                ),
                "detailed_explanation": (
                    "**Why interviewers ask project deep-dives:**\n"
                    "1. They test whether you understand *why* your architecture works—not just which libraries you imported.\n"
                    "2. **Common mistake:** Reciting feature lists instead of explaining data flow, failure modes, and trade-offs."
                ),
                "category": "Project Based",
                "interview_type": "Personalized",
                "difficulty": "Medium",
                "technology_role": primary_tech,
                "is_personalized": True,
                "personalization_source": "Resume",
                "evidence_label": f"Resume Project: {proj_name}",
                "source_classification": SOURCE_AI_GENERATED,
                "verification_status": "generated",
                "source_title": "CareerVerse AI Resume-Grounded Practice",
                "source_url": None,
                "source_platform": "CareerVerse AI",
                "company": None,
                "interview_role": primary_tech,
                "interview_date": None,
            })

    # 2. Resume Skills Question (from real ParsedResume)
    if resume_skills:
        top_skills = ", ".join(resume_skills[:3])
        qid = "pers-resume-skills-1"
        seen_ids.add(qid)
        items.append({
            "question_id": qid,
            "question": f"Your resume highlights {top_skills}. Walk through a real production or project scenario where you combined these technologies and handled failure cases.",
            "hints": [
                f"Trace a single request across {top_skills} from input to persistence.",
                "Explain what happens when one layer times out, throws an exception, or receives invalid data.",
            ],
            "expected_answer": (
                f"When combining **{top_skills}** in a full-stack workflow:\n"
                "1) **Interface Contract:** Define strict request/response schemas (e.g., Pydantic/TypeScript validation) at the API boundary so invalid payloads fail fast with `400/422`.\n"
                "2) **Failure Isolation:** Wrap external calls and database transactions with timeouts, explicit exception handling, and atomic rollbacks so partial writes do not corrupt state.\n"
                "3) **Observability:** Log structured error context without leaking stack traces or secrets to the client."
            ),
            "detailed_explanation": (
                "**Key principle:** Production readiness is measured by how cleanly your stack degrades under bad inputs, network timeouts, and partial failures."
            ),
            "category": "Resume Based",
            "interview_type": "Personalized",
            "difficulty": "Medium",
            "technology_role": resume_skills[0],
            "is_personalized": True,
            "personalization_source": "Resume",
            "evidence_label": f"Resume Skills: {top_skills}",
            "source_classification": SOURCE_AI_GENERATED,
            "verification_status": "generated",
            "source_title": "CareerVerse AI Resume-Grounded Practice",
            "source_url": None,
            "source_platform": "CareerVerse AI",
            "company": None,
            "interview_role": resume_skills[0],
            "interview_date": None,
        })

    # 3. GitHub Repository Questions (from real GitHubRepository records)
    for repo in gh_repos[:3]:
        lang = repo.language or "Software Engineering"
        qid = f"pers-gh-{repo.id}"
        if qid not in seen_ids:
            seen_ids.add(qid)
            items.append({
                "question_id": qid,
                "question": f"Looking at your GitHub repository '{repo.name}' ({lang}), how did you structure its core modules, error handling, and state/data persistence?",
                "hints": [
                    f"Start from the entry point of '{repo.name}' and trace how modules depend on each other.",
                    "Describe how invalid inputs or runtime errors are caught and surfaced.",
                ],
                "expected_answer": (
                    f"For **'{repo.name}'** ({lang}):\n"
                    "1) **Module Structure:** Entry-point handlers delegate core logic to focused helper modules/services, preventing tight coupling between UI/transport and computation.\n"
                    "2) **Error Handling:** Guard boundary inputs, validate edge cases (empty/null/out-of-range), and surface clear error states rather than failing silently.\n"
                    "3) **State & Persistence:** Keep transient UI/runtime state separate from persisted records so state transitions remain predictable and debuggable."
                ),
                "detailed_explanation": (
                    f"**Repository Context:** Grounded directly in your connected GitHub repository `{repo.name}`"
                    + (f" ({repo.url})." if repo.url else ".")
                ),
                "category": "GitHub Based",
                "interview_type": "Personalized",
                "difficulty": "Medium",
                "technology_role": lang,
                "is_personalized": True,
                "personalization_source": "GitHub",
                "evidence_label": f"GitHub Repo: {repo.name}",
                "source_classification": SOURCE_AI_GENERATED,
                "verification_status": "generated",
                "source_title": f"GitHub Repository: {repo.name}",
                "source_url": repo.url or None,
                "source_platform": "GitHub",
                "company": None,
                "interview_role": lang,
                "interview_date": None,
            })

    # 4. LeetCode / HackerRank Revision Queue (from real CandidateProblemStatus)
    revising_statuses = (
        db.query(CandidateProblemStatus, PlatformProblemCatalogue)
        .join(PlatformProblemCatalogue, CandidateProblemStatus.problem_id == PlatformProblemCatalogue.id)
        .filter(
            CandidateProblemStatus.user_id == current_user.id,
            CandidateProblemStatus.revision_status == "Revising",
        )
        .limit(3)
        .all()
    )
    for st, prob in revising_statuses:
        qid = f"pers-dsa-rev-{prob.id}"
        if qid not in seen_ids:
            seen_ids.add(qid)
            sol = _solution_for_dsa_topic(prob.topic)
            items.append({
                "question_id": qid,
                "title": prob.title,
                "question": f"Solve & explain '{prob.title}' ({prob.platform} • {prob.topic}). Discuss brute-force vs optimal time and space complexity.",
                "hints": sol["hints"],
                "expected_answer": sol["expected_answer"],
                "detailed_explanation": sol["detailed_explanation"],
                "category": "DSA",
                "interview_type": "Personalized",
                "difficulty": prob.difficulty or "Medium",
                "technology_role": prob.topic or "Algorithms",
                "is_personalized": True,
                "personalization_source": prob.platform,
                "evidence_label": f"{prob.platform} Revision Queue",
                "source_classification": SOURCE_COMMON,
                "verification_status": "unverified",
                "source_title": f"{prob.platform}: {prob.title}",
                "source_url": prob.url or None,
                "source_platform": prob.platform,
                "company": None,
                "interview_role": prob.topic or "Algorithms",
                "interview_date": None,
                "requires_code": True,
                "problem_slug": prob.slug,
                "platform": prob.platform,
                "url": prob.url,
            })

    # 5. Past CareerVerse Mock Interview Low-Score Revision Questions
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == current_user.id)
        .order_by(InterviewSession.created_at.desc())
        .limit(10)
        .all()
    )
    target_role = None
    for s in sessions:
        if not target_role and s.target_role:
            target_role = s.target_role
        if isinstance(s.transcript, list):
            for idx, entry in enumerate(s.transcript):
                if not isinstance(entry, dict):
                    continue
                ev = entry.get("evaluation") or {}
                score = ev.get("score") if isinstance(ev, dict) else None
                q_obj = entry.get("question") or {}
                q_text = q_obj.get("question") if isinstance(q_obj, dict) else ""
                if score is not None and isinstance(score, (int, float)) and score < 7 and q_text:
                    qid = f"pers-hist-{s.session_id[:8]}-{idx}"
                    if qid not in seen_ids:
                        seen_ids.add(qid)
                        cat = _normalize_category_from_item(q_obj.get("category") or s.interview_mode or "technical")
                        missing_pts = ev.get("missing_elements") or [] if isinstance(ev, dict) else []
                        feedback_txt = ev.get("feedback") or ev.get("improvement_suggestions") or "" if isinstance(ev, dict) else ""
                        ideal_ans = ev.get("ideal_answer") or ev.get("model_answer") or "" if isinstance(ev, dict) else ""
                        topic_label = q_obj.get("topic") or s.target_role or cat
                        dsa_sol = _solution_for_dsa_topic(topic_label) if cat == "DSA" else None

                        expected = ideal_ans or (dsa_sol["expected_answer"] if dsa_sol else (
                            f"A complete answer for **{topic_label}** directly defines the core mechanism, explains the key architectural or algorithmic trade-offs, and supports the reasoning with a concrete example"
                            + (f" covering: {'; '.join(str(m) for m in missing_pts[:3])}." if missing_pts else ".")
                        ))
                        items.append({
                            "question_id": qid,
                            "question": q_text,
                            "hints": [
                                f"Focus on the core mechanism behind {topic_label} before jumping into details.",
                                *(
                                    [f"Make sure to address: {str(m)}" for m in missing_pts[:2]]
                                    if missing_pts
                                    else ["Include a concrete example and discuss trade-offs."]
                                ),
                            ],
                            "expected_answer": expected,
                            "detailed_explanation": (
                                (f"**Previous Session Feedback ({score}/10):** {feedback_txt}\n\n" if feedback_txt else "")
                                + (dsa_sol["detailed_explanation"] if dsa_sol else "**Revision Goal:** Re-practise this prompt in Interview Studio and verify you cover all missing elements clearly.")
                            ),
                            "category": cat,
                            "interview_type": "Personalized",
                            "difficulty": (q_obj.get("difficulty") or "Medium").capitalize(),
                            "technology_role": topic_label,
                            "is_personalized": True,
                            "personalization_source": "Past Mock Interview",
                            "evidence_label": f"Mock Interview Score: {score}/10",
                            "source_classification": SOURCE_AI_GENERATED,
                            "verification_status": "generated",
                            "source_title": f"CareerVerse AI Mock Session ({s.session_id[:8]})",
                            "source_url": None,
                            "source_platform": "CareerVerse AI",
                            "company": None,
                            "interview_role": s.target_role or topic_label,
                            "interview_date": s.created_at.strftime("%Y-%m-%d") if s.created_at else None,
                            "last_score": score,
                        })
                        if len(items) >= 16:
                            break

    summary = {
        "has_resume": bool(parsed_resume or (profile and (profile.skills or profile.projects))),
        "has_github": bool(gh_repos),
        "has_leetcode": bool(lc_profile),
        "has_hackerrank": bool(hr_profile),
        "target_role": target_role,
        "personalized_count": len(items),
    }
    return {"items": items, "summary": summary}


def get_question_bank(
    db: Session,
    current_user: User,
    search: Optional[str] = None,
    interview_type: Optional[str] = None,
    category: Optional[str] = None,
    difficulty: Optional[str] = None,
    technology: Optional[str] = None,
    source_classification: Optional[str] = None,
    company: Optional[str] = None,
    personalized_only: bool = False,
    bookmarked_only: bool = False,
) -> Dict[str, Any]:
    saved_rows = db.query(SavedQuestion).filter(SavedQuestion.user_id == current_user.id).all()
    bookmarked_ids = {row.question_id for row in saved_rows}

    all_questions: List[Dict[str, Any]] = []
    seen_q_texts = set()

    # 1. Personalized questions (strictly grounded in real user evidence)
    pers = _build_personalized_questions(db, current_user)
    for item in pers["items"]:
        key = item["question"].strip().lower()
        if key not in seen_q_texts:
            seen_q_texts.add(key)
            item["answer"] = item["expected_answer"]
            item["is_bookmarked"] = item["question_id"] in bookmarked_ids
            all_questions.append(item)

    # 2. Core General Interview Question Bank (Common Interview Preparation Questions)
    for q in _CORE_GENERAL_QUESTIONS:
        key = q["question"].strip().lower()
        if key not in seen_q_texts:
            seen_q_texts.add(key)
            all_questions.append({
                **q,
                "answer": q["expected_answer"],
                "is_personalized": False,
                "personalization_source": None,
                "evidence_label": "Common Preparation Bank",
                "source_classification": SOURCE_COMMON,
                "verification_status": "unverified",
                "source_title": "CareerVerse Curated Preparation Bank",
                "source_url": None,
                "source_platform": "CareerVerse Curated Bank",
                "company": None,
                "interview_role": q["technology_role"],
                "interview_date": None,
                "is_bookmarked": q["question_id"] in bookmarked_ids,
            })

    # 3. Real Coding Problems from sandbox problem_repository (with exact solutions)
    try:
        public_coding = list_public_problems()
        for cp in public_coding:
            qid = f"code-{cp.problem_id}"
            qtext = f"{cp.title}: {cp.description}"
            key = qtext.strip().lower()
            if key not in seen_q_texts:
                seen_q_texts.add(key)
                sol = _SANDBOX_PROBLEM_SOLUTIONS.get(cp.problem_id) or _solution_for_dsa_topic(cp.category)
                all_questions.append({
                    "question_id": qid,
                    "title": cp.title,
                    "question": qtext,
                    "hints": sol["hints"],
                    "expected_answer": sol["expected_answer"],
                    "detailed_explanation": sol["detailed_explanation"],
                    "answer": sol["expected_answer"],
                    "category": "DSA",
                    "interview_type": "Coding",
                    "difficulty": (cp.difficulty or "Medium").capitalize(),
                    "technology_role": cp.category or "Algorithms",
                    "is_personalized": False,
                    "personalization_source": None,
                    "evidence_label": "Coding Sandbox Problem",
                    "source_classification": SOURCE_COMMON,
                    "verification_status": "unverified",
                    "source_title": f"CareerVerse Coding Sandbox: {cp.title}",
                    "source_url": None,
                    "source_platform": "Coding Sandbox",
                    "company": None,
                    "interview_role": cp.category or "Algorithms",
                    "interview_date": None,
                    "is_bookmarked": qid in bookmarked_ids,
                    "requires_code": True,
                    "problem_id": cp.problem_id,
                    "constraints": cp.constraints,
                })
    except Exception:
        pass

    # 4. Real DSA Catalogue problems from PlatformProblemCatalogue (LeetCode & HackerRank)
    status_rows = (
        db.query(CandidateProblemStatus)
        .filter(CandidateProblemStatus.user_id == current_user.id)
        .all()
    )
    status_by_pid = {r.problem_id: r for r in status_rows}

    dsa_query = db.query(PlatformProblemCatalogue).order_by(PlatformProblemCatalogue.id.asc())
    if search and search.strip():
        like_term = f"%{search.strip()}%"
        dsa_query = dsa_query.filter(
            (PlatformProblemCatalogue.title.ilike(like_term))
            | (PlatformProblemCatalogue.topic.ilike(like_term))
        )
    dsa_probs = dsa_query.limit(120).all()

    for prob in dsa_probs:
        qid = f"dsa-{prob.platform.lower()}-{prob.external_id}"
        qtext = f"[{prob.platform}] {prob.title} — Solve and analyze time/space complexity for {prob.topic}."
        key = qtext.strip().lower()
        if key in seen_q_texts:
            continue
        seen_q_texts.add(key)
        st = status_by_pid.get(prob.id)
        sol = _solution_for_dsa_topic(prob.topic)
        all_questions.append({
            "question_id": qid,
            "title": prob.title,
            "question": qtext,
            "hints": sol["hints"],
            "expected_answer": sol["expected_answer"],
            "detailed_explanation": sol["detailed_explanation"],
            "answer": sol["expected_answer"],
            "category": "DSA",
            "interview_type": "Coding",
            "difficulty": (prob.difficulty or "Medium").capitalize(),
            "technology_role": prob.topic or "Algorithms",
            "is_personalized": bool(st and st.status == "solved"),
            "personalization_source": prob.platform if st else None,
            "evidence_label": f"{prob.platform} • {st.status.capitalize()}" if st else f"{prob.platform} Catalogue",
            "source_classification": SOURCE_COMMON,
            "verification_status": "unverified",
            "source_title": f"{prob.platform}: {prob.title}",
            "source_url": prob.url or None,
            "source_platform": prob.platform,
            "company": None,
            "interview_role": prob.topic or "Algorithms",
            "interview_date": None,
            "is_bookmarked": qid in bookmarked_ids,
            "requires_code": True,
            "problem_slug": prob.slug,
            "platform": prob.platform,
            "url": prob.url,
        })

    # Provenance & answer audit summary across the full unfiltered set
    provenance_summary = {
        "total_questions": len(all_questions),
        "with_complete_expected_answer": sum(1 for q in all_questions if q.get("expected_answer")),
        "verified_past_interview": sum(1 for q in all_questions if q.get("source_classification") == SOURCE_VERIFIED),
        "reported_interview_question": sum(1 for q in all_questions if q.get("source_classification") == SOURCE_REPORTED),
        "common_interview_question": sum(1 for q in all_questions if q.get("source_classification") == SOURCE_COMMON),
        "ai_generated_practice_question": sum(1 for q in all_questions if q.get("source_classification") == SOURCE_AI_GENERATED),
        "unverified_company_source": sum(1 for q in all_questions if q.get("verification_status") == "unverified"),
    }

    categories_list = [
        "Technical",
        "DSA",
        "HR / Behavioral",
        "System Design",
        "Resume Based",
        "GitHub Based",
        "Project Based",
    ]
    interview_types_list = sorted({q["interview_type"] for q in all_questions if q.get("interview_type")})
    technologies_list = sorted({q["technology_role"] for q in all_questions if q.get("technology_role")})
    companies_list = sorted({q["company"] for q in all_questions if q.get("company")})

    # Apply filters
    filtered = []
    search_lower = (search or "").strip().lower()
    for q in all_questions:
        if personalized_only and not q.get("is_personalized"):
            continue
        if bookmarked_only and not q.get("is_bookmarked"):
            continue
        if interview_type and interview_type.lower() != "all" and (q.get("interview_type") or "").lower() != interview_type.lower():
            continue
        if category and category.lower() != "all" and (q.get("category") or "").lower() != category.lower():
            continue
        if difficulty and difficulty.lower() != "all" and (q.get("difficulty") or "").lower() != difficulty.lower():
            continue
        if technology and technology.lower() != "all" and (q.get("technology_role") or "").lower() != technology.lower():
            continue
        if source_classification and source_classification.lower() != "all" and (q.get("source_classification") or "").lower() != source_classification.lower():
            continue
        if company and company.lower() != "all" and (q.get("company") or "").lower() != company.lower():
            continue
        if search_lower:
            hay = " ".join([
                str(q.get("question") or ""),
                str(q.get("expected_answer") or ""),
                str(q.get("title") or ""),
                str(q.get("category") or ""),
                str(q.get("technology_role") or ""),
                str(q.get("source_classification") or ""),
                str(q.get("source_title") or ""),
            ]).lower()
            if search_lower not in hay:
                continue
        filtered.append(q)

    return {
        "questions": filtered,
        "total": len(filtered),
        "total_unfiltered": len(all_questions),
        "bookmarked_ids": sorted(bookmarked_ids),
        "available_filters": {
            "categories": categories_list,
            "interview_types": interview_types_list,
            "difficulties": ["Easy", "Medium", "Hard"],
            "technologies": technologies_list,
            "source_classifications": ALL_SOURCE_CLASSIFICATIONS,
            "companies": companies_list,
        },
        "personalization_summary": pers["summary"],
        "provenance_summary": provenance_summary,
    }


def toggle_question_bookmark(db: Session, current_user: User, payload: Dict[str, Any]) -> Dict[str, Any]:
    question_id = str(payload.get("question_id") or "").strip()
    if not question_id:
        raise ValueError("question_id is required")

    existing = (
        db.query(SavedQuestion)
        .filter(
            SavedQuestion.user_id == current_user.id,
            SavedQuestion.question_id == question_id,
        )
        .first()
    )

    if existing:
        db.delete(existing)
        db.commit()
        bookmarked = False
    else:
        saved = SavedQuestion(
            user_id=current_user.id,
            question_id=question_id,
            question_text=str(payload.get("question") or payload.get("question_text") or ""),
            title=payload.get("title"),
            category=str(payload.get("category") or "Technical"),
            interview_type=str(payload.get("interview_type") or "General"),
            difficulty=str(payload.get("difficulty") or "Medium"),
            technology_role=payload.get("technology_role"),
            metadata_json=payload.get("metadata") or {},
        )
        db.add(saved)
        db.commit()
        bookmarked = True

    all_ids = [
        r.question_id
        for r in db.query(SavedQuestion.question_id).filter(SavedQuestion.user_id == current_user.id).all()
    ]
    return {
        "bookmarked": bookmarked,
        "question_id": question_id,
        "bookmarked_ids": all_ids,
    }


def list_bookmarked_questions(db: Session, current_user: User) -> List[Dict[str, Any]]:
    rows = (
        db.query(SavedQuestion)
        .filter(SavedQuestion.user_id == current_user.id)
        .order_by(SavedQuestion.created_at.desc())
        .all()
    )
    return [
        {
            "question_id": r.question_id,
            "question": r.question_text,
            "title": r.title,
            "category": r.category,
            "interview_type": r.interview_type,
            "difficulty": r.difficulty,
            "technology_role": r.technology_role,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
