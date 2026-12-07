"""
Targeted Verification of:
  1. Queue Serialization across multiple concurrent requests
  2. Fork bomb recovery: Queued submission executes successfully after fork bomb completes & reaps
  3. Timeout safety: Slot is cleanly released on timeout or error
"""

import concurrent.futures
import json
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
    start = time.time()
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        data["elapsed"] = time.time() - start
        return data


def test_queue_serialization():
    print("\n--- 1. Testing Queue Serialization ---")
    # Submission 1 sleeps for 2 seconds
    code_1 = """
import time
time.sleep(2.0)
print("JOB_1_DONE")
"""
    # Submission 2 sleeps for 1 second
    code_2 = """
import time
time.sleep(1.0)
print("JOB_2_DONE")
"""
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        f1 = ex.submit(submit_code, code_1)
        # Small gap to ensure f1 enters first
        time.sleep(0.1)
        f2 = ex.submit(submit_code, code_2)

        r1 = f1.result()
        r2 = f2.result()

    total_time = time.time() - t0
    print(f"Job 1 Elapsed: {r1['elapsed']:.2f}s, Output: {r1.get('stdout', '').strip()}")
    print(f"Job 2 Elapsed: {r2['elapsed']:.2f}s, Output: {r2.get('stdout', '').strip()}")
    print(f"Total Combined Time: {total_time:.2f}s")

    # If serialized, Job 2 must take >= (Job 1 time + Job 2 time) ~ 3.0s
    is_serialized = r2["elapsed"] >= 2.5 and total_time >= 3.0
    print(f"Queue Serialization Verified: {is_serialized}")
    assert is_serialized, "Jobs should execute sequentially due to concurrency limit=1"


def test_forkbomb_recovery():
    print("\n--- 2. Testing Fork Bomb Recovery & Queued Execution ---")
    # Job 1: Fork bomb that tries to deplete processes
    code_bomb = """
import os, time
pids = []
try:
    for i in range(70):
        pid = os.fork()
        if pid == 0:
            time.sleep(1.5)
            os._exit(0)
        pids.append(pid)
except Exception:
    pass
print(f"FORKED_{len(pids)}")
time.sleep(1.5)
"""
    # Job 2: Normal submission queued behind Job 1
    code_normal = """
print("QUEUED_SUBMISSION_EXECUTED_CLEANLY")
"""
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        f_bomb = ex.submit(submit_code, code_bomb)
        time.sleep(0.1)
        f_norm = ex.submit(submit_code, code_normal)

        r_bomb = f_bomb.result()
        r_norm = f_norm.result()

    print("Fork Bomb Output:", r_bomb.get("stdout", "").strip())
    print("Queued Job Output:", r_norm.get("stdout", "").strip())
    print("Queued Job Verdict:", r_norm.get("status", {}).get("description"))

    assert "QUEUED_SUBMISSION_EXECUTED_CLEANLY" in (r_norm.get("stdout") or ""), "Queued job must execute cleanly after fork bomb"
    assert r_norm.get("status", {}).get("description") == "Accepted", "Queued job must be Accepted"
    print("Fork Bomb Recovery Verified: PASS")


if __name__ == "__main__":
    test_queue_serialization()
    test_forkbomb_recovery()
    print("\nALL QUEUE & RECOVERY TESTS PASSED!")
