'use strict';
// Installation hors ligne (9.2) : l'archive « hors ligne » embarque les composants (node_modules) déjà
// préparés pour Linux x64 et Node.js 22, dans un seul fichier vérifié par SHA256SUMS :
//   hors-ligne/composants.json             plateforme, ABI de Node, empreintes
//   hors-ligne/composants-linux-x64.tar.gz node_modules (sans liens symboliques)
// L'installateur et la mise à jour les utilisent à la place de `npm ci` quand ils conviennent à cet
// ordinateur ; sinon, ils reviennent à `npm ci` (Internet nécessaire), avec un message clair.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const DIR = 'hors-ligne';
const MANIFEST = 'composants.json';
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const lockDigest = dir => sha256(path.join(dir, 'package-lock.json'));

/** Manifeste des composants fournis, ou null s'il n'y en a pas. */
function bundled(dir) {
  const file = path.join(dir, DIR, MANIFEST);
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { invalid: true }; }
}

/** Raison pour laquelle les composants ne conviennent pas, ou null s'ils conviennent. */
function incompatibility(dir, m = bundled(dir), runtime = process) {
  if (!m) return 'aucun composant fourni';
  if (m.invalid || !m.archive || !/^[\w.-]+\.tar\.gz$/.test(m.archive)) return 'description des composants illisible';
  if (m.platform !== runtime.platform || m.arch !== runtime.arch) return `composants prévus pour ${m.platform}-${m.arch}, cet ordinateur est ${runtime.platform}-${runtime.arch}`;
  if (String(m.modules) !== String(runtime.versions.modules)) return `composants prévus pour Node.js ${m.node}, cet ordinateur a Node.js ${runtime.versions.node}`;
  const archive = path.join(dir, DIR, m.archive);
  if (!fs.existsSync(archive)) return 'fichier des composants absent';
  if (sha256(archive) !== m.sha256) return 'fichier des composants modifié ou endommagé';
  if (lockDigest(dir) !== m.lock) return 'composants préparés pour une autre version de Charly';
  return null;
}

/**
 * Installe les composants fournis dans `dir`. Rend { ok: true } ou { ok: false, reason }.
 * Rien n'est écrit si les composants ne conviennent pas ; un essai raté retire node_modules.
 */
function install(dir, runtime = process) {
  const reason = incompatibility(dir, bundled(dir), runtime);
  if (reason) return { ok: false, reason };
  const m = bundled(dir);
  const archive = path.join(dir, DIR, m.archive);
  // Contenu attendu : uniquement node_modules/…, sans chemin absolu ni remontée, sans lien.
  const list = spawnSync('tar', ['-tvzf', archive], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (list.status !== 0) return { ok: false, reason: 'fichier des composants illisible (tar)' };
  for (const line of list.stdout.split('\n').filter(Boolean)) {
    const name = line.split(/\s+/).slice(5).join(' ');
    if (!/^[-d]/.test(line)) return { ok: false, reason: 'lien ou fichier spécial dans les composants : ' + name };
    if (!/^node_modules(\/|$)/.test(name) || name.split('/').includes('..')) return { ok: false, reason: 'chemin inattendu dans les composants : ' + name };
  }
  const target = path.join(dir, 'node_modules');
  fs.rmSync(target, { recursive: true, force: true });
  const r = spawnSync('tar', ['-xzf', archive, '--no-same-owner', '--no-same-permissions', '-C', dir], { encoding: 'utf8' });
  if (r.status !== 0) { fs.rmSync(target, { recursive: true, force: true }); return { ok: false, reason: 'extraction impossible : ' + (r.stderr || '').trim().split('\n').pop() }; }
  // Les composants, dont le module natif de traitement d'images, doivent se charger avec ce Node.js.
  const probe = spawnSync(process.execPath, ['-e', 'require("express"); require("sharp")'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  if (probe.status !== 0) {
    fs.rmSync(target, { recursive: true, force: true });
    return { ok: false, reason: 'les composants fournis ne se chargent pas : ' + (probe.stderr || '').trim().split('\n').find(l => /Error/.test(l)) };
  }
  return { ok: true };
}

/**
 * Prépare les composants dans un dossier de paquet qui contient déjà node_modules (installé par
 * `npm ci --omit=dev`), puis retire node_modules. Utilisé par scripts/package.js --hors-ligne.
 */
function pack(dir, { mtime = '2026-01-01T00:00:00Z' } = {}) {
  const nm = path.join(dir, 'node_modules');
  fs.rmSync(path.join(nm, '.bin'), { recursive: true, force: true });
  fs.rmSync(path.join(nm, '.package-lock.json'), { force: true });
  const links = spawnSync('find', [nm, '-type', 'l'], { encoding: 'utf8' }).stdout.trim();
  if (links) throw Error('Liens symboliques dans node_modules : ' + links.split('\n').slice(0, 3).join(', '));
  const name = `composants-${process.platform}-${process.arch}.tar.gz`;
  fs.mkdirSync(path.join(dir, DIR), { recursive: true });
  const archive = path.join(dir, DIR, name);
  // Archive stable : ordre, dates et propriétaires fixés.
  const r = spawnSync('bash', ['-c', 'set -o pipefail; tar --sort=name --mtime="$2" --owner=0 --group=0 --numeric-owner -C "$1" -cf - node_modules | gzip -n -9 > "$3"', '_', dir, mtime, archive], { encoding: 'utf8' });
  if (r.status !== 0) throw Error('Archive des composants impossible : ' + r.stderr);
  const manifest = {
    platform: process.platform, arch: process.arch, node: process.versions.node, modules: process.versions.modules,
    archive: name, sha256: sha256(archive), lock: lockDigest(dir)
  };
  fs.writeFileSync(path.join(dir, DIR, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  fs.rmSync(nm, { recursive: true, force: true });
  return manifest;
}

module.exports = { bundled, incompatibility, install, pack, DIR };
