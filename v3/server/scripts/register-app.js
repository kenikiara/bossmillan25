#!/usr/bin/env node
// One-time interactive provisioning: registers the app with Deriv, saves the
// returned app_id + markup config to server/data/app.json. The running server
// reads that file at startup to drive the OAuth login flow.
//
// Prerequisite: an ADMIN-scoped API token from app.deriv.com → API Token.
// (Read+Trade is not enough for app_register.)
//
// Usage:
//   cd server
//   npm run register-app
//
// Flags (skip prompts):
//   --token <admin token>
//   --name "BossMillan25"
//   --redirect http://localhost:3000/oauth/callback
//   --markup 0.5
//   --list             (list existing apps for this admin token, no register)

const readline = require('readline');
const { registerApp, listApps, saveAppConfig, loadAppConfig, maskToken } = require('../utils/derivApp');

function parseArgs(argv) {
  const flags = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : 'true';
      flags[key] = val;
    }
  }
  return flags;
}

function prompt(rl, q, fallback) {
  return new Promise(resolve => {
    const suffix = fallback ? ` [${fallback}]` : '';
    rl.question(`${q}${suffix}: `, ans => resolve((ans || '').trim() || fallback || ''));
  });
}

async function main() {
  const flags = parseArgs(process.argv);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const existing = loadAppConfig();
  if (existing) {
    console.log('\nExisting app config found:');
    console.log(`  app_id:       ${existing.app_id}`);
    console.log(`  name:         ${existing.name}`);
    console.log(`  redirect_uri: ${existing.redirect_uri}`);
    console.log(`  markup:       ${existing.markup_percentage}%`);
    console.log('');
  }

  const token = flags.token || await prompt(rl, 'Admin API token (input is visible, beware shoulder-surfing)');
  if (!token) { console.error('Token required.'); rl.close(); process.exit(1); }

  if (flags.list === 'true') {
    try {
      const r = await listApps(token);
      const apps = r.app_list || [];
      console.log(`\n${apps.length} apps registered for this token:`);
      for (const a of apps) {
        console.log(`  [${a.app_id}] ${a.name}`);
        console.log(`        redirect: ${a.redirect_uri || '(none)'} · markup: ${a.app_markup_percentage}%`);
      }
    } catch (err) {
      console.error('Error:', err.message);
      process.exit(1);
    }
    rl.close();
    return;
  }

  const name        = flags.name      || await prompt(rl, 'App name', 'BossMillan25');
  const redirectUri = flags.redirect  || await prompt(rl, 'OAuth redirect URI', 'http://localhost:3000/oauth/callback');
  const markupRaw   = flags.markup    || await prompt(rl, 'Markup percentage (0–5, e.g. 0.5)', '0');
  const markup = Math.max(0, Math.min(5, Number(markupRaw)));

  rl.close();

  console.log('\nRegistering app with Deriv…');
  console.log(`  name:         ${name}`);
  console.log(`  redirect:     ${redirectUri}`);
  console.log(`  markup:       ${markup}%`);
  console.log(`  using token:  ${maskToken(token)}\n`);

  try {
    const resp = await registerApp({
      token, name, redirectUri,
      scopes: ['read', 'trade'],
      markupPct: markup,
    });
    const app = resp.app_register;
    if (!app) throw new Error('app_register response had no app_register field');

    const cfg = {
      app_id: app.app_id,
      name,
      redirect_uri: redirectUri,
      scopes: ['read', 'trade'],
      markup_percentage: markup,
      registered_at: new Date().toISOString(),
    };
    saveAppConfig(cfg);

    console.log('✓ Registered.');
    console.log(`  app_id:       ${app.app_id}`);
    console.log(`  saved to:     server/data/app.json`);
    console.log('');
    console.log('Next steps:');
    console.log('  1. Update DERIV_APP_ID in server/.env to', app.app_id);
    console.log('  2. Restart the server. Settings page will show the OAuth login button.');
    console.log('  3. Markup of', markup + '%', 'is now applied to trades routed through this app.');
    if (markup > 0) {
      console.log('  4. Disclose the markup transparently to users (the Settings page does this automatically).');
    }
  } catch (err) {
    console.error('Registration failed:', err.message);
    process.exit(1);
  }
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });
