import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { CodexAdapter } from "../src/adapter.js";
import { FakeRpc } from "./fake-rpc.js";

const session_id = "thread";
const turn = { threadId: session_id, turnId: "turn-1" };
const request = {
  ...turn,
  itemId: "rpc-question",
  questions: [{ id: "lang", header: "Language", question: "Which language?", options: [{ label: "Rust" }] }],
};

async function setup(t: TestContext) {
  const rpc = new FakeRpc();
  rpc.willRespond("initialize", {});
  rpc.willRespond("model/list", { data: [] });
  rpc.willRespond("permissionProfile/list", { data: [] });
  rpc.willRespond("thread/start", { thread: { id: session_id } });
  rpc.willRespond("turn/start", { turn: { id: turn.turnId } });
  const adapter = await CodexAdapter.connect({ rpc });
  t.after(() => adapter.close());
  await adapter.createSession({ initial_send: { client_msg_id: "first", parts: [{ type: "text", text: "Start" }] } }, {});
  return { rpc, adapter, snapshot: () => adapter.engine.getSnapshot(session_id) };
}

test("blocking and legacy input requests answer the original RPC and resume the running turn", async (t) => {
  const { rpc, adapter, snapshot } = await setup(t);
  for (const flags of [{ isBlocking: true }, {}]) {
    const response = rpc.serverRequest("item/tool/requestUserInput", { ...request, ...flags });
    const form = snapshot().interactions[0]!;
    assert.equal(form.blocking, true);
    assert.equal(snapshot().session.status, "waiting_interaction");
    await adapter.interact({ session_id, interaction_id: form.id, action_id: "submit", input: { lang: "Rust" } }, {});
    assert.deepEqual(await response, { answers: { lang: { answers: ["Rust"] } } });
    assert.equal(snapshot().session.status, "running");
    assert.deepEqual(snapshot().interactions, []);
  }
  assert.equal(rpc.calls.filter((c) => c.method.startsWith("turn/")).length, 1);
});
