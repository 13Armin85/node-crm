// Synthetic records only; compare the former table search with indexed typing.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { createRequire } = require('node:module');
const clientRequire = createRequire(path.resolve(__dirname, '../client/package.json'));
const babel = clientRequire('@babel/core');
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  const module = { exports: {} }; cache.set(filename, module.exports);
  const code = babel.transformSync(fs.readFileSync(filename, 'utf8'), { configFile: false, babelrc: false,
    plugins: [clientRequire.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
  vm.runInNewContext(code, { module, exports: module.exports,
    require: name => name.startsWith('.') ? load(path.resolve(path.dirname(filename), name + '.js')) : clientRequire(name),
  }, { filename });
  return module.exports;
}
const utils = path.resolve(__dirname, '../client/src/utils');
const { buildListSearchIndex, searchListIndex } = load(path.join(utils, 'listFilters.js'));
const { matchesSearch } = load(path.join(utils, 'searchText.js'));
const { formLabel } = load(path.join(utils, 'formValue.js'));
const { getIn } = clientRequire('formik');
const records = Array.from({ length: 10000 }, (_, index) => ({
  _id: String(index), leadName: 'علی ' + index, leadLastName: 'کریمی', email: 'person' + index + '@example.test',
  phoneNumber: '0912' + String(index).padStart(7, '0'), city: 'İstanbul', district: 'Şişli', status: 'Open',
  firstName: 'Person ' + index, lastName: 'Yilmaz', amount: index * 100, source: 'Website',
}));
const columns = Object.keys(records[0]).filter(key => key !== '_id').map(accessor => ({ accessor }));
const queries = ['ع', 'علي', 'علي ك', 'علي كريمي', 'person', 'person1', 'yilmaz', 'istanbul', 'sisli', '0912', '999', 'Open'];
const former = query => records.filter(item => matchesSearch(columns.map(column => {
  const value = getIn(item, column.accessor); return typeof value === 'object' ? formLabel(value) : value;
}), query));
former('warmup'); buildListSearchIndex(records, columns);
const baselineStart = performance.now();
const expected = queries.map(query => former(query).length);
const baselineMs = performance.now() - baselineStart;
const indexStart = performance.now();
const index = buildListSearchIndex(records, columns);
const indexBuildMs = performance.now() - indexStart;
const scanStart = performance.now();
const actual = queries.map(query => searchListIndex(index, query).length);
const indexedTypingMs = performance.now() - scanStart;
require('node:assert/strict').deepEqual(actual, expected);
const report = { records: records.length, columns: columns.length, queries: queries.length,
  baselineMs, indexBuildMs, indexedTypingMs,
  typingSpeedup: baselineMs / indexedTypingMs,
  includingIndexSpeedup: baselineMs / (indexBuildMs + indexedTypingMs), identicalMatchCounts: true };
const output = path.resolve(__dirname, '../layout-artifacts/names-stages-search-benchmark.json');
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
