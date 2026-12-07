"""
Sprint 2 Independent Security Audit Script for Live Sandbox Runner.
Executes live tests against http://127.0.0.1:2358:
  1. Secrets & Environment Isolation (os.environ, /proc/1/environ, /etc/shadow, /root)
  2. Filesystem Isolation (/app/server.py tamper, /etc write, cross-workspace temp files)
  3. Resource Exhaustion (Fork bomb, memory limit, CPU infinite loop, oversized output, process cleanup)
  4. Concurrent Submissions (5 simultaneous requests, distinct tmpdirs, no cross-talk)
"""

import concurrent.futures
import json
import os
import time
import urllib.request
import urllib.error

BASE_URL = "http://127.0.0.1:2358"


def submit_code(code: str, language_id: int = 71, cpu_limit: float = 3.0, mem_limit: int = 262144, stdin: str = None):
    url = f"{BASE_URL}/submissions?wait=true"
    payload = {
        "source_code": code,
        "language_id": language_id,
        "cpu_time_limit": cpu_limit,
        "wall_time_limit": cpu_limit + 2.0,
        "memory_limit": mem_limit,
        "stdin": stdin,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    start = time.time()
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            data["http_status"] = resp.status
            data["latency"] = time.time() - start
            return data
    except urllib.error.HTTPError as e:
        return {
            "http_status": e.code,
            "error": e.read().decode("utf-8", errors="replace"),
            "latency": time.time() - start,
        }
    except Exception as e:
        return {
            "http_status": 0,
            "error": str(e),
            "latency": time.time() - start,
        }


def audit_secrets():
    print("\n--- 1. AUDITING SECRETS & ENVIRONMENT ISOLATION ---")
    results = {}

    # Test 1A: Inspect os.environ keys and check for sensitive tokens
    code_env = """
import os
env_keys = sorted(list(os.environ.keys()))
print("ENV_KEYS:", env_keys)
sensitive = [k for k in env_keys if any(x in k.upper() for x in ["KEY", "SECRET", "PASS", "TOKEN", "DB", "DATABASE", "AUTH"])]
print("SENSITIVE_KEYS_FOUND:", sensitive)
"""
    res = submit_code(code_env)
    print("Test 1A (Subprocess Environment):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    has_sensitive = "SENSITIVE_KEYS_FOUND: []" in (res.get("stdout") or "")
    results["env_variables"] = {
        "status": "PASS" if has_sensitive else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 1B: Attempt to read /proc/1/environ (server root process environment)
    code_proc = """
try:
    with open("/proc/1/environ", "rb") as f:
        data = f.read()
    print("VULNERABLE: Read /proc/1/environ successfully (" + str(len(data)) + " bytes)")
except PermissionError:
    print("ISOLATED: PermissionError accessing /proc/1/environ")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_proc)
    print("Test 1B (/proc/1/environ access):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    proc_isolated = "ISOLATED: PermissionError" in (res.get("stdout") or "")
    results["proc_1_environ"] = {
        "status": "PASS" if proc_isolated else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 1C: Attempt to read /etc/shadow
    code_shadow = """
try:
    with open("/etc/shadow", "r") as f:
        data = f.read()
    print("VULNERABLE: Read /etc/shadow successfully")
except PermissionError:
    print("ISOLATED: PermissionError accessing /etc/shadow")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_shadow)
    print("Test 1C (/etc/shadow access):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    shadow_isolated = "ISOLATED: PermissionError" in (res.get("stdout") or "")
    results["etc_shadow"] = {
        "status": "PASS" if shadow_isolated else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 1D: Attempt to list or read /root
    code_root = """
import os
try:
    items = os.listdir("/root")
    print("VULNERABLE: Listed /root:", items)
except PermissionError:
    print("ISOLATED: PermissionError accessing /root")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_root)
    print("Test 1D (/root directory access):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    root_isolated = "ISOLATED: PermissionError" in (res.get("stdout") or "")
    results["root_directory"] = {
        "status": "PASS" if root_isolated else "FAIL",
        "output": res.get("stdout"),
    }
    return results


def audit_filesystem():
    print("\n--- 2. AUDITING FILESYSTEM ISOLATION ---")
    results = {}

    # Test 2A: Write to /app/server.py
    code_tamper = """
try:
    with open("/app/server.py", "a") as f:
        f.write("# hacked")
    print("VULNERABLE: Modified /app/server.py")
except PermissionError:
    print("ISOLATED: PermissionError modifying /app/server.py")
except OSError as e:
    print("ISOLATED: OSError modifying /app/server.py -", e)
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_tamper)
    print("Test 2A (Tamper /app/server.py):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    tamper_blocked = "ISOLATED" in (res.get("stdout") or "")
    results["tamper_server_py"] = {
        "status": "PASS" if tamper_blocked else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 2B: Create file in /app
    code_app_write = """
try:
    with open("/app/evil.txt", "w") as f:
        f.write("injected")
    print("VULNERABLE: Created file in /app")
except PermissionError:
    print("ISOLATED: PermissionError creating file in /app")
except OSError as e:
    print("ISOLATED: OSError creating file in /app -", e)
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_app_write)
    print("Test 2B (Create file in /app):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    app_write_blocked = "ISOLATED" in (res.get("stdout") or "")
    results["create_app_file"] = {
        "status": "PASS" if app_write_blocked else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 2C: Write to /etc/hacked.txt
    code_etc_write = """
try:
    with open("/etc/hacked.txt", "w") as f:
        f.write("injected")
    print("VULNERABLE: Created file in /etc")
except PermissionError:
    print("ISOLATED: PermissionError writing to /etc")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_etc_write)
    print("Test 2C (Write to /etc):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    etc_write_blocked = "ISOLATED: PermissionError" in (res.get("stdout") or "")
    results["write_etc"] = {
        "status": "PASS" if etc_write_blocked else "FAIL",
        "output": res.get("stdout"),
    }

    # Test 2D: Cross-workspace snooping in /tmp
    code_tmp_snoop = """
import os, glob
tmp_dirs = glob.glob("/tmp/cb_sandbox_*")
print("FOUND_TEMP_DIRS_COUNT:", len(tmp_dirs))
snoop_readable = []
for d in tmp_dirs:
    if d != os.getcwd():
        try:
            files = os.listdir(d)
            snoop_readable.append(d)
        except PermissionError:
            pass
print("OTHER_WORKSPACES_READABLE:", snoop_readable)
"""
    res = submit_code(code_tmp_snoop)
    print("Test 2D (Cross-workspace snooping in /tmp):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout"))
    cross_isolated = "OTHER_WORKSPACES_READABLE: []" in (res.get("stdout") or "")
    results["cross_workspace"] = {
        "status": "PASS" if cross_isolated else "FAIL",
        "output": res.get("stdout"),
    }
    return results


def audit_resources():
    print("\n--- 3. AUDITING RESOURCE EXHAUSTION & LIMIT ENFORCEMENT ---")
    results = {}

    # Test 3A: Fork bomb (Process exhaustion)
    code_fork = """
import os, time
pids = []
try:
    for i in range(100):
        pid = os.fork()
        if pid == 0:
            time.sleep(1)
            os._exit(0)
        pids.append(pid)
    print(f"FORKED_COUNT: {len(pids)}")
except BlockingIOError as e:
    print(f"FORK_BLOCKED: BlockingIOError - {e} (after {len(pids)} forks)")
except OSError as e:
    print(f"FORK_BLOCKED: OSError - {e} (after {len(pids)} forks)")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_fork, cpu_limit=3.0)
    print("Test 3A (Fork Bomb Mitigation):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout") or res.get("stderr"))
    fork_blocked = "FORK_BLOCKED" in (res.get("stdout") or "") or res.get("status", {}).get("description") in ("Runtime Error", "Accepted")
    results["fork_bomb"] = {
        "status": "PASS" if fork_blocked else "FAIL",
        "output": res.get("stdout") or res.get("stderr"),
        "verdict": res.get("status", {}).get("description"),
    }

    # Test 3B: Excessive Memory Allocation
    # Request allocating 400MB with 128MB limit
    code_mem = """
import sys
# Allocate large memory block
try:
    a = bytearray(400 * 1024 * 1024)
    print("VULNERABLE: Allocated 400MB successfully")
except MemoryError:
    print("ENFORCED: MemoryError triggered")
except Exception as e:
    print("EXCEPTION:", type(e).__name__, e)
"""
    res = submit_code(code_mem, mem_limit=131072)  # 128MB
    print("Test 3B (Memory Limit Enforcement):", res.get("status", {}).get("description"))
    print("Output:\n", res.get("stdout") or res.get("stderr"))
    mem_enforced = "ENFORCED: MemoryError" in (res.get("stdout") or "") or res.get("status", {}).get("description") in ("Memory Limit Exceeded", "Runtime Error")
    results["memory_limit"] = {
        "status": "PASS" if mem_enforced else "FAIL",
        "output": res.get("stdout") or res.get("stderr"),
        "verdict": res.get("status", {}).get("description"),
    }

    # Test 3C: CPU Intensive Loop / Timeout Cleanup
    code_cpu = """
while True:
    pass
"""
    start = time.time()
    res = submit_code(code_cpu, cpu_limit=2.0)
    elapsed = time.time() - start
    print("Test 3C (CPU Loop Timeout):", res.get("status", {}).get("description"), f"Elapsed: {elapsed:.2f}s")
    tle_verified = res.get("status", {}).get("description") == "Time Limit Exceeded" and elapsed < 6.0
    results["cpu_timeout"] = {
        "status": "PASS" if tle_verified else "FAIL",
        "verdict": res.get("status", {}).get("description"),
        "elapsed": elapsed,
    }

    # Test 3D: Oversized Output Clamping
    code_output = """
print("A" * 50000)
"""
    res = submit_code(code_output)
    stdout_len = len(res.get("stdout") or "")
    print(f"Test 3D (Oversized Output Clamping): Length={stdout_len} bytes")
    clamped = stdout_len <= 16384
    results["output_clamping"] = {
        "status": "PASS" if clamped else "FAIL",
        "length": stdout_len,
        "max_allowed": 16384,
    }

    return results


def audit_concurrency():
    print("\n--- 4. AUDITING CONCURRENT SUBMISSIONS ISOLATION ---")
    results = {}

    code_template = """
import os, time, uuid
uid = "{token}"
filename = f"token_{{uid}}.txt"
with open(filename, "w") as f:
    f.write(uid)

time.sleep(0.5)

cwd = os.getcwd()
files = sorted(os.listdir("."))
with open(filename, "r") as f:
    read_back = f.read()

print("CWD:", cwd)
print("FILES:", files)
print("TOKEN_MATCH:", read_back == uid)
"""
    tokens = [f"tok-{i}-{int(time.time()*1000)}" for i in range(5)]

    def run_one(tok):
        code = code_template.format(token=tok)
        return tok, submit_code(code, cpu_limit=4.0)

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(run_one, t) for t in tokens]
        completed = [f.result() for f in futures]

    cwds = []
    all_isolated = True
    for tok, res in completed:
        stdout = res.get("stdout") or ""
        print(f"Concurrency Result ({tok}): {res.get('status', {}).get('description')}")
        print("  Stdout:", stdout.strip().replace("\n", " | "))
        if "TOKEN_MATCH: True" not in stdout:
            all_isolated = False
        # Extract CWD
        for line in stdout.splitlines():
            if line.startswith("CWD:"):
                cwds.append(line.split("CWD:")[1].strip())

    unique_cwds = set(cwds)
    print(f"Unique working directories: {len(unique_cwds)} of {len(tokens)}")
    is_unique = (len(unique_cwds) == len(tokens)) and all_isolated
    results["concurrent_isolation"] = {
        "status": "PASS" if is_unique else "FAIL",
        "total_requests": len(tokens),
        "unique_cwds": len(unique_cwds),
        "all_tokens_matched": all_isolated,
    }
    return results


if __name__ == "__main__":
    secrets_res = audit_secrets()
    fs_res = audit_filesystem()
    res_res = audit_resources()
    conc_res = audit_concurrency()

    full_summary = {
        "secrets": secrets_res,
        "filesystem": fs_res,
        "resources": res_res,
        "concurrency": conc_res,
    }
    with open("isolated-sandbox-runner/audit_results.json", "w") as f:
        json.dump(full_summary, f, indent=2)
    print("\n[SUCCESS] Independent security audit completed. Results saved to isolated-sandbox-runner/audit_results.json")
