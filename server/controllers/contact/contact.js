const { Contact } = require('../../model/schema/contact')
const email = require('../../model/schema/email')
const MeetingHistory = require('../../model/schema/meeting')
const phoneCall = require('../../model/schema/phoneCall')
const Task = require('../../model/schema/task')
const { readScope } = require('../../services/recordAccess');
const TextMsg = require('../../model/schema/textMsg')
const DocumentSchema = require('../../model/schema/document')
const Quotes = require("../../model/schema/quotes.js");
const Invoices = require("../../model/schema/invoices.js");

const index = async (req, res) => {
    const query = req.query
    query.deleted = false;

    let allData = await Contact.find(query).populate({
        path: 'createBy',
        select: 'firstName lastName username',
        match: { deleted: false } // Populate only if createBy.deleted is false
    }).sort({ createdDate: -1, _id: -1 }).lean().exec()

    const result = allData;

    try {
        res.send(result)
    } catch (error) {
    if (error.code === 'duplicate' || error.code === 11000) return res.status(409).json({ code: 'duplicate', field: error.field });
        res.send(error)
    }
}

const add = async (req, res) => {
    try {
        req.body.createdDate = new Date();
        const user = new Contact(req.body);
        await user.save();
        res.status(200).json(user);
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        console.error('Failed to create Contact:', err);
        res.status(400).json({ error: 'Failed to create Contact' });
    }
}

const addMany = async (req, res) => {
    try {
        const data = req.body;
        const insertedContact = await Contact.insertMany(data);
        res.status(200).json(insertedContact);
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        console.error('Failed to create Contact :', err);
        res.status(400).json({ error: 'Failed to create Contact' });
    }
};

const addPropertyInterest = async (req, res) => {
    try {
        const { id } = req.params
        await Contact.updateOne({ _id: id }, { $set: { interestProperty: req.body } });
        res.send(' uploaded successfully.');
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        console.error('Failed to create Contact:', err);
        res.status(400).json({ error: 'Failed to create Contact' });
    }
}

const edit = async (req, res) => {
    try {
        let result = await Contact.updateOne(
            { _id: req.params.id },
            { $set: req.body }
        );
        res.status(200).json(result);
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        console.error('Failed to Update Contact:', err);
        res.status(400).json({ error: 'Failed to Update Contact' });
    }
}

const view = async (req, res) => {
    try {
        let contact = await Contact.findOne({ _id: req.params.id })
            .populate({ path: 'relatedLeads', select: 'leadName leadLastName leadStatus leadEmail', match: readScope(req, req.actor, 'Leads', { deleted: false }) })
            .populate({ path: 'relatedOpportunities', select: 'opportunityName salesStage amount convertedLeads convertedContacts', match: readScope(req, req.actor, 'Opportunities', { deleted: false }) })
            .populate('relatedProperties', 'title name status price')
            .populate({ path: 'partnerCustomer', select: 'fullName firstName lastName customerType companyName phone email', match: readScope(req, req.actor, 'Partner Customers', { deleted: false }) });
        let interestProperty = await Contact.findOne({ _id: req.params.id }).populate("interestProperty")

        if (!contact) return res.status(404).json({ message: 'No data found.' })
        let EmailHistory = await email.aggregate([
            { $match: readScope(req, req.actor, 'Emails', { createByContact: contact._id, deleted: false }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }], // Assuming this is the collection name for 'contacts'
                    localField: 'createByContact',
                    foreignField: '_id',
                    as: 'createByRef'
                }
            },
            {
                $lookup: {
                    from: 'User',
                    localField: 'sender',
                    foreignField: '_id',
                    as: 'users'
                }
            },
            { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
            { $unwind: { path: '$createByRef', preserveNullAndEmptyArrays: true } },
            { $unwind: { path: '$createByrefLead', preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    senderName: require('../../services/personNames').mongoPersonName('$users', 'user'),
                    deleted: {
                        $cond: [
                            { $eq: ['$createByRef.deleted', false] },
                            '$createByRef.deleted',
                            { $ifNull: ['$createByrefLead.deleted', false] }
                        ]
                    },

                    createByName: {
                        $cond: {
                            if: '$createByRef',
                            then: require('../../services/personNames').mongoPersonName('$createByRef', 'contact'),
                            else: require('../../services/personNames').mongoPersonName('$createByrefLead', 'lead')
                        }
                    },
                }
            },
            {
                $project: {
                    createByRef: 0,
                    createByrefLead: 0,
                    users: 0,
                }
            },
        ]);

        let phoneCallHistory = await phoneCall.aggregate([
            { $match: readScope(req, req.actor, 'Calls', { createByContact: contact._id, deleted: false }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'createByContact',
                    foreignField: '_id',
                    as: 'contact'
                }
            },
            {
                $lookup: {
                    from: 'User',
                    localField: 'sender',
                    foreignField: '_id',
                    as: 'users'
                }
            },
            { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
            { $unwind: '$contact' },
            { $match: { 'contact.deleted': false } },
            {
                $addFields: {
                    senderName: require('../../services/personNames').mongoPersonName('$users', 'user'),
                    deleted: '$contact.deleted',
                    createByName: require('../../services/personNames').mongoPersonName('$contact', 'contact'),
                }
            },
            {
                $project: { contact: 0, users: 0 }
            },
        ]);
        let meetingHistory = await MeetingHistory.aggregate([
            { $match: readScope(req, req.actor, 'Meetings', { deleted: false }) },
            {
                $match: {
                    $expr: {
                        $and: [
                            { $in: [contact._id, { $ifNull: ['$attendes', []] }] },
                        ]
                    }
                }
            },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'attendes',
                    foreignField: '_id',
                    as: 'contact'
                }
            },
            {
                $lookup: {
                    from: 'User',
                    localField: 'createBy',
                    foreignField: '_id',
                    as: 'users'
                }
            },
            { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    attendesArray: '$contact.email',
                    createdByName: '$users.username',
                }
            },
            {
                $project: {
                    contact: 0,
                    users: 0
                }
            }
        ]);
        let textMsg = await TextMsg.aggregate([
            { $match: readScope(req, req.actor, 'Texts', { createFor: contact._id }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'createFor',
                    foreignField: '_id',
                    as: 'contact'
                }
            },
            {
                $lookup: {
                    from: 'User',
                    localField: 'sender',
                    foreignField: '_id',
                    as: 'users'
                }
            },
            { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
            { $unwind: '$contact' },
            { $match: { 'contact.deleted': false } },
            {
                $addFields: {
                    sender: '$users.username',
                    deleted: '$contact.deleted',
                    createByName: require('../../services/personNames').mongoPersonName('$contact', 'contact'),
                }
            },
            {
                $project: { contact: 0, users: 0 }
            },
        ]);

        let task = await Task.aggregate([
            { $match: readScope(req, req.actor, 'Tasks', { assignTo: contact._id, deleted: false }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'assignTo',
                    foreignField: '_id',
                    as: 'contact'
                }
            },
            {
                $lookup: {
                    from: 'User',
                    localField: 'createBy',
                    foreignField: '_id',
                    as: 'users'
                }
            },
            { $unwind: { path: '$contact', preserveNullAndEmptyArrays: true } },
            { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    assignToName: '$contact.email',
                    createByName: '$users.username',
                }
            },
            { $project: { contact: 0, users: 0 } },
        ])
        let quotes = await Quotes.aggregate([
            { $match: readScope(req, req.actor, 'Quotes', { contact: contact._id, deleted: false }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'contact',
                    foreignField: '_id',
                    as: 'contactData'
                }
            },
            {
                $lookup: {
                    from: 'PartnerCustomers', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Partner Customers') }],
                    localField: 'account',
                    foreignField: '_id',
                    as: 'accountData'
                }
            },

            { $unwind: { path: '$contactData', preserveNullAndEmptyArrays: true } },
            { $unwind: { path: '$accountData', preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    contactName: require('../../services/personNames').mongoPersonName('$contactData', 'contact'),
                    accountName: require('../../services/personNames').mongoPersonName('$accountData'),
                }
            },
            { $project: { contactData: 0, accountData: 0 } },
        ])
        let invoice = await Invoices.aggregate([
            { $match: readScope(req, req.actor, 'Invoices', { contact: contact._id, deleted: false }) },
            {
                $lookup: {
                    from: 'Contacts', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Contacts') }],
                    localField: 'contact',
                    foreignField: '_id',
                    as: 'contactData'
                }
            },
            {
                $lookup: {
                    from: 'PartnerCustomers', pipeline: [{ $match: require('../../services/moduleVisibility').lookupScope(req, 'Partner Customers') }],
                    localField: 'account',
                    foreignField: '_id',
                    as: 'accountData'
                }
            },

            { $unwind: { path: '$contactData', preserveNullAndEmptyArrays: true } },
            { $unwind: { path: '$accountData', preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    contactName: require('../../services/personNames').mongoPersonName('$contactData', 'contact'),
                    accountName: require('../../services/personNames').mongoPersonName('$accountData'),
                }
            },
            { $project: { contactData: 0, accountData: 0 } },
        ])

        const Document = await DocumentSchema.aggregate([
            { $match: readScope(req, req.actor, 'Documents', { deleted: false }) },
            { $unwind: '$file' },
            { $match: { 'file.deleted': false, 'file.linkContact': contact._id, ...require('../../services/recordSharing').documentFileScope(req) } },
            {
                $lookup: {
                    from: 'User', // Replace 'users' with the actual name of your users collection
                    localField: 'createBy',
                    foreignField: '_id', // Assuming the 'createBy' field in DocumentSchema corresponds to '_id' in the 'users' collection
                    as: 'creatorInfo'
                }
            },
            { $unwind: { path: '$creatorInfo', preserveNullAndEmptyArrays: true } },
            { $match: { 'creatorInfo.deleted': false } },
            {
                $group: {
                    _id: '$_id',  // Group by the document _id (folder's _id)
                    folderName: { $first: '$folderName' }, // Get the folderName (assuming it's the same for all files in the folder)
                    createByName: { $first: require('../../services/personNames').mongoPersonName('$creatorInfo', 'user') },
                    files: { $push: '$file' }, // Push the matching files back into an array
                }
            },
            { $project: { creatorInfo: 0, 'files.path': 0 } },
        ]);

        res.status(200).json({ interestProperty, contact, EmailHistory, phoneCallHistory, meetingHistory, textMsg, task, Document, quotes, invoice });
    }
    catch (error) {
    if (error.code === 'duplicate' || error.code === 11000) return res.status(409).json({ code: 'duplicate', field: error.field });
        console.error(error);
        res.status(500).json({ error, err: 'An error occurred.' });
    }
}

const deleteData = async (req, res) => {
    try {
        const contact = await Contact.findByIdAndUpdate(req.params.id, { deleted: true });
        res.status(200).json({ message: "done", contact })
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        res.status(404).json({ message: "error", err })
    }
}

const deleteMany = async (req, res) => {
    try {
        const contact = await Contact.updateMany({ _id: { $in: req.body } }, { $set: { deleted: true } });
        res.status(200).json({ message: "done", contact })
    } catch (err) {
    if (err.code === 'duplicate' || err.code === 11000) return res.status(409).json({ code: 'duplicate', field: err.field });
        res.status(404).json({ message: "error", err })
    }
}

module.exports = { index, add, addPropertyInterest, view, edit, deleteData, deleteMany, addMany }
