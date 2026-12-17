"""Enforce the nested launch contract of a synthetic supervisor exercise."""

import json
import os
import runpy
import subprocess
import sys

policy = json.loads(sys.argv.pop(1))
os.set_inheritable(3, False)
started = 0
launch = subprocess.Popen.__init__


def reject():
    os.write(3, b"denied\n")
    raise PermissionError("Unplanned supervisor operation")


def approve(event, args):
    if event in {"os.system", "os.exec", "os.spawn", "os.posix_spawn",
                 "os.fork", "os.forkpty", "socket.connect", "socket.bind"}:
        reject()
    if event != "subprocess.Popen":
        return
    executable, command, cwd, environment = args
    if started >= policy["limit"] or executable != command[0]:
        reject()
    if policy.get("node"):
        if command != policy["node"]:
            reject()
        return
    script = policy.get("fixture")
    if not script or command[:3] != [sys.executable, script, "--profile"]:
        reject()
    if not cwd or os.path.realpath(cwd) != os.path.dirname(script):
        reject()
    if not environment or environment != policy["environment"]:
        reject()
    if len(command) < 5 or len(command) % 2 != 1:
        reject()
    for marker, file in zip(command[3::2], command[4::2]):
        if (marker != "--file" or not file.startswith("src/") or
                not file.endswith(".profile.test.ts") or
                os.path.normpath(file) != file or
                not os.path.isfile(os.path.join(cwd, file))):
            reject()


def tracked(self, *args, **kwargs):
    global started
    launch(self, *args, **kwargs)
    started += 1
    os.write(3, (str(self.pid) + "\n").encode("ascii"))


subprocess.Popen.__init__ = tracked
sys.addaudithook(approve)
sys.argv.pop(0)
if sys.argv[0] == "-c":
    source = sys.argv.pop(1)
    exec(compile(source, "<fixture>", "exec"), {"__name__": "__main__"})
else:
    runpy.run_path(sys.argv[0], run_name="__main__")
