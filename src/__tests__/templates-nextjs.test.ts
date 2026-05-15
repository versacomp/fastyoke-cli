import { describe, it, expect } from 'vitest';
import {
  buildNextjsTemplateVars,
  nextjsPackageJson,
} from '../templates-nextjs.js';
import {
  tsconfigJson as nextTsconfig,
  nextConfigMjs,
  tailwindConfigTs,
  postcssConfigMjs,
  globalsCss,
} from '../templates-nextjs.js';

describe('templates-nextjs / package.json', () => {
  it('package_json_has_expected_deps', () => {
    const out = JSON.parse(nextjsPackageJson(buildNextjsTemplateVars('my-app')));
    expect(out.dependencies).toMatchObject({
      next: expect.stringMatching(/^\^14/),
      react: expect.any(String),
      'react-dom': expect.any(String),
      '@fastyoke/sdk': expect.any(String),
      zod: expect.any(String),
    });
    expect(out.devDependencies).toMatchObject({
      typescript: expect.any(String),
      tailwindcss: expect.any(String),
      'eslint-config-next': expect.any(String),
    });
  });

  it('package_json_name_is_propagated', () => {
    const out = JSON.parse(nextjsPackageJson(buildNextjsTemplateVars('acme-portal')));
    expect(out.name).toBe('acme-portal');
  });
});

describe('templates-nextjs / configs', () => {
  it('tsconfig_extends_nextjs_strict', () => {
    const out = JSON.parse(nextTsconfig());
    expect(out.compilerOptions.strict).toBe(true);
    expect(out.compilerOptions.jsx).toBe('preserve');
    expect(out.include).toContain('next-env.d.ts');
  });

  it('next_config_is_module_export', () => {
    expect(nextConfigMjs()).toMatch(/export default \{/);
    expect(nextConfigMjs()).toMatch(/reactStrictMode:\s*true/);
  });

  it('tailwind_config_includes_app_dir', () => {
    expect(tailwindConfigTs()).toMatch(/['"]\.\/src\/app\/\*\*\/\*\.\{ts,tsx\}['"]/);
  });

  it('postcss_uses_tailwind_and_autoprefixer', () => {
    expect(postcssConfigMjs()).toMatch(/tailwindcss:\s*\{\}/);
    expect(postcssConfigMjs()).toMatch(/autoprefixer:\s*\{\}/);
  });

  it('globals_css_has_tailwind_directives', () => {
    expect(globalsCss()).toMatch(/@tailwind base;/);
    expect(globalsCss()).toMatch(/@tailwind components;/);
    expect(globalsCss()).toMatch(/@tailwind utilities;/);
  });
});

import {
  envLocalExample,
  gitignore as nextGitignore,
  readme as nextReadme,
} from '../templates-nextjs.js';

describe('templates-nextjs / env + git + readme', () => {
  it('env_example_documents_tenant_url', () => {
    const env = envLocalExample();
    expect(env).toMatch(/^# .+/m);
    expect(env).toMatch(/^FASTYOKE_TENANT_URL=/m);
  });

  it('gitignore_excludes_env_local', () => {
    expect(nextGitignore()).toMatch(/\.env\*\.local/);
    expect(nextGitignore()).toMatch(/^node_modules$/m);
    expect(nextGitignore()).toMatch(/^\.next$/m);
  });

  it('readme_propagates_name', () => {
    expect(nextReadme(buildNextjsTemplateVars('acme-portal'))).toMatch(/acme-portal/);
  });

  it('readme_documents_token_route', () => {
    expect(nextReadme(buildNextjsTemplateVars('x'))).toMatch(/\/forms\/\[token\]/);
  });
});

import {
  layoutTsx,
  landingPageTsx,
  formsTokenPageTsx,
} from '../templates-nextjs.js';
import {
  formViewTsx,
  submissionResultTsx,
} from '../templates-nextjs.js';

describe('templates-nextjs / pages', () => {
  it('layout_is_server_component', () => {
    const out = layoutTsx();
    expect(out.split('\n').find((l) => l.trim().startsWith("'use client'"))).toBeUndefined();
    expect(out).toMatch(/import .*globals\.css/);
    expect(out).toMatch(/<html/);
    expect(out).toMatch(/<body/);
  });

  it('landing_page_links_to_forms_token_route', () => {
    expect(landingPageTsx()).toMatch(/\/forms\/<token>/);
  });

  it('forms_token_page_uses_token_param', () => {
    const out = formsTokenPageTsx();
    expect(out).toMatch(/params:\s*Promise<\s*\{\s*token:\s*string\s*\}\s*>/);
    expect(out).toMatch(/const \{ token \} = await params/);
    expect(out).toMatch(/notFound\(\)/);
    expect(out).toMatch(/<FormView/);
  });
});

describe('templates-nextjs / client components', () => {
  it('form_view_uses_use_client', () => {
    const lines = formViewTsx().split('\n').filter((l) => l.trim() && !l.trim().startsWith('//') && !l.trim().startsWith('/*'));
    expect(lines[0]!.trim()).toMatch(/^['"]use client['"];?$/);
  });

  it('form_view_renders_starter_field_kinds', () => {
    const out = formViewTsx();
    for (const kind of ['text', 'email', 'textarea', 'checkbox', 'signature']) {
      expect(out).toMatch(new RegExp(`['"]${kind}['"]`));
    }
  });

  it('form_view_calls_submit_action', () => {
    expect(formViewTsx()).toMatch(/submitForm\(/);
  });

  it('submission_result_renders_download_url_when_present', () => {
    const out = submissionResultTsx();
    expect(out).toMatch(/download_url/);
    expect(out).toMatch(/<a /);
  });
});

import {
  fastyokeLibTs,
  formActionsTs,
} from '../templates-nextjs.js';

describe('templates-nextjs / lib helpers', () => {
  it('fastyoke_lib_throws_on_missing_env', () => {
    const out = fastyokeLibTs();
    expect(out).toMatch(/process\.env\.FASTYOKE_TENANT_URL/);
    expect(out).toMatch(/throw new Error/);
  });

  it('fastyoke_lib_validates_schema_through_sdk_zod', () => {
    const out = fastyokeLibTs();
    expect(out).toMatch(/from ['"]@fastyoke\/sdk['"]/);
    expect(out).toMatch(/FormSchemaZ/);
    expect(out).toMatch(/safeParse/);
  });

  it('fastyoke_lib_uses_token_endpoint', () => {
    // Spec correction: /api/v1/public/forms/:token, not :slug.
    expect(fastyokeLibTs()).toMatch(/\/api\/v1\/public\/forms\/\$\{token\}/);
  });

  it('form_actions_uses_use_server', () => {
    const lines = formActionsTs().split('\n').filter((l) => l.trim() && !l.trim().startsWith('//'));
    expect(lines[0]!.trim()).toMatch(/^['"]use server['"];?$/);
  });

  it('form_actions_posts_to_token_submit_endpoint', () => {
    expect(formActionsTs()).toMatch(/\/api\/v1\/public\/forms\/\$\{token\}\/submit/);
    expect(formActionsTs()).toMatch(/method:\s*['"]POST['"]/);
  });
});
