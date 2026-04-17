/**
 * Template strings for `fy init`.
 *
 * Every template takes the extension name as a parameter so the
 * generated project carries the right id and package name without a
 * manual find/replace pass. These are small files — keeping them as
 * string constants instead of on-disk templates means the CLI ships
 * as a single bundled file with no asset-copy step.
 */

interface TemplateVars {
  name: string;
  /// Reverse-DNS style extension id. Matches the manifest's `id`
  /// field and prefixes block_type values (e.g. "custom:...").
  extensionId: string;
}

function deriveExtensionId(name: string): string {
  // Normalize to a reverse-DNS-ish slug so the id is both unique-ish
  // and a valid manifest identifier. The user is expected to rename
  // to their real domain (e.g. "acme.shift-heatmap") before publishing.
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'extension';
  return `example.${slug}`;
}

export function buildTemplateVars(name: string): TemplateVars {
  return { name, extensionId: deriveExtensionId(name) };
}

export function packageJson({ name }: TemplateVars): string {
  return `${JSON.stringify(
    {
      name,
      version: '0.1.0',
      private: true,
      description: 'FastYoke extension',
      type: 'module',
      scripts: {
        build: 'fy build',
        dev: 'fy dev',
      },
      devDependencies: {
        '@fastyoke/cli': '^0.1.0',
        '@fastyoke/sdk': '^0.1.0',
        '@types/react': '^18.3.0',
        react: '^18.3.0',
        typescript: '^5.5.0',
      },
    },
    null,
    2,
  )}\n`;
}

export function tsconfigJson(_vars: TemplateVars): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: 'es2020',
        module: 'esnext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        isolatedModules: true,
        resolveJsonModule: true,
        noEmit: true,
      },
      include: ['src/**/*'],
    },
    null,
    2,
  )}\n`;
}

export function manifestJson({ extensionId }: TemplateVars): string {
  return `${JSON.stringify(
    {
      id: extensionId,
      version: '0.1.0',
      components: [
        {
          name: 'HelloBlock',
          block_type: `custom:${extensionId.split('.').pop() ?? 'hello'}`,
          display_name: 'Hello Block',
        },
      ],
      pages: [],
      required_scopes: ['data:read'],
      fastyoke_sdk: '>=0.1.0 <1.0.0',
    },
    null,
    2,
  )}\n`;
}

export function indexTsx(_vars: TemplateVars): string {
  return `/**
 * Extension entry point.
 *
 * The default export is imported by the host's <ExtensionProvider>
 * and registered against the manifest's block_type / page path
 * declarations. Keep it serialization-safe — components are React
 * components; config is the block's stored JSON; SDK is the scoped
 * fetch context handed in at mount time.
 */
import * as React from 'react';

export default {
  components: {
    HelloBlock: ({ config }: { config: { message?: string } }) => (
      <div
        style={{
          padding: 16,
          border: '1px solid #ccc',
          borderRadius: 6,
          background: '#f9f9f9',
        }}
      >
        <strong>Hello from your FastYoke extension!</strong>
        {config.message && <p style={{ marginTop: 8 }}>{config.message}</p>}
      </div>
    ),
  },
  pages: {},
};
`;
}

export function readme({ name, extensionId }: TemplateVars): string {
  return `# ${name}

FastYoke extension scaffolded with \`fy init\`.

## Develop

\`\`\`bash
npm install
npm run dev    # esbuild --watch
\`\`\`

## Build

\`\`\`bash
npm run build  # → dist/bundle.mjs
\`\`\`

## Publish

\`\`\`bash
fy publish --tenant https://<your-instance>.fastyoke.example.com \\
           --token "$FASTYOKE_TOKEN"
\`\`\`

## Edit before shipping

- \`manifest.json\` — set \`id\` to your real reverse-DNS name
  (currently: \`${extensionId}\`), then narrow \`required_scopes\` to
  the minimum set your code actually needs.
- \`src/index.tsx\` — replace the demo \`HelloBlock\` with your own
  components and/or pages.
`;
}

export function gitignore(_vars: TemplateVars): string {
  return 'dist/\nnode_modules/\n*.log\n';
}
