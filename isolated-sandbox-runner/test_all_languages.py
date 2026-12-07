import json
import httpx

SANDBOX_URL = "http://127.0.0.1:2358"

TEST_CASES = {
    "python": {
        "lang_id": 71,
        "correct": "import sys\nline1 = sys.stdin.readline().strip()\nnums = [int(x) for x in line1.strip('[]').split(',')]\ntarget = int(sys.stdin.readline().strip())\nfor i in range(len(nums)):\n    for j in range(i+1, len(nums)):\n        if nums[i] + nums[j] == target:\n            print(f'[{i}, {j}]')\n            sys.exit(0)\n",
        "wrong": "print('wrong')",
        "syntax_error": "def broken(:\n    pass",
        "runtime_error": "print(1 / 0)",
        "timeout": "import time\ntime.sleep(15)",
        "stdin": "[2, 7, 11, 15]\n9",
        "expected": "[0, 1]",
    },
    "javascript": {
        "lang_id": 63,
        "correct": "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf-8').trim().split('\\n');\nconst nums = JSON.parse(input[0]);\nconst target = parseInt(input[1]);\nfor (let i = 0; i < nums.length; i++) {\n    for (let j = i + 1; j < nums.length; j++) {\n        if (nums[i] + nums[j] === target) {\n            console.log(JSON.stringify([i, j]));\n            process.exit(0);\n        }\n    }\n}\n",
        "wrong": "console.log('wrong');",
        "syntax_error": "const fn = ( { return 1; };",
        "runtime_error": "throw new Error('Candidate intentional crash');",
        "timeout": "while(true){}",
        "stdin": "[2, 7, 11, 15]\n9",
        "expected": "[0,1]",
    },
    "typescript": {
        "lang_id": 74,
        "correct": "import * as fs from 'fs';\nconst input: string[] = fs.readFileSync(0, 'utf-8').trim().split('\\n');\nconst nums: number[] = JSON.parse(input[0]);\nconst target: number = parseInt(input[1]);\nfor (let i = 0; i < nums.length; i++) {\n    for (let j = i + 1; j < nums.length; j++) {\n        if (nums[i] + nums[j] === target) {\n            console.log(JSON.stringify([i, j]));\n            process.exit(0);\n        }\n    }\n}\n",
        "wrong": "console.log('wrong');",
        "syntax_error": "const x: number = 'not a number';\nconsole.log(x);",
        "runtime_error": "const arr: any = null;\narr.crash();",
        "timeout": "while(true){}",
        "stdin": "[2, 7, 11, 15]\n9",
        "expected": "[0,1]",
    },
    "cpp": {
        "lang_id": 54,
        "correct": "#include <iostream>\n#include <vector>\n#include <string>\n#include <sstream>\nusing namespace std;\n\nint main() {\n    string line;\n    if (!getline(cin, line)) return 0;\n    // parse [2, 7, 11, 15]\n    vector<int> nums;\n    int val;\n    for (char &c : line) {\n        if (c == '[' || c == ']' || c == ',') c = ' ';\n    }\n    stringstream ss(line);\n    while (ss >> val) nums.push_back(val);\n    int target;\n    cin >> target;\n    for (int i = 0; i < nums.size(); ++i) {\n        for (int j = i + 1; j < nums.size(); ++j) {\n            if (nums[i] + nums[j] == target) {\n                cout << \"[\" << i << \", \" << j << \"]\" << endl;\n                return 0;\n            }\n        }\n    }\n    return 0;\n}\n",
        "wrong": "#include <iostream>\nusing namespace std;\nint main() { cout << \"wrong\" << endl; return 0; }\n",
        "syntax_error": "#include <iostream>\nint main() { broken syntax; }\n",
        "runtime_error": "#include <iostream>\nint main() { int* p = nullptr; *p = 42; return 0; }\n",
        "timeout": "#include <iostream>\n#include <chrono>\n#include <thread>\nusing namespace std;\nint main() { while(true) { std::this_thread::sleep_for(std::chrono::seconds(1)); } return 0; }\n",
        "stdin": "[2, 7, 11, 15]\n9",
        "expected": "[0, 1]",
    },
    "java": {
        "lang_id": 62,
        "correct": "import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        if (!sc.hasNextLine()) return;\n        String line = sc.nextLine().replace(\"[\", \"\").replace(\"]\", \"\").replace(\",\", \" \");\n        Scanner lineSc = new Scanner(line);\n        List<Integer> nums = new ArrayList<>();\n        while (lineSc.hasNextInt()) nums.add(lineSc.nextInt());\n        int target = sc.nextInt();\n        for (int i = 0; i < nums.size(); i++) {\n            for (int j = i + 1; j < nums.size(); j++) {\n                if (nums.get(i) + nums.get(j) == target) {\n                    System.out.println(\"[\" + i + \", \" + j + \"]\");\n                    return;\n                }\n            }\n        }\n    }\n}\n",
        "wrong": "public class Solution { public static void main(String[] args) { System.out.println(\"wrong\"); } }\n",
        "syntax_error": "public class Solution { public static void main(String[] args) { invalid java; } }\n",
        "runtime_error": "public class Solution { public static void main(String[] args) { String s = null; s.length(); } }\n",
        "timeout": "public class Solution { public static void main(String[] args) { while(true) {} } }\n",
        "stdin": "[2, 7, 11, 15]\n9",
        "expected": "[0, 1]",
    },
}

def run_tests():
    client = httpx.Client(base_url=SANDBOX_URL, timeout=20.0)
    results = {}

    for lang, tests in TEST_CASES.items():
        lang_res = {}
        lang_id = tests["lang_id"]

        # 1. Correct Solution
        r1 = client.post("/submissions?wait=true", json={
            "source_code": tests["correct"],
            "language_id": lang_id,
            "stdin": tests["stdin"],
        }).json()
        stdout1 = (r1.get("stdout") or "").strip()
        lang_res["correct"] = {
            "status": r1.get("status", {}).get("description"),
            "stdout": stdout1,
            "passed": tests["expected"] in stdout1 or stdout1 in tests["expected"],
            "time": r1.get("time"),
        }

        # 2. Wrong Answer
        r2 = client.post("/submissions?wait=true", json={
            "source_code": tests["wrong"],
            "language_id": lang_id,
            "stdin": tests["stdin"],
            "expected_output": tests["expected"],
        }).json()
        stdout2 = (r2.get("stdout") or "").strip()
        status_desc2 = r2.get("status", {}).get("description")
        lang_res["wrong"] = {
            "status": status_desc2,
            "stdout": stdout2,
            "is_wrong_answer_verdict": status_desc2 == "Wrong Answer",
        }

        # 3. Compilation / Syntax Error
        r3 = client.post("/submissions?wait=true", json={
            "source_code": tests["syntax_error"],
            "language_id": lang_id,
        }).json()
        lang_res["syntax_error"] = {
            "status": r3.get("status", {}).get("description"),
            "compile_output": r3.get("compile_output") or r3.get("stderr"),
        }

        # 4. Runtime Error
        r4 = client.post("/submissions?wait=true", json={
            "source_code": tests["runtime_error"],
            "language_id": lang_id,
        }).json()
        lang_res["runtime_error"] = {
            "status": r4.get("status", {}).get("description"),
            "stderr": r4.get("stderr"),
        }

        # 5. Timeout (Time Limit Exceeded)
        r5 = client.post("/submissions?wait=true", json={
            "source_code": tests["timeout"],
            "language_id": lang_id,
            "wall_time_limit": 2.0,
            "cpu_time_limit": 1.0,
        }).json()
        lang_res["timeout"] = {
            "status": r5.get("status", {}).get("description"),
            "time": r5.get("time"),
        }

        results[lang] = lang_res

    print(json.dumps(results, indent=2))

if __name__ == "__main__":
    run_tests()
