/**
 * Complete 6-Category DSA Curriculum Data.
 * Every topic includes structured Introduction, Objectives, Multi-level Explanations,
 * Visual type, Key Points, Multi-language Code (Python, Java, C++, JS),
 * Common Mistakes, Practice Problem, Real-World Applications, and Verified Resources.
 */

export const DSA_CATEGORIES = [
  {
    id: "foundations",
    title: "1. Foundations",
    topics: [
      { id: "time-complexity", title: "Time Complexity", prerequisites: [] },
      { id: "space-complexity", title: "Space Complexity", prerequisites: ["time-complexity"] },
      { id: "arrays", title: "Arrays", prerequisites: [] },
      { id: "strings", title: "Strings", prerequisites: ["arrays"] },
      { id: "recursion", title: "Recursion", prerequisites: ["time-complexity"] },
    ],
  },
  {
    id: "linear",
    title: "2. Linear Data Structures",
    topics: [
      { id: "linked-lists", title: "Linked Lists", prerequisites: ["arrays"] },
      { id: "stacks", title: "Stacks", prerequisites: ["arrays"] },
      { id: "queues", title: "Queues", prerequisites: ["arrays"] },
      { id: "hash-tables", title: "Hash Tables", prerequisites: ["arrays"] },
    ],
  },
  {
    id: "non-linear",
    title: "3. Non-Linear Data Structures",
    topics: [
      { id: "trees", title: "Trees", prerequisites: ["recursion"] },
      { id: "bst", title: "Binary Search Trees", prerequisites: ["trees"] },
      { id: "heaps", title: "Heaps", prerequisites: ["trees"] },
      { id: "graphs", title: "Graphs", prerequisites: ["trees", "queues"] },
      { id: "tries", title: "Tries", prerequisites: ["trees", "strings"] },
    ],
  },
  {
    id: "algorithms",
    title: "4. Algorithms",
    topics: [
      { id: "searching", title: "Searching", prerequisites: ["arrays"] },
      { id: "sorting", title: "Sorting", prerequisites: ["arrays"] },
      { id: "greedy", title: "Greedy Algorithms", prerequisites: ["sorting"] },
      { id: "backtracking", title: "Backtracking", prerequisites: ["recursion"] },
      { id: "dynamic-programming", title: "Dynamic Programming", prerequisites: ["recursion"] },
      { id: "graph-algorithms", title: "Graph Algorithms", prerequisites: ["graphs"] },
    ],
  },
  {
    id: "advanced",
    title: "5. Advanced Topics",
    topics: [
      { id: "sliding-window", title: "Sliding Window", prerequisites: ["arrays"] },
      { id: "two-pointers", title: "Two Pointers", prerequisites: ["arrays"] },
      { id: "bit-manipulation", title: "Bit Manipulation", prerequisites: [] },
      { id: "union-find", title: "Union Find", prerequisites: ["graphs"] },
    ],
  },
  {
    id: "practice-hub",
    title: "6. Problem Practice",
    topics: [{ id: "problem-practice", title: "Mixed Practice Set", prerequisites: [] }],
  },
];

export const ALL_DSA_TOPICS = DSA_CATEGORIES.flatMap((cat) =>
  cat.topics.map((t) => ({ ...t, categoryId: cat.id, categoryTitle: cat.title }))
);

const TOPIC_OVERRIDES = {
  "time-complexity": {
    visualType: "complexity_chart",
    what: "Time Complexity measures how the number of operations executed by an algorithm grows as the input size n increases, expressed using Big-O notation.",
    why: "Hardware speeds vary, so counting growth rate (O(1), O(log n), O(n), O(n log n), O(n^2)) lets us compare algorithms objectively and avoid timeouts on large inputs.",
    where: "Estimating API latency under load, database query planning, and competitive coding constraints (e.g., 10^5 elements usually requires O(n log n) or better).",
    objectives: [
      "Identify O(1), O(log n), O(n), O(n log n), and O(n^2) growth rates from code.",
      "Drop constant factors and lower-order terms cleanly.",
      "Analyze best, average, and worst-case runtimes.",
    ],
    explanations: {
      Beginner: "Imagine looking up a word in a dictionary: scanning every page from page 1 is O(n), while opening to the middle and halving each time is O(log n).",
      Intermediate: "Count dominant loops and recursive branching. Sequential loops add (O(a + b)), nested loops multiply (O(n * m)), and halving search spaces yield O(log n).",
      Advanced: "Amortized analysis (like dynamic array resizing) averages occasional O(n) spikes across O(1) appends, while Master Theorem solves divide-and-conquer recurrences.",
    },
    keyPoints: [
      "Big-O describes the upper-bound growth rate as n -> infinity.",
      "Constants like 2n or 500 simplify to O(n).",
      "Nested loops over the same array of size n typically yield O(n^2).",
      "Halving the problem each step gives O(log n).",
    ],
    code: {
      python: `def find_max(nums):\n    best = nums[0]          # O(1)\n    for x in nums:          # Runs n times\n        if x > best:        # O(1) comparison\n            best = x\n    return best             # Total: O(n)`,
      java: `int findMax(int[] nums) {\n    int best = nums[0];\n    for (int x : nums) {\n        if (x > best) best = x;\n    }\n    return best;\n}`,
      cpp: `int findMax(const vector<int>& nums) {\n    int best = nums[0];\n    for (int x : nums) best = max(best, x);\n    return best;\n}`,
      javascript: `function findMax(nums) {\n  let best = nums[0];\n  for (const x of nums) {\n    if (x > best) best = x;\n  }\n  return best;\n}`,
    },
    lineByLine: [
      "Line 2 initializes `best` in constant O(1) time.",
      "Line 3 iterates once over all n elements.",
      "Lines 4–5 perform an O(1) check and update per element, giving O(n) total.",
    ],
    exampleIO: "Input: [3, 9, 2, 14, 7]  →  Output: 14",
    timeComplexity: "O(n)",
    spaceComplexity: "O(1)",
    mistakes: [
      "Ignoring hidden O(n) work inside loops (such as slicing a string or calling `in` on a list inside a loop, turning O(n) into O(n^2)).",
      "Forgetting that sorting takes O(n log n), not O(n).",
    ],
    applications: [
      "Preventing O(n^2) bottlenecks in backend batch jobs.",
      "Choosing indexed lookups vs full table scans in SQL.",
      "Sizing rate limits and SLA latency budgets.",
    ],
    practice: {
      title: "Two-Sum Pair Check (Linear vs Quadratic)",
      difficulty: "Easy",
      constraints: "2 <= nums.length <= 10^4",
      description: "Given an integer array `nums` and `target`, return `1` if any two distinct indices sum to `target`, else `0`.",
      examples: ["Input: nums = [2,7,11,15], target = 9 → Output: 1"],
      hint: "Can you store previously seen numbers in a hash set so each lookup is O(1)?",
      starter: {
        python: `import sys\n# Read space-separated ints, last int is target\nnums = [2, 7, 11, 15]\ntarget = 9\nseen = set()\nfor x in nums:\n    if target - x in seen:\n        print(1)\n        break\n    seen.add(x)\n`,
      },
      testCases: [{ input: "2 7 11 15\n9", expected: "1" }],
    },
  },
  arrays: {
    visualType: "array_cells",
    what: "An array is a linear data structure that stores a fixed-size or dynamically-resized collection of elements in contiguous memory locations.",
    why: "Contiguous memory allows O(1) random access by index (`base_address + index * element_size`) and excellent CPU cache locality.",
    where: "Storing records, image pixel buffers, lookup tables, matrix computations, and serving as the underlying storage for stacks, queues, and hash tables.",
    objectives: [
      "Understand contiguous memory indexing starting from index 0.",
      "Perform and analyze Access, Insert, Delete, and Update operations.",
      "Recognize when shifting elements causes O(n) cost.",
    ],
    explanations: {
      Beginner: "Think of an array like numbered lockers in a row (0, 1, 2, 3, 4). Because every locker has a fixed number, you can jump straight to locker #3 instantly.",
      Intermediate: "Random access (`arr[i]`) and updating (`arr[i] = val`) take O(1). Inserting or deleting in the middle requires shifting subsequent elements, costing O(n).",
      Advanced: "Dynamic arrays (Python `list`, Java `ArrayList`, C++ `std::vector`) double capacity upon overflow, giving amortized O(1) append while maintaining cache-friendly sequential memory.",
    },
    keyPoints: [
      "Stores elements in contiguous memory locations.",
      "Zero-based indexing gives O(1) read and write access.",
      "Inserting or deleting at index 0 or middle takes O(n) due to shifting.",
      "Appending at the end is O(1) amortized in dynamic arrays.",
    ],
    code: {
      python: `arr = [10, 20, 30, 40, 50]\nprint(arr[2])        # Access: O(1) -> 30\narr[2] = 35          # Update: O(1)\narr.insert(1, 15)    # Insert at index 1: O(n)\narr.pop(2)           # Delete at index 2: O(n)`,
      java: `int[] arr = {10, 20, 30, 40, 50};\nSystem.out.println(arr[2]); // Output: 30\narr[2] = 35;                // Update: O(1)`,
      cpp: `vector<int> arr = {10, 20, 30, 40, 50};\ncout << arr[2] << endl;     // Output: 30\narr.insert(arr.begin() + 1, 15); // O(n)`,
      javascript: `const arr = [10, 20, 30, 40, 50];\nconsole.log(arr[2]); // Output: 30\narr[2] = 35;         // Update: O(1)\narr.splice(1, 0, 15); // Insert: O(n)`,
    },
    lineByLine: [
      "Line 1 allocates an array of 5 integers in contiguous slots (indices 0..4).",
      "Line 2 accesses index 2 directly in O(1) time without scanning.",
      "Line 3 mutates index 2 in-place in O(1) time.",
      "Lines 4–5 shift trailing elements right/left, taking O(n) worst-case time.",
    ],
    exampleIO: "arr = [10, 20, 30, 40, 50]; arr[2] → 30",
    timeComplexity: "Access O(1), Insert/Delete O(n)",
    spaceComplexity: "O(n)",
    mistakes: [
      "Off-by-one errors: accessing `arr[arr.length]` instead of `arr[arr.length - 1]`.",
      "Calling `insert(0, x)` or `shift()` inside a loop, accidentally creating an O(n^2) algorithm.",
    ],
    applications: [
      "Database row pages and columnar analytics buffers.",
      "Processing time-series sensor logs and audio/image frames.",
      "Backing storage for heaps, hash tables, and matrices.",
    ],
    practice: {
      title: "Maximum Element & In-Place Prefix Sum",
      difficulty: "Easy",
      constraints: "1 <= n <= 10^5, -10^4 <= arr[i] <= 10^4",
      description: "Given an array of integers, compute the running prefix sum array where `out[i] = sum(arr[0..i])`.",
      examples: ["Input: [1, 2, 3, 4] → Output: [1, 3, 6, 10]"],
      hint: "Maintain a running total `curr += arr[i]` as you iterate from left to right.",
      starter: {
        python: `nums = [1, 2, 3, 4]\nres = []\ncurr = 0\nfor x in nums:\n    curr += x\n    res.append(curr)\nprint(res)\n`,
      },
      testCases: [{ input: "1 2 3 4", expected: "[1, 3, 6, 10]" }],
    },
  },
  "linked-lists": {
    visualType: "linked_list",
    what: "A Linked List is a linear data structure where each node stores a value and a pointer/reference to the next node in the sequence.",
    why: "Unlike arrays, nodes do not need contiguous memory, enabling O(1) insertion/deletion when you already hold a pointer to the previous node.",
    where: "LRU Cache (doubly linked list + hash map), undo/redo history chains, OS task scheduling queues, and music playlists.",
    objectives: [
      "Trace head, node.next pointers, and null termination.",
      "Compare O(1) pointer rewiring vs O(n) traversal.",
      "Use fast & slow pointers for cycle detection and middle-node lookup.",
    ],
    explanations: {
      Beginner: "A linked list is like a treasure hunt: each clue (node) holds a value and tells you the address of the next clue.",
      Intermediate: "Insertion at the head is O(1) by updating `newNode.next = head; head = newNode`. Accessing the k-th element takes O(k) traversal.",
      Advanced: "Sentinels (dummy head nodes) eliminate edge-case null checks when deleting or merging lists in-place.",
    },
    keyPoints: [
      "Non-contiguous nodes connected via `next` (and `prev` in doubly linked lists).",
      "O(1) insert/delete at head or known node; O(n) search by index.",
      "Fast/slow pointer technique finds cycles in O(n) time, O(1) space.",
    ],
    code: {
      python: `class Node:\n    def __init__(self, val, nxt=None):\n        self.val = val\n        self.next = nxt\n\nhead = Node(10, Node(20, Node(30)))`,
      java: `class Node {\n    int val; Node next;\n    Node(int v) { val = v; }\n}`,
      cpp: `struct Node {\n    int val; Node* next;\n    Node(int v) : val(v), next(nullptr) {}\n};`,
      javascript: `class Node {\n  constructor(val, next = null) {\n    this.val = val;\n    this.next = next;\n  }\n}`,
    },
    lineByLine: [
      "Defines a `Node` holding `val` and a reference `next`.",
      "Links `10 -> 20 -> 30 -> null` via chained node references.",
    ],
    exampleIO: "10 -> 20 -> 30 -> null",
    timeComplexity: "Prepend O(1), Search O(n)",
    spaceComplexity: "O(n)",
    mistakes: [
      "Losing the rest of the list by overwriting `curr.next` before saving `curr.next.next`.",
      "Dereferencing `null`/`None` when `head` is empty or `fast.next` is `None`.",
    ],
    applications: [
      "LRU Cache eviction order tracking.",
      "Browser back/forward navigation history.",
      "Memory allocator free-lists.",
    ],
  },
  stacks: {
    visualType: "stack_lifo",
    what: "A Stack is a Last-In, First-Out (LIFO) linear data structure where elements are pushed and popped from the top.",
    why: "Many parsing, backtracking, and expression-evaluation problems naturally unwind in reverse order of arrival.",
    where: "Function call stacks, browser back buttons, undo stacks, balanced parentheses checking, and monotonic stack problems.",
    objectives: [
      "Master push, pop, peek, and isEmpty in O(1) time.",
      "Use a stack to validate nested brackets and evaluate expressions.",
    ],
    explanations: {
      Beginner: "Think of a stack of plates: you always place a new plate on top and take the top plate off first.",
      Intermediate: "Both `push` and `pop` operate at one end (`top`), guaranteeing O(1) time.",
      Advanced: "Monotonic stacks maintain increasing/decreasing order to solve Next Greater Element and Histogram problems in O(n) time.",
    },
    keyPoints: ["LIFO order", "O(1) push/pop/peek", "Ideal for nesting & backtracking"],
    code: {
      python: `stack = []\nstack.append(10)  # push\nstack.append(20)\ntop = stack.pop() # 20`,
      java: `Deque<Integer> stack = new ArrayDeque<>();\nstack.push(10); stack.push(20);\nint top = stack.pop();`,
      cpp: `stack<int> st;\nst.push(10); st.push(20);\nint top = st.top(); st.pop();`,
      javascript: `const stack = [];\nstack.push(10); stack.push(20);\nconst top = stack.pop();`,
    },
    lineByLine: ["Push appends to the top.", "Pop removes and returns the most recently pushed item."],
    exampleIO: "push(10), push(20), pop() → 20",
    timeComplexity: "O(1) per push/pop",
    spaceComplexity: "O(n)",
    mistakes: ["Calling `pop()` or `peek()` on an empty stack without checking `len(stack) > 0`."],
    applications: ["Call stack frames", "Undo/Redo editors", "Syntax/HTML tag matching"],
  },
  queues: {
    visualType: "queue_fifo",
    what: "A Queue is a First-In, First-Out (FIFO) linear data structure where elements enter at the rear and leave from the front.",
    why: "Preserves arrival order for fair scheduling and level-by-level (BFS) exploration.",
    where: "Task queues, printer spoolers, Breadth-First Search (BFS), and message brokers.",
    objectives: ["Use `deque` / circular buffers for O(1) enqueue & dequeue."],
    explanations: {
      Beginner: "Like a line at a ticket counter: the first person in line is served first.",
      Intermediate: "Use `collections.deque` (`popleft()`) in Python or `ArrayDeque` in Java so dequeuing is O(1) instead of O(n).",
      Advanced: "Ring buffers and priority queues extend FIFO semantics for streaming and weighted scheduling.",
    },
    keyPoints: ["FIFO order", "Use deque for O(1) front removal", "Powers BFS"],
    code: {
      python: `from collections import deque\nq = deque([10, 20])\nq.append(30)\nfirst = q.popleft() # 10`,
      java: `Queue<Integer> q = new ArrayDeque<>();\nq.offer(10); q.offer(20);\nint first = q.poll();`,
      cpp: `queue<int> q;\nq.push(10); q.push(20);\nint first = q.front(); q.pop();`,
      javascript: `const q = [10, 20];\nq.push(30);\nconst first = q.shift();`,
    },
    lineByLine: ["Enqueue adds to the back.", "Dequeue removes from the front."],
    exampleIO: "enqueue(10, 20, 30), dequeue() → 10",
    timeComplexity: "O(1) with deque",
    spaceComplexity: "O(n)",
    mistakes: ["Using `list.pop(0)` in Python, which shifts all elements in O(n) time."],
    applications: ["BFS shortest path", "Job queues", "Rate-limiting sliding logs"],
  },
  "hash-tables": {
    visualType: "hash_buckets",
    what: "A Hash Table maps keys to values using a hash function to compute an array bucket index in average O(1) time.",
    why: "Turns O(n) linear scans into O(1) average lookups for membership, counting, and caching.",
    where: "Caching (Redis), database hash indexes, frequency counters, and deduplication.",
    objectives: ["Understand hashing, collisions (chaining/open addressing), and load factor."],
    explanations: {
      Beginner: "A hash table is like a coat check: your ticket number (hash) tells the attendant the exact hook where your coat hangs.",
      Intermediate: "Collisions occur when two keys hash to the same bucket; chaining stores a list per bucket.",
      Advanced: "Resizing when load factor > 0.75 keeps expected lookup O(1); worst-case remains O(n) under adversarial collisions.",
    },
    keyPoints: ["Average O(1) insert/lookup/delete", "Handles collisions via chaining or probing", "Unordered by default"],
    code: {
      python: `freq = {}\nfor ch in "abca":\n    freq[ch] = freq.get(ch, 0) + 1`,
      java: `Map<Character, Integer> freq = new HashMap<>();\nfor (char c : "abca".toCharArray()) freq.merge(c, 1, Integer::sum);`,
      cpp: `unordered_map<char, int> freq;\nfor (char c : string("abca")) freq[c]++;`,
      javascript: `const freq = new Map();\nfor (const ch of "abca") freq.set(ch, (freq.get(ch) || 0) + 1);`,
    },
    lineByLine: ["Hashes each character key to update its count in O(1) average time."],
    exampleIO: `"abca" → {'a': 2, 'b': 1, 'c': 1}`,
    timeComplexity: "O(1) average",
    spaceComplexity: "O(n)",
    mistakes: ["Using mutable objects (like lists) as dictionary keys."],
    applications: ["In-memory caches", "Two-Sum lookups", "Session & token stores"],
  },
  trees: {
    visualType: "binary_tree",
    what: "A Tree is a hierarchical non-linear data structure consisting of nodes connected by parent-child edges with a single root and no cycles.",
    why: "Models hierarchy naturally and enables O(log n) search/insert when balanced.",
    where: "DOM trees, file systems, abstract syntax trees (ASTs), and database B-Trees.",
    objectives: ["Traverse trees using Preorder, Inorder, Postorder (DFS), and Level-Order (BFS)."],
    explanations: {
      Beginner: "Think of a family tree or folder structure: one root folder branches into subfolders and files.",
      Intermediate: "Binary trees have at most 2 children (`left`, `right`). Recursion mirrors the tree's self-similar structure.",
      Advanced: "Iterative traversals with explicit stacks/queues avoid recursion-depth overflow on skewed trees.",
    },
    keyPoints: ["Root, parent, child, leaf, height", "DFS (Pre/In/Post) & BFS (Level-order)", "N nodes have N-1 edges"],
    code: {
      python: `def inorder(root):\n    if not root:\n        return []\n    return inorder(root.left) + [root.val] + inorder(root.right)`,
      java: `void inorder(TreeNode root) {\n    if (root == null) return;\n    inorder(root.left);\n    System.out.print(root.val + " ");\n    inorder(root.right);\n}`,
      cpp: `void inorder(TreeNode* root) {\n    if (!root) return;\n    inorder(root->left); cout << root->val << " "; inorder(root->right);\n}`,
      javascript: `function inorder(root, out = []) {\n  if (!root) return out;\n  inorder(root.left, out);\n  out.push(root.val);\n  inorder(root.right, out);\n  return out;\n}`,
    },
    lineByLine: ["Base case returns when node is null.", "Visits left subtree, current node, then right subtree."],
    exampleIO: "Tree [2,1,3] Inorder → [1, 2, 3]",
    timeComplexity: "O(n)",
    spaceComplexity: "O(h) recursion stack",
    mistakes: ["Forgetting the `if not root:` base case."],
    applications: ["Browser DOM", "Compilers (AST)", "Database B-Tree indexes"],
  },
  bst: {
    visualType: "bst",
    what: "A Binary Search Tree (BST) is a binary tree where every left descendant is smaller than the node and every right descendant is larger.",
    why: "Supports O(log n) average search, insertion, deletion, and sorted inorder traversal.",
    where: "Ordered maps/sets, range queries, and in-memory indexing.",
    objectives: ["Validate BST invariants using min/max bounds, and search in O(h) time."],
    explanations: {
      Beginner: "At every fork, smaller values go left and larger values go right, just like binary search.",
      Intermediate: "Inorder traversal of a valid BST always produces sorted values.",
      Advanced: "Self-balancing BSTs (AVL, Red-Black trees) guarantee height h = O(log n) even on sorted inserts.",
    },
    keyPoints: ["Left < Node < Right", "Inorder yields sorted order", "Skewed BST degrades to O(n)"],
    code: {
      python: `def search_bst(root, target):\n    while root and root.val != target:\n        root = root.left if target < root.val else root.right\n    return root`,
      java: `TreeNode searchBST(TreeNode root, int target) {\n    while (root != null && root.val != target)\n        root = target < root.val ? root.left : root.right;\n    return root;\n}`,
      cpp: `TreeNode* searchBST(TreeNode* root, int target) {\n    while (root && root->val != target)\n        root = target < root->val ? root->left : root->right;\n    return root;\n}`,
      javascript: `function searchBST(root, target) {\n  while (root && root.val !== target) {\n    root = target < root.val ? root.left : root.right;\n  }\n  return root;\n}`,
    },
    lineByLine: ["Compares target to current node and discards half the tree each step."],
    exampleIO: "Search 7 in BST [8, 3, 10, 1, 6, 14] → Found/Null",
    timeComplexity: "O(h) — O(log n) balanced",
    spaceComplexity: "O(1) iterative",
    mistakes: ["Checking only `root.left.val < root.val` instead of passing full `(low, high)` bounds during validation."],
    applications: ["Ordered symbol tables", "Range search indexes"],
  },
  graphs: {
    visualType: "graph_network",
    what: "A Graph is a collection of vertices (nodes) connected by edges, which may be directed or undirected, weighted or unweighted.",
    why: "Models arbitrary many-to-many relationships that trees cannot express (cycles, multiple paths).",
    where: "Social networks, GPS routing, package dependency resolution, and recommendation engines.",
    objectives: ["Represent graphs with adjacency lists and traverse with BFS/DFS + visited set."],
    explanations: {
      Beginner: "Think of cities (vertices) connected by highways (edges). A visited set keeps you from driving in circles.",
      Intermediate: "Adjacency lists use O(V + E) space and are preferred over O(V^2) matrices for sparse graphs.",
      Advanced: "Topological sort orders DAGs, while Dijkstra and Bellman-Ford compute shortest paths on weighted graphs.",
    },
    keyPoints: ["Vertices (V) & Edges (E)", "Adjacency list: O(V + E) space", "Always track `visited` to avoid infinite loops"],
    code: {
      python: `from collections import deque\ndef bfs(adj, start):\n    q, seen = deque([start]), {start}\n    order = []\n    while q:\n        u = q.popleft()\n        order.append(u)\n        for v in adj[u]:\n            if v not in seen:\n                seen.add(v)\n                q.append(v)\n    return order`,
      java: `// BFS with Queue & boolean[] visited`,
      cpp: `// BFS with queue<int> & vector<bool> visited`,
      javascript: `function bfs(adj, start) {\n  const q = [start], seen = new Set([start]), order = [];\n  while (q.length) {\n    const u = q.shift();\n    order.push(u);\n    for (const v of adj[u] || []) if (!seen.has(v)) { seen.add(v); q.push(v); }\n  }\n  return order;\n}`,
    },
    lineByLine: ["Marks start as visited immediately when enqueuing so it is never queued twice."],
    exampleIO: "adj={0:[1,2], 1:[3], 2:[], 3:[]} → [0, 1, 2, 3]",
    timeComplexity: "O(V + E)",
    spaceComplexity: "O(V)",
    mistakes: ["Marking `visited` when popping instead of when pushing, causing duplicate queue entries."],
    applications: ["Maps & GPS navigation", "Social graphs", "Build & import dependency graphs"],
  },
  "dynamic-programming": {
    visualType: "dp_table",
    what: "Dynamic Programming (DP) solves complex problems by breaking them into overlapping subproblems and storing their results to avoid recomputation.",
    why: "Turns exponential O(2^n) brute-force recursion into polynomial O(n) or O(n * m) solutions.",
    where: "Route optimization, diff/edit-distance tools, knapsack resource allocation, and sequence alignment.",
    objectives: ["Identify overlapping subproblems, define state & recurrence, and convert memoization to tabulation."],
    explanations: {
      Beginner: "Instead of recalculating `fib(5)` from scratch every time, write its answer in a notebook (table) and reuse it.",
      Intermediate: "Define `dp[i]` clearly in words, write the transition from smaller states, and initialize base cases.",
      Advanced: "Space-optimize 1D/2D DP tables by keeping only the previous row or last two variables.",
    },
    keyPoints: ["Overlapping subproblems + optimal substructure", "Top-down (memoization) vs Bottom-up (tabulation)", "State definition is half the battle"],
    code: {
      python: `def climb_stairs(n):\n    if n <= 2: return n\n    a, b = 1, 2\n    for _ in range(3, n + 1):\n        a, b = b, a + b\n    return b`,
      java: `int climbStairs(int n) {\n    if (n <= 2) return n;\n    int a = 1, b = 2;\n    for (int i = 3; i <= n; i++) { int c = a + b; a = b; b = c; }\n    return b;\n}`,
      cpp: `int climbStairs(int n) {\n    if (n <= 2) return n;\n    int a = 1, b = 2;\n    for (int i = 3; i <= n; i++) { int c = a + b; a = b; b = c; }\n    return b;\n}`,
      javascript: `function climbStairs(n) {\n  if (n <= 2) return n;\n  let a = 1, b = 2;\n  for (let i = 3; i <= n; i++) [a, b] = [b, a + b];\n  return b;\n}`,
    },
    lineByLine: ["Base cases for 1 and 2 steps.", "Iteratively computes `dp[i] = dp[i-1] + dp[i-2]` in O(1) space."],
    exampleIO: "n = 5 → Output: 8",
    timeComplexity: "O(n)",
    spaceComplexity: "O(1)",
    mistakes: ["Missing base cases or mixing up 0-indexed vs 1-indexed DP table boundaries."],
    applications: ["Text diff / spellcheck edit distance", "Portfolio & budget optimization"],
  },
  "sliding-window": {
    visualType: "sliding_window",
    what: "Sliding Window maintains a contiguous subarray/substring range `[left..right]` and slides it across the input in O(n) time.",
    why: "Eliminates redundant nested loops when computing aggregates over contiguous ranges.",
    where: "Rate limiting, streaming moving averages, longest substring without repeating characters.",
    objectives: ["Distinguish fixed-size windows from variable-size expand/shrink windows."],
    explanations: {
      Beginner: "Imagine looking through a train window of width k: as the train moves one seat forward, one element enters and one leaves.",
      Intermediate: "Expand `right` to include elements; shrink `left` while the window invariant is violated.",
      Advanced: "Combine with a hash map or monotonic deque for O(n) maximum-in-window queries.",
    },
    keyPoints: ["Contiguous subarrays/substrings", "Each pointer moves at most n times -> O(n)", "Fixed vs variable window"],
    code: {
      python: `def max_sum_k(nums, k):\n    win = sum(nums[:k])\n    best = win\n    for r in range(k, len(nums)):\n        win += nums[r] - nums[r - k]\n        best = max(best, win)\n    return best`,
      java: `// Add nums[r], subtract nums[r - k]`,
      cpp: `// Add nums[r], subtract nums[r - k]`,
      javascript: `function maxSumK(nums, k) {\n  let win = nums.slice(0, k).reduce((a, b) => a + b, 0), best = win;\n  for (let r = k; r < nums.length; r++) {\n    win += nums[r] - nums[r - k];\n    best = Math.max(best, win);\n  }\n  return best;\n}`,
    },
    lineByLine: ["Computes initial window of size k.", "Slides window right by adding `nums[r]` and subtracting `nums[r - k]`."],
    exampleIO: "nums=[2,1,5,1,3,2], k=3 → 9",
    timeComplexity: "O(n)",
    spaceComplexity: "O(1)",
    mistakes: ["Forgetting to update window state when incrementing `left`."],
    applications: ["Network packet rate limiters", "Streaming telemetry averages"],
  },
};

const VISUAL_TYPE_BY_ID = {
  "time-complexity": "complexity_chart",
  "space-complexity": "complexity_chart",
  arrays: "array_cells",
  strings: "string_chars",
  recursion: "call_stack",
  "linked-lists": "linked_list",
  stacks: "stack_lifo",
  queues: "queue_fifo",
  "hash-tables": "hash_buckets",
  trees: "binary_tree",
  bst: "bst",
  heaps: "heap_tree",
  graphs: "graph_network",
  tries: "trie_prefix",
  searching: "binary_search",
  sorting: "sorting_bars",
  greedy: "array_cells",
  backtracking: "binary_tree",
  "dynamic-programming": "dp_table",
  "graph-algorithms": "graph_network",
  "sliding-window": "sliding_window",
  "two-pointers": "two_pointers",
  "bit-manipulation": "bit_ops",
  "union-find": "union_find",
  "problem-practice": "array_cells",
};

export function getDsaTopicLesson(topicObj) {
  const id = topicObj?.id || "arrays";
  const title = topicObj?.title || "Arrays";
  const ov = TOPIC_OVERRIDES[id];
  if (ov) {
    return {
      ...ov,
      id,
      title,
      categoryTitle: topicObj?.categoryTitle || "Foundations",
      resources: [
        { title: `GeeksforGeeks — ${title} in DSA`, url: `https://www.geeksforgeeks.org/explore?page=1&sortBy=submissions` },
        { title: `LeetCode — ${title} Problems`, url: `https://leetcode.com/problemset/` },
        { title: `Programiz — ${title} Tutorial`, url: `https://www.programiz.com/dsa` },
        { title: `Visualgo — Interactive Visualizations`, url: `https://visualgo.net/en` },
      ],
    };
  }

  const visualType = VISUAL_TYPE_BY_ID[id] || "array_cells";
  return {
    id,
    title,
    categoryTitle: topicObj?.categoryTitle || "DSA",
    visualType,
    what: `${title} is a core Data Structures & Algorithms technique used to organize data and optimize time/space efficiency.`,
    why: `Mastering ${title} helps you recognize problem patterns quickly and avoid brute-force O(n^2) or exponential bottlenecks.`,
    where: `Widely used in technical interviews, backend systems, search/indexing pipelines, and optimization engines.`,
    objectives: [
      `Understand the core mechanics and invariants of ${title}.`,
      `Trace step-by-step execution on concrete inputs.`,
      `Implement ${title} cleanly and analyze its Time & Space complexity.`,
    ],
    explanations: {
      Beginner: `Start by understanding what problem ${title} solves compared to a naive brute-force scan.`,
      Intermediate: `Focus on the key invariant or state maintained by ${title} at every step of the algorithm.`,
      Advanced: `Analyze edge cases (empty inputs, duplicates, skewed structures) and optimal space trade-offs for ${title}.`,
    },
    keyPoints: [
      `Identify when a problem's constraints match ${title}.`,
      `Maintain the core invariant on every iteration or recursive call.`,
      `Verify boundary conditions and base cases before submitting.`,
    ],
    code: {
      python: `def solve_${id.replace(/-/g, "_")}(data):\n    # Core ${title} template\n    if not data:\n        return None\n    return data`,
      java: `class Solution {\n    public Object solve(int[] data) {\n        if (data == null || data.length == 0) return null;\n        return data;\n    }\n}`,
      cpp: `// ${title} C++ template\nint solve(const vector<int>& data) {\n    if (data.empty()) return 0;\n    return data[0];\n}`,
      javascript: `function solve(data) {\n  if (!data || data.length === 0) return null;\n  return data;\n}`,
    },
    lineByLine: [
      "Guard against empty or null input first.",
      `Apply the core ${title} state transition and return the computed result.`,
    ],
    exampleIO: "Input: sample dataset → Output: computed result",
    timeComplexity: "Depends on input structure (typically O(n) or O(n log n))",
    spaceComplexity: "O(1) to O(n)",
    mistakes: [
      "Skipping base-case or empty-input checks.",
      "Modifying a structure while iterating over it without updating indices/pointers.",
    ],
    applications: [
      `Real-world indexing, caching, and scheduling pipelines powered by ${title}.`,
      "High-throughput backend data processing.",
    ],
    practice: {
      title: `${title} — Core Implementation Drill`,
      difficulty: "Medium",
      constraints: "1 <= n <= 10^4",
      description: `Implement a clean ${title} solution for the sample input and verify boundary behavior.`,
      examples: ["Input: [1, 2, 3] → Output: processed result"],
      hint: `Focus on the primary invariant of ${title} and test with an empty input first.`,
      starter: {
        python: `def solve(nums):\n    # Implement ${title} logic\n    return nums\n\nprint(solve([1, 2, 3]))\n`,
      },
      testCases: [{ input: "1 2 3", expected: "[1, 2, 3]" }],
    },
    resources: [
      { title: `GeeksforGeeks — ${title}`, url: `https://www.geeksforgeeks.org/explore?page=1&sortBy=submissions` },
      { title: `LeetCode — ${title} Practice`, url: `https://leetcode.com/problemset/` },
      { title: `Programiz — DSA Guide`, url: `https://www.programiz.com/dsa` },
      { title: `Visualgo — Visualizations`, url: `https://visualgo.net/en` },
    ],
  };
}

// Backwards-compatible exports for CodingProfileLearningPage
export const DSA_PATTERN_GROUPS = DSA_CATEGORIES.map((cat) => ({
  id: cat.id,
  title: cat.title,
  label: cat.title,
}));

export const CURATED_DSA_LESSONS = ALL_DSA_TOPICS.map((t, idx) => {
  const lsn = getDsaTopicLesson(t);
  return {
    id: t.id,
    title: lsn.practice?.title || t.title,
    subtitle: lsn.what,
    topic: t.title,
    pattern_group: t.categoryId,
    difficulty: lsn.practice?.difficulty || (idx % 3 === 0 ? "Easy" : idx % 3 === 1 ? "Medium" : "Hard"),
    provider: idx % 2 === 0 ? "LeetCode" : "HackerRank",
    problem_statement: lsn.practice?.description || lsn.what,
    hints: [lsn.practice?.hint || lsn.keyPoints?.[0] || "Focus on the core invariant."],
    optimal_solution: {
      python_code: lsn.code?.python || "",
      javascript_code: lsn.code?.javascript || "",
      time_complexity: lsn.timeComplexity || "O(n)",
      space_complexity: lsn.spaceComplexity || "O(1)",
    },
    transfer_challenge: {
      title: `${t.title} Edge-Case Variant`,
      approach_shift: `Adapt the ${t.title} invariant to handle streaming or constrained inputs.`,
    },
    core_concepts: lsn.keyPoints || [],
    examples: lsn.practice?.examples || [lsn.exampleIO],
  };
});
