import { describe, it, expect } from 'vitest';
import {
  buildViteSpaTemplateVars,
  viteSpaPackageJson,
  tsconfigJson,
  viteConfigTs,
  tailwindConfigTs,
  postcssConfigJs,
  gitignore,
  envLocalExample,
  indexHtml,
  publicHeaders,
  mainTsx,
  indexCss,
  authTs,
  authFetcherTs,
  useAuthTs,
  loginScreenTsx,
  appTsx,
  authedAppTsx,
  contactsPageTsx,
  filesPanelTsx,
  jobsViewerTsx,
  readme,
} from '../templates-vite-spa.js';

describe('templates-vite-spa / package.json', () => {
  it('package_json_has_expected_deps', () => {
    const out = JSON.parse(viteSpaPackageJson(buildViteSpaTemplateVars('my-portal')));
    expect(out.dependencies).toMatchObject({
      react: expect.stringMatching(/^\^18/),
      'react-dom': expect.stringMatching(/^\^18/),
      '@fastyoke/sdk': expect.stringMatching(/^\^0\.4/),
    });
    expect(out.devDependencies).toMatchObject({
      vite: expect.any(String),
      '@vitejs/plugin-react': expect.any(String),
      typescript: expect.any(String),
      tailwindcss: expect.stringMatching(/^\^3/),
      postcss: expect.any(String),
      autoprefixer: expect.any(String),
      '@types/react': expect.any(String),
      '@types/react-dom': expect.any(String),
    });
    expect(out.scripts).toMatchObject({
      dev: 'vite',
      build: 'tsc --noEmit && vite build',
      preview: 'vite preview',
    });
  });

  it('package_json_name_is_propagated', () => {
    const out = JSON.parse(viteSpaPackageJson(buildViteSpaTemplateVars('acme-portal')));
    expect(out.name).toBe('acme-portal');
  });
});

describe('templates-vite-spa / configs', () => {
  it('tsconfig_strict_and_targets_bundler', () => {
    const out = JSON.parse(tsconfigJson());
    expect(out.compilerOptions.strict).toBe(true);
    expect(out.compilerOptions.jsx).toBe('react-jsx');
    expect(out.compilerOptions.moduleResolution).toBe('bundler');
    expect(out.include).toContain('src');
    // vite/client types are required for `import.meta.env.VITE_*` to
    // type-check. The integration test catches regressions but is slow;
    // pin it here so unit tests fail fast.
    expect(out.compilerOptions.types).toContain('vite/client');
  });

  it('vite_config_uses_react_plugin', () => {
    expect(viteConfigTs()).toMatch(/@vitejs\/plugin-react/);
    expect(viteConfigTs()).toMatch(/defineConfig\(/);
  });

  it('tailwind_config_includes_src_glob', () => {
    expect(tailwindConfigTs()).toMatch(/['"]\.\/src\/\*\*\/\*\.\{ts,tsx\}['"]/);
    expect(tailwindConfigTs()).toMatch(/['"]\.\/index\.html['"]/);
  });

  it('postcss_uses_tailwind_and_autoprefixer', () => {
    expect(postcssConfigJs()).toMatch(/tailwindcss:\s*\{\}/);
    expect(postcssConfigJs()).toMatch(/autoprefixer:\s*\{\}/);
  });
});

describe('templates-vite-spa / static files', () => {
  it('gitignore_includes_node_modules_and_dist', () => {
    const out = gitignore();
    expect(out).toMatch(/^node_modules$/m);
    expect(out).toMatch(/^dist$/m);
    expect(out).toMatch(/^\.env\.local$/m);
  });

  it('env_local_example_has_vite_api_url_only', () => {
    const out = envLocalExample();
    expect(out).toMatch(/^VITE_FASTYOKE_API_URL=/m);
    expect(out).not.toMatch(/TOKEN|SECRET|PASSWORD/i);
  });

  it('index_html_has_root_div_and_main_tsx_script', () => {
    const out = indexHtml(buildViteSpaTemplateVars('my-portal'));
    expect(out).toMatch(/<div id="root"><\/div>/);
    expect(out).toMatch(/src="\/src\/main\.tsx"/);
    expect(out).toMatch(/<title>my-portal<\/title>/);
  });

  it('public_headers_has_csp_with_self_only', () => {
    const out = publicHeaders();
    expect(out).toMatch(/Content-Security-Policy/);
    expect(out).toMatch(/default-src 'self'/);
    expect(out).toMatch(/connect-src 'self'/);
    expect(out).toMatch(/script-src 'self'/);
    expect(out).toMatch(/^#.*FastYoke API origin/m);
  });
});

describe('templates-vite-spa / entry + auth (non-React)', () => {
  it('main_tsx_mounts_app_in_strict_mode', () => {
    const out = mainTsx();
    expect(out).toMatch(/import\s+\{\s*StrictMode\s*\}/);
    expect(out).toMatch(/createRoot\(.*getElementById\(['"]root['"]\)/);
    expect(out).toMatch(/import\s+['"]\.\/index\.css['"]/);
  });

  it('main_tsx_guards_against_missing_root', () => {
    const out = mainTsx();
    // The non-null assertion on getElementById('root')! is only safe
    // because of a runtime guard above it. Pin the guard so a future
    // edit that drops the throw doesn't silently weaken safety.
    expect(out).toMatch(/throw new Error\(['"][^'"]*root[^'"]*not found[^'"]*['"]/i);
  });

  it('index_css_has_tailwind_directives', () => {
    const out = indexCss();
    expect(out).toMatch(/@tailwind base;/);
    expect(out).toMatch(/@tailwind components;/);
    expect(out).toMatch(/@tailwind utilities;/);
  });

  it('auth_ts_exports_token_helpers_and_login', () => {
    const out = authTs();
    expect(out).toMatch(/export function getToken\(\)/);
    expect(out).toMatch(/export function setToken\(/);
    expect(out).toMatch(/export function clearToken\(\)/);
    expect(out).toMatch(/export async function login\(/);
    expect(out).toMatch(/\/auth\/login/);
    expect(out).toMatch(/method:\s*['"]POST['"]/);
  });

  it('auth_fetcher_adds_bearer_and_signals_401', () => {
    const out = authFetcherTs();
    expect(out).toMatch(/Authorization/);
    expect(out).toMatch(/Bearer/);
    expect(out).toMatch(/401/);
    expect(out).toMatch(/fy:auth-expired/);
    expect(out).toMatch(/clearToken/);
  });

  it('auth_fetcher_returns_a_Fetcher', () => {
    const out = authFetcherTs();
    expect(out).toMatch(/import\s+type\s+\{\s*Fetcher\s*\}\s+from\s+['"]@fastyoke\/sdk['"]/);
    expect(out).toMatch(/makeAuthFetcher\(\):\s*Fetcher/);
  });
});

describe('templates-vite-spa / React auth UI', () => {
  it('use_auth_hits_auth_me_on_mount', () => {
    const out = useAuthTs();
    expect(out).toMatch(/\/auth\/me/);
    expect(out).toMatch(/useEffect/);
    expect(out).toMatch(/'fy:auth-expired'/);
  });

  it('use_auth_exposes_expected_shape', () => {
    const out = useAuthTs();
    expect(out).toMatch(/token:\s*string\s*\|\s*null/);
    expect(out).toMatch(/tenantId:\s*string\s*\|\s*null/);
    expect(out).toMatch(/loading:\s*boolean/);
    expect(out).toMatch(/login:\s*\(/);
    expect(out).toMatch(/logout:\s*\(/);
  });

  it('login_screen_receives_login_as_prop', () => {
    const out = loginScreenTsx();
    // LoginScreen receives login as a prop instead of calling useAuth()
    // itself — otherwise it'd create an independent useAuth state copy
    // and App.tsx would never re-render after a successful login.
    expect(out).not.toMatch(/useAuth\(/);
    expect(out).toMatch(/UseAuth\['login'\]/);
    expect(out).toMatch(/await login\(/);
    expect(out).toMatch(/email/);
    expect(out).toMatch(/password/);
    expect(out).not.toMatch(/defaultValue=['"][^'"]+['"]/);
  });

  it('app_tsx_gates_on_auth_and_mounts_provider', () => {
    const out = appTsx();
    expect(out).toMatch(/FastYokeProvider/);
    expect(out).toMatch(/makeAuthFetcher/);
    expect(out).toMatch(/LoginScreen/);
    expect(out).toMatch(/AuthedApp/);
    expect(out).toMatch(/import\.meta\.env\.VITE_FASTYOKE_API_URL/);
    expect(out).toMatch(/<LoginScreen\s+login=\{login\}/);
  });
});

describe('templates-vite-spa / AuthedApp + Contacts', () => {
  it('authed_app_renders_three_tabs', () => {
    const out = authedAppTsx();
    expect(out).toMatch(/Contacts/);
    expect(out).toMatch(/Files/);
    expect(out).toMatch(/Jobs/);
    expect(out).toMatch(/onLogout/);
  });

  it('authed_app_renders_logged_in_email', () => {
    const out = authedAppTsx();
    expect(out).toMatch(/email/);
  });

  it('contacts_page_uses_all_four_entity_hooks', () => {
    const out = contactsPageTsx();
    expect(out).toMatch(/useEntities/);
    expect(out).toMatch(/useCreateEntity/);
    expect(out).toMatch(/useUpdateEntity/);
    expect(out).toMatch(/useDeleteEntity/);
  });

  it('contacts_page_pins_kind_to_contact', () => {
    const out = contactsPageTsx();
    expect(out).toMatch(/['"]contact['"]/);
  });

  it('contacts_page_renders_error_state', () => {
    const out = contactsPageTsx();
    expect(out).toMatch(/role=['"]alert['"]/);
  });
});

describe('templates-vite-spa / Files + Jobs', () => {
  it('files_panel_posts_multipart_via_fetcher', () => {
    const out = filesPanelTsx();
    expect(out).toMatch(/useFastYoke/);
    expect(out).toMatch(/FormData/);
    expect(out).toMatch(/\/api\/v1\/files/);
    expect(out).toMatch(/method:\s*['"]POST['"]/);
  });

  it('files_panel_downloads_via_FilesClient', () => {
    const out = filesPanelTsx();
    expect(out).toMatch(/downloadBlob/);
    expect(out).toMatch(/URL\.createObjectURL/);
    expect(out).toMatch(/URL\.revokeObjectURL/);
  });

  it('files_panel_renders_error_state', () => {
    const out = filesPanelTsx();
    expect(out).toMatch(/role=['"]alert['"]/);
  });

  it('jobs_viewer_uses_useJobs', () => {
    const out = jobsViewerTsx();
    expect(out).toMatch(/useJobs/);
  });

  it('jobs_viewer_renders_table_and_error', () => {
    const out = jobsViewerTsx();
    expect(out).toMatch(/<table/);
    expect(out).toMatch(/role=['"]alert['"]/);
  });
});

describe('templates-vite-spa / README', () => {
  it('readme_describes_the_full_flow', () => {
    const out = readme(buildViteSpaTemplateVars('my-portal'));
    expect(out).toMatch(/my-portal/);
    expect(out).toMatch(/VITE_FASTYOKE_API_URL/);
    expect(out).toMatch(/npm install/);
    expect(out).toMatch(/npm run dev/);
    expect(out).toMatch(/Cloudflare Pages/);
    expect(out).not.toMatch(/Phase \d/);
  });
});
