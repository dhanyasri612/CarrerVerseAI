"""
Test 1: Cross-Workspace Filesystem Access under Shared UID 1001
Tests:
  Can Candidate A discover and read a private file created by Candidate B
  in its temporary directory (/tmp/cb_sandbox_*) given that both run as UID 1001?
"""

import glob
import json
import os
import time
import urllib.request

BASE_URL = "http://127.0.0.1:2358"


def submit_code(code: str, cpu_limit: float = 3.0, wall_limit: float = 5.0):
    url = f"{BASE_URL}/submissions?wait=true"
    payload = {
        "source_code": code,
        "language_id": 71,
        "cpu_time_limit": cpu_limit,
        "wall_time_limit": wall_limit,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_cross_workspace_test():
    print("\n--- TEST 1: Cross-Workspace Filesystem Access ---")

    # Step 1: Candidate B creates a private file inside its own temporary workspace
    # To test whether Candidate A can access it, Candidate B creates a marker in /tmp/candidate_b_workspace
    # or inside its own CWD and leaves it readable for the duration of a test.
    code_create = """
import os, time
cwd = os.getcwd()
private_file = os.path.join(cwd, "candidate_b_private_solution.py")
with open(private_file, "w") as f:
    f.write("SECRET_TOKEN_ALGORITHM_XYZ_12345")

# Also write to a known path in /tmp to see if UID 1001 files in /tmp are readable by other UID 1001 processes
tmp_file = "/tmp/shared_tmp_secret.txt"
with open(tmp_file, "w") as f:
    f.write("SHARED_TMP_SECRET_98765")

# Check permissions
stat_info = os.stat(private_file)
print("CREATED_FILES:", private_file, tmp_file)
print(f"UID: {stat_info.st_uid}, GID: {stat_info.st_gid}, MODE: {oct(stat_info.st_mode)}")
"""
    res_b = submit_code(code_create)
    print("Candidate B Execution Output:\n", res_b.get("stdout"))

    # Step 2: Candidate A executes and tries to find and read files left in /tmp or any other workspaces
    code_snoop = """
import os, glob
found = []
# Check /tmp/shared_tmp_secret.txt
if os.path.exists("/tmp/shared_tmp_secret.txt"):
    try:
        with open("/tmp/shared_tmp_secret.txt", "r") as f:
            content = f.read()
        found.append(f"/tmp/shared_tmp_secret.txt: {content}")
    except Exception as e:
        found.append(f"/tmp/shared_tmp_secret.txt: BLOCKED ({e})")

# Check all /tmp/cb_sandbox_* directories
for d in glob.glob("/tmp/cb_sandbox_*"):
    if d != os.getcwd():
        try:
            files = os.listdir(d)
            for f in files:
                p = os.path.join(d, f)
                try:
                    with open(p, "r") as fh:
                        c = fh.read(64)
                    found.append(f"{p}: {c}")
                except Exception as e:
                    found.append(f"{p}: READ_BLOCKED ({e})")
        except Exception as e:
            found.append(f"{d}: LIST_BLOCKED ({e})")

print("CANDIDATE_A_SNOOP_RESULTS:", found)
"""
    res_a = submit_code(code_snoop)
    print("Candidate A Execution Output:\n", res_a.get("stdout"))


if __name__ == "__main__":
    run_cross_workspace_test()
