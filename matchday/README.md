# Haesol FC — MatchDay Agent

An agentic website for an amateur football club in Gimhae, South Korea. The page is a
normal team site: weekly hours, squad, guest places, friendlies. Its assistant answers from
the page's own data, adds a guest to a session, confirms a friendly — and asks a second
agentic website, **PitchBook**, what a court costs and holds it.

This is site A of the two-site demo for the Open Agentic Web Challenge. Site B is
[`../pitchbook`](../pitchbook).

## What it publishes (MVP Profile 0.3)

| Artifact | File | Purpose |
| --- | --- | --- |
| Agent manifest | `agent-manifest.json` | Networks, front agent, sample queries, BYOK router, peer policy, actions |
| Resolved network | `matchday.network.json` | The data-only Neuro SAN graph the browser runtime executes |
| Runtime | `runtime/` | The browser runtime from the `agentify-website` skill, unmodified |
| Interface | `index.html`, `js/app.js` | The team page and the assistant mount |
| Model and key interface | the runtime's **⚙ AI model settings** | The visitor's own provider, model and key (BYOK) |
| Discovery | `agent-mcp.json`, `.well-known/nsdeploy*.json` | Copies of the manifest's linking and MCP blocks |
| Bridge | `bridge/action-bridge.html`, `bridge/agent-manifest.json` | What a caller site loads before running this network |

The network's URL is this folder plus the network name:

```
http://127.0.0.1:8080/matchday          (local demo)
https://<your-site>/matchday            (hosted)
```

## Actions

| Action | Effect | What it does |
| --- | --- | --- |
| `get_team_state` | read | Team, squad, weekly windows with dates and weekdays, guest slots, confirmed matches, page facts (address, phone, PitchBook link) |
| `list_mercenary_slots` | read | The guest slots on one date |
| `confirm_mercenary` | irreversible | Puts a guest in a slot; refuses a full slot, a position the slot does not need, a duplicate guest and a changed fee |
| `cancel_mercenary` | irreversible | Cancels a guest booking by its code and the player's name |
| `confirm_match` | irreversible | Puts a friendly on the schedule in one of the team's windows, with the court total PitchBook quoted |

Each irreversible action has one read-only check the page's dialog also runs, so the
visitor never confirms something the site would refuse. `confirm_mercenary` takes
`expectedFee` and `confirm_match` takes `quotedTotalKrw`: an amount the visitor agreed to
can change by itself, so a mismatch is refused.

## The linked site

* **Partner network URL:** `http://localhost:8081/pitchbook`
* **Label on the consent card:** `PitchBook`
* **Allowed peer origin:** `http://localhost:8081`
* **What this site's assistant asks it:** a court's free times and price for a date, a
  start time, the hours and the number of players; then a hold on that court.

A request carries only those facts — never a name, an email, a phone number or a booking
code. The runtime shows a card with PitchBook's name, its host and the first 140 characters
of the request before anything is sent; **Always allow** skips the card for that host until
the page is reloaded. PitchBook's network runs in this visitor's browser, on this visitor's
key, and gets only the actions PitchBook's `bridge/bridge-actions.js` shares with this
site — its two reads, and a hold that opens in PitchBook's own window, where the visitor
types their own name and phone number.

A partner call costs more than the card's token estimate. A calling site's visitor also
gets a card for each partner this network asks.

## Run it locally

Node 22 or newer, no dependencies.

```bash
# in this folder
npm run build        # rebuild matchday.network.json and the discovery + bridge files
npm test             # network, manifest and action tests
npm run serve        # http://127.0.0.1:8080
```

To try the two-site demo, run PitchBook on the other host name as well (the runtime's key
cookie is per host, so linked sites are served under different names):

```bash
npm run serve                       # Haesol FC, http://127.0.0.1:8080
cd ../pitchbook && npm run serve    # PitchBook, http://localhost:8081
```

Then open `http://127.0.0.1:8080/`, expand **⚙ AI model settings**, paste an Otari key (or
use **Connect with OpenRouter** / **Connect with Otari**), and ask:

> Can we play a friendly on Sunday at 09:00? Eleven players, and we're Jangyu Rovers.

The assistant quotes the court with PitchBook, confirms the match here (dialog), then asks
PitchBook for a hold, which opens in PitchBook's window. Both sites end up with the result.

On `localhost` and `127.0.0.1` the runtime also saves your key in a cookie that any page on
that host can read: use a key with a low spending limit, and afterwards select **Delete
setup** in ⚙ AI model settings and close the tab.

`npm run check-partner` runs the skill's `check_partner.mjs` against PitchBook's network,
as a caller would, and prints what it can reach.

## Files

```
index.html                 the team page and the assistant mount
styles.css                 page styles + the assistant's CSS variables and layout
js/app.js                  App.page: state reader, operations, rendering
js/team-data.js            the team, its windows, guest slots and the rules
js/dates.js                date and time helpers, worked out from the clock
site-actions.js            registers the five actions
site.js                    boots the runtime, the confirmation dialogs, the consent card
matchday.hocon             source of truth for the network
matchday.network.json      generated by tools/build-network.mjs — do not edit by hand
agent-manifest.json        the public manifest
links.json, agent-mcp.json, .well-known/   published discovery files
bridge/                    written by the build; callers load action-bridge.html
runtime/                   the skill's browser runtime, unchanged
tests/                     Node tests with a DOM stand-in and a scripted model
tools/check-partner.mjs    the skill's partner checker, pointed at this site's runtime
_headers                   CORS and CSP headers for Cloudflare Pages / Netlify
```

## Privacy

The assistant runs in the visitor's browser on the visitor's own model key: this site pays
for no model call and sees no message. A message, and the page data it reads, go to the
provider the visitor picks. Nothing is stored on a server. The page's rules are in
`js/team-data.js`, which the page's own buttons and forms use too.

The network file, including every instruction, is public: that is what makes the network
runnable by another site. It holds no key and no personal data.

## Limits

- Static hosting only; the runtime is a copy of the `agentify-website` skill's runtime.
- `read` and `write` tools run without a dialog; only `irreversible` ones ask. Every action
  here that changes a commitment is `irreversible`.
- Every agent is offered every `website_*` tool; the network has one agent, so this does not
  widen anything here.
- One partner call per visitor message, four partner calls per message, 24 agent calls and
  90 seconds per turn.
- A partner that accepts the connection and never answers leaves the chat waiting until the
  page is reloaded.
- The page's own facts are read from its HTML, so a read action needs a browser; the Node
  tests check the structure, and a browser check covers the text.
