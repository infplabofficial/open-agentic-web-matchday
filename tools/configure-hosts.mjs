#!/usr/bin/env node
// Point the two sites at each other's real addresses, then rebuild both networks.
//
// The sites ship set for a local demo: Haesol FC at http://127.0.0.1:8080 and PitchBook
// at http://localhost:8081. A hosted copy needs its own origins, in four places:
// the partner tool URL and its consent-card label, allowed_peers, the bridge's
// callerOrigins, and the two pages' links to each other.
//
// Usage:
//   node tools/configure-hosts.mjs --matchday https://matchday.pages.dev --pitchbook https://pitchbook.pages.dev
//   node tools/configure-hosts.mjs --reset
//
// It rewrites those files and runs build-network.mjs for both sites. It changes nothing
// else. Keep the network names ("matchday", "pitchbook"): the partner tool's name comes
// from the URL's last path segment.
import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LOCAL = {
  matchday: "http://127.0.0.1:8080",
  pitchbook: "http://localhost:8081",
};

/**
 * Read the command line into the two origins, or the local pair.
 *
 * :param argv: The arguments after the script name.
 * :return: {matchday, pitchbook}.
 * :raises Error: When an option has no value or an origin is not http(s).
 */
function parse(argv) {
  const origins = { ...LOCAL };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--reset") {
      return { ...LOCAL };
    }
    if (arg === "--matchday" || arg === "--pitchbook") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error(`${arg} needs a value, such as https://matchday.pages.dev`);
      }
      let url;
      try {
        url = new URL(value);
      } catch (error) {
        throw new Error(`${value} is not a URL.`);
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`${value} must be http or https.`);
      }
      origins[arg.slice(2)] = url.origin;
      index += 1;
    }
  }
  return origins;
}

/**
 * Replace every occurrence of one address in a file.
 *
 * :param file: The file's path, relative to the build root.
 * :param from: The old text.
 * @param to: The new text.
 * :return: The number of replacements.
 */
async function replaceIn(file, from, to) {
  const target = path.join(ROOT, file);
  const text = await readFile(target, "utf8");
  const parts = text.split(from);
  if (parts.length === 1) {
    return 0;
  }
  await writeFile(target, parts.join(to));
  return parts.length - 1;
}

/**
 * Rewrite the files, then rebuild both networks.
 */
async function main() {
  let origins;
  try {
    origins = parse(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
    return;
  }
  const files = [
    "matchday/matchday.hocon",
    "matchday/agent-manifest.json",
    "matchday/index.html",
    "pitchbook/bridge/bridge-actions.js",
    "pitchbook/bridge/hold-window.js",
    "pitchbook/index.html",
  ];
  for (const file of files) {
    const text = await readFile(path.join(ROOT, file), "utf8");
    for (const site of ["matchday", "pitchbook"]) {
      for (const old of [LOCAL[site], `${LOCAL[site]}/pitchbook`, `${LOCAL[site]}/matchday`]) {
        if (text.includes(old)) {
          await replaceIn(file, old, old.endsWith("/pitchbook") ? `${origins[site]}/pitchbook` : old.endsWith("/matchday") ? `${origins[site]}/matchday` : origins[site]);
        }
      }
    }
  }
  console.log(`Haesol FC: ${origins.matchday}`);
  console.log(`PitchBook: ${origins.pitchbook}`);
  for (const [site, network] of [["matchday", "matchday"], ["pitchbook", "pitchbook"]]) {
    const result = spawnSync(process.execPath, [path.join(ROOT, "tools", "build-network.mjs"), `${network}.hocon`, "--manifest", "agent-manifest.json"], {
      cwd: path.join(ROOT, site),
      encoding: "utf8",
    });
    console.log(result.stdout.trim());
    if (result.stderr.trim()) {
      console.error(result.stderr.trim());
    }
    if (result.status !== 0) {
      process.exitCode = result.status;
      return;
    }
  }
  console.log("Done. Serve or deploy both folders, then check each side with tools/check-partner.mjs (see README.md).");
}

await main();
