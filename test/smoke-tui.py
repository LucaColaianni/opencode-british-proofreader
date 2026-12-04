"""macOS/Linux PTY smoke test for the supported OpenCode TUI; never submits a prompt."""

import fcntl
import os
import pty
import select
import signal
import struct
import subprocess
import termios
import time


version = subprocess.check_output(["opencode", "--version"], text=True).strip()
if version != "opencode v2.4.4":
    raise SystemExit(f"Expected opencode v2.4.4, got {version}")

master, slave = pty.openpty()
fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0))
process = subprocess.Popen(
    ["opencode", "--standalone"],
    stdin=slave,
    stdout=slave,
    stderr=slave,
    start_new_session=True,
)
os.close(slave)


def collect(timeout, ready=lambda output: False):
    output = bytearray()
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline and process.poll() is None:
        readable, _, _ = select.select([master], [], [], min(0.2, deadline - time.monotonic()))
        if readable:
            try:
                output.extend(os.read(master, 65536))
            except OSError:
                break
            if ready(output):
                break
    return bytes(output)


try:
    # Wait for the first screen, then allow its input handlers to attach.
    initial = collect(12, lambda output: len(output) > 1000)
    if process.poll() is not None or len(initial) <= 1000:
        raise SystemExit("OpenCode did not start in the pseudo-terminal")
    time.sleep(1)
    os.write(master, b"she go school")
    output = collect(
        8,
        lambda value: b"\x1b[4mgo" in value and b"\x1b[4mschool" in value,
    )
    if b"\x1b[4mgo" not in output or b"\x1b[4mschool" not in output:
        raise SystemExit("No proofreading underlines on 'go' and 'school'; check TUI plugin installation")
    print("OpenCode 2.4.4: both issues underlined in the built-in composer; prompt not submitted")
finally:
    if process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
    os.close(master)
