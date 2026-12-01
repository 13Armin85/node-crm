const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { MongoClient, BSON } = require('mongoose').mongo;

const workspace = path.resolve(__dirname, '../..');
const configPath = path.join(workspace, 'server/.cache/database-backup.json');
const statePath = path.join(workspace, 'server/.cache/database-backup-state.json');
const defaultRoot = path.join(workspace, 'layout-artifacts/database-backups');
const WEEK = 7 * 24 * 60 * 60 * 1000;

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
  await fs.rename(temporary, file);
}
function nextWeeklyRun(now = new Date()) {
  // Sunday at 03:00 in the server's local timezone, including DST changes.
  const next = new Date(now);
  next.setHours(3, 0, 0, 0);
  next.setDate(next.getDate() + (7 - next.getDay()) % 7);
  if (next <= now) next.setDate(next.getDate() + 7);
  return next;
}
async function sha256(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function inventory(db) {
  const collections = await db.listCollections().toArray();
  const result = [];
  for (const item of collections.sort((a, b) => a.name.localeCompare(b.name))) {
    if (item.name.startsWith('system.')) continue;
    const hash = crypto.createHash('sha256');
    let count = 0;
    for await (const record of db.collection(item.name).find({}).sort({ _id: 1 })) {
      hash.update(BSON.EJSON.stringify(record, { relaxed: false }) + '\n'); count++;
    }
    const indexes = item.type === 'view' ? [] : await db.collection(item.name).indexes();
    result.push({ name: item.name, type: item.type, options: item.options, count,
      sha256: hash.digest('hex'), indexes: indexes.map(({ v, ns, ...index }) => index).sort((a, b) => a.name.localeCompare(b.name)) });
  }
  return result;
}
function runTool(binary, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true, stdio: 'ignore' });
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Database backup tool timed out')); }, 30 * 60 * 1000);
    child.once('error', () => { clearTimeout(timeout); reject(new Error('Database backup tool could not start')); });
    child.once('exit', code => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error(`Database backup tool failed (exit ${code})`)); });
  });
}
async function createBackup(config, { uri = process.env.DB_URL || 'mongodb://127.0.0.1:27017', database = process.env.DB || 'Prolink' } = {}) {
  if (!config || typeof config.toolsBin !== 'string' || !config.toolsBin) throw new Error('Database backup tools are not configured');
  const root = path.resolve(config.backupRoot || defaultRoot);
  if (root === workspace || root.startsWith(path.join(workspace, 'client') + path.sep)) throw new Error('Backup directory must be outside the public website');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const lockFile = path.join(root, '.backup.lock');
  let lock;
  try { lock = await fs.open(lockFile, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let previous;
    try { previous = await readJson(lockFile, {}); } catch (error) { if (error instanceof SyntaxError) previous = {}; else throw error; }
    let alive = false;
    if (Number.isSafeInteger(previous.pid) && previous.pid > 0) {
      alive = true;
      try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; }
    } else if (Date.now() - (await fs.stat(lockFile)).mtimeMs < 300000) alive = true;
    if (alive) throw new Error('A database backup is already running');
    await fs.unlink(lockFile);
    lock = await fs.open(lockFile, 'wx', 0o600);
  }
  const directory = path.join(root, new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomUUID().slice(0, 8));
  let client;
  const temporaryDatabase = 'crm_backup_verify_' + crypto.randomBytes(12).toString('hex');
  const configFile = path.join(directory, 'connection.yml');
  const archive = path.join(directory, 'database.archive.gz');
  const executable = name => path.join(config.toolsBin, name + (process.platform === 'win32' ? '.exe' : ''));
  let restoreStarted = false;
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
    await fs.mkdir(directory, { mode: 0o700 });
    // Credentials never appear in process arguments, logs, or the backup manifest.
    await fs.writeFile(configFile, 'uri: ' + JSON.stringify(uri) + '\n', { mode: 0o600, flag: 'wx' });
    await client.connect();
    const db = client.db(database);
    const before = await inventory(db);
    await runTool(executable('mongodump'), ['--config=' + configFile, '--db=' + database, '--archive=' + archive + '.partial', '--gzip', '--quiet', '--numParallelCollections=1']);
    const after = await inventory(db);
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Database changed during backup; retry when writes have finished');
    if (temporaryDatabase === database || !/^crm_backup_verify_[a-f0-9]{24}$/.test(temporaryDatabase)) throw new Error('Unsafe backup verification database');
    if ((await client.db().admin().listDatabases()).databases.some(item => item.name === temporaryDatabase)) throw new Error('Verification database already exists');
    restoreStarted = true;
    await runTool(executable('mongorestore'), ['--config=' + configFile, '--archive=' + archive + '.partial', '--gzip', '--quiet', '--stopOnError',
      '--nsInclude=' + database + '.*', '--nsFrom=' + database + '.*', '--nsTo=' + temporaryDatabase + '.*', '--numParallelCollections=1']);
    const restored = await inventory(client.db(temporaryDatabase));
    if (JSON.stringify(before) !== JSON.stringify(restored)) throw new Error('Restored backup did not match all source documents, collection options and indexes');
    await fs.rename(archive + '.partial', archive);
    const manifest = { format: 'mongodump-archive-gzip', database, createdAt: new Date().toISOString(), verifiedRestore: true,
      verification: 'All collection documents, BSON types, options and indexes matched a restore into an isolated temporary database.',
      consistency: 'Source inventory unchanged before and after dump; not an oplog snapshot.',
      archive: path.basename(archive), bytes: (await fs.stat(archive)).size, sha256: await sha256(archive), collections: before };
    await writeJson(path.join(directory, 'manifest.json'), manifest);
    return { directory, archive, collections: before.length, documents: before.reduce((sum, item) => sum + item.count, 0), sha256: manifest.sha256 };
  } finally {
    // Only the unique, prechecked verification database created by this job is removed.
    try { if (restoreStarted) await client.db(temporaryDatabase).dropDatabase(); }
    finally { await client?.close(); await fs.unlink(configFile).catch(() => {}); await lock.close(); await fs.unlink(lockFile).catch(() => {}); }
  }
}
async function startWeeklyBackup({ logger = console, configFile = configPath, stateFile = statePath, runBackup = createBackup, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const config = await readJson(configFile, null);
  if (!config?.enabled) return () => {};
  let timer, stopped = false;
  const schedule = when => {
    if (stopped) return;
    timer = setTimer(() => tick().catch(() => { logger.error('Database backup scheduler error; retrying in one hour'); schedule(Date.now() + 3600000); }), Math.max(1000, Math.min(WEEK, new Date(when).getTime() - Date.now())));
    timer.unref();
  };
  async function tick() {
    if (stopped) return;
    const state = await readJson(stateFile, {});
    if (state.nextRun && new Date(state.nextRun) > new Date()) { schedule(state.nextRun); return; }
    try {
      const backup = await runBackup(config);
      const nextRun = nextWeeklyRun();
      await writeJson(stateFile, { ...state, lastSuccess: new Date().toISOString(), nextRun, directory: backup.directory, lastFailure: null, retryAt: null });
      logger.info('Weekly database backup verified successfully');
      schedule(nextRun);
    } catch (_) {
      logger.error('Weekly database backup failed; retrying in one hour');
      await writeJson(stateFile, { ...state, lastFailure: new Date().toISOString(), retryAt: new Date(Date.now() + 3600000).toISOString() }).catch(() => {});
      schedule(Date.now() + 3600000);
    }
  }
  const state = await readJson(stateFile, {});
  if (!state.nextRun) state.nextRun = nextWeeklyRun().toISOString();
  state.schedulerStartedAt = new Date().toISOString();
  await writeJson(stateFile, state);
  schedule(state.nextRun);
  logger.info('Weekly database backups enabled; next run ' + state.nextRun);
  return () => { stopped = true; clearTimer(timer); };
}
module.exports = { createBackup, startWeeklyBackup, nextWeeklyRun, readJson, writeJson, configPath, statePath, defaultRoot, sha256 };
