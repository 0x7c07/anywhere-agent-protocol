import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { CodexAdapter } from "../src/adapter.js";
import { FakeRpc } from "./fake-rpc.js";

async function setup(t: TestContext, enabled = () => true, title?: string) {
  const rpc = new FakeRpc();
  rpc.willRespond("initialize", {});
  rpc.willRespond("model/list", { data: [] });
  rpc.willRespond("permissionProfile/list", { data: [] });
  rpc.willRespond("thread/start", { thread: { id: "t1" } });
  const options = { rpc, shouldAutoTitle: enabled };
  const adapter = await CodexAdapter.connect(options);
  t.after(() => adapter.close());
  const { session } = await adapter.createSession({ title }, {});
  const send = (id: string) => {
    rpc.willRespond("turn/start", { turn: { id } });
    return adapter.send({ session_id: session.id, client_msg_id: id, parts: [{ type: "text", text: "帮忙检查一下登录跳转" }] }, {});
  };
  const finish = (id = "first", status = "completed") =>
    rpc.push("turn/completed", { threadId: session.id, turn: { id, status } });
  const calls = (method: string) => rpc.calls.filter((call) => call.method === method).map((call) => call.params);
  const current = () => adapter.engine.getSession(session.id);
  await send("first");
  return { rpc, adapter, send, finish, calls, current };
}

test("completion in the same stdio batch as turn/start still finishes the first turn and generates one title", async (t) => {
  const rpc = new FakeRpc();
  rpc.willRespond("initialize", {});
  rpc.willRespond("model/list", { data: [] });
  rpc.willRespond("permissionProfile/list", { data: [] });
  rpc.willRespond("thread/start", { thread: { id: "fast" } });
  rpc.willRespond("thread/sample", { sourceTurnId: "one", text: "快速回复" });
  rpc.willRespond("thread/read", { thread: { name: null } });
  rpc.willRespond("thread/name/set", {});
  const adapter = await CodexAdapter.connect({ rpc, shouldAutoTitle: () => true });
  t.after(() => adapter.close());
  await adapter.createSession({}, {});
  let accept!: (value: unknown) => void;
  rpc.willRespond("turn/start", new Promise((r) => { accept = r; }));
  const sending = adapter.send({ session_id: "fast", client_msg_id: "msg", parts: [{ type: "text", text: "你好" }] }, {});
  await setImmediate();
  accept({ turn: { id: "one" } });
  rpc.push("turn/started", { threadId: "fast", turn: { id: "one" } });
  rpc.push("item/completed", { threadId: "fast", turnId: "one", item: { type: "agentMessage", id: "reply", text: "你好" } });
  rpc.push("turn/completed", { threadId: "fast", turn: { id: "one", status: "completed" } });
  await sending;
  await setImmediate();
  const snap = await adapter.getSnapshot({ session_id: "fast" }, {});
  assert.equal(snap.session.status, "idle");
  assert.equal(snap.session.title, "快速回复");
  assert.deepEqual(snap.turns[0]?.items.map((i) => i.type), ["user", "message"]);
  assert.equal(rpc.calls.filter((c) => c.method === "thread/sample").length, 1);
});

test("samples once on the original thread and saves a title without adding a turn or delaying the queue", async (t) => {
  const { rpc, adapter, finish, current, calls } = await setup(t);
  let resolve!: (value: unknown) => void;
  rpc.willRespond("thread/sample", new Promise((r) => { resolve = r; }));
  rpc.willRespond("turn/start", { turn: { id: "second" } });
  await adapter.send({ session_id: "t1", client_msg_id: "second", delivery: "queue", parts: [{ type: "text", text: "再检查一次" }] }, {});
  finish();
  await setImmediate();
  assert.equal(current().status, "running");
  assert.equal(calls("turn/start").length, 2);
  assert.equal(calls("thread/sample").length, 1);
  const { prompt, ...sample } = calls("thread/sample")[0] as { prompt: string };
  assert.match(prompt, /title/);
  assert.deepEqual(sample, { threadId: "t1", expectedTurnId: "first", disableMcp: true });
  rpc.willRespond("thread/read", { thread: { name: null } });
  rpc.willRespond("thread/name/set", {});
  resolve({ sourceTurnId: "first", text: "  检查登录跳转  " });
  await setImmediate();
  assert.deepEqual(calls("thread/name/set"), [{ threadId: "t1", name: "检查登录跳转" }]);
  assert.equal(current().title, "检查登录跳转");
  finish("second");
  await setImmediate();
  assert.equal(calls("thread/sample").length, 1);
  assert.equal((await adapter.getSnapshot({ session_id: "t1" }, {})).turns.length, 2);
});

test("no extra model request for a disabled setting, an explicit title, failed or interrupted turns", async (t) => {
  for (const kind of ["disabled", "named", "failed", "interrupted"]) {
    const { calls, finish, send } = await setup(t, () => kind !== "disabled", kind === "named" ? "手动指定" : undefined);
    finish("first", kind === "failed" || kind === "interrupted" ? kind : "completed");
    await send("second");
    finish("second");
    await setImmediate();
    assert.equal(calls("thread/sample").length, 0, kind);
  }
});

test("an in-flight title respects manual renames, external names and a setting switched off", async (t) => {
  for (const kind of ["manual", "external", "read", "disabled", "deleted"]) {
    let enabled = true;
    const { adapter, rpc, finish, current, calls } = await setup(t, () => enabled);
    let resolve!: (value: unknown) => void;
    rpc.willRespond("thread/sample", new Promise((r) => { resolve = r; }));
    rpc.willRespond("thread/read", { thread: { name: kind === "read" ? "已命名" : null } });
    rpc.willRespond("thread/name/set", {});
    finish();
    assert.equal(current().status, "idle");
    if (kind === "manual") await adapter.renameSession({ session_id: "t1", title: "手动指定" }, {});
    if (kind === "external") rpc.push("thread/name/updated", { threadId: "t1", threadName: "手动指定" });
    if (kind === "disabled") enabled = false;
    if (kind === "deleted") {
      rpc.willRespond("thread/delete", {});
      await adapter.deleteSession({ session_id: "t1" }, {});
    }
    resolve({ sourceTurnId: "first", text: "不应覆盖" });
    await setImmediate();
    assert.deepEqual(calls("thread/name/set"), kind === "manual" ? [{ threadId: "t1", name: "手动指定" }] : [], kind);
    if (kind === "manual" || kind === "external") assert.equal(current().title, "手动指定");
  }
});

test("unsupported sampling, invalid output or a failed rename retain the preview", async (t) => {
  for (const text of [undefined, null, "", "第一行\n解释", "a".repeat(300), "标题"]) {
    const { rpc, finish, current, calls } = await setup(t);
    if (text === undefined) rpc.willReject("thread/sample", "method not found");
    else rpc.willRespond("thread/sample", { sourceTurnId: "first", text });
    rpc.willRespond("thread/read", { thread: { name: null } });
    rpc.willReject("thread/name/set", "write failed");
    finish();
    await setImmediate();
    assert.equal(current().title, "帮忙检查一下登录跳转");
    assert.equal(current().status, "idle");
    assert.equal(calls("thread/name/set").length, text === "标题" ? 1 : 0);
  }
});
