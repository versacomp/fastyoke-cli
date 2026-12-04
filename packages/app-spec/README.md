# @fastyoke/app-spec

The `fy-app.json` app spec for [FastYoke](https://www.fastyoke.io): its
schema, the semantic checks a JSON Schema can't express, and the workflow
graph and layout drawn from it. The `fy` CLI
([`@fastyoke/cli`](https://www.npmjs.com/package/@fastyoke/cli)) and the
FastYoke VS Code extension both use it, so they accept and reject the same
specs.

```bash
npm i @fastyoke/app-spec
```

ESM only. Node 18 or later.

## Use

```ts
import { FyAppSpecSchema, validateSpecSemantics, parseFsm, layoutFsm } from '@fastyoke/app-spec';

const spec = FyAppSpecSchema.parse(JSON.parse(source));   // shape
const diagnostics = validateSpecSemantics(spec);          // meaning
const layout = layoutFsm(parseFsm(spec.entities[0]));     // a drawable workflow
```

| Export | What it is |
|---|---|
| `FyAppSpecSchema`, `FyEntitySchema`, `FyFsmSchema`, `FyFieldSchema`, `FyTransitionSchema` | [zod](https://zod.dev) schemas for the spec, with matching `FyAppSpec`, `FyEntity`, … types |
| `FY_APP_JSON_SCHEMA` | The structural JSON Schema, for editors' JSON support |
| `validateSpecSemantics(spec)` | `SpecDiagnostic[]`: unknown or unreachable states, an initial state outside `states`, duplicate transitions, no terminal state, too many states (`FSM_MAX_STATES`), unsupported guard types. Unknown names come with a `didYouMean` where one is close. |
| `parseFsm(entity)` | The entity's workflow as nodes (initial, terminal) and edges (event, guarded) |
| `layoutFsm(graph)` | Positions for those nodes and edges, ranked from the initial state |

## Source

Developed in the FastYoke monorepo and mirrored to
[versacomp/fastyoke-cli](https://github.com/versacomp/fastyoke-cli/tree/main/packages/app-spec)
on every release. Report issues there.

## License

MIT. See [`LICENSE`](./LICENSE).
