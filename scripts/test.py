"""Smoke test the public distribution without touching existing accounts."""

import json
import os
import secrets
import socket
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.error import URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener, urlopen

from unittest.mock import patch

from build import Soup, build, publish, src
from dev import serve


def check_publish():
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp)
        current, new = base / "dist", base / "new"
        for folder in (current, new):
            folder.mkdir()
            (folder / "page").write_text(folder.name, "utf8")
        (current / ".siwu-generated").touch()
        rename = Path.rename

        def interrupted(path, target):
            if path == new:
                raise PermissionError("模拟目录占用")
            return rename(path, target)

        with patch.object(Path, "rename", interrupted):
            try:
                publish(new, current)
            except PermissionError:
                pass
            else:
                raise AssertionError("预期发布失败")
        assert (current / "page").read_text("utf8") == "dist"
        publish(new, current)
        assert (current / "page").read_text("utf8") == "new"
        assert list(base.iterdir()) == [current]


def smoke():
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp)
        output = base / "dist"
        build(output)
        posts = json.loads((src / "posts.json").read_text("utf8"))
        assert len(ET.parse(output / "rss.xml").findall("channel/item")) == len(posts)
        for name in ("atom.xml", "sitemap.xml"):
            ET.parse(output / name)
        for item in posts:
            doc = Soup(
                (output / "posts" / item["id"] / "index.html").read_text("utf8"),
                "html.parser",
            )
            assert doc.select_one(".jacket h1")
            assert len(doc.select(".tocList a")) == 2 * len(
                doc.select(".prose h2,.prose h3,.prose h4")
            )
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        password = secrets.token_urlsafe(24)
        env = dict(
            os.environ,
            PORT=str(port),
            ADMIN_USER="demo_admin",
            ADMIN_PASSWORD=password,
            DATA_DIR=str(base / "data"),
        )
        url = f"http://127.0.0.1:{port}"
        client = build_opener(HTTPCookieProcessor())

        def api(path, payload=None):
            req = Request(
                url + "/api/siwu/" + path,
                headers={"Content-Type": "application/json"},
                data=json.dumps(payload).encode() if payload else None,
            )
            with client.open(req, timeout=5) as response:
                return json.load(response)

        with serve(output, env) as proc:
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError("API exited")
                try:
                    if api("health")["ok"]:
                        break
                except URLError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("startup timeout")
            for path in [
                "/",
                "/blog/",
                "/admin/",
                "/vendor/gsap.min.js",
                "/posts/" + posts[0]["id"] + "/",
            ]:
                with urlopen(url + path, timeout=5) as r:
                    assert r.status == 200
            assert not api("session")["authed"]
            assert api("music") == {"tracks": []}
            assert not api("images")["images"]
            assert (
                api(
                    "login",
                    dict(username="demo_admin", password=password, portal="admin"),
                )["role"]
                == "admin"
            )
            assert api("session")["authed"]
            print("Smoke test passed")


if __name__ == "__main__":
    check_publish()
    smoke()
