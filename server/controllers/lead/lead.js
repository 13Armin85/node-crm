const { Lead } = require("../../model/schema/lead");
const email = require("../../model/schema/email");
const PhoneCall = require("../../model/schema/phoneCall");
const Task = require("../../model/schema/task");
const { readScope } = require('../../services/recordAccess');
const MeetingHistory = require("../../model/schema/meeting");
const DocumentSchema = require("../../model/schema/document");
const { unlinkLead } = require('../../services/relationshipSync');

const index = async (req, res) => {
  const query = req.query;
  query.deleted = false;

  // let result = await Lead.find(query)

  let allData = await Lead.find(query)
    .populate({
      path: "createBy",
      select: "firstName lastName username",
    })
    .populate({
      path: "assignUser",
      select: "firstName lastName username",
    })
    .populate({
      path: "associatedListing",
      select: "title name",
      match: readScope(req, req.actor, "Properties", { deleted: false }),
    })
    .lean().exec();

  const result = allData;
  res.send(result);
};

const addMany = async (req, res) => {
  try {
    const data = req.body;
    const insertedLead = await Lead.insertMany(data);

    res.status(200).json(insertedLead);
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    console.error("Failed to create Lead :", err);
    res.status(400).json({ error: "Failed to create Lead" });
  }
};

const changeStatus = async (req, res) => {
  try {
    const { leadStatus } = req.body;
    const allowed = require('../../services/formDefinitions').defaults.Leads.find(field => field.name === 'leadStatus').options.map(option => option.value);
    if (!allowed.includes(leadStatus)) return res.status(400).json({ code: 'invalid', field: 'leadStatus' });
    let result = await Lead.findOneAndUpdate(
      { _id: req.params.id },
      { $set: { leadStatus: leadStatus } },
      { new: true }
    );

    if (!result) {
      return res
        .status(404)
        .json({ success: false, message: "Lead not found" });
    }

    return res
      .status(200)
      .json({ message: "Status Change Successfully", result });
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    console.error("Failed to change status:", err);
    return res.status(400).json({ error: "Failed to change status : ", err });
  }
};

const add = async (req, res) => {
  try {
    req.body.createdDate = new Date();
    const user = new Lead(req.body);
    await user.save();
    res.status(200).json(user);
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    console.error("Failed to create Lead:", err);
    res.status(400).json({ error: "Failed to create Lead" });
  }
};

const edit = async (req, res) => {
  try {
    let result = await Lead.updateOne(
      { _id: req.params.id },
      { $set: req.body }
    );
    res.status(200).json(result);
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    console.error("Failed to Update Lead:", err);
    res.status(400).json({ error: "Failed to Update Lead" });
  }
};

const view = async (req, res) => {
  let lead = await Lead.findOne({ _id: req.params.id })
    .populate("createBy", "firstName lastName username")
    .populate("associatedListing")
    .populate({ path: 'lead', select: 'leadName leadLastName leadEmail', match: readScope(req, req.actor, 'Leads', { deleted: false }) })
    .populate({ path: 'contact', select: 'fullName firstName lastName email phoneNumber', match: readScope(req, req.actor, 'Contacts', { deleted: false }) })
    .populate({ path: 'partnerCustomer', select: 'fullName firstName lastName customerType companyName phone email', match: readScope(req, req.actor, 'Partner Customers', { deleted: false }) })
    .populate({ path: 'relatedOpportunities', select: 'opportunityName salesStage amount expectedCloseDate convertedLeads convertedContacts', match: readScope(req, req.actor, 'Opportunities', { deleted: false }) });

  if (!lead) return res.status(404).json({ message: "no Data Found." });

  let query = req.query;
  if (query.sender) {
    query.sender = new mongoose.Types.ObjectId(query.sender);
  }
  query.createByLead = req.params.id;

  let Email = await email.aggregate([
    { $match: readScope(req, req.actor, 'Emails', { createByLead: lead._id, deleted: false }) },
    {
      $lookup: {
        from: "Leads", pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Leads') }], // Assuming this is the collection name for 'leads'
        localField: "createByLead",
        foreignField: "_id",
        as: "createByrefLead",
      },
    },
    {
      $lookup: {
        from: "User",
        localField: "sender",
        foreignField: "_id",
        as: "users",
      },
    },
    { $unwind: { path: "$users", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$createByRef", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$createByrefLead", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        senderName: require('../../services/personNames').mongoPersonName('$users', 'user'),
        deleted: {
          $cond: [
            { $eq: ["$createByRef.deleted", false] },
            "$createByRef.deleted",
            { $ifNull: ["$createByrefLead.deleted", false] },
          ],
        },
        createByName: {
          $cond: {
            if: "$createByRef",
            then: require('../../services/personNames').mongoPersonName('$createByRef', 'contact'),
            else: require('../../services/personNames').mongoPersonName('$createByrefLead', 'lead'),
          },
        },
      },
    },
    {
      $project: {
        createByRef: 0,
        createByrefLead: 0,
        users: 0,
      },
    },
  ]);

  let phoneCall = await PhoneCall.aggregate([
    { $match: readScope(req, req.actor, 'Calls', { createByLead: lead._id, deleted: false }) },
    {
      $lookup: {
        from: "Leads", pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Leads') }], // Assuming this is the collection name for 'leads'
        localField: "createByLead",
        foreignField: "_id",
        as: "createByrefLead",
      },
    },

    {
      $lookup: {
        from: "User",
        localField: "sender",
        foreignField: "_id",
        as: "users",
      },
    },
    { $unwind: { path: "$users", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$createByrefLead", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        senderName: require('../../services/personNames').mongoPersonName('$users', 'user'),
        deleted: "$createByrefLead.deleted",
        createByName: require('../../services/personNames').mongoPersonName('$createByrefLead', 'lead'),
      },
    },
    { $project: { createByrefLead: 0, users: 0 } },
  ]);

  let task = await Task.aggregate([
    { $match: readScope(req, req.actor, 'Tasks', { assignToLead: lead._id, deleted: false }) },
    {
      $lookup: {
        from: "Leads", pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Leads') }],
        localField: "assignToLead",
        foreignField: "_id",
        as: "lead",
      },
    },
    {
      $lookup: {
        from: "User",
        localField: "createBy",
        foreignField: "_id",
        as: "users",
      },
    },
    { $unwind: { path: "$lead", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$users", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        // assignToName: lead.leadName,
        assignToName: require('../../services/personNames').mongoPersonName('$lead', 'lead'),
        createByName: require('../../services/personNames').mongoPersonName('$users', 'user'),
      },
    },
    { $project: { lead: 0, users: 0 } },
  ]);

  let meeting = await MeetingHistory.aggregate([
            { $match: readScope(req, req.actor, 'Meetings', { deleted: false }) },
    {
      $match: {
        $expr: {
          $and: [{ $in: [lead._id, { $ifNull: ["$attendesLead", []] }] }],
        },
      },
    },
    {
      $lookup: {
        from: "Leads", pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Leads') }],
        localField: "assignToLead",
        foreignField: "_id",
        as: "lead",
      },
    },
    {
      $lookup: {
        from: "User",
        localField: "createBy",
        foreignField: "_id",
        as: "users",
      },
    },
    { $unwind: { path: "$users", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        attendesArray: "$lead.leadEmail",
        createdByName: "$users.username",
      },
    },
    {
      $project: {
        users: 0,
      },
    },
  ]);
  const Document = await DocumentSchema.aggregate([
            { $match: readScope(req, req.actor, 'Documents', { deleted: false }) },
    { $unwind: "$file" },
    { $match: { 'file.deleted': false, 'file.linkLead': lead._id, ...require('../../services/recordSharing').documentFileScope(req) } },
    {
      $lookup: {
        from: "User", // Replace 'users' with the actual name of your users collection
        localField: "createBy",
        foreignField: "_id", // Assuming the 'createBy' field in DocumentSchema corresponds to '_id' in the 'users' collection
        as: "creatorInfo",
      },
    },
    { $unwind: { path: "$creatorInfo", preserveNullAndEmptyArrays: true } },
    { $match: { "creatorInfo.deleted": false } },
    {
      $group: {
        _id: "$_id", // Group by the document _id (folder's _id)
        folderName: { $first: "$folderName" }, // Get the folderName (assuming it's the same for all files in the folder)
        createByName: {
          $first: require('../../services/personNames').mongoPersonName('$creatorInfo', 'user'),
        },
        files: { $push: "$file" }, // Push the matching files back into an array
      },
    },
    { $project: { creatorInfo: 0, 'files.path': 0 } },
  ]);

  res.status(200).json({ lead, Email, phoneCall, task, meeting, Document });
};

const deleteData = async (req, res) => {
  try {
    const lead = await Lead.findByIdAndUpdate(req.params.id, { deleted: true });
    if (lead) await unlinkLead(lead._id);
    res.status(200).json({ message: "done", lead });
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    res.status(404).json({ message: "error", err });
  }
};

const deleteMany = async (req, res) => {
  try {
    const lead = await Lead.updateMany(
      { _id: { $in: req.body } },
      { $set: { deleted: true } }
    );
    await Promise.all((req.body || []).map(unlinkLead));
    res.status(200).json({ message: "done", lead });
  } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
    res.status(404).json({ message: "error", err });
  }
};

const convert = async (req, res) => {
  try {
    const result = await require('../../services/leadConversion').convertLead(req);
    return res.status(200).json(result);
  } catch (error) {
    const duplicate = error.code === 'duplicate' || error.code === 11000;
    return res.status(duplicate ? 409 : error.status || 400).json({ code: duplicate ? 'duplicate' : error.code || 'invalid', field: error.field });
  }
};

module.exports = {
  convert,
  index,
  add,
  addMany,
  view,
  edit,
  deleteData,
  deleteMany,
  changeStatus,
};
