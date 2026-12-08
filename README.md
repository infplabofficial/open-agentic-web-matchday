# MatchDay Agent — two agentic websites that settle a football match

**Open Agentic Web Challenge (Cognizant) submission.** Two independently published
agentic websites, each with its own public manifest, network and interface, where one
site's assistant calls the other's and the two settle a booking between them.

* **Haesol FC** (`./matchday`) — an amateur football club in Gimhae publishes its weekly
  hours, squad, guest places and friendlies.
* **PitchBook** (`./pitchbook`) — a futsal venue publishes its three courts, hourly prices,
  free times and a 30-minute hold.

The scene the whole build exists for:

> A team captain opens Haesol FC and writes *"Can we play a friendly on Sunday at 09:00?
> Eleven players, and we're Jangyu Rovers."*
>
> 1. Haesol FC's assistant asks **PitchBook** for a quote: `pitchbook` — the visitor sees a
>    consent card naming PitchBook and the request.
> 2. PitchBook's own network runs in the same browser, on the same visitor key, and answers
>    from its own court data: Court A is free, the total is 100,000 KRW.
> 3. The visitor confirms the match in Haesol FC's dialog. Haesol FC gets match code `HS-F-002`.
> 4. Haesol FC asks PitchBook for a hold. PitchBook's window opens — on PitchBook's own
>    origin — showing the court, the hours and the total, and asking for the visitor's name
>    and phone number. Its chat gets back only `PB-H-001` and the hold.
>
> Both sites now hold their half of the same booking, and no one typed a name into a chat.

## Spec conformance (MVP Profile 0.3, 18 November 2026)

A conforming open agentic website publishes four things. Each site has all four, and the
pair exercises the linking rules:

| Requirement | Haesol FC | PitchBook |
| --- | --- | --- |
| A publicly accessible `.json` file describing the network and its capabilities | `agent-manifest.json` + `matchday.network.json` | `agent-manifest.json` + `pitchbook.network.json` |
| A `runtime` that runs the network in the browser | `runtime/` (the skill's runtime, unmodified) | `runtime/` |
| An interface for users and agents | `index.html`, `js/app.js`, the mounted assistant | `index.html`, `js/app.js`, the mounted assistant |
| An interface to configure the LLM and key | ⚙ AI model settings in the runtime (BYOK: Otari, OpenRouter, or any OpenAI-compatible router) | same |
| Runs on ordinary HTTPS hosting with CORS | `_headers` for Cloudflare Pages/Netlify | `_headers` |
| Calls another agentic site | declares `http://localhost:8081/pitchbook` in the agent's `tools`, `link_labels` and `allowed_peers` | shares reads through `bridge/bridge-actions.js` and a hold through `bridge/hold-window.js` |
| No server-side agent runtime, no site-paid model calls | static files only; the visitor's key | static files only; the visitor's key |

The networks are data-only Neuro SAN HOCON, resolved to JSON by the skill's own build
script (the runtime's parser and validator), not hand-written JSON.

## Architecture

```
                 visitor's browser, one tab
   ┌───────────────────────────────────────────────────────────────┐
   │  Haesol FC page (127.0.0.1:8080)                              │
   │  ┌──────────────────────────┐      ┌───────────────────────┐  │
   │  │ team page: hours, slots  │      │ assistant (runtime)   │  │
   │  │ App.page → team-data.js  │◀────▶│ front agent           │  │
   │  └──────────────────────────┘      │  website_* actions    │  │
   │                                    └──────────┬────────────┘  │
   │                                     consent card │ + visitor key
   │                                    ┌────────────▼────────────┐ │
   │                                    │ partner tool:           │ │
   │                                    │  .../pitchbook          │ │
   │                                    └────────────┬────────────┘ │
   │   fetches PitchBook's manifest, network, links.json, bridge/    │
   │   runs PitchBook's network here, on this key                    │
   │                                    ┌────────────▼────────────┐ │
   │                                    │ PitchBook network       │ │
   │                                    │  bridge reads:          │ │
   │                                    │   get_pitch_state       │ │
   │                                    │   quote_booking         │ │
   │                                    └────────────┬────────────┘ │
   │  hidden frame on PitchBook's origin ◀───────────┘               │
   │  (fresh store + page HTML)                                      │
   │                                                                 │
   │  hold: PitchBook opens its own window ──▶ visitor types details │
   │        chat receives only the hold code                         │
   └───────────────────────────────────────────────────────────────┘
```

Each site works alone: Haesol FC answers about its hours and guests, PitchBook prices and
holds courts, and either page stays usable if the assistant fails to boot.

## Run the demo

Node 22 or newer, no dependencies. From this folder:

```bash
npm test                 # contract between the two sites
npm run serve:matchday   # http://127.0.0.1:8080
npm run serve:pitchbook  # http://localhost:8081
```

Open `http://127.0.0.1:8080/`, expand **⚙ AI model settings**, paste an Otari key (or use
**Connect with OpenRouter** / **Connect with Otari**), then try the sample queries in the
site's README. One partner call costs more than the consent card's token estimate.

`npm test` in each site runs that site's own tests:

```bash
cd matchday && npm test    # 9 tests: network, manifest, actions, refusals, dialog
cd pitchbook && npm test   # 9 tests: prices, availability, holds, bridge, dialog
```

All 25 tests pass (7 contract + 9 + 9), and both builds report zero errors and zero
warnings.

## Deploy

Two static sites, two Cloudflare Pages projects. Nothing else is needed.

1. **Create the projects.** In Cloudflare Pages, create `matchday` from this repository
   with build command *none* and output directory `matchday`; create `pitchbook` the same
   way with output directory `pitchbook`. (Wrangler: `wrangler pages deploy matchday` from
   inside the folder.)
2. **Give each site its real addresses and rebuild.** The sites ship set for the local
   demo. One command rewrites the partner URL, the consent-card label, `allowed_peers`, the
   bridge's `callerOrigins` and the two pages' links, then rebuilds both networks:

   ```bash
   node tools/configure-hosts.mjs \
     --matchday https://matchday.pages.dev \
     --pitchbook https://pitchbook.pages.dev
   ```

   Keep the network names (`matchday`, `pitchbook`): the partner tool's name comes from the
   URL's last path segment.
3. **Check the headers.** Each `_headers` file sends `Access-Control-Allow-Origin: *` on the
   six public agent files and the sandbox worker's CSP, and leaves `bridge/` frameable.
   Cloudflare Pages applies it automatically.
4. **Check the pair from a browser.** Serve or deploy both, open Haesol FC, and run
   `node matchday/tools/check-partner.mjs https://pitchbook.pages.dev/pitchbook --origin https://matchday.pages.dev`,
   then `node pitchbook/tools/check-partner.mjs https://pitchbook.pages.dev/pitchbook`.
5. **List the sites** (optional): a pull request to the agentic-web
   [list of agentic websites](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md),
   and the NANDA Index. Both are public listings; do them only when you mean to publish.

### Submitting to Devpost

* **Site URL:** the Haesol FC deployment (`https://matchday-haesol.pages.dev/`) — it contains the
  four required elements and demonstrates the call to the second site. Give PitchBook's URL
  (`https://pitchbook-haesol.pages.dev/`) in the description as the linked site.
* **2-minute YouTube video:** a screen recording of the scene above, with **your own voice**
  explaining it. Script outline in `docs/video-script.md`.
* **Screenshots:** the team page, the consent card, PitchBook's hold window, and the result
  in both chats.
* **Text description:** `docs/submission-description.md`.

## Design decisions worth knowing

- **Two sites, not one with two pages.** The challenge asks for sites that call each other.
  Each has its own origin, manifest, network file and bridge, so the call is a real
  cross-origin fetch followed by a second network running in the caller's browser.
- **The reads are shared with `"*"`, the write only with Haesol FC.** Both shared reads
  return what PitchBook's page already publishes (rates, free times, address). The hold
  names an exact origin, never `"*"`, and takes no personal data as input: the visitor types
  their name and phone in PitchBook's own window.
- **Amounts the visitor agreed to are passed and checked.** `confirm_mercenary` refuses a
  changed `expectedFee`, `hold_booking` a changed `expectedTotal`, and `confirm_match` will
  not record a match without the court total PitchBook quoted. A price that moved while the
  visitor was deciding cannot be confirmed silently.
- **Business rules live in one place per site.** `js/team-data.js` and `js/pitch-data.js`
  hold every rule; the page's buttons, the assistant's tools and the bridge call the same
  functions. The actions module only wraps them.
- **The date is read from the clock on every call**, never from the page's load time, and
  every date is returned both as `YYYY-MM-DD` and with its weekday, because the model has
  no clock.
- **No site tool for a partner beyond what it shares.** Haesol FC's agent never gets
  PitchBook's page actions; it gets the three actions PitchBook's bridge shares, exactly as
  the spec's linking model describes.

## Limits and honest caveats

- **A live model run was not possible here.** This build ran without an LLM key, so the
  tests drive the real runtime with a scripted model (`tests/scripted_model.mjs`) and check
  the network, the actions, the refusals, the dialogs and the bridge. What a real model does
  with the instructions — which tool it picks, how it words an answer — is checked by
  running the sample queries in a browser with a key, and that is the step left for the
  person submitting.
- **The page's own text is checked in a browser.** The Node DOM stand-in knows the page's
  ids but not its text, so `get_team_state`'s page facts (address, phone, partner link) are
  structurally tested and content-checked in a browser.
- **Holds are per tab.** A static site has no server; a hold lives in the browser memory
  that made it, exactly as the demo says.
- **Static hosting only**, with the skill's patched runtime; `read` and `write` tools run
  without a dialog and only `irreversible` ones ask, which the spec asks to be told.
- **One partner call per visitor message** and four per turn; a partner that never answers
  leaves the chat waiting until the page reloads.
- The **network file, instructions included, is public** — that is what makes it runnable by
  another site.

## Files

```
README.md                     this file
docs/submission-description.md  the English text description for Devpost
docs/video-script.md          a two-minute shot list and voice-over script
tools/build-network.mjs       the skill's HOCON → network JSON build + checks
tools/serve-site.mjs          local server that sends the CORS headers
tools/network.template.hocon  the shared rules every agent network keeps
tools/configure-hosts.mjs     rewrite the partner URLs for a real deployment
templates/bridge/             the bridge page the build copies into each site
tests/contract.test.mjs       the pair's contract, checked without either site running
matchday/                     site A — Haesol FC
pitchbook/                    site B — PitchBook
THIRD-PARTY-NOTICES.md        licences for the runtime and the build tools
```

## Third-party code

`runtime/`, `tools/build-network.mjs`, `tools/serve-site.mjs`, each site's
`tools/check-partner.mjs` and `templates/bridge/action-bridge.html` come from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
(Apache-2.0), the challenge's reference toolchain. They are unmodified except that
`build-network.mjs` reads the shared rules from `tools/network.template.hocon` instead of
the skill folder. See `THIRD-PARTY-NOTICES.md`.
