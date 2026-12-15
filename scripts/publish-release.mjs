/**
 * Publica uma release no GitHub para a atualização automática do Kima RH.
 *
 * Uso:
 *   node scripts/publish-release.mjs 0.2.2 "Notas da versão"
 *
 * Pré-requisitos:
 * - A versão em src-tauri/tauri.conf.json já está atualizada.
 * - O instalador e o .sig existem em
 *   src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/.
 * - Um token com scope repo, em GH_TOKEN, GITHUB_TOKEN ou guardado no
 *   `git credential-manager` (o mesmo usado para o `git push`).
 *
 * O que faz:
 * 1. Cria a tag v<versão> e envia-a para o origin.
 * 2. Cria a release no GitHub.
 * 3. Envia o instalador, o .sig e o latest.json como assets.
 */
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { censor } from 'node:util';

const REPO = 'rcmedia-dev/kima-rh-redesigned';
const API = 'https://api.github.com';
const UPLOADS = 'https://uploads.github.com';

const version = process.argv[2];
const notes = process.argv[3] ?? 'Atualização do Kima RH. A aplicação deteta e instala esta versão automaticamente.';
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Uso: node scripts/publish-release.mjs <versao> [notas]');
  process.exit(1);
}
const tag = `v${version}`;

const bundleDir = 'src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis';
const setupName = `Kima RH_${version}_x64-setup.exe`;
const setupPath = `${bundleDir}/${setupName}`;
const sigPath = `${setupPath}.sig`;
for (const p of [setupPath, sigPath]) {
  if (!existsSync(p)) {
    console.error(`Falta o ficheiro: ${p}. Compila primeiro com npm run desktop:build:gnu`);
    process.exit(1);
  }
}
const signature = readFileSync(sigPath, 'utf8').trim();
if (!signature) {
  console.error(`O ficheiro de assinatura está vazio: ${sigPath}`);
  process.exit(1);
}

const latestJson = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature,
      url: `https://github.com/${REPO}/releases/download/${tag}/${setupName.replaceAll(' ', '.')}`,
    },
    'windows-x86_64-nsis': {
      signature,
      url: `https://github.com/${REPO}/releases/download/${tag}/${setupName.replaceAll(' ', '.')}`,
    },
  },
};

function resolveToken() {
  const fromEnv = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (fromEnv) return fromEnv;
  try {
    const out = execSync('git credential-manager get', {
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const match = out.match(/^password=(.+)$/m);
    if (match && match[1].trim()) return match[1].trim();
  } catch {
    // segue para a mensagem de erro abaixo
  }
  console.error('Sem token do GitHub. Define GH_TOKEN ou faz login no Git Credential Manager.');
  process.exit(1);
}

const token = resolveToken();

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`GitHub ${res.status} em ${path}: ${JSON.stringify(data).slice(0, 400)}`);
  }
  return data;
}

async function uploadAsset(uploadUrl, name, buffer, contentType) {
  const url = uploadUrl.replace('{?name,label}', `?name=${encodeURIComponent(name)}`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': contentType,
    },
    body: buffer,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Upload falhou (${res.status}) para ${name}: ${text.slice(0, 300)}`);
  }
  console.log(`  asset: ${name}`);
}

// 1. Tag (só se ainda não existir no remoto)
const remoteTags = execSync('git ls-remote --tags origin', { encoding: 'utf8' });
if (!remoteTags.includes(`refs/tags/${tag}`)) {
  execSync(`git tag ${tag}`, { stdio: 'inherit' });
  execSync(`git push origin ${tag}`, { stdio: 'inherit' });
  console.log(`Tag ${tag} criada e enviada.`);
} else {
  console.log(`Tag ${tag} já existe no remoto.`);
}

// 2. Release e assets
const existing = await api(`/repos/${REPO}/releases/tags/${tag}`).catch(() => null);
let release = existing;
if (!release) {
  release = await api(`/repos/${REPO}/releases`, {
    method: 'POST',
    body: JSON.stringify({
      tag_name: tag,
      name: `Kima RH ${tag}`,
      body: notes,
      draft: false,
      prerelease: false,
    }),
  });
  console.log(`Release criada: ${release.html_url}`);
} else {
  console.log(`Release existente reutilizada: ${release.html_url}`);
}

const assetName = setupName.replaceAll(' ', '.');
await uploadAsset(release.upload_url, assetName, readFileSync(setupPath), 'application/octet-stream');
await uploadAsset(release.upload_url, `${assetName}.sig`, readFileSync(sigPath), 'application/octet-stream');
await uploadAsset(
  release.upload_url,
  'latest.json',
  Buffer.from(JSON.stringify(latestJson, null, 2)),
  'application/json'
);

console.log(`\nRelease ${tag} publicada. O updater passa a apontar para ${latestJson.platforms['windows-x86_64-nsis'].url}`);
