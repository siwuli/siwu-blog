import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

async function fixture(t, files = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "siwu-api-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(dir, name), text);
  const password = randomUUID();
  const child = spawn(process.execPath, ["server/index.mjs"], {
    env: { ...process.env, DATA_DIR: dir, PORT: "0", ADMIN_USER: "tester", ADMIN_PASSWORD: password, DEV_PROXY: "" },
    windowsHide: true,
  });
  const closed = once(child, "close");
  t.after(async () => { child.kill(); await closed; });
  let errors = "";
  child.stderr.on("data", data => { errors += data; });
  let logs = "";
  for await (const chunk of child.stdout) {
    logs += chunk;
    const url = logs.match(/http:\/\/127\.0\.0\.1:\d+(?=\s)/);
    if (!url) continue;
    let cookie = "";
    async function api(route, { method = "GET", json, body, headers = {}, status = 200 } = {}) {
      if (json !== undefined) {
        body = JSON.stringify(json);
        headers["Content-Type"] = "application/json";
      }
      const res = await fetch(url[0] + "/api/siwu/" + route, {
        method, body, headers: { cookie, ...headers }, signal: AbortSignal.timeout(5000),
      });
      if (res.headers.has("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
      const result = await res.json();
      assert.equal(res.status, status, route + " " + JSON.stringify(result));
      return result;
    }
    await api("login", { method: "POST", json: { username: "tester", password } });
    return { api, dir, password };
  }
  await closed;
  return { dir, errors, code: child.exitCode };
}

test("损坏的账号或相册索引不能被空数据覆盖", async t => {
  for (const [file, text] of [["users.json", '{"users":'], ["users.json", "{}"], ["index.json", '{"images":{}}']]) {
    const { code, errors, dir } = await fixture(t, { [file]: text });
    assert.equal(code, 1);
    assert.ok(errors.includes(file));
    assert.equal(await readFile(path.join(dir, file), "utf8"), text);
  }
});
