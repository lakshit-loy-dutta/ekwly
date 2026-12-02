import fs from 'node:fs';
import path from 'node:path';
import { execSync, execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const outDir = path.join(rootDir, '.audit-pack');
const skipDb = process.argv.includes('--skip-db');
const isWindows = process.platform === 'win32';

function loadLocalEnv() {
  for (const envFile of ['.env', '.env.local']) {
    const fullPath = path.join(rootDir, envFile);
    if (!fs.existsSync(fullPath)) continue;

    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;

      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadLocalEnv();

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const tmpRepomixConfigPath = path.join(outDir, '.repomix-part.config.json');
fs.writeFileSync(
  tmpRepomixConfigPath,
  JSON.stringify(
    {
      input: { maxFileSize: 50 * 1024 * 1024 },
      output: {
        style: 'xml',
        parsableStyle: false,
        fileSummary: false,
        directoryStructure: true,
        files: true,
        removeComments: false,
        removeEmptyLines: true,
        compress: false,
        showLineNumbers: false,
        copyToClipboard: false,
        git: { sortByChanges: false, includeDiffs: false },
      },
      ignore: {
        useGitignore: true,
        useDefaultPatterns: true,
        customPatterns: [
          'node_modules/**',
          'dist/**',
          '.astro/**',
          'android/**',
          'ios/**',
          '.git/**',
          '.env',
          '.env.*',
          'package-lock.json',
          'pnpm-lock.yaml',
          'yarn.lock',
          'repomix-output*',
          '.audit-pack/**',
          '**/*.log',
          '**/*.sql',
          'supabase/migrations/**',
          'scripts/generate-brand-assets.mjs',
          'brand-kit/**',
          'public/**',
        ],
      },
      security: { enableSecurityCheck: true },
    },
    null,
    2
  ),
  'utf8'
);

const REPOMIX_PARTS = [
  {
    file: '1-config-docs-pages-edge.xml',
    label: 'Configs, Docs, CI/CD, Native Scripts, Astro Pages, Styles & Edge Functions',
    include: [
      'README.md',
      'AGENTS.md',
      'docs/**/*.md',
      'package.json',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      'astro.config.*',
      'capacitor.config.*',
      'eslint.config.*',
      'repomix.config.ts',
      '.gitignore',
      '.prettierrc',
      '.editorconfig',
      '.nvmrc',
      '.github/**/*',
      '.vscode/*',
      'scripts/configure-native.mjs',
      'supabase/config.toml',
      'supabase/functions/**/*.ts',
      'src/pages/**/*',
      'src/layouts/**/*',
      'src/styles/**/*',
      'src/env.d.ts',
    ].join(','),
  },
  {
    file: '2-lib-and-session.xml',
    label: 'Core Libraries, Math/CSV/Billing Engines, Session Hooks & UI Primitives',
    include: ['src/lib/**/*', 'src/components/session/**/*', 'src/components/ui/**/*'].join(','),
  },
  {
    file: '3-views-and-router.xml',
    label: 'Top-Level Views (AppRouter, Home, ActiveSession, Friends, Ledger, Analytics, Profile)',
    include: [
      'src/components/*.tsx',
      'src/components/home/**/*.tsx',
      'src/components/friends/**/*.tsx',
      'src/components/trips/**/*.tsx',
    ].join(','),
  },
];

console.log('[Ekwly Audit Pack] Generating 3 single-file Repomix bundles (including docs/)...\n');

const generatedFiles = [];

for (const part of REPOMIX_PARTS) {
  const outPath = path.join(outDir, part.file);
  console.log(`  -> Packing ${part.file} (${part.label})`);
  execSync(
    `pnpm dlx repomix -c "${tmpRepomixConfigPath}" --include "${part.include}" -o "${outPath}"`,
    { cwd: rootDir, stdio: 'inherit' }
  );
  if (fs.existsSync(outPath)) {
    generatedFiles.push(outPath);
  }
}

fs.rmSync(tmpRepomixConfigPath, { force: true });

// Automated Supabase Schema + Roles Dump (uses globally installed `supabase` CLI)
const finalSqlPath = path.join(outDir, '4-supabase-audit.sql');

if (skipDb) {
  console.log('\n[Ekwly Audit Pack] Skipping Supabase DB dump (--skip-db passed).');
} else {
  console.log('\n[Ekwly Audit Pack] Dumping Supabase roles & schema...');
  const dbUrl = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
  const targetArgs = dbUrl ? ['--db-url', dbUrl] : ['--remote'];
  const wslDistro = process.env.EKWLY_WSL_DISTRO || 'Debian';

  const rolesTmp = path.join(outDir, '.tmp-roles.sql');
  const schemaTmp = path.join(outDir, '.tmp-schema.sql');

  const runSupabaseDumps = () => {
    if (isWindows) {
      const flagStr = dbUrl ? `--db-url '${dbUrl.replace(/'/g, "'\\''")}'` : '--remote';
      const shellCmd = [
        `supabase db dump ${flagStr} --role-only -f .audit-pack/.tmp-roles.sql`,
        `supabase db dump ${flagStr} -f .audit-pack/.tmp-schema.sql`,
      ].join(' && ');

      execFileSync('wsl.exe', ['-d', wslDistro, '--cd', rootDir, '--', 'zsh', '-lc', shellCmd], {
        cwd: rootDir,
        stdio: 'inherit',
      });
    } else {
      execFileSync('supabase', ['db', 'dump', ...targetArgs, '--role-only', '-f', rolesTmp], {
        cwd: rootDir,
        stdio: 'inherit',
      });
      execFileSync('supabase', ['db', 'dump', ...targetArgs, '-f', schemaTmp], {
        cwd: rootDir,
        stdio: 'inherit',
      });
    }
  };

  try {
    if (!dbUrl) {
      console.log('  (SUPABASE_DB_URL not set in .env — using linked Supabase CLI project)');
    }

    runSupabaseDumps();
    const rolesSql = fs.existsSync(rolesTmp) ? fs.readFileSync(rolesTmp, 'utf8') : '';
    const schemaSql = fs.existsSync(schemaTmp) ? fs.readFileSync(schemaTmp, 'utf8') : '';

    const combinedSql = [
      '-- ============================================================',
      `-- EKWLY SUPABASE AUDIT DUMP (${new Date().toISOString()})`,
      '-- ============================================================\n',
      rolesSql,
      '\n-- ============================================================\n',
      schemaSql,
    ].join('\n');

    fs.writeFileSync(finalSqlPath, combinedSql, 'utf8');
    fs.rmSync(rolesTmp, { force: true });
    fs.rmSync(schemaTmp, { force: true });
    generatedFiles.push(finalSqlPath);
    console.log('  -> Saved 4-supabase-audit.sql');
  } catch {
    fs.rmSync(rolesTmp, { force: true });
    fs.rmSync(schemaTmp, { force: true });
    console.warn('\n⚠️  Supabase DB dump skipped/failed. Ensure Docker is running and either:');
    console.warn(
      '   1. Set SUPABASE_DB_URL="postgresql://postgres:[PASSWORD]@db.[REF].supabase.co:5432/postgres" in .env'
    );
    console.warn('   2. Or run `supabase link --project-ref <your-ref>` once.');
  }
}

const zipPath = path.join(outDir, 'ekwly-audit-pack.zip');
if (generatedFiles.length > 0) {
  console.log('\n[Ekwly Audit Pack] Creating ekwly-audit-pack.zip...');
  if (isWindows) {
    const psPaths = generatedFiles.map((f) => `'${f.replace(/'/g, "''")}'`).join(', ');
    execSync(
      `powershell.exe -NoProfile -NonInteractive -Command "Compress-Archive -Path ${psPaths} -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`,
      { cwd: rootDir, stdio: 'inherit' }
    );
  } else {
    const posixPaths = generatedFiles.map((f) => `"${f}"`).join(' ');
    execSync(`zip -j -q "${zipPath}" ${posixPaths}`, { cwd: rootDir, stdio: 'inherit' });
  }
}

console.log('\n✅ Audit Pack Ready in .audit-pack/:\n');
for (const fileName of fs.readdirSync(outDir).sort()) {
  const stats = fs.statSync(path.join(outDir, fileName));
  const kb = (stats.size / 1024).toFixed(1);
  console.log(`   • .audit-pack/${fileName} (${kb} KB)`);
}
