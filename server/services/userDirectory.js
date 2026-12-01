const User = require('../model/schema/user');
const activeUsers = () => ({ deleted: { $ne: true } });
const listUsers = (filter = {}) => User.find({ $and: [activeUsers(), filter] })
  .select('_id firstName lastName username role').sort({ firstName: 1, lastName: 1, _id: 1 }).lean();
module.exports = { activeUsers, listUsers };
