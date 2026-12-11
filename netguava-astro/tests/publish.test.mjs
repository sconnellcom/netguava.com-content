import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { deploymentPlan, publishFiles, scanDist, sftpPath, validateManifest } from '../scripts/publish.mjs';

test('server paths under the chrooted login directory map to SFTP paths', () => {
  assert.equal(sftpPath('/Home/netguava/wwwroot', '/Home/netguava'), '/wwwroot');
  assert.equal(sftpPath('/Home/netguava/wwwroot/', '/Home/netguava/'), '/wwwroot');
  assert.equal(sftpPath('/Home/netguavax/wwwroot', '/Home/netguava'), '/Home/netguavax/wwwroot');
  assert.equal(sftpPath('/wwwroot', '/Home/netguava'), '/wwwroot');
  assert.equal(sftpPath('/Home/netguava', '/Home/netguava'), '/');
});

const manifestPath = '/site/.netguava-deploy.json.gz';
const digest = 'a'.repeat(64);
const quiet = { log() {} };

async function fixture(t, files = { 'index.html': 'home' }) {
  const directory = await mkdtemp(path.join(tmpdir(), 'netguava-publish-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [name, contents] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(directory, name)), { recursive: true });
    await writeFile(path.join(directory, name), contents);
  }
  return directory;
}

function remote(previous) {
  const files = new Map([['/site/untracked.php', Buffer.from('leave alone')]]);
  if (previous) {
    files.set(manifestPath, gzipSync(Buffer.from(JSON.stringify(previous))));
    for (const name of Object.keys(previous.files)) files.set(`/site/${name}`, Buffer.from('old'));
  }
  const calls = { gets: [], puts: [], deletes: [], renames: [] };
  return {
    files, calls,
    async exists(name) { return name === '/site' ? 'd' : files.has(name) ? '-' : false; },
    async get(name) { calls.gets.push(name); return files.get(name); },
    async mkdir() {},
    async put(source, destination) {
      calls.puts.push(destination);
      files.set(destination, source);
    },
    async delete(name) { calls.deletes.push(name); files.delete(name); },
    async posixRename(source, destination) {
      calls.renames.push([source, destination]);
      files.set(destination, files.get(source));
      files.delete(source);
    },
  };
}

test('publishes only changed content and deletes only previously tracked obsolete files', async t => {
  const directory = await fixture(t, { 'index.html': 'home', 'css/site.css': 'new style' });
  const current = await scanDist(directory);
  const client = remote({
    version: 1,
    files: { 'index.html': current.files['index.html'], 'css/site.css': digest, 'old.html': digest },
  });
  await publishFiles(client, directory, '/site', quiet);
  assert.deepEqual(client.calls.gets, [manifestPath]);
  assert.deepEqual(client.calls.puts, ['/site/css/site.css', `${manifestPath}.tmp`]);
  assert.deepEqual(client.calls.deletes, ['/site/old.html']);
  assert.deepEqual(client.calls.renames, [[`${manifestPath}.tmp`, manifestPath]]);
  assert.ok(client.files.has('/site/untracked.php'));
  assert.deepEqual(JSON.parse(gunzipSync(client.files.get(manifestPath))), JSON.parse(JSON.stringify(current)));
});

test('an unchanged publish downloads only the compressed manifest and uploads nothing', async t => {
  const directory = await fixture(t);
  const client = remote(await scanDist(directory));
  await publishFiles(client, directory, '/site', quiet);
  assert.deepEqual(client.calls, { gets: [manifestPath], puts: [], deletes: [], renames: [] });
});

test('first publish uploads all build files without deleting existing untracked files', async t => {
  const directory = await fixture(t);
  const client = remote();
  await publishFiles(client, directory, '/site', quiet);
  assert.deepEqual(client.calls.gets, []);
  assert.deepEqual(client.calls.puts, ['/site/index.html', `${manifestPath}.tmp`]);
  assert.deepEqual(client.calls.deletes, []);
  assert.ok(client.files.has('/site/untracked.php'));
});

test('dry run calculates changes without uploading or deleting anything', async t => {
  const directory = await fixture(t);
  const client = remote({ version: 1, files: { 'old.html': digest } });
  const plan = await publishFiles(client, directory, '/site', { ...quiet, dryRun: true });
  assert.deepEqual(plan, { uploads: ['index.html'], deletions: ['old.html'] });
  assert.deepEqual(client.calls.puts, []);
  assert.deepEqual(client.calls.deletes, []);
});

test('upload failure keeps the previous baseline and does not start deletions', async t => {
  const directory = await fixture(t);
  const client = remote({ version: 1, files: { 'old.html': digest } });
  const previous = client.files.get(manifestPath);
  client.put = async () => { throw new Error('Transfer failed'); };
  await assert.rejects(publishFiles(client, directory, '/site', quiet), /Transfer failed/);
  assert.equal(client.files.get(manifestPath), previous);
  assert.deepEqual(client.calls.deletes, []);
});

test('failed atomic manifest replacement preserves the baseline and can be retried', async t => {
  const directory = await fixture(t);
  const client = remote({ version: 1, files: { 'old.html': digest } });
  const previous = client.files.get(manifestPath);
  const rename = client.posixRename;
  client.posixRename = async () => { throw new Error('Rename failed'); };
  await assert.rejects(publishFiles(client, directory, '/site', quiet), /Rename failed/);
  assert.equal(client.files.get(manifestPath), previous);
  client.posixRename = rename;
  await publishFiles(client, directory, '/site', quiet);
  assert.notEqual(client.files.get(manifestPath), previous);
  assert.deepEqual(client.calls.deletes, ['/site/old.html']);
});

test('rejects empty builds and unsafe or corrupt remote manifests before writing', async t => {
  const empty = await fixture(t, {});
  await assert.rejects(publishFiles(remote(), empty, '/site', quiet), /empty/);
  const directory = await fixture(t);
  const client = remote();
  client.files.set(manifestPath, Buffer.from('corrupt'));
  await assert.rejects(publishFiles(client, directory, '/site', quiet));
  assert.deepEqual(client.calls.puts, []);
  for (const name of ['../outside', '/absolute', 'a/../../outside', 'a\\outside', '.netguava-deploy.json.gz']) {
    assert.throws(() => validateManifest({ version: 1, files: { [name]: digest } }), /Unsafe/);
  }
  assert.throws(() => deploymentPlan({ version: 1, files: {} }, { version: 2, files: {} }), /Invalid/);
});
