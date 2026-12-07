"""
Test 3: Process Hierarchy and Descendant Cleanup Verification
Verifies that no candidate processes or defunct zombies remain after:
  1. Normal completion
  2. Timeout (TLE)
  3. Client cancellation
  4. Fork bomb execution
"""

import json
import subprocess
import time
import urllib.request

BASE_URL = "http://127.0.0.1:2358"


def get_container_processes():
    res = subprocess.run(
        ["docker", "exec", "careerverse-live-sandbox", "ps", "aux"],
        capture_output=True,
        text=True,
    )
    lines = res.stdout.strip().splitlines()
    header = lines[0]
    non_root_or_defunct = []
    for l in lines[1:]:
        parts = l.split()
        user = parts[0]
        status = parts[7]
        cmd = " ".join(parts[10:])
        if user == "sandbox+" or "defunct" in l or "unshare" in l:
            non_root_or_defunct.append(l)
    return non_root_or_defunct


def submit_code(code: str, cpu_limit: float = 2.0, wall_limit: float = 3.0, timeout: float = 10.0):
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
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def test_scenario(name, code, cpu_limit=2.0, wall_limit=3.0, timeout=10.0, is_cancel=False):
    print(f"\n--- Testing Scenario: {name} ---")
    if is_cancel:
        # Trigger request and cancel socket immediately
        try:
            url = f"{BASE_URL}/submissions?wait=true"
            payload = {"source_code": code, "language_id": 71, "wall_time_limit": wall_limit}
            req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=0.8) as resp:
                resp.read()
        except Exception as e:
            print(f"Client disconnected as intended: {type(e).__name__}")
        time.sleep(wall_limit + 1.0)
    else:
        res = submit_code(code, cpu_limit=cpu_limit, wall_limit=wall_limit, timeout=timeout)
        print(f"Verdict: {res.get('status', {}).get('description')}")

    time.sleep(0.5)
    lingering = get_container_processes()
    print(f"Lingering sandboxuser / defunct processes ({len(lingering)}):")
    for p in lingering:
        print("  ", p)
    assert len(lingering) == 0, f"Expected 0 lingering processes after {name}, found {len(lingering)}"
    print(f"Scenario '{name}': CLEAN (0 lingering processes)")


if __name__ == "__main__":
    # Baseline
    print("Initial Container Process Check:")
    init_p = get_container_processes()
    print(f"Initial lingering: {len(init_p)}")

    # 1. Normal completion
    test_scenario("Normal Completion", "print('NORMAL_CLEAN')")

    # 2. Timeout (TLE)
    test_scenario("Timeout (TLE)", "while True: pass", cpu_limit=1.0, wall_limit=2.0)

    # 3. Client cancellation
    test_scenario("Client Cancellation", "import time\ntime.sleep(5.0)", wall_limit=3.0, is_cancel=True)

    # 4. Fork bomb
    code_bomb = """
import os, time
pids = []
try:
    for i in range(65):
        pid = os.fork()
        if pid == 0:
            time.sleep(1.0)
            os._exit(0)
        pids.append(pid)
except Exception:
    pass
time.sleep(1.0)
"""
    test_scenario("Fork Bomb Execution", code_bomb, cpu_limit=3.0, wall_limit=4.0)

    print("\nALL 4 PROCESS CLEANUP SCENARIOS VERIFIED: 0 LINGERING PROCESSES!")
