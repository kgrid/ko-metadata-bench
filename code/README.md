# FDO Bench

A standalone workbench for inspecting and comparing embedded knowledge objects.

## Knowledge Object access API

Both the browser-ready app and the self-contained HTML edition expose the same
versioned browser API at `window.FDOBench.access`.

```js
const prepared = await window.FDOBench.access.prepareKnowledgeObjectZip({
  knowledgeObjectId: "wagner",
  content: "embedded",
  format: "zip",
  password: "Texas",
});

const receipt = await window.FDOBench.access.savePreparedDownload(prepared);
```

The convenience operation prepares and saves in one call. It always opens the
FDO Bench password dialog first; a password passed in the options is ignored so
the person using the app must enter it intentionally:

```js
const receipt = await window.FDOBench.access.downloadKnowledgeObject({
  knowledgeObjectId: "wagner",
  content: "embedded",
  format: "zip",
});
```

Use `content: "working"` to include current File Editor changes. Successful
receipts include the canonical KO identifier, archive name, media type, file
count, byte count, and SHA-256 checksum. Every completed or failed actuation
emits `fdobench:knowledge-object-download` with the receipt in `event.detail`.

For this teaching simulation, the API password is `Texas` and is
case-sensitive. Missing, incorrect, and cancelled password attempts do not
produce a download. This client-side exercise is not a security boundary, and
the password is not part of any Knowledge Object metadata.

## Prerequisites

- Node.js `>=22.13.0`

## Quick Start

```bash
npm install
npm run dev
npm run build
```

This starter does not use `wrangler.jsonc`.

## Included Shape

- edit site code under `app/`
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/schema.ts` starts intentionally empty
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Useful Commands

- `npm run dev`: start local development
- `npm run build`: verify the vinext build output
- `npm test`: build once, run the regression suite, and verify fast browser parity across the server-deployed and standalone editions
- `npm run test:regression`: run the non-browser regression suite against the existing build and sources
- `npm run test:parity:fast`: build and run startup, navigation, workspace-style, panel, and full-screen parity journeys
- `npm run test:parity:visual`: compare both editions with all reviewed desktop and narrow-view baselines
- `npm run test:parity:visual:update`: deliberately regenerate all visual baselines after reviewing an intended UI change
- `npm run test:parity:visual:desktop`: verify only the reviewed 1440×1000 desktop baselines
- `npm run test:parity:visual:narrow`: verify only the reviewed 390×844 narrow-view baselines
- `npm run test:parity:visual:narrow:update`: deliberately generate or replace only the narrow-view baselines
- `npm run db:generate`: generate Drizzle migrations after schema changes

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)


## CMS108 preview on `cms108ko`

The two editions contain the same 1,304 files from `CMS108KOf_8b84c8f.zip`
(made with `git archive --prefix=CMS108KOf/` from KO commit 8b84c8f), byte for
byte, with no edits; `metadata.json` is the KO's own. Full VSAC value set
expansions are licensed and are not part of the KO, so they are not in either
edition; the KO describes them as an external dependency. The KO ships
`valuesets/cms-cutoff-c55c7058/`, CMS's public copies of the 53 value sets
(3 cut off at 1,000 codes; known limitation: 139 of 140 test cases match).
Before loading, the ZIP passed the KO's `auxiliary/tools/check_package.sh`
(no VSAC files, no VSAC hashes, no claim that full VSAC is included).
The KO's `graphic.abstract.webp` and `graphic.logic.webp` give its card the
Overview and Logic buttons; the Bench puts a one-sentence caption and a "How to
read this picture" line above each (its own words, from `app/ko-story.js`).
On the CMS108 card, Start here is the only button shown; the others (What's in
the box, FHIR Data, Config, Overview, Logic, Run and the file count) sit under a
"More details" toggle, closed by default. Workshop KO cards are unchanged.
VTE and DQM have acronym bubbles; KO deliberately
does not.
In the K view, the CMS108 card adds "Role in the measure", read from the KO's
`auxiliary/aux-documentation/library-roles.json` (declared in `metadata.json`):
each library's role, why it is included, the definitions it supplies with their
CQL lines, and a walkthrough of the six denominator exclusions. Statuses are shown
as the KO declares them; nothing says a library was evaluated. Workshop KOs have no
such file, so their K view is unchanged.
Large text files are compressed in the build and read on demand. The file reader
shows a bounded preview and the embedded export retains the full file.

To refresh the package from its source ZIP, run from this directory:

```sh
node scripts/update-embedded-kos.mjs /path/to/CMS108KOf_<commit>.zip cms108-<commit> --single-object
npm run build
```

Open `outputs/Knowledge-Object-Workbench.html` directly for the standalone
edition. For the server edition, run `npm run start -- --port 3112 --hostname
127.0.0.1` and open `http://127.0.0.1:3112/`.

`npm run test:regression` checks CMS108 package integrity and runs the existing
workshop regression suite in a temporary fixture. The fixture needs the
original workshop commit in local Git history. `npm run test:parity:cms108:built`
runs the CMS108 browser checks after a build. The visual parity suite retains
the original workshop screenshots and uses the workshop fixture.
