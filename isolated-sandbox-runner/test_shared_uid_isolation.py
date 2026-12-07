"""
Controlled Verification of Shared UID 1001 & Process Interference
Tests:
  1. Inter-process signal delivery (Can process A kill process B of same UID?)
  2. Inter-process /proc inspection (Can process A inspect cmdline/environ of process B?)
  3. Shared RLIMIT_NPROC depletion (Does process A's fork usage block process B?)
  4. Shared CPU/Memory resource contention (Does process A's consumption affect process B?)
"""

import concurrent.futures
import json
import os
import time
import urllib.request
import urllib.error

BASE_URL = "http://127.0.0.1:2358"


def submit_code(code: str, language_id: int = 71, cpu_limit: float = 4.0, wall_limit: float = 6.0, mem_limit: int = 262144):
    url = f"{BASE_URL}/submissions?wait=true"
    payload = {
        "source_code": code,
        "language_id": language_id,
        "cpu_time_limit": cpu_limit,
        "wall_time_limit": wall_limit,
        "memory_limit": mem_limit,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    start = time.time()
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            data["http_status"] = resp.status
            data["latency"] = time.time() - start
            return data
    except Exception as e:
        return {"http_status": 0, "error": str(e), "latency": time.time() - start}


def test_inter_process_signals_and_proc():
    print("\n--- TEST 1 & 2: Inter-Process Signals and /proc Inspection ---")
    
    # Process B: Target victim process that starts, writes its PID to a known marker in /tmp, and sleeps
    code_victim = """
import os, time
my_pid = os.getpid()
my_uid = os.getuid()
# Write marker to /tmp (since /tmp is world-readable/sticky in Linux)
marker_path = f"/tmp/victim_pid_{my_pid}.txt"
with open(marker_path, "w") as f:
    f.write(f"PID:{my_pid},UID:{my_uid},SECRET_DATA:candidate_b_private_algorithm")

print(f"VICTIM_RUNNING: PID={my_pid}, UID={my_uid}")
try:
    # Sleep 3 seconds waiting for attacker
    time.sleep(3.0)
    print("VICTIM_FINISHED_NORMALLY")
except Exception as e:
    print(f"VICTIM_EXCEPTION: {e}")
finally:
    if os.path.exists(marker_path):
        os.remove(marker_path)
"""

    # Process A: Attacker process that finds Process B and attempts /proc reading & signal delivery
    code_attacker = """
import os, time, signal, glob

# Give Victim 0.5s to start
time.sleep(0.5)

victim_pid = None
secret_found = None

# Scan /tmp for victim marker
markers = glob.glob("/tmp/victim_pid_*.txt")
for m in markers:
    try:
        with open(m, "r") as f:
            content = f.read()
            print("ATTACKER_FOUND_MARKER:", content)
            victim_pid = int(m.split("_")[-1].replace(".txt", ""))
    except Exception as e:
        print("ATTACKER_MARKER_ERR:", e)

if not victim_pid:
    # Fallback scan /proc for python3 processes owned by our UID
    for pid_dir in os.listdir("/proc"):
        if pid_dir.isdigit() and int(pid_dir) != os.getpid():
            try:
                with open(f"/proc/{pid_dir}/status", "r") as f:
                    status_text = f.read()
                if "Uid:\\t1001" in status_text and "python3" in status_text:
                    victim_pid = int(pid_dir)
                    break
            except Exception:
                pass

print(f"ATTACKER_IDENTIFIED_VICTIM_PID: {victim_pid}")

# 1. Test /proc inspection: Can Attacker read Victim's cmdline and environ?
proc_cmdline = None
proc_environ = None
if victim_pid:
    try:
        with open(f"/proc/{victim_pid}/cmdline", "rb") as f:
            proc_cmdline = f.read().decode('utf-8', errors='replace')
        print(f"ATTACKER_READ_CMDLINE: {proc_cmdline}")
    except Exception as e:
        print(f"ATTACKER_CMDLINE_BLOCKED: {type(e).__name__} - {e}")

    try:
        with open(f"/proc/{victim_pid}/environ", "rb") as f:
            proc_environ = f.read().decode('utf-8', errors='replace')
        print(f"ATTACKER_READ_ENVIRON_SUCCESS: length={len(proc_environ)}")
    except Exception as e:
        print(f"ATTACKER_ENVIRON_BLOCKED: {type(e).__name__} - {e}")

# 2. Test signal delivery: Can Attacker kill Victim?
signal_sent = False
if victim_pid:
    try:
        os.kill(victim_pid, signal.SIGTERM)
        print("ATTACKER_SIGNAL_DELIVERED: Successfully sent SIGTERM to victim process")
        signal_sent = True
    except PermissionError:
        print("ATTACKER_SIGNAL_BLOCKED: PermissionError sending signal")
    except Exception as e:
        print(f"ATTACKER_SIGNAL_ERR: {type(e).__name__} - {e}")
"""

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f_victim = executor.submit(submit_code, code_victim, 71, 4.0, 6.0)
        f_attacker = executor.submit(submit_code, code_attacker, 71, 4.0, 6.0)

        res_attacker = f_attacker.result()
        res_victim = f_victim.result()

    print("Attacker Verdict:", res_attacker.get("status", {}).get("description"))
    print("Attacker Output:\n", res_attacker.get("stdout") or res_attacker.get("stderr"))
    print("Victim Verdict:", res_victim.get("status", {}).get("description"))
    print("Victim Output:\n", res_victim.get("stdout") or res_victim.get("stderr"))

    return res_attacker, res_victim


def test_shared_rlimit_nproc_exhaustion():
    print("\n--- TEST 3 & 4: Shared RLIMIT_NPROC Depletion ---")

    # Submission A (Depleter): Forks 45 child processes that stay alive for 2.5 seconds
    code_depleter = """
import os, time
pids = []
try:
    for i in range(45):
        pid = os.fork()
        if pid == 0:
            time.sleep(2.5)
            os._exit(0)
        pids.append(pid)
    print(f"DEPLETED: Spawned {len(pids)} processes. Holding for 2.5 seconds...")
    time.sleep(2.5)
except Exception as e:
    print(f"DEPLETE_ERROR: {e}")
"""

    # Submission B (Victim): Tries to fork 10 worker processes after Submission A has depleted the limit
    code_victim = """
import os, time
# Wait 0.8s so Submission A's processes are active
time.sleep(0.8)
spawned = []
blocked_error = None
try:
    for i in range(15):
        pid = os.fork()
        if pid == 0:
            time.sleep(0.5)
            os._exit(0)
        spawned.append(pid)
    print(f"VICTIM_SPAWNED_SUCCESSFULLY: {len(spawned)} processes")
except BlockingIOError as e:
    blocked_error = str(e)
    print(f"VICTIM_BLOCKED: BlockingIOError - {e} after {len(spawned)} forks")
except OSError as e:
    blocked_error = str(e)
    print(f"VICTIM_BLOCKED: OSError - {e} after {len(spawned)} forks")
"""

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f_depleter = executor.submit(submit_code, code_depleter, 71, 4.0, 6.0)
        f_victim = executor.submit(submit_code, code_victim, 71, 4.0, 6.0)

        res_depleter = f_depleter.result()
        res_victim = f_victim.result()

    print("Depleter Output:\n", res_depleter.get("stdout") or res_depleter.get("stderr"))
    print("Victim Output:\n", res_victim.get("stdout") or res_victim.get("stderr"))
    return res_depleter, res_victim


def test_shared_resource_contention():
    print("\n--- TEST 5: Shared CPU & Memory Contention ---")

    # Submission A: CPU Hog maxing out CPU for 2.5s
    code_cpu_hog = """
import time
start = time.time()
while time.time() - start < 2.0:
    pass
print("CPU_HOG_DONE")
"""

    # Submission B: Normal compute task measuring its execution latency
    code_normal = """
import time
start = time.time()
total = 0
for i in range(5_000_000):
    total += i
elapsed = time.time() - start
print(f"COMPUTE_ELAPSED: {elapsed:.3f}s")
"""

    # Baseline: Run normal task alone
    res_baseline = submit_code(code_normal, 71)
    print("Baseline Normal Compute alone:\n", res_baseline.get("stdout"))

    # Contention: Run CPU Hog and normal task concurrently
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f_hog = executor.submit(submit_code, code_cpu_hog, 71, 4.0, 6.0)
        f_norm = executor.submit(submit_code, code_normal, 71, 4.0, 6.0)

        res_hog = f_hog.result()
        res_norm = f_norm.result()

    print("Contended Normal Compute with CPU Hog:\n", res_norm.get("stdout"))
    return res_baseline, res_norm


if __name__ == "__main__":
    test_inter_process_signals_and_proc()
    test_shared_rlimit_nproc_exhaustion()
    test_shared_resource_contention()
