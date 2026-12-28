// Keep folder tree changes and file writes consistent in the single API process.
let pending = Promise.resolve();
const mutate = work => {
  const result = pending.then(work);
  pending = result.catch(() => {});
  return result;
};
const serialize = handler => (req, res, next) => {
  return mutate(() => handler(req, res)).catch(next);
};
module.exports = { serialize, mutate };
