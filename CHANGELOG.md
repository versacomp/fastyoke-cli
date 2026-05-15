# Changelog

All notable changes to `@fastyoke/cli` land here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

While the package is pre-1.0 **no minor version is guaranteed stable** — any release may change command shapes, flag names, or scaffolded template contents. Pin an exact version in your `devDependencies` and bump deliberately.

## [Unreleased]

<!-- Accumulate entries here while working on the next release. Move them to a dated, versioned section on publish. -->

### Added

- `fy init --template nextjs` — scaffold a standalone Next.js consumer app
  pre-wired against a FastYoke tenant's public form submission + signed-URL
  PDF download endpoints. Generated tree: ~14 files, App Router, TypeScript,
  Tailwind. Default template (`extension`) is unchanged.

## [0.1.0] — 2026-04-17

Initial release.

### Added

- `fy init [name]` — scaffold a new extension project (package.json, tsconfig.json, manifest.json, src/index.tsx, README, .gitignore). Templates carry a hello-block example so the output builds and uploads without further edits.
- `fy dev` — esbuild watch mode with graceful SIGINT shutdown.
- `fy build` — one-shot bundle to `dist/bundle.mjs`. Externals match the FastYoke host's SPA import map (`react`, `react/jsx-runtime`, `react-dom`, `@fastyoke/sdk`) so the bundle reuses host-provided modules instead of duplicating React.
- `fy publish --tenant <url> --token <jwt>` — multipart upload to `/api/v1/tenant/extensions`. Decodes the `tenant_id` claim from the JWT and sends it as the form field the server expects.
