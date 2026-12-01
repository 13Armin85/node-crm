// Remove obsolete name-only indexes. Phone/email, authentication and workflow
// uniqueness remain intact, as requested by the project owner.
const businessIndexes = {
  Residences: [{ _duplicateKeys: 1 }],
  Properties: [{ _duplicateKeys: 1 }], Districts: [{ normalizedName: 1 }],
};
async function allowRepeatedNames(db) {
  const removed = [];
  for (const [collection, keys] of Object.entries(businessIndexes)) {
    let indexes;
    try { indexes = await db.collection(collection).indexes(); }
    catch (error) { if (error.code === 26) continue; throw error; }
    for (const index of indexes) {
      if (!index.unique || !keys.some(key => JSON.stringify(key) === JSON.stringify(index.key))) continue;
      await db.collection(collection).dropIndex(index.name);
      removed.push({ collection, index: index.name });
    }
  }
  return removed;
}
module.exports = { allowRepeatedNames };
