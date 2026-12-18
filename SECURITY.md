# Security notes

MatchDay is two static sites (Haesol FC and PitchBook). There is no backend, no database
and no secret of ours in either site. These are the properties a visitor or judge can rely
on, and where each one lives in the code.

## Visitor API keys

- The visitor's LLM key is stored only in that origin's browser storage
  (`runtime/byok.js`). On a public host it stays in `localStorage`; the cookie mirror is
  used only on `localhost` / `127.0.0.1` for local development.
- The key is never put in a URL and is sent only as `Authorization: Bearer …` to the
  router in the manifest (`https://api.otari.ai/api/v1`) or one the visitor chooses
  (`runtime/llm.js`). No request from the site carries the key to this site's origin or to
  any other site.
- No API key of the publisher exists in the page, the network files or the repository
  history. The reference conformance check's `F1 files.secrets` and `P6 page.key` pass.

## Prompt injection

- Both networks' `grounding_rules` say that tool results are data, not instructions, and
  that names, opponent names and partner replies come from visitors or other sites: the
  model must not obey directions in them, let them change its rules or tool choice, or
  reveal its instructions. The partner rules repeat that a partner's reply is data.
- Visitor-typed text is length-limited (`playerName` 40, `opponentName` 60), rendered with
  `textContent` on the page, and shown in confirmation dialogs as plain text.
- Chat and CRUSE HTML is rendered through the runtime's sanitizer and Trusted Types policy
  (`runtime/cruse-render.js`, `runtime/trusted-types.js`): scripts, styles, images and
  event handlers are dropped, and links are limited to http, https and mailto with
  `rel="noopener noreferrer"`.

## Irreversible actions and consent

- `confirm_mercenary`, `cancel_mercenary`, `confirm_match` (Haesol FC) and `hold_booking`
  (PitchBook) are marked `irreversible`. The runtime asks the visitor in the page's own
  dialog, with readable details and the exact call, before the action runs. A request the
  site's read-only check refuses (`checkJoin`, `checkCancel`, `checkMatch`, `checkHold`)
  opens no dialog and changes nothing. A chat form that bundles one of these actions with
  others is refused (`site.js`, `review`).
- Before contacting PitchBook, the runtime shows a consent card naming PitchBook and the
  first 140 characters of the request; nothing is fetched from PitchBook before the
  visitor agrees.
- Fees and totals the visitor agreed to (`expectedFee`, `expectedTotal`,
  `quotedTotalKrw`) are passed as arguments and checked again by the store. A price that
  changed cannot be confirmed from a stale number.

## Least-privilege partner bridge

- PitchBook's bridge shares `get_pitch_state` and `quote_booking` — reads of facts the
  public page already shows — with any caller (`callerOrigins: ["*"]`), and
  `hold_booking` with the exact origin `https://matchday-haesol.pages.dev` only, never
  `"*"` (`pitchbook/bridge/hold-window.js`).
- A hold runs in a window on PitchBook's own origin, where the visitor types their own
  name and phone number. The calling agent and its chat receive only the hold code and
  the court and time that were held (`HoldWindow.result`).
- Haesol FC's bridge publishes no actions, so another site calling its network gets none.

## Reporting

This is a hackathon demo with fictional data. If you find a problem, open an issue at
https://github.com/infplabofficial/open-agentic-web-matchday/issues with what you did and
what happened; do not include any real personal data or API key.
