import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import SftpClient from 'ssh2-sftp-client';

const projectDir = fileURLToPath(new URL('../', import.meta.url));
const manifestName = '.netguava-deploy.json.gz';
const temporaryManifestName = `${manifestName}.tmp`;
const hash = data => createHash('sha256').update(data).digest('hex');

export function validateManifest(manifest) {
  if (!manifest || manifest.version !== 1 || !manifest.files ||
      typeof manifest.files !== 'object' || Array.isArray(manifest.files)) {
    throw new Error('Invalid deployment manifest; refusing to publish.');
  }
  for (const [name, digest] of Object.entries(manifest.files)) {
    if (!name || name === manifestName || name === temporaryManifestName || name.includes('\\') ||
        /[\x00-\x1f\x7f]/.test(name) ||
        name.split('/').some(part => !part || part === '.' || part === '..') ||
        typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error(`Unsafe deployment manifest entry: ${JSON.stringify(name)}`);
    }
  }
  return manifest;
}

export async function scanDist(directory) {
  const files = Object.create(null);
  async function visit(relative) {
    for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await visit(name);
      else if (entry.isFile()) files[name] = hash(await readFile(path.join(directory, name)));
      else throw new Error(`Unsupported build entry: ${name}`);
    }
  }
  await visit('');
  if (!Object.keys(files).length) throw new Error('Build output is empty; refusing to publish.');
  return validateManifest({ version: 1, files });
}

export function deploymentPlan(current, previous) {
  validateManifest(current);
  validateManifest(previous);
  return {
    uploads: Object.keys(current.files).filter(name =>
      !Object.hasOwn(previous.files, name) || current.files[name] !== previous.files[name]).sort(),
    deletions: Object.keys(previous.files).filter(name => !Object.hasOwn(current.files, name)).sort(),
  };
}

export async function publishFiles(client, directory, remotePath, { dryRun = false, log = console.log } = {}) {
  const current = await scanDist(directory);
  if (await client.exists(remotePath) !== 'd') {
    throw new Error(`Remote document root does not exist: ${remotePath}`);
  }
  const manifestPath = path.posix.join(remotePath, manifestName);
  const manifestType = await client.exists(manifestPath);
  if (manifestType && manifestType !== '-') throw new Error('Remote deployment manifest is not a regular file.');
  const previous = manifestType
    ? validateManifest(JSON.parse(gunzipSync(await client.get(manifestPath)).toString('utf8')))
    : { version: 1, files: {} };
  const plan = deploymentPlan(current, previous);
  log(`${dryRun ? 'Dry run: ' : ''}${plan.uploads.length} uploads, ${plan.deletions.length} deletions, ` +
      `${Object.keys(current.files).length - plan.uploads.length} unchanged.`);
  for (const name of plan.uploads) log(`UPLOAD ${name}`);
  for (const name of plan.deletions) log(`DELETE ${name}`);
  if (dryRun || (!plan.uploads.length && !plan.deletions.length && manifestType)) return plan;

  // Refuse file/directory transitions rather than deleting a directory containing untracked files.
  for (const name of [...plan.uploads, ...plan.deletions]) {
    const type = await client.exists(path.posix.join(remotePath, name));
    if (type && type !== '-') throw new Error(`Remote path is not a regular file: ${name}`);
  }
  const directories = new Set();
  for (const name of plan.uploads) {
    const destination = path.posix.join(remotePath, name);
    const parent = path.posix.dirname(destination);
    if (!directories.has(parent)) {
      await client.mkdir(parent, true);
      directories.add(parent);
    }
    await client.put(path.join(directory, name), destination);
  }
  for (const name of plan.deletions) {
    const destination = path.posix.join(remotePath, name);
    if (await client.exists(destination)) await client.delete(destination);
    else log(`Already absent: ${name}`);
  }
  // Commit the baseline last so a failed transfer is retried on the next run.
  const temporaryManifestPath = path.posix.join(remotePath, temporaryManifestName);
  await client.put(gzipSync(Buffer.from(JSON.stringify(current))), temporaryManifestPath);
  await client.posixRename(temporaryManifestPath, manifestPath);
  log('Publish complete.');
  return plan;
}

// The SFTP login is chrooted, so server paths under loginDir appear relative to "/".
export function sftpPath(serverPath, loginDir) {
  const root = loginDir ? loginDir.replace(/\/+$/, '') : '';
  const target = serverPath.replace(/\/+$/, '') || '/';
  if (!root) return target;
  if (target === root) return '/';
  return target.startsWith(`${root}/`) ? target.slice(root.length) : target;
}

export function knownHostVerifier(host, port, knownHosts) {
  const lookup = port === 22 ? host : `[${host}]:${port}`;
  const result = spawnSync('ssh-keygen', ['-F', lookup, '-f', knownHosts], { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`No trusted host key for ${lookup} in ${knownHosts}. ` +
      'Connect using OpenSSH sftp first and verify the server fingerprint before accepting it.');
  }
  const keys = result.stdout.split(/\r?\n/).filter(line => line && !line.startsWith('#'))
    .map(line => line.trim().split(/\s+/))
    .filter(parts => parts.length === 3)
    .map(parts => hash(Buffer.from(parts[2], 'base64')));
  if (!keys.length) throw new Error(`No usable trusted host keys found for ${lookup}.`);
  return key => keys.includes(hash(key));
}

async function main() {
  const { values } = parseArgs({
    options: {
      host: { type: 'string', default: 'blue.netguava.com' },
      user: { type: 'string', default: 'netguava' },
      port: { type: 'string', default: '22' },
      'remote-path': { type: 'string', default: '/Home/netguava/wwwroot' },
      'login-dir': { type: 'string', default: '/Home/netguava' },
      key: { type: 'string' },
      'known-hosts': { type: 'string', default: path.join(homedir(), '.ssh', 'known_hosts') },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log(`Build and publish changed files over SFTP.

Usage: npm run publish -- --key "C:\\path\\to\\private-key" [--dry-run]

Defaults: --host blue.netguava.com --user netguava --port 22
          --remote-path /Home/netguava/wwwroot
          --login-dir /Home/netguava  (server directory the SFTP login sees as /)
Options:  --key PATH          Private key (otherwise use SSH agent)
          --known-hosts PATH OpenSSH known_hosts file
          --dry-run          Build and compare, but do not change remote files
          --help             Show this help

Deletes only obsolete files tracked in the remote .netguava-deploy.json.gz.
First publish uploads all files and leaves existing untracked files alone.`);
    return;
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SFTP port.');
  if (!values.host || !values.user) throw new Error('Host and username are required.');
  const remotePath = sftpPath(values['remote-path'], values['login-dir']);
  if (!remotePath.startsWith('/') || remotePath === '/' ||
      remotePath.split('/').some(part => part === '.' || part === '..') ||
      /[\\\x00-\x1f\x7f]/.test(remotePath)) {
    throw new Error('Remote document root must be a non-root absolute SFTP path without traversal.');
  }
  const hostVerifier = knownHostVerifier(values.host, port, values['known-hosts']);
  const privateKey = values.key ? await readFile(path.resolve(values.key)) : undefined;
  const agent = process.env.SSH_AUTH_SOCK ||
    (process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined);
  if (!privateKey && !agent) throw new Error('Provide --key PATH or start an SSH agent.');
  const build = spawnSync(process.execPath, [
    path.join(projectDir, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build',
  ], { cwd: projectDir, stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`Build failed (exit ${build.status}); nothing was uploaded.`);

  const client = new SftpClient();
  try {
    await client.connect({
      host: values.host, port, username: values.user, hostVerifier,
      ...(privateKey ? { privateKey, passphrase: process.env.SFTP_KEY_PASSPHRASE } : { agent }),
    });
    await publishFiles(client, path.join(projectDir, 'dist'), remotePath, { dryRun: values['dry-run'] });
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(`Publish failed: ${error.message}`);
    process.exitCode = 1;
  });
}
