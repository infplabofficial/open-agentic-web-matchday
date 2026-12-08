// Checks that Haesol FC's network, manifest and actions work together.
// Run: node --test "tests/*.test.mjs"   (Node 22 does not accept a bare folder.)
// These tests use the real runtime and the real page code, with a scripted model.
// They do not call an LLM provider.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const NETWORK_NAME = "matchday";
const FRONT_AGENT = "matchday_assistant";
const BASE = "http://127.0.0.1:8080";

// Page scripts touch the DOM when they load, so give them a stand-in first. It knows the
// ids in index.html, so a mistyped id fails instead of passing silently.
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), `${BASE}/`);
globalThis.Option = StubOption;
const { registerActions } = await import("../site-actions.js");
const { App } = await import("../js/app.js");
// site.js boots the runtime only in a browser. Here it gives the dialog's words.
const { AssistantMount } = await import("../site.js");

const config = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const network = new AgentNetwork(config, NETWORK_NAME);

/**
 * The harness the tests share: a registry with this site's actions, and a runner context.
 */
class SiteTest {
  /**
   * The scope the actions are registered under.
   */
  static scope() {
    return { base: BASE, network: NETWORK_NAME };
  }

  /**
   * A registry with the site's own actions registered.
   */
  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({ register: registry.register.bind(registry, SiteTest.scope()) });
    return registry;
  }

  /**
   * A runner context, as the engine would pass it.
   *
   * :param registry: The action registry.
   * :param model: The scripted model.
   * :param confirm: The confirmation callback, or undefined to leave it out.
   */
  static context(registry, model = new ScriptedModel([]), options = {}) {
    return {
      network: network,
      manifest: manifest,
      actions: registry,
      baseOrigin: BASE,
      displayOrigin: new URL(BASE).host,
      trace: new TraceBus(),
      isTop: true,
      frontMan: FRONT_AGENT,
      history: [],
      llm: model,
      confirmWebsiteActions: Object.hasOwn(options, "confirm") ? options.confirm : SiteTest.approve,
    };
  }

  /**
   * Approve every confirmation.
   */
  static async approve() {
    return true;
  }

  /**
   * Decline every confirmation.
   */
  static async decline() {
    return false;
  }

  /**
   * Find an action's reference by name.
   *
   * :param registry: The registry.
   * :param name: The action name.
   */
  static ref(registry, name) {
    for (const entry of registry.catalog(SiteTest.scope())) {
      if (entry.name === name) {
        return entry.ref;
      }
    }
    throw new Error(`Action ${name} is not registered.`);
  }

  /**
   * Run one action through the registry, as the runtime does for a tool call.
   *
   * :param registry: The registry.
   * :param name: The action name.
   * :param args: Its arguments.
   * :param approve: The confirmation callback, true by default.
   * :return: The receipt.
   */
  static async run(registry, name, args, approve = SiteTest.approve) {
    const plan = registry.prepare({ kind: "action", action: SiteTest.ref(registry, name), arguments: args });
    const receipts = await registry.execute(plan, approve, `test-${name}`);
    // A declined call runs nothing: the registry returns no receipts at all.
    return receipts === null ? { status: "cancelled", result: null } : receipts[0];
  }

  /**
   * Pick a slot that still has places, so one test's guests never fill another's slot.
   *
   * :param least: How many places the test needs.
   * :return: The slot.
   */
  static freeSlot(least = 1) {
    const slots = App.page.getState().mercenarySlots;
    return slots.find((slot) => slot.placesLeft >= least);
  }
}

test("the manifest, the network and the sample queries agree", () => {
  const entry = manifest.networks[0];
  assert.equal(entry.name, NETWORK_NAME);
  assert.equal(entry.front_man, FRONT_AGENT);
  assert.equal(entry.hocon, `./${NETWORK_NAME}.network.json`);
  assert.equal(manifest.deployment.mode, "static");
  assert.deepEqual(entry.sample_queries, config.metadata.sample_queries);
  assert.equal(network.findFrontMan(), FRONT_AGENT);
  assert.deepEqual(validateNetwork(network).errors, []);
});

test("every action in agentTools is registered local-only, and nothing else is", async () => {
  const registry = await SiteTest.registry();
  const catalog = registry.catalog(SiteTest.scope());
  const names = catalog.map((entry) => entry.name).sort();
  assert.deepEqual(names, [...manifest.actions.agentTools].sort());
  for (const entry of catalog) {
    // No availability means local-only: the page's own tools, never shared with a caller.
    assert.equal(entry.availability, "local-only", `${entry.name} is not local-only`);
  }
});

test("the read tool answers through the runtime and returns the page's data", async () => {
  const registry = await SiteTest.registry();
  const model = new ScriptedModel([
    { tool: "website_get_team_state", arguments: {} },
    { text: "We play on Saturday at 10:00." },
  ]);
  const result = await runAgent(SiteTest.context(registry, model), FRONT_AGENT, "When do you play?");
  const state = App.page.getState();
  assert.ok(state.today.date);
  assert.ok(Array.isArray(state.windows) && state.windows.length > 0);
  assert.ok(Array.isArray(state.mercenarySlots) && state.mercenarySlots.length > 0);
  // The page's own text lives in the HTML, which the Node stand-in does not read: a
  // browser check covers the values. Here the keys and the list are what matter.
  assert.deepEqual(Object.keys(state.pageFacts).sort(), ["address", "cannot", "notice", "phone", "pitchBookLink", "pitchBookName"].sort());
  assert.ok(state.pageFacts.cannot.length >= 3);
  assert.match(result.text, /Saturday/);
});

test("the irreversible tools are hidden without a confirmation callback", async () => {
  const registry = await SiteTest.registry();
  const spec = network.getAgentSpec(FRONT_AGENT);
  const table = await buildToolTable(SiteTest.context(registry, new ScriptedModel([]), { confirm: undefined }), spec, [], null);
  assert.equal(table.toolByName.get("website_get_team_state")?.kind, "website");
  assert.equal(table.toolByName.get("website_confirm_mercenary"), undefined);
  assert.equal(table.toolByName.get("website_cancel_mercenary"), undefined);
  assert.equal(table.toolByName.get("website_confirm_match"), undefined);
});

test("a guest joins a slot, and every rule refuses without changing anything", async () => {
  const registry = await SiteTest.registry();
  const before = App.page.getState();
  const slot = SiteTest.freeSlot(2);
  const args = {
    slotId: slot.slotId,
    playerName: "Daniel Oh",
    position: slot.positions[0],
    expectedFee: slot.feeKrw,
  };

  const wrongPosition = slot.positions.includes("GK") ? "FW" : "GK";
  for (const bad of [
    { ...args, slotId: "sat-1999-01-01" },
    { ...args, playerName: "D" },
    { ...args, position: wrongPosition },
    { ...args, expectedFee: slot.feeKrw + 1000 },
  ]) {
    const refused = await SiteTest.run(registry, "confirm_mercenary", bad);
    assert.equal(refused.status, "succeeded");
    assert.equal(refused.result.ok, false);
    assert.ok(refused.result.reason.length > 0);
  }
  assert.equal(App.page.getState().mercenarySlots.find((entry) => entry.slotId === slot.slotId).placesLeft, slot.placesLeft);

  const joined = await SiteTest.run(registry, "confirm_mercenary", args);
  assert.equal(joined.result.ok, true);
  assert.match(joined.result.code, /^HS-M-\d{3}$/);
  const after = App.page.getState();
  assert.equal(after.mercenarySlots.find((entry) => entry.slotId === slot.slotId).placesLeft, slot.placesLeft - 1);
  assert.equal(after.matches.length, before.matches.length);

  const again = await SiteTest.run(registry, "confirm_mercenary", args);
  assert.equal(again.result.ok, false);
  assert.match(again.result.reason, /already in this slot/);

  const declined = await SiteTest.run(registry, "confirm_mercenary", { ...args, playerName: "Sam Lee" }, SiteTest.decline);
  assert.equal(declined.status, "cancelled");
  assert.equal(App.page.getState().mercenarySlots.find((entry) => entry.slotId === slot.slotId).placesLeft, slot.placesLeft - 1);
});

test("a guest booking cancels with its code and name, and frees the place", async () => {
  const registry = await SiteTest.registry();
  const slot = SiteTest.freeSlot(1);
  const joined = await SiteTest.run(registry, "confirm_mercenary", {
    slotId: slot.slotId,
    playerName: "Ryu Seung-chan",
    position: slot.positions[0],
    expectedFee: slot.feeKrw,
  });
  assert.equal(joined.result.ok, true);
  const code = joined.result.code;

  const wrongName = await SiteTest.run(registry, "cancel_mercenary", { code: code, playerName: "Someone Else" });
  assert.equal(wrongName.result.ok, false);
  assert.match(wrongName.result.reason, /name does not match/);

  const cancelled = await SiteTest.run(registry, "cancel_mercenary", { code: code, playerName: "Ryu Seung-chan" });
  assert.equal(cancelled.result.ok, true);
  assert.equal(cancelled.result.slot.placesLeft, slot.placesLeft);
});

test("a friendly is confirmed, with a total the visitor agreed to", async () => {
  const registry = await SiteTest.registry();
  const state = App.page.getState();
  const taken = new Set(state.matches.map((match) => `${match.date}-${match.startTime}`));
  const window = state.windows.find((entry) => !taken.has(`${entry.date}-${entry.startTime}`));
  assert.ok(window, "the team has a free window in the next four weeks");
  const args = {
    date: window.date,
    startTime: window.startTime,
    hours: 2,
    pitchId: window.pitchId,
    players: 11,
    opponentName: "Jangyu Rovers",
    quotedTotalKrw: 100000,
  };

  for (const bad of [
    { ...args, startTime: "13:00" },
    { ...args, hours: 3 },
    { ...args, opponentName: "J" },
    { ...args, pitchId: window.pitchId === "haesol-a" ? "haesol-b" : "haesol-a" },
  ]) {
    const refused = await SiteTest.run(registry, "confirm_match", bad);
    assert.equal(refused.result.ok, false, JSON.stringify(bad));
    assert.ok(refused.result.reason.length > 0);
  }
  assert.equal(App.page.getState().matches.length, state.matches.length);

  const confirmed = await SiteTest.run(registry, "confirm_match", args);
  assert.equal(confirmed.result.ok, true);
  assert.match(confirmed.result.code, /^HS-F-\d{3}$/);
  const after = App.page.getState();
  assert.equal(after.matches.length, state.matches.length + 1);
  assert.ok(after.matches.some((match) => match.code === confirmed.result.code && match.opponent === "Jangyu Rovers"));

  const duplicate = await SiteTest.run(registry, "confirm_match", args);
  assert.equal(duplicate.result.ok, false);
  assert.match(duplicate.result.reason, /already has a match/);
});

test("the dialog has words for each irreversible action, and the site's own details", () => {
  for (const name of ["confirm_mercenary", "cancel_mercenary", "confirm_match"]) {
    const dialog = AssistantMount.DIALOGS[name];
    assert.ok(dialog, `${name} has no dialog`);
    for (const key of ["title", "sentence", "confirm", "decline"]) {
      assert.ok(dialog[key] && dialog[key].length > 3, `${name}.${key} is not filled in`);
    }
    assert.notEqual(dialog.confirm, "Cancel");
  }
  const state = App.page.getState();
  const slot = SiteTest.freeSlot(1);
  const details = AssistantMount.dialogContent({
    action: "confirm_mercenary",
    origin: BASE,
    effect: "irreversible",
    arguments: {
      slotId: slot.slotId,
      playerName: "Hana Kim",
      position: slot.positions[0],
      expectedFee: slot.feeKrw,
    },
  });
  assert.equal(details.refusal, undefined);
  assert.equal(details.details.Slot, `${slot.dateLabel}, ${slot.startTime}-${slot.endTime}`);
  assert.equal(details.details.Fee, slot.fee);
  assert.match(details.exact, /confirm_mercenary/);

  const refused = AssistantMount.dialogContent({
    action: "confirm_mercenary",
    origin: BASE,
    effect: "irreversible",
    arguments: { slotId: "sat-1999-01-01", playerName: "Daniel Oh", position: "GK", expectedFee: 15000 },
  });
  assert.ok(refused.refusal);
  assert.equal(refused.details.refusal, refused.refusal);
});

test("the page's own form and the assistant take the same path", async () => {
  const registry = await SiteTest.registry();
  const slot = SiteTest.freeSlot(2);
  const direct = App.page.joinAsMercenary({
    slotId: slot.slotId,
    playerName: "Form Tester",
    position: slot.positions[0],
    expectedFee: slot.feeKrw,
  });
  assert.equal(direct.ok, true);
  const throughTool = await SiteTest.run(registry, "confirm_mercenary", {
    slotId: slot.slotId,
    playerName: "Form Tester",
    position: slot.positions[0],
    expectedFee: slot.feeKrw,
  });
  // The same name is already in the slot through the page's own form, so the tool's call
  // takes the page's own check and refuses it with the page's own words.
  assert.equal(throughTool.result.ok, false);
  assert.match(throughTool.result.reason, /already in this slot/);
});
