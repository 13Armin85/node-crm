const fs = require('node:fs');
const path = require('node:path');

// Only these trusted, read-only report modules can reload. Authentication,
// routes, models and write handlers stay under the normal deployment lifecycle.
function createReportLoader(sources, warn = message => console.error(message)) {
  const entries = Object.entries(sources).map(([name, source]) => ({ name, filename: require.resolve(source.filename), exportName: source.exportName }));
  let fingerprint, lastGood, lastFailure;
  return function report(name) {
    if (!entries.some(entry => entry.name === name)) throw new Error('Unknown dashboard report');
    let revision;
    try {
      revision = entries.map(({ filename }) => {
        const stat = fs.statSync(filename, { bigint: true });
        return [stat.mtimeNs, stat.ctimeNs, stat.size, stat.ino].join(':');
      }).join('|');
      if (revision !== fingerprint) {
        const previous = entries.map(({ filename }) => require.cache[filename]);
        try {
          for (const { filename } of entries) delete require.cache[filename];
          const next = {};
          for (const entry of entries) {
            const fn = require(entry.filename)[entry.exportName];
            if (typeof fn !== 'function') throw new Error('Invalid dashboard report export');
            next[entry.name] = fn;
          }
          lastGood = next;
          fingerprint = revision;
          lastFailure = undefined;
        } catch (error) {
          entries.forEach(({ filename }, index) => {
            if (previous[index]) require.cache[filename] = previous[index]; else delete require.cache[filename];
          });
          throw error;
        }
      }
    } catch (error) {
      if (!lastGood) throw error;
      // Ignore a half-written/invalid release until its file revision changes.
      fingerprint = revision;
      const failure = revision || error.code;
      if (lastFailure !== failure) {
        lastFailure = failure;
        warn('Dashboard report update failed; continuing with the last working report.');
      }
    }
    return lastGood[name];
  };
}

// Dependency first: finance imports the date helper from commissionSummary.
const loadDashboardReport = createReportLoader({
  salesSummary: { filename: path.join(__dirname, 'commissionSummary.js'), exportName: 'commissionSummary' },
  finance: { filename: path.join(__dirname, 'dashboardFinance.js'), exportName: 'dashboardFinance' },
});
module.exports = { createReportLoader, loadDashboardReport };
