#!/usr/bin/env node
// Signatur für den App-Store-Build in GitHub Actions, ohne dass ein Zertifikat oder Signaturschlüssel irgendwo liegt:
//   setup   erzeugt auf dem Runner einen Schlüssel, lässt sich von Apple dafür ein Vertriebszertifikat und ein
//           App-Store-Profil ausstellen und legt beides in einen eigenen Schlüsselbund.
//   cleanup widerruft das Zertifikat, löscht das Profil und den Schlüsselbund.
// Der Signaturschlüssel lebt also nur für die Dauer eines Laufs. Zugang: Schlüssel für App Store Connect (Admin).
// Umgebung: ASC_KEY_ID, ASC_ISSUER, ASC_KEY_FILE (.p8), BUNDLE_ID, RUNNER_TEMP
import { createSign, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';

const { ASC_KEY_ID, ASC_ISSUER, ASC_KEY_FILE, BUNDLE_ID = 'at.xionix.netzblick' } = process.env;
const TMP = process.env.RUNNER_TEMP || '/tmp';
const DIR = join(TMP, 'signing');
const STATE = join(DIR, 'state.json');
const KEYCHAIN = join(DIR, 'netzblick.keychain-db');
const PROFILE_PREFIX = 'Netzblick CI';
const b64u = (b) => Buffer.from(b).toString('base64url');
const sh = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opt });

function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: ASC_ISSUER, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }));
  const sig = createSign('sha256').update(`${head}.${body}`).sign({ key: readFileSync(ASC_KEY_FILE, 'utf8'), dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64u(sig)}`;
}

async function api(method, path, data) {
  const res = await fetch('https://api.appstoreconnect.apple.com/v1' + path, {
    method,
    headers: { authorization: `Bearer ${token()}`, ...(data ? { 'content-type': 'application/json' } : {}) },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const why = (json.errors || []).map((e) => `${e.code}: ${e.detail || e.title}`).join('; ');
    throw new Error(`${method} ${path.split('?')[0]} → ${res.status} ${why}`);
  }
  return json;
}

async function setup() {
  mkdirSync(DIR, { recursive: true });
  const state = {};
  const save = () => writeFileSync(STATE, JSON.stringify(state));

  // alte Profile aus abgebrochenen Läufen entfernen
  const old = await api('GET', `/profiles?filter[name]=${encodeURIComponent(PROFILE_PREFIX)}&limit=50`);
  for (const p of old.data || []) if (p.attributes.name.startsWith(PROFILE_PREFIX)) await api('DELETE', `/profiles/${p.id}`).catch(() => {});

  const bundle = (await api('GET', `/bundleIds?filter[identifier]=${BUNDLE_ID}`)).data.find((b) => b.attributes.identifier === BUNDLE_ID);
  if (!bundle) throw new Error(`App-ID ${BUNDLE_ID} ist im Entwicklerkonto nicht registriert`);

  // Schlüssel und Zertifikatsanfrage nur hier auf dem Runner
  const key = join(DIR, 'key.pem'), csr = join(DIR, 'csr.pem'), cer = join(DIR, 'cert.cer');
  sh('/usr/bin/openssl', ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', csr, '-subj', '/CN=Netzblick CI/C=AT']);
  const cert = (await api('POST', '/certificates', { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: readFileSync(csr, 'utf8') } })).data;
  state.certificate = cert.id; save();
  writeFileSync(cer, Buffer.from(cert.attributes.certificateContent, 'base64'));
  console.log(`Zertifikat: ${cert.attributes.name} (${cert.attributes.certificateType}), gültig bis ${cert.attributes.expirationDate}`);

  const name = `${PROFILE_PREFIX} ${process.env.GITHUB_RUN_ID || Date.now()}`;
  const profile = (await api('POST', '/profiles', {
    type: 'profiles',
    attributes: { name, profileType: 'IOS_APP_STORE' },
    relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } }, certificates: { data: [{ type: 'certificates', id: cert.id }] } },
  })).data;
  state.profile = profile.id; state.profileName = name; state.profileUuid = profile.attributes.uuid; save();
  for (const d of [join(homedir(), 'Library/MobileDevice/Provisioning Profiles'), join(homedir(), 'Library/Developer/Xcode/UserData/Provisioning Profiles')]) {
    mkdirSync(d, { recursive: true });
    const f = join(d, `${profile.attributes.uuid}.mobileprovision`);
    writeFileSync(f, Buffer.from(profile.attributes.profileContent, 'base64'));
    (state.files ||= []).push(f);
  }
  save();
  console.log(`Profil: ${name} (${profile.attributes.uuid})`);

  // eigener Schlüsselbund nur für diesen Lauf
  const pw = randomBytes(24).toString('hex');
  sh('security', ['create-keychain', '-p', pw, KEYCHAIN]);
  sh('security', ['set-keychain-settings', '-lut', '3600', KEYCHAIN]);
  sh('security', ['unlock-keychain', '-p', pw, KEYCHAIN]);
  sh('security', ['import', key, '-k', KEYCHAIN, '-T', '/usr/bin/codesign', '-T', '/usr/bin/security']);
  sh('security', ['import', cer, '-k', KEYCHAIN, '-T', '/usr/bin/codesign']);
  sh('security', ['set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', pw, KEYCHAIN]);
  const before = sh('security', ['list-keychains', '-d', 'user']).split('\n').map((l) => l.trim().replace(/^"|"$/g, '')).filter(Boolean);
  sh('security', ['list-keychains', '-d', 'user', '-s', KEYCHAIN, ...before]);
  rmSync(key, { force: true }); rmSync(csr, { force: true });
  console.log(sh('security', ['find-identity', '-v', '-p', 'codesigning', KEYCHAIN]).trim());
  if (process.env.GITHUB_ENV) writeFileSync(process.env.GITHUB_ENV, `SIGN_PROFILE=${name}\n`, { flag: 'a' });
}

async function cleanup() {
  if (!existsSync(STATE)) { console.log('nichts aufzuräumen'); return; }
  const state = JSON.parse(readFileSync(STATE, 'utf8'));
  if (state.profile) await api('DELETE', `/profiles/${state.profile}`).then(() => console.log('Profil gelöscht')).catch((e) => console.log('Profil: ' + e.message));
  if (state.certificate) await api('DELETE', `/certificates/${state.certificate}`).then(() => console.log('Zertifikat widerrufen')).catch((e) => console.log('Zertifikat: ' + e.message));
  for (const f of state.files || []) rmSync(f, { force: true });
  try { sh('security', ['delete-keychain', KEYCHAIN]); } catch { /* gab es nicht */ }
  rmSync(DIR, { recursive: true, force: true });
}

const cmd = process.argv[2];
if (!ASC_KEY_ID || !ASC_ISSUER || !ASC_KEY_FILE) { console.error('ASC_KEY_ID, ASC_ISSUER und ASC_KEY_FILE fehlen'); process.exit(1); }
(cmd === 'setup' ? setup() : cmd === 'cleanup' ? cleanup() : Promise.reject(new Error('Aufruf: ios-signing.mjs setup|cleanup')))
  .catch((e) => { console.error('Fehler: ' + e.message); process.exit(1); });
