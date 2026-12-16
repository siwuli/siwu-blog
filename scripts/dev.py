"""Run the local static site and API on one origin."""

import os
import subprocess
import threading
from contextlib import contextmanager
from functools import partial
from getpass import getpass
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from build import dest, root


class StaticFiles(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, *args):
        pass


@contextmanager
def serve(directory, env):
    handler = partial(StaticFiles, directory=str(directory))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        host, port = server.server_address
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with subprocess.Popen(
                ["node", "server/index.mjs"],
                cwd=root,
                env={**env, "DEV_PROXY": f"http://{host}:{port}"},
            ) as process:
                try:
                    yield process
                finally:
                    if process.poll() is None:
                        process.terminate()
        finally:
            server.shutdown()


if __name__ == "__main__":
    import sys

    env = os.environ.copy()
    env.setdefault("SITE_URL", "http://127.0.0.1:" + env.get("PORT", "8787"))
    subprocess.run([sys.executable, "scripts/build.py"], cwd=root, check=True, env=env)
    data = Path(env.get("DATA_DIR", "server/data"))
    if not (root / data / "users.json").exists() and not env.get("ADMIN_PASSWORD"):
        password = getpass("首次启动，请给管理员设置密码（输入不显示）: ")
        if len(password) < 12:
            raise SystemExit("请设置至少 12 位的密码")
        env["ADMIN_PASSWORD"] = password
    try:
        with serve(dest, env) as process:
            raise SystemExit(process.wait())
    except KeyboardInterrupt:
        pass
