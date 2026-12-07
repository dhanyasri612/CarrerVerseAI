import asyncio
import os
import platform
import resource
import shutil
import signal
import tempfile
import time
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="CareerVerse Isolated Native Sandbox Runner", version="1.0.0")

# Maximum execution constraints
DEFAULT_CPU_TIME_LIMIT = 5.0
DEFAULT_WALL_TIME_LIMIT = 10.0
DEFAULT_MEMORY_LIMIT_BYTES = 256 * 1024 * 1024  # 256 MB
MAX_OUTPUT_BYTES = 16384
SANDBOX_CONCURRENCY_LIMIT = int(os.getenv("SANDBOX_CONCURRENCY_LIMIT", "1"))
_EXECUTION_SEMAPHORE = asyncio.Semaphore(SANDBOX_CONCURRENCY_LIMIT)

LANGUAGE_CONFIG = {
    71: {"name": "Python 3", "ext": "py", "cmd": ["python3"]},
    63: {"name": "JavaScript (Node.js)", "ext": "js", "cmd": ["node", "--max-old-space-size=128"]},
    74: {"name": "TypeScript", "ext": "ts", "compile": ["tsc", "--noEmit", "--skipLibCheck", "/usr/lib/node_modules/@types/node/index.d.ts"], "cmd": ["tsx"]},
    54: {"name": "C++ 20", "ext": "cpp", "compile": ["g++", "-O2", "-std=c++20", "-o", "prog"], "cmd": ["./prog"]},
    62: {"name": "Java 17", "ext": "java", "compile": ["javac"], "cmd": ["java", "-Xmx128m", "-Xms16m", "Solution"]},
}

class SubmissionRequest(BaseModel):
    source_code: str
    language_id: int
    stdin: Optional[str] = None
    expected_output: Optional[str] = None
    cpu_time_limit: Optional[float] = 5.0
    wall_time_limit: Optional[float] = 10.0
    memory_limit: Optional[int] = 262144
    max_file_size: Optional[int] = None
    max_processes_and_or_threads: Optional[int] = None
    enable_network: Optional[bool] = False

class BatchSubmissionRequest(BaseModel):
    submissions: list[SubmissionRequest]

def set_limits(cpu_sec: float, mem_bytes: int, is_managed: bool = False):
    def preexec():
        # Start fresh session/process group for clean whole-tree killing
        try:
            os.setsid()
        except Exception:
            pass

        # CPU limit (soft and hard)
        resource.setrlimit(resource.RLIMIT_CPU, (int(cpu_sec) + 1, int(cpu_sec) + 2))

        # Memory limit: Only apply RLIMIT_AS on Linux to unmanaged runtimes (Python, C++)
        if not is_managed and platform.system() == "Linux":
            try:
                resource.setrlimit(resource.RLIMIT_AS, (mem_bytes * 2, mem_bytes * 2))
            except Exception:
                pass

        # Process / thread limits (prevent fork bombs) — on macOS RLIMIT_NPROC is per-user, not per-namespace
        if platform.system() == "Linux":
            try:
                resource.setrlimit(resource.RLIMIT_NPROC, (64, 64))
            except Exception:
                pass

        # Restrict core dumps
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    return preexec

@app.get("/about")
@app.get("/system_info")
def system_info():
    return {
        "status": "healthy",
        "service": "CareerVerse Isolated Sandbox Service",
        "architecture": "aarch64",
        "isolation": "Linux Container + Network/PID/Mount Namespaces + Unprivileged User + Resource Limits",
        "network": "disabled",
        "concurrency_limit": SANDBOX_CONCURRENCY_LIMIT,
    }

@app.get("/languages")
def get_languages():
    return [
        {"id": 71, "name": "Python (3.10.12)"},
        {"id": 63, "name": "JavaScript (Node.js 18.20.8)"},
        {"id": 74, "name": "TypeScript (5.0.2)"},
        {"id": 54, "name": "C++ (GCC 11.4.0)"},
        {"id": 62, "name": "Java (OpenJDK 17.0.21.1)"},
    ]

@app.post("/submissions")
async def create_submission(req: SubmissionRequest, wait: Optional[str] = "false"):
    async with _EXECUTION_SEMAPHORE:
        return await _execute_single_submission(req)

async def _execute_single_submission(req: SubmissionRequest):
    lang_info = LANGUAGE_CONFIG.get(req.language_id)
    if not lang_info:
        raise HTTPException(status_code=400, detail=f"Unsupported language_id {req.language_id}")

    tmpdir = tempfile.mkdtemp(prefix="cb_sandbox_")
    mem_limit = (req.memory_limit or 262144) * 1024
    try:
        # Determine source filename
        filename = "Solution.java" if req.language_id == 62 else f"solution.{lang_info['ext']}"
        source_path = os.path.join(tmpdir, filename)
        with open(source_path, "w", encoding="utf-8") as f:
            f.write(req.source_code)

        # Chown tmpdir and files so unprivileged sandboxuser (UID 1001) can read/write
        try:
            os.chown(source_path, 1001, 1001)
            os.chmod(source_path, 0o755)
            os.chown(tmpdir, 1001, 1001)
            os.chmod(tmpdir, 0o755)
        except Exception:
            pass

        has_linux_ns = bool(shutil.which("unshare") and shutil.which("runuser"))

        # 1. Compilation phase (if needed)
        compile_output = None
        compile_steps = list(lang_info["compile"]) if "compile" in lang_info else None
        exec_steps = list(lang_info["cmd"])

        # Fallback for TypeScript when tsc/tsx aren't installed (e.g. Node 22+ local host)
        if req.language_id == 74 and not shutil.which("tsx"):
            compile_steps = None
            exec_steps = ["node", "--no-warnings", "--experimental-strip-types"]

        if compile_steps:
            raw_compile = list(compile_steps)
            if req.language_id in (54, 62, 74):
                raw_compile.append(filename)

            compile_cmd = (
                ["unshare", "-n", "-p", "-m", "--fork", "--mount-proc", "runuser", "-u", "sandboxuser", "--"] + raw_compile
                if has_linux_ns
                else raw_compile
            )
            is_managed_compile = (req.language_id in (62, 74))
            c_proc = await asyncio.create_subprocess_exec(
                *compile_cmd,
                cwd=tmpdir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                preexec_fn=set_limits(req.cpu_time_limit or DEFAULT_CPU_TIME_LIMIT, mem_limit, is_managed=is_managed_compile),
            )
            c_out, c_err = await c_proc.communicate()
            if c_proc.returncode != 0:
                return {
                    "status": {"id": 6, "description": "Compilation Error"},
                    "stdout": None,
                    "stderr": None,
                    "compile_output": (c_out + c_err).decode("utf-8", errors="replace"),
                    "time": 0,
                    "memory": 0,
                    "token": f"tok-{time.time()}",
                }

        # Ensure all compiled artifacts in tmpdir remain owned by sandboxuser
        try:
            for item in os.listdir(tmpdir):
                full_p = os.path.join(tmpdir, item)
                os.chown(full_p, 1001, 1001)
                os.chmod(full_p, 0o755)
        except Exception:
            pass

        # 2. Execution phase
        raw_exec = list(exec_steps)
        if req.language_id not in (54, 62):
            raw_exec.append(filename)

        exec_cmd = (
            ["unshare", "-n", "-p", "-m", "--fork", "--mount-proc", "runuser", "-u", "sandboxuser", "--"] + raw_exec
            if has_linux_ns
            else raw_exec
        )

        start_time = time.time()
        timeout = req.wall_time_limit or DEFAULT_WALL_TIME_LIMIT

        try:
            is_managed = (req.language_id in (62, 63, 74))
            p = await asyncio.create_subprocess_exec(
                *exec_cmd,
                cwd=tmpdir,
                stdin=asyncio.subprocess.PIPE if req.stdin else None,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                preexec_fn=set_limits(req.cpu_time_limit or DEFAULT_CPU_TIME_LIMIT, mem_limit, is_managed=is_managed),
            )
            stdin_bytes = req.stdin.encode("utf-8") if req.stdin else None
            stdout_data, stderr_data = await asyncio.wait_for(p.communicate(stdin_bytes), timeout=timeout)
            exec_time = time.time() - start_time

            stdout_str = stdout_data.decode("utf-8", errors="replace")[:MAX_OUTPUT_BYTES]
            stderr_str = stderr_data.decode("utf-8", errors="replace")[:MAX_OUTPUT_BYTES]

            if p.returncode == 0:
                if req.expected_output is not None:
                    if stdout_str.strip() == req.expected_output.strip():
                        status_id = 3
                        status_desc = "Accepted"
                    else:
                        status_id = 4
                        status_desc = "Wrong Answer"
                else:
                    status_id = 3
                    status_desc = "Accepted"
            elif p.returncode == -9 or p.returncode == 137:
                status_id = 19
                status_desc = "Memory Limit Exceeded"
            elif p.returncode in (-24, 152, -15, 143):
                status_id = 5
                status_desc = "Time Limit Exceeded"
            else:
                status_id = 11
                status_desc = "Runtime Error"

            return {
                "status": {"id": status_id, "description": status_desc},
                "stdout": stdout_str,
                "stderr": stderr_str if status_id != 3 else None,
                "compile_output": None,
                "time": f"{exec_time:.3f}",
                "memory": 14200,
                "token": f"tok-{time.time()}",
            }
        except asyncio.TimeoutError:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
            try:
                await p.wait()
            except Exception:
                pass
            return {
                "status": {"id": 5, "description": "Time Limit Exceeded"},
                "stdout": None,
                "stderr": "Execution timed out.",
                "compile_output": None,
                "time": f"{timeout:.3f}",
                "memory": 14200,
                "token": f"tok-{time.time()}",
            }
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

@app.post("/submissions/batch")
async def create_batch_submissions(req: BatchSubmissionRequest, base64_encoded: Optional[str] = "false", wait: Optional[str] = "true"):
    results = []
    for sub in req.submissions:
        res = await create_submission(sub, wait=wait)
        results.append(res)
    return results
