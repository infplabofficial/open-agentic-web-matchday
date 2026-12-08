<!-- Draft text description for the Devpost submission. Replace the bracketed URLs once hosted. -->
# MatchDay Agent — two agentic websites that settle a football match

## The problem

A weekend football match needs two decisions that live on two different websites: the team
has to put the fixture on its own schedule, and someone has to book and pay for the court.
Today a captain does that by hand — a chat group, a phone call to the venue, a screenshot of
the price, a bank transfer — and the two records never meet. Agents were supposed to remove
that work, but they are locked inside the platform that runs them: an assistant on the club's
site cannot price a court on the venue's site.

## What we built

**MatchDay Agent** is two independent open agentic websites that call each other:

* **Haesol FC** — an amateur club in Gimhae, South Korea. Its page publishes its weekly
  hours, squad, guest places and friendlies, and its assistant can add a guest to a session
  or put a friendly on the schedule.
* **PitchBook** — a futsal venue that rents three courts. Its page publishes its hourly
  prices, free times and a 30-minute hold, and its assistant can price and hold a court.

Both follow the Worldwide Agentic Web MVP Profile 0.3: a public `agent-manifest.json` and a
data-only resolved network, a browser runtime that executes the network, an interface for
visitors, and a settings panel where the visitor brings their own model key. There is no
server-side agent and the site owner pays for no model call.

## The scene

A captain writes: *"Can we play a friendly on Sunday at 09:00? Eleven players, and we're
Jangyu Rovers."*

1. Haesol FC's agent asks PitchBook, through a partner tool that runs PitchBook's network in
   this same browser, on this same visitor key. The visitor sees a consent card naming
   PitchBook and the request before anything is sent.
2. PitchBook's network runs with only the actions its bridge shares — two reads, and a hold.
   It answers from its own data: Court A is free, 100,000 KRW for two hours.
3. The visitor confirms the match in Haesol FC's dialog. Match code `HS-F-002`.
4. Haesol FC asks PitchBook to hold the court. PitchBook opens its own window on its own
   origin, shows the court, the hours and the total, and takes the visitor's name and phone
   number there — not in a chat. The chat receives only the hold code, `PB-H-001`.

Two websites, two records, one booking, and the personal details never passed through an
agent.

## Why it is built this way

* **Consent is shown, not assumed.** The runtime's card names the partner and the first 140
  characters of the request. Nothing is fetched before the visitor answers.
* **Amounts are checked, not trusted.** A guest place refuses a changed fee; a hold refuses a
  total that is no longer the court's price; a match will not be recorded without the total
  PitchBook quoted.
* **The site's rules live in the site.** `team-data.js` and `pitch-data.js` hold every rule;
  the page's buttons, the assistant's tools and the bridge all call the same functions, so
  the agent cannot do something the page would refuse.
* **Reads are public facts; writes are not.** Both shared reads return only what PitchBook's
  page already shows, so any agent site may ask. The hold names one calling origin and
  carries no personal data.

## Impact

Amateur sport runs on this exact handoff: a club, a venue, a price, a date. The same pattern
covers a referee, a bus, a coach, a physio — each a small site that publishes what it offers
and can be asked by any agent the visitor chooses. The toolkit that makes it work (a data-only
network, a browser runtime, a bridge that shares only named actions) is published here in
full, so another club or venue can copy it: this is two sites, but the pattern is a league.

[Haesol FC](https://matchday-haesol.pages.dev/) · [PitchBook](https://pitchbook-haesol.pages.dev/) ·
[source](https://github.com/)
