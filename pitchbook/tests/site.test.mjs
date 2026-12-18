// Checks that PitchBook's network, manifest, actions and bridge work together.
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

const NETWORK_NAME = "pitchbook";
const FRONT_AGENT = "pitchbook_assistant";
const BASE = "http://localhost:8081";

// Page scripts touch the DOM when they load, so give them a stand-in first.
globalThis.document = StubDocument.fromHtml(await readFile(new URL("../index.html", import.meta.url), "utf8"), `${BASE}/`);
globalThis.Option = StubOption;
const { registerActions } = await import("../site-actions.js");
const { App } = await import("../js/app.js");
const { AssistantMount } = await import("../site.js");
const { registerActions: registerBridgeActions } = await import("../bridge/bridge-actions.js");

const config = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const network = new AgentNetwork(config, NETWORK_NAME);

/**
 * The harness the tests share: a registry with this site's actions, and a runner context.
 */
class SiteTest {
  static scope() {
    return { base: BASE, network: NETWORK_NAME };
  }

  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({ register: registry.register.bind(registry, SiteTest.scope()) });
    return registry;
  }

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

  static async approve() {
    return true;
  }

  static async decline() {
    return false;
  }

  static ref(registry, name) {
    for (const entry of registry.catalog(SiteTest.scope())) {
      if (entry.name === name) {
        return entry.ref;
      }
    }
    throw new Error(`Action ${name} is not registered.`);
  }

  static async run(registry, name, args, approve = SiteTest.approve) {
    const plan = registry.prepare({ kind: "action", action: SiteTest.ref(registry, name), arguments: args });
    const receipts = await registry.execute(plan, approve, `test-${name}`);
    return receipts === null ? { status: "cancelled", result: null } : receipts[0];
  }

  /**
   * Find the coming date with a weekday.
   *
   * :param weekday: 0 for Sunday, 6 for Saturday.
   * :param least: The fewest days ahead, so a booking is never for a time already gone.
   * :return: The date as YYYY-MM-DD.
   */
  static isoOn(weekday, least = 1) {
    for (const slot of App.page.getState().availability[0].days) {
      const date = new Date(`${slot.date}T00:00:00`);
      const offset = Math.round((date - new Date(`${App.page.getState().today.date}T00:00:00`)) / 86400000);
      if (date.getDay() === weekday && offset >= least) {
        return slot.date;
      }
    }
    throw new Error(`No day ${weekday} in the next two weeks.`);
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
  // This site calls no partner: no link labels, no allowed peers, and the front agent
  // lists only its own website actions, each as a website_<name> tool.
  assert.equal(config.link_labels, undefined);
  assert.deepEqual(manifest.allowed_peers, []);
  assert.deepEqual(network.getAgentSpec(FRONT_AGENT).tools, manifest.actions.agentTools.map((name) => `website_${name}`));
});

test("every action in agentTools is registered local-only, and nothing else is", async () => {
  const registry = await SiteTest.registry();
  const catalog = registry.catalog(SiteTest.scope());
  assert.deepEqual(catalog.map((entry) => entry.name).sort(), [...manifest.actions.agentTools].sort());
  for (const entry of catalog) {
    assert.equal(entry.availability, "local-only", `${entry.name} is not local-only`);
  }
});

test("prices follow the rate rules, line by line", () => {
  const sunday = SiteTest.isoOn(0);
  const saturdayEvening = SiteTest.isoOn(6);
  const wednesday = SiteTest.isoOn(3);

  // Weekend, outdoor, daytime: 40,000 + 10,000 an hour.
  const weekend = App.page.quoteBooking({ pitchId: "haesol-a", date: sunday, startTime: "10:00", hours: 2, players: 11 });
  assert.equal(weekend.ok, true);
  assert.equal(weekend.perHourKrw, 50000);
  assert.equal(weekend.totalKrw, 100000);
  assert.equal(weekend.total, "100,000 KRW");
  assert.deepEqual(weekend.breakdown.map((row) => row.label), ["Base rate, Haesol Futsal Park — Court A", "Weekend rate"]);
  assert.equal(weekend.endTime, "12:00");

  // Weekday evening, indoor: 60,000 + 8,000 peak an hour, and no floodlights indoors.
  const indoor = App.page.quoteBooking({ pitchId: "gimhae-indoor", date: wednesday, startTime: "20:00", hours: 2, players: 10 });
  assert.equal(indoor.ok, true);
  assert.equal(indoor.perHourKrw, 68000);
  assert.equal(indoor.totalKrw, 136000);
  assert.deepEqual(indoor.breakdown.map((row) => row.label), ["Base rate, Gimhae Indoor Futsal Arena", "Weekday evening peak"]);

  // Weekend evening, outdoor: 40,000 + 10,000 weekend + 5,000 floodlights an hour.
  const lights = App.page.quoteBooking({ pitchId: "haesol-a", date: saturdayEvening, startTime: "20:00", hours: 1, players: 10 });
  assert.equal(lights.ok, true);
  assert.equal(lights.perHourKrw, 55000);
  assert.equal(lights.totalKrw, 55000);
  assert.deepEqual(lights.breakdown.map((row) => row.label), ["Base rate, Haesol Futsal Park — Court A", "Weekend rate", "Floodlights"]);
});

test("a quote refuses a booked court, a late finish and a party that does not fit", () => {
  const saturday = SiteTest.isoOn(6);
  const taken = App.page.quoteBooking({ pitchId: "haesol-a", date: saturday, startTime: "08:00", hours: 2, players: 11 });
  assert.equal(taken.ok, false);
  assert.match(taken.reason, /Gimhae amateur league/);

  const late = App.page.quoteBooking({ pitchId: "haesol-a", date: saturday, startTime: "21:00", hours: 2, players: 11 });
  assert.equal(late.ok, false);
  assert.match(late.reason, /close at 22:00/);

  const crowded = App.page.quoteBooking({ pitchId: "haesol-b", date: saturday, startTime: "10:00", hours: 1, players: 11 });
  assert.equal(crowded.ok, false);
  assert.match(crowded.reason, /at most 10 players/);

  const onTheHour = App.page.quoteBooking({ pitchId: "haesol-a", date: saturday, startTime: "10:30", hours: 1, players: 11 });
  assert.equal(onTheHour.ok, false);
  assert.match(onTheHour.reason, /on the hour/);
});

test("a hold is made, blocks the court, and refuses a stale total", async () => {
  const registry = await SiteTest.registry();
  const sunday = SiteTest.isoOn(0);
  const quote = App.page.quoteBooking({ pitchId: "haesol-a", date: sunday, startTime: "10:00", hours: 2, players: 11 });
  assert.equal(quote.ok, true);

  const stale = await SiteTest.run(registry, "hold_booking", {
    pitchId: "haesol-a",
    date: sunday,
    startTime: "10:00",
    hours: 2,
    players: 11,
    expectedTotal: quote.totalKrw + 1000,
    name: "Sam Lee",
    phone: "+82 10 1234 5678",
  });
  assert.equal(stale.result.ok, false);
  assert.match(stale.result.reason, /now costs 100,000 KRW/);

  const declined = await SiteTest.run(registry, "hold_booking", {
    pitchId: "haesol-a",
    date: sunday,
    startTime: "10:00",
    hours: 2,
    players: 11,
    expectedTotal: quote.totalKrw,
    name: "Sam Lee",
    phone: "+82 10 1234 5678",
  }, SiteTest.decline);
  assert.equal(declined.status, "cancelled");
  assert.equal(App.page.getState().holds.length, 0);

  const held = await SiteTest.run(registry, "hold_booking", {
    pitchId: "haesol-a",
    date: sunday,
    startTime: "10:00",
    hours: 2,
    players: 11,
    expectedTotal: quote.totalKrw,
    name: "Sam Lee",
    phone: "+82 10 1234 5678",
  });
  assert.equal(held.result.ok, true);
  assert.match(held.result.code, /^PB-H-\d{3}$/);
  const state = App.page.getState();
  assert.equal(state.holds.length, 1);
  assert.equal(state.holds[0].code, held.result.code);
  assert.equal(state.holds[0].total, "100,000 KRW");

  // The hold closes the same hours, in a fresh quote and in a fresh store.
  const blocked = App.page.quoteBooking({ pitchId: "haesol-a", date: sunday, startTime: "10:00", hours: 1, players: 11 });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /hold until/);

  const refusedPhone = await SiteTest.run(registry, "hold_booking", {
    pitchId: "haesol-a",
    date: SiteTest.isoOn(0, 8),
    startTime: "10:00",
    hours: 2,
    players: 11,
    expectedTotal: 100000,
    name: "Sam Lee",
    phone: "abc",
  });
  assert.equal(refusedPhone.result.ok, false);
  assert.match(refusedPhone.result.reason, /phone number/);
});

test("the read tool answers through the runtime with the courts, the rules and the free times", async () => {
  const registry = await SiteTest.registry();
  const model = new ScriptedModel([
    { tool: "website_get_pitch_state", arguments: {} },
    { text: "Court A is free on Sunday morning." },
  ]);
  const result = await runAgent(SiteTest.context(registry, model), FRONT_AGENT, "Which court is free on Sunday?");
  const state = App.page.getState();
  assert.equal(state.pitches.length, 3);
  assert.equal(state.rules.maxHours, 3);
  assert.ok(state.availability[0].days.length >= 7);
  assert.match(result.text, /Court A/);
});

test("the irreversible hold is hidden without a confirmation callback", async () => {
  const registry = await SiteTest.registry();
  const spec = network.getAgentSpec(FRONT_AGENT);
  const table = await buildToolTable(SiteTest.context(registry, new ScriptedModel([]), { confirm: undefined }), spec, [], null);
  assert.equal(table.toolByName.get("website_get_pitch_state")?.kind, "website");
  assert.equal(table.toolByName.get("website_hold_booking"), undefined);
});

test("the bridge shares both reads with every site, and the hold only with MatchDay", async () => {
  const registry = new ActionRegistry();
  const scope = { base: "http://localhost:8081", network: NETWORK_NAME };
  await registerBridgeActions({ register: registry.register.bind(registry, scope) });
  const catalog = registry.catalog(scope);
  const byName = new Map(catalog.map((entry) => [entry.name, entry]));
  assert.deepEqual([...byName.keys()].sort(), ["get_pitch_state", "hold_booking", "quote_booking"]);
  for (const name of ["get_pitch_state", "quote_booking"]) {
    assert.equal(byName.get(name).availability, "bridge");
  }
  const stateEntry = byName.get("get_pitch_state");
  // A different Sunday from the hold's, so this test works on its own.
  const sunday = SiteTest.isoOn(0, 8);
  const quoted = App.page.quoteBooking({ pitchId: "haesol-a", date: sunday, startTime: "14:00", hours: 2, players: 11 });

  // The bridge's quote takes the same input and gives the same total as the page's.
  const bridgeQuote = await registry.execute(
    registry.prepare({ kind: "action", action: byName.get("quote_booking").ref, arguments: { pitchId: "haesol-a", date: sunday, startTime: "14:00", hours: 2, players: 11 } }),
    SiteTest.approve,
    "test-bridge-quote",
  );
  assert.equal(bridgeQuote[0].result.ok, true);
  assert.equal(bridgeQuote[0].result.totalKrw, quoted.totalKrw);

  const hold = byName.get("hold_booking");
  assert.equal(hold.effect, "irreversible");
  // The visitor types their details in the site's own window, so no input carries them.
  assert.deepEqual(Object.keys(hold.inputSchema.properties).sort(), ["date", "expectedTotal", "hours", "pitchId", "players", "startTime"]);
});

test("the dialog carries the hold's real price and the visitor's details", () => {
  const dialog = AssistantMount.DIALOGS.hold_booking;
  for (const key of ["title", "sentence", "confirm", "decline"]) {
    assert.ok(dialog[key] && dialog[key].length > 3, `hold_booking.${key} is not filled in`);
  }
  const saturday = SiteTest.isoOn(6);
  const content = AssistantMount.dialogContent({
    action: "hold_booking",
    origin: BASE,
    effect: "irreversible",
    arguments: {
      pitchId: "haesol-a",
      date: saturday,
      startTime: "14:00",
      hours: 2,
      players: 11,
      expectedTotal: 100000,
      name: "Sam Lee",
      phone: "+82 10 1234 5678",
    },
  });
  assert.equal(content.refusal, undefined);
  assert.equal(content.details.Total, "100,000 KRW");
  assert.equal(content.details["Hold"], "The court is held for 30 minutes");
  assert.equal(content.details.Phone, "+82 10 1234 5678");

  const refused = AssistantMount.dialogContent({
    action: "hold_booking",
    origin: BASE,
    effect: "irreversible",
    arguments: {
      pitchId: "haesol-a",
      date: saturday,
      startTime: "14:00",
      hours: 2,
      players: 11,
      expectedTotal: 1000,
      name: "Sam Lee",
      phone: "+82 10 1234 5678",
    },
  });
  assert.ok(refused.refusal);
});
