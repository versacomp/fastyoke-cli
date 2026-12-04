# @fastyoke/cli

Scaffold, build, and publish [FastYoke](https://github.com/versacomp/fastyoke-sdk) extensions and apps.

## Install

```bash
npm install -g @fastyoke/cli
```

## Commands

The CLI ships a single binary, `fy`, with three workflows:

- **Single-extension authoring** — `fy init` / `fy dev` / `fy build` / `fy publish`.
- **Full app scaffolding** — `fy app create` / `fy app add-entity`.
- **Yoke source** — `fy app compile` / `decompile` / `fmt` / `lint` / `install` / `export`
  work with the app's `app.yoke` source over `@fastyoke/lang`: compile it, check it
  against the ruleset, install it on an instance, and pull an installed app back.
- **Discovery for LLM agents and tooling** — `fy capabilities`.

### `fy init [name] [--template <kind>]`

Scaffolds a new project. Omit `name` to initialize the current directory.

Two templates via `--template <kind>`:

- `extension` (default) — a FastYoke admin extension built against `@fastyoke/sdk`,
  driven by `fy dev` / `fy build` / `fy publish`.
- `nextjs` — a standalone Next.js (App Router, TypeScript, Tailwind) consumer
  app pre-wired against a tenant's public form-submission and signed-URL PDF
  download endpoints. Driven by `npm run dev` / `npm run build` directly;
  `fy` lifecycle commands do not wrap it.

```bash
# Default extension scaffold.
fy init my-extension
cd my-extension
npm install

# Standalone Next.js consumer app.
fy init my-portal --template nextjs
cd my-portal
cp .env.local.example .env.local      # set FASTYOKE_TENANT_URL
npm install
npm run dev
```

The Next.js scaffold uses the **public submission token** for its form route
(`/forms/<token>`), not the form's slug. The token is what the FastYoke admin
shell shows you when you publish a form — keep it opaque. The starter renderer
covers `text` / `email` / `textarea` / `checkbox` / `signature` field types;
extend `src/app/forms/[token]/FormView.tsx` for additional types.

### `fy app create [name]`

Scaffold a **full app extension** from a single entity + FSM spec. Where
`fy init` gives you an empty React extension shell, `fy app create` generates
a typed, working CRUD app: Zod schemas, React-Query hooks, list / detail /
form pages, a dashboard, and the manifest wiring.

Interactive by default — every prompt has a matching flag for headless /
AI-agent use. With all four spec flags supplied plus `--yes`, the command
writes the project tree without prompting.

```bash
# Interactive.
fy app create my-orders

# Headless.
fy app create my-orders \
  --entity Order \
  --fields "ref:string,amount:number" \
  --states "pending,fulfilled,cancelled" \
  --initial pending \
  --transitions "pending:fulfilled:fulfill,pending:cancelled:cancel" \
  --yes
```

| Flag | Description |
|------|-------------|
| `--entity <Name>` | Entity name in **PascalCase**. |
| `--fields <pairs>` | Comma-separated `name:type` pairs. Types: `string` / `number` / `boolean` / `date`. |
| `--states <names>` | Comma-separated FSM state names. Must include `--initial`. |
| `--initial <state>` | Initial FSM state. Required whenever `--states` is set. |
| `--transitions <list>` | Comma-separated `from:to:event` triplets. All three parts required. |
| `-y, --yes` | Skip the final "Scaffold this app?" confirmation. |
| `--json` | Emit a machine-readable summary to **stdout**; human progress text stays on **stderr**. |

The generated `fy-app.json` is the source of truth — every other file in the
tree is derived from it. The command refuses to overwrite existing files;
re-running inside a populated directory exits non-zero with the colliding
paths listed.

### `fy app add-entity <Name>`

Extend an existing app project with a second (or third, etc.) entity. Must
be run from a directory containing an `fy-app.json`. Reads the spec,
validates the proposed entity, writes 5 new files for the entity, and
updates 4 existing ones (`fy-app.json`, `manifest.json`, `AGENTS.md`,
`src/index.tsx`, `src/pages/Dashboard.tsx`).

```bash
cd my-orders

fy app add-entity Driver \
  --fields "name:string,license:string" \
  --states "available,on_route,off_duty" \
  --initial available \
  --transitions "available:on_route:assign,on_route:available:complete" \
  --yes
```

Flags mirror `fy app create` except `--entity` (the name is a positional
argument) and there is no `--json`. Non-destructive: if
`src/entities/<Name>.schema.ts` already exists, the command refuses rather
than overwriting it.

### `fy dev`

Builds the extension in watch mode. Rebuilds on file changes.

```bash
fy dev
# optionally override paths:
fy dev --entry src/main.tsx --outfile dist/out.mjs
```

### `fy build`

One-shot build to `dist/bundle.mjs`. Uses esbuild with the FastYoke-required
externals (`react`, `react/jsx-runtime`, `react-dom`, `@fastyoke/sdk`) so the
host app supplies them at runtime.

```bash
fy build
```

### `fy publish --tenant <url> --token <jwt>`

Uploads `manifest.json` + `dist/bundle.mjs` to a running FastYoke instance.
`--token` is a tenant admin JWT — the CLI decodes its `tenant_id` claim to
populate the multipart request.

```bash
fy publish --tenant https://my-tenant.fastyoke.example.com --token "$FASTYOKE_TOKEN"
```

| Flag | Required | Description |
|------|----------|-------------|
| `--tenant <url>` | yes | Base URL of the FastYoke instance, e.g. `https://app.fastyoke.example.com` |
| `--token <jwt>` | yes | Tenant admin JWT. `tenant_id` is read from the token's claims. |
| `--manifest <path>` | no | Defaults to `./manifest.json` |
| `--bundle <path>` | no | Defaults to `./dist/bundle.mjs` |

Run `fy build` before publishing if you've made changes. The upload goes
through the FastYoke instance's three-layer scanner (MIME magic → VirusTotal
hash → LLM content); a `Malicious` verdict is a hard reject.

### `fy app compile|decompile|fmt|lint|install|export|pattern|fix|new`

The app's `app.yoke` source is the source of truth (`fy-app.json` is derived
from it and deprecated). `fy app compile app.yoke -o app.yoke.json` writes the
compiled document; `fy app decompile app.yoke.json` the canonical source;
`fy app fmt app.yoke --write` formats it; `fy app lint [app.yoke] [--profile
cli|tenant|draft] [--json]` runs the ruleset and exits 1 on errors;
`fy app install app.yoke [--dry-run] [--force]` compiles, inlines sidecar
scripts, lints under `tenant` and installs it (`--url` / `--token`, or
`FASTYOKE_URL` / `FASTYOKE_TOKEN`); `fy app export <slug> [-o file.yoke]`
pulls an installed app back as source.

`fy app pattern <id> [app.yoke] --set key=value … [--write]` applies a
pattern (`record-crud`, `lifecycle`, `assignment`, `line-items`,
`audit-trail`, `seed-lanes`, `approval`, `ledger-balance`, `evidence-gate`,
`conversion`, `aging`, `dashboard`, `reference-data`) through the language's formatting-preserving edits; the
result compiles or nothing changes. Repeat a key for a list, or write states
comma-separated and field lines `;`-separated. `fy app patterns [--json]`
lists the patterns and their parameters.

```sh
fy app pattern record-crud --set noun="work order" --set fields='title: text required' --write
fy app pattern lifecycle --set entity=WorkOrder --set states=Open,Scheduled,Completed --write
```

`fy app new <template> [--slug s] [--title t] [-o file] [--print] [--force]`
builds a starter `app.yoke` from a template (`helpdesk`, `approvals`,
`crm-lite`, `asset-maintenance`; `fy app templates` lists them), or from your
own recipe with `--recipe recipe.json`: a list of pattern steps, applied in
order, then the automatic fixes. It refuses to overwrite a file without
`--force`.

`fy app fix [app.yoke] [--pick <rule>@<subject>=<n>] [--write] [--json]`
applies the ruleset's mechanical fixes: every one that needs no decision
(mark an `email` field `pii`, take a detail template out of the nav, seed an
empty lane), plus option `n` of each `--pick`. The fixes that need a decision
(which currency, which state is terminal) are listed with numbered options.

### `fy capabilities`

Print a JSON manifest of every `fy app` subcommand, every flag, and the path
to `fy-feature-schema.json` (which declares the allowed field types, max
state count, and supported guard kinds). Designed for LLM agents and IDE
tooling that want to discover what the installed CLI can do without parsing
`--help` output.

```bash
fy capabilities | jq .
```

The same `capabilities.json` and `fy-feature-schema.json` are shipped inside
the npm tarball, so an agent can consult the schema without executing the
binary at all.

## Project shapes

`fy init` produces:

```
my-extension/
├── package.json     # scripts + devDependencies only; host provides react at runtime
├── tsconfig.json
├── manifest.json    # id, version, components, pages, required_scopes
├── src/
│   └── index.tsx    # default export: { components?, pages? }
└── dist/            # generated by `fy build`
    └── bundle.mjs
```

`fy app create` produces (one entity → 11 files; each extra entity adds 5):

```
my-orders/
├── fy-app.json                       # source of truth — round-trippable spec
├── manifest.json                     # derived; never edit by hand
├── package.json
├── tsconfig.json
├── README.md
├── AGENTS.md                         # quick map of the scaffold for LLM agents
└── src/
    ├── index.tsx
    ├── pages/Dashboard.tsx
    ├── components/FsmStatePanel.tsx
    ├── components/EventLog.tsx
    └── entities/
        ├── Order.schema.ts           # exports OrderSchema + Order type
        └── useOrders.ts              # useOrders(), useOrder(id), useCreateOrder(), useTransitionOrder()
    └── pages/
        ├── OrderList.tsx
        ├── OrderDetail.tsx
        └── OrderForm.tsx
```

The `fy-app.json` schema is versioned (`fy_app_spec_version: "1"`). See the
hosted docs for the full contract, including the closed field-type enum
(`string` / `number` / `boolean` / `date`), self-loop semantics, and
JSONLogic guards.
