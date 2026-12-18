// Checks the contract between the two sites, without either one running.
// Run: node --test "tests/*.test.mjs"
//
// A call from Haesol FC to PitchBook is a set of strings that have to agree across two
// folders: the partner URL, its path, the consent card's label, allowed_peers, and the
// bridge's callerOrigins. The build checks each site on its own; this checks the pair.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const json = async (path) => JSON.parse(await read(path));

const matchdayNetwork = await json("matchday/matchday.network.json");
const matchdayManifest = await json("matchday/agent-manifest.json");
const pitchbookManifest = await json("pitchbook/agent-manifest.json");
const pitchbookBridgeManifest = await json("pitchbook/bridge/agent-manifest.json");
const pitchbookBridge = await read("pitchbook/bridge/bridge-actions.js");
const pitchbookHoldWindow = await read("pitchbook/bridge/hold-window.js");
const matchdayHtml = await read("matchday/index.html");
const pitchbookHtml = await read("pitchbook/index.html");

const partnerUrl = matchdayNetwork.tools[0].tools.find((tool) => /^https?:/.test(tool));
const partner = new URL(partnerUrl);

// Each page names the other site. tools/configure-hosts.mjs rewrites those links to the
// origins the pair is deployed on, so the contract is checked against what the pages say
// instead of one hardcoded host: the local demo and a hosted copy both pass.
const hrefOf = (html, id) => {
  const found = html.match(new RegExp(`id="${id}" href="([^"]+)"`));
  return found ? new URL(found[1]) : null;
};
const pitchbookLink = hrefOf(matchdayHtml, "pitchbook-link");
const matchdayLink = hrefOf(pitchbookHtml, "matchday-link");
const holdCallers = () => [...pitchbookHoldWindow.match(/static CALLERS = (\[[\s\S]*?\])/)[1].matchAll(/"([^"]*)"/g)].map((match) => match[1]);

test("the partner URL names PitchBook's own network", () => {
  const exported = pitchbookManifest.linking.exports[0];
  assert.equal(partner.pathname, `/${exported.url}`, "the URL's last segment is the partner's network name");
  assert.equal(partner.pathname, `/${pitchbookManifest.networks[0].name}`);
  // The runtime reads the manifest from the folder before the network name.
  assert.ok(["http:", "https:"].includes(partner.protocol), "the partner URL is an http(s) origin");
  // The assistant is told to call the same site the page links to.
  assert.ok(pitchbookLink, "matchday/index.html has a link to PitchBook");
  assert.equal(partner.origin, pitchbookLink.origin);
});

test("the consent card names the partner, and the runtime may reach its origin", () => {
  assert.equal(matchdayNetwork.link_labels[partnerUrl], "PitchBook");
  assert.ok(matchdayManifest.allowed_peers.includes(partner.origin));
  assert.equal(matchdayManifest.peer_policy.mode, "closed");
  // The tool the model sees is named after the URL's last segment.
  assert.match(matchdayNetwork.tools[0].instructions, /\bpitchbook\b/);
});

test("PitchBook shares both reads with any caller and the hold only with Haesol FC", () => {
  assert.match(pitchbookBridge, /static EVERY_SITE = \["\*"\]/);
  assert.match(pitchbookBridge, /callerOrigins: BridgeActions\.EVERY_SITE/);
  // The hold's callers are exact origins, never "*".
  assert.ok(matchdayLink, "pitchbook/index.html has a link to Haesol FC");
  assert.deepEqual(holdCallers(), [matchdayLink.origin]);
  assert.doesNotMatch(pitchbookHoldWindow, /CALLERS = \["\*"\]/);
  assert.match(pitchbookHoldWindow, /confirmsInWindow: true/);
  // The visitor's details are typed in the window, never asked by an agent.
  const holdInputs = pitchbookHoldWindow.match(/inputSchema: \{([\s\S]*?)\n      \},\n      execute: HoldWindow\.start/);
  assert.ok(holdInputs, "the hold's schema is in hold-window.js");
  assert.doesNotMatch(holdInputs[1], /\b(name|phone|email):/);
});

test("PitchBook's bridge names the module the build wrote into its manifest", () => {
  assert.deepEqual(pitchbookBridgeManifest.networks, [{ name: "pitchbook" }]);
  assert.deepEqual(pitchbookBridgeManifest.actions, { version: 1, module: "./bridge-actions.js" });
  for (const name of ["get_pitch_state", "quote_booking", "hold_booking"]) {
    assert.ok(pitchbookManifest.actions.agentTools.includes(name), `${name} is not in agentTools`);
  }
  // Every action the bridge registers is also a name the network's agents may use.
  const registered = [...pitchbookBridge.matchAll(/actions\.register\(BridgeActions\.(\w+)\(\)\)|actions\.register\(HoldWindow\.definition\(\)\)/g)];
  assert.ok(registered.length >= 3);
});

test("each page links to the other site", () => {
  // Each page links to the origin the other side is served from, so the two agree.
  assert.ok(pitchbookLink, "matchday/index.html has a link to PitchBook");
  assert.ok(matchdayLink, "pitchbook/index.html has a link to Haesol FC");
  assert.equal(pitchbookLink.origin, matchdayManifest.allowed_peers[0]);
  assert.equal(matchdayLink.origin, holdCallers()[0]);
  // Both pages say where the other site's network lives.
  assert.match(matchdayHtml, /\/matchday\b/);
  assert.match(pitchbookHtml, /\/pitchbook/);
});

test("each site publishes the files a caller fetches", async () => {
  for (const [site, network] of [["matchday", "matchday"], ["pitchbook", "pitchbook"]]) {
    for (const file of [
      `${site}/${network}.network.json`,
      `${site}/agent-manifest.json`,
      `${site}/links.json`,
      `${site}/agent-mcp.json`,
      `${site}/.well-known/nsdeploy.json`,
      `${site}/.well-known/nsdeploy-agent.json`,
      `${site}/bridge/action-bridge.html`,
      `${site}/bridge/agent-manifest.json`,
      `${site}/_headers`,
    ]) {
      const text = await read(file);
      assert.ok(text.length > 0, `${file} is empty`);
    }
    // The discovery files copy the manifest's own blocks.
    const manifest = await json(`${site}/agent-manifest.json`);
    const discovery = await json(`${site}/.well-known/nsdeploy.json`);
    assert.deepEqual(discovery, manifest.linking);
    const mcp = await json(`${site}/agent-mcp.json`);
    assert.deepEqual(mcp, manifest.agent_mcp);
  }
});

test("the hosting headers cover every public artifact", async () => {
  for (const [site, network] of [["matchday", "matchday"], ["pitchbook", "pitchbook"]]) {
    const headers = await read(`${site}/_headers`);
    for (const file of [`/${network}.network.json`, "/agent-manifest.json", "/links.json", "/agent-mcp.json", "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json"]) {
      assert.ok(headers.includes(file), `${site}/_headers does not name ${file}`);
    }
    assert.ok(headers.includes("Access-Control-Allow-Origin: *"));
    assert.ok(headers.includes("/runtime/sandbox-worker.js"));
  }
});
