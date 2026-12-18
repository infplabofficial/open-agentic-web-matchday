# Third-party notices

## Browser runtime and build tools

`matchday/runtime/`, `pitchbook/runtime/`, `tools/build-network.mjs`, `tools/serve-site.mjs`,
`matchday/tools/check-partner.mjs` and `pitchbook/tools/check-partner.mjs` and `templates/bridge/action-bridge.html` are taken from
the **agentify-website** skill in
[`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web)
(Apache License 2.0), the reference toolchain published for the Open Agentic Web Challenge.
They were last refreshed from that repository on 2026-12-18.

Licence text: `tools/LICENSE-agentic-web.txt` (runtime) and the same Apache-2.0 terms for the
scripts. Changes made here:

- `tools/build-network.mjs` reads the shared rules from `tools/network.template.hocon`
  instead of the skill's `templates/network.hocon`; nothing else in it changed.
- The two site copies of `check-partner.mjs` are unmodified; they sit inside each site so
  that their imports (`../runtime/...`) resolve to that site's runtime.
- `runtime/` is unmodified in both sites. The skill asks for it to be copied byte for byte.

## Test stand-ins

`tests/stub_*.mjs` and `tests/scripted_model.mjs` in both sites are the skill's own test
stand-ins, from the same Apache-2.0 repository.

## Typefaces and images

The pages use the system font stack and two inline SVG icons (`favicon.svg`); no web fonts,
photographs or other third-party assets are included.

## Fictional businesses

Haesol FC, PitchBook, their staff, prices and addresses are invented for this demo. No real
club, venue or person is described.
