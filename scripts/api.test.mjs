import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import sharp from "sharp";
import { readdir, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
      assert.ok([status].flat().includes(res.status), route + " " + res.status + " " + JSON.stringify(result));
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

test("改名与改密一起校验，保存失败时仍能使用原账号", async t => {
  const { api, dir, password } = await fixture(t);
  const change = { username: "new_user", currentPassword: password };
  await api("account", { method: "POST", json: { ...change, newPassword: "short" }, status: 400 });
  assert.equal((await api("session")).username, "tester");

  const block = path.join(dir, "users.json.tmp");
  await mkdir(block);
  await api("account", { method: "POST", json: change, status: 500 });
  await api("profile", { method: "POST", json: { nick: "未保存" }, status: 500 });
  assert.equal((await api("session")).username, "tester");
  assert.equal((await api("session")).nick, "tester");
  await rm(block, { recursive: true });

  await api("account", { method: "POST", json: { ...change, newPassword: randomUUID() } });
  assert.equal((await api("session")).username, "new_user");
  const saved = JSON.parse(await readFile(path.join(dir, "users.json"), "utf8"));
  assert.equal(saved.users[0].user, "new_user");
  assert.equal(saved.users[0].nick, "tester");
});

test("同时注册同名账号只能成功一次", async t => {
  const { api, dir } = await fixture(t);
  const json = { username: "member", email: "one@example.org", password: randomUUID() };
  const results = await Promise.all([1, 2].map(() =>
    api("register", { method: "POST", json, status: [201, 409] })));
  assert.equal(results.filter(r => r.authed).length, 1);
  const { users } = JSON.parse(await readFile(path.join(dir, "users.json"), "utf8"));
  assert.equal(users.length, 2);
});

test("写入失败不会改变书签版本、首页或相册文件", async t => {
  const { api, dir } = await fixture(t);
  const groups = [{ name: "文档", items: [{ title: "文档", url: "https://example.org" }] }];
  const jpg = await sharp({ create: { width: 8, height: 4, channels: 3, background: "red" } }).jpeg().toBuffer();
  const home = await api("homepage");
  for (const [file, route, request] of [
    ["bookmarks", "links", { method: "PUT", json: { rev: 0, groups } }],
    ["homepage", "homepage", { method: "PUT", json: { ...home, quote: "未保存" } }],
    ["index", "images", { method: "POST", body: jpg, headers: { "Content-Type": "image/jpeg" } }],
  ]) {
    const block = path.join(dir, file + ".json.tmp");
    await mkdir(block);
    await api(route, { ...request, status: 500 });
    await rm(block, { recursive: true });
  }
  assert.deepEqual(await api("links"), { rev: 0, groups: [] });
  assert.deepEqual(await api("homepage"), home);
  assert.equal((await api("images")).total, 0);
  for (const name of ["orig", "img"]) assert.deepEqual(await readdir(path.join(dir, name)), []);

  const results = await Promise.all([1, 2].map(() =>
    api("links", { method: "PUT", json: { rev: 0, groups }, status: [200, 409] })));
  assert.equal(results.filter(r => r.rev === 1).length, 1);
  assert.equal((await api("links")).rev, 1);
});

test("书签可以从空列表建立，再清空最后一个分组", async t => {
  const { api } = await fixture(t);
  const groups = [{ name: "示例", items: [{ title: "文档", url: "https://example.org" }] }];
  const saved = await api("links", { method: "PUT", json: { rev: 0, groups } });
  assert.equal(saved.groups[0].items.length, 1);
  await api("links", { method: "PUT", json: { rev: saved.rev, groups: [] } });
  assert.deepEqual(await api("links"), { rev: 2, groups: [] });
});

test("允许移出最后一张照片，保留引用保护，删除写盘失败时保留原图", async t => {
  const { api, dir } = await fixture(t);
  const jpg = await sharp({ create: { width: 8, height: 4, channels: 3, background: "red" } }).jpeg().toBuffer();
  const { id } = await api("images", { method: "POST", body: jpg, headers: { "Content-Type": "image/jpeg" }, status: 201 });
  const home = await api("homepage");
  assert.deepEqual(home.gallery, [id]);
  await api("images/" + id, { method: "DELETE", status: 409 });
  await api("homepage", { method: "PUT", json: { ...home, gallery: [] } });
  assert.deepEqual((await api("homepage")).gallery, []);
  await api("theme", { method: "PUT", json: { day: [id], night: [] } });
  await api("images/" + id, { method: "DELETE", status: 409 });
  await api("theme", { method: "PUT", json: { day: [], night: [] } });
  const block = path.join(dir, "index.json.tmp");
  await mkdir(block);
  await api("images/" + id, { method: "DELETE", status: 500 });
  assert.deepEqual(await readFile(path.join(dir, "orig", id + ".jpg")), jpg);
  assert.equal((await api("images")).total, 1);
  await rm(block, { recursive: true });
  await api("images/" + id, { method: "DELETE" });
  assert.equal((await api("images")).total, 0);
  for (const name of ["orig", "img"]) assert.deepEqual(await readdir(path.join(dir, name)), []);
});

test("超过 300 张照片仍可翻页并按相册查询，时间相同也不重不漏", async t => {
  const images = Array.from({ length: 301 }, (_, i) => ({
    id: String(i).padStart(3, "0"), album: i === 300 ? "旧相册" : "新相册", createdAt: "2026-01-01",
  }));
  const { api } = await fixture(t, { "index.json": JSON.stringify({ images }) });
  assert.equal((await api("albums")).albums.length, 2);
  const first = await api("images?limit=500");
  const last = await api("images?limit=60&offset=300");
  assert.equal(first.images.length, 300);
  assert.equal(last.images.length, 1);
  assert.equal(new Set([...first.images, ...last.images].map(i => i.id)).size, 301);
  assert.equal((await api("images?album=旧相册")).images[0].id, "300");
  assert.equal((await api("images?limit=-1")).images.length, 120);
});

test("超限及格式错误的表单返回明确状态，后续请求仍正常", async t => {
  const { api } = await fixture(t);
  await api("profile", { method: "POST", json: { nick: "x".repeat(9000) }, status: 413 });
  for (const body of ["null", "[1]", "{", ""]) {
    await api("profile", { method: "POST", body, status: 400 });
  }
  assert.equal((await api("session")).nick, "tester");
});

test("上传新头像失败时原头像保持可读，换图成功才清理旧文件", async t => {
  const { api, dir } = await fixture(t);
  const upload = async (color, status) => api("avatar", {
    method: "PUT", status, headers: { "Content-Type": "image/png" },
    body: await sharp({ create: { width: 8, height: 8, channels: 3, background: color } }).png().toBuffer(),
  });
  const first = await upload("blue", 200);
  const folder = path.join(dir, "avatar");
  const files = await readdir(folder);
  const orig = await readFile(path.join(folder, files[0]));
  const block = path.join(dir, "users.json.tmp");
  await mkdir(block);
  await upload("red", 500);
  assert.equal((await api("session")).avatar, first.avatar);
  assert.deepEqual(await readdir(folder), files);
  assert.deepEqual(await readFile(path.join(folder, files[0])), orig);
  await rm(block, { recursive: true });
  const next = await upload("red", 200);
  assert.notEqual(next.avatar, first.avatar);
  assert.equal((await readdir(folder)).length, 1);
  assert.notDeepEqual(await readdir(folder), files);
});
