const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
const backup = require('../services/databaseBackup');
async function main() {
  let config = await backup.readJson(backup.configPath, {});
  const args = process.argv.slice(2);
  if (args.includes('--tools-bin')) {
    const toolsBin = args[args.indexOf('--tools-bin') + 1];
    if (!toolsBin || toolsBin.startsWith('--')) throw new Error('Provide the MongoDB tools bin directory');
    config = { ...config, toolsBin: path.resolve(toolsBin), backupRoot: backup.defaultRoot };
  }
  if (!config.toolsBin) throw new Error('Configure the MongoDB tools with --tools-bin');
  const result = await backup.createBackup(config);
  if (args.includes('--enable-weekly')) {
    config.enabled = true;
    await backup.writeJson(backup.configPath, config);
    await backup.writeJson(backup.statePath, { lastSuccess: new Date().toISOString(), nextRun: backup.nextWeeklyRun().toISOString(), directory: result.directory });
  }
  console.log(JSON.stringify({ ...result, weeklyEnabled: Boolean(config.enabled), nextRun: (await backup.readJson(backup.statePath, {})).nextRun }, null, 2));
}
main().catch(() => { console.error('Database backup failed; no backup was marked verified. Check tools, database connectivity and whether records changed during the dump.'); process.exitCode = 1; });
