"""Run one declared test through its workspace process supervisor."""

import json
import os
from pathlib import Path
import runpy
import sys
import time


def main():
    root = Path.cwd()
    request = json.load(sys.stdin)
    op = request["op"]
    owner = op["owner"]
    supervisor, flag, target = op["args"]
    if (op["runner"] != "supervised" or supervisor != "scripts/supervise-tests.py"
            or owner + "/" + target != op["roots"][0]
            or root != Path(os.environ["SOURCE_ROOT"]) / owner):
        raise ValueError("Invalid supervision request")

    cache = Path(os.environ["TOOL_CACHE"])
    receipt = cache / "result.json"
    payload = cache / "request.json"
    payload.write_text(json.dumps(request))
    os.environ["TEST_REQUEST"] = str(payload)
    os.environ["TEST_REPORT"] = str(receipt)
    command = sys.argv[1:]
    launches = []

    def admit(event, args):
        if event in ("os.system", "os.exec", "os.posix_spawn", "os.fork"):
            raise ValueError("Unexpected process request")
        if event == "subprocess.Popen":
            executable, argv, cwd, _ = args
            if launches or argv != command or executable != command[0] or Path(cwd) != root:
                raise ValueError("Unexpected supervised command")
            launches.append(target)

    sys.addaudithook(admit)
    api = runpy.run_path(str(root / supervisor))
    if api["APP"] != root:
        raise ValueError("Wrong supervisor owner")

    expected = 0
    if flag == "--":
        phases = api["phase_commands"]([], [target], False)
        if len(phases) != 1 or phases[0][1] != [target]:
            raise ValueError("Ambiguous simulation phase")
        expected = phases[0][2]
        if bool(expected) != (op.get("change") == "edited"):
            raise ValueError("Phase outside its cadence")
        remaining = api["DEFAULT_JOB_MS"] - api["CLEANUP_MS"]
        result = api["supervise"](command, time.monotonic() + remaining / 1000,
                                  api["DEFAULT_IDLE_MS"], expected)
    elif flag == "--file":
        selection = api["select_tests"](root, [target], None)
        if selection["files"] != [target] or selection["kind"] != "selected-files":
            raise ValueError("Ambiguous file selection")
        deadline = time.monotonic() + api["DEFAULT_HARD_STOP_MS"] / 1000
        result = api["supervise"](command, deadline)
    else:
        raise ValueError("Unexpected supervisor")

    if (result["outcome"] != "passed" or result["exitCode"] != 0 or not result["reaped"]
            or result["unknownTail"] or result["error"] or launches != [target]):
        raise RuntimeError(str(result["error"]) + " - " + result["consoleTail"][-4600:])
    observed = json.loads(receipt.read_text())
    observed["supervisor"] = {
        "pid": os.getpid(), "child": result["pid"], "files": launches,
        "exitCode": result["exitCode"], "reaped": result["reaped"],
        "cases": expected, "progress": result.get("lastReceipt"),
        "outcome": result["outcome"], "wallMs": result["processWallMs"]
    }
    with os.fdopen(3, "w") as stream:
        json.dump(observed, stream)


if __name__ == "__main__":
    main()
