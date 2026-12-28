const mongoose = require('mongoose');

// Define the schema for individual files
const fileSchema = new mongoose.Schema({
    sourceFileId: mongoose.Schema.Types.ObjectId,
    attachmentRecords: [{ _id: false, entityType: String, entityId: mongoose.Schema.Types.ObjectId }],
    contentHash: String,
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    fileName: {
        type: String,
        required: true,
    },
    linkContact: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Contacts',
    },
    linkLead: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Leads',
    },  
    linkProperty: { type: mongoose.Schema.Types.ObjectId, ref: 'Properties' },
    linkOpportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' },
    linkPartnerCustomer: { type: mongoose.Schema.Types.ObjectId, ref: 'PartnerCustomers' },
    relatedRecords: [{ _id: false, entityType: String, entityId: mongoose.Schema.Types.ObjectId, label: String }],
    entityType: { type: String, enum: ['Contact', 'Lead', 'Property', 'Residence', 'Opportunity', 'PartnerCustomer', 'Task', 'Meeting', 'Call', 'Email', 'Invoice', 'Quote', null], default: null },
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    category: {
        type: String,
        enum: ['GENERAL', 'PROPERTIES', 'RESIDENCES', 'LEADS', 'OPPORTUNITIES', 'PARTNER_CUSTOMERS', 'CONTACTS', 'INVOICES', 'QUOTES', 'TASKS', 'MEETINGS', 'CALLS', 'EMAILS', null],
        default: null,
    },
    path: {
        type: String,
        required: true,
    },
    img: String,
    mimeType: String,
    size: Number,
    createOn: {
        type: Date,
        default: Date.now,
    },
    deleted: {
        type: Boolean,
        default: false,
    },
});

fileSchema.set('toJSON', { transform(doc, value) { delete value.path; return value; } });

// Define the schema for the main document
const documentSchema = new mongoose.Schema({
    folderName: {
        type: String,
        required: true,
    },
    file: [fileSchema],
    // Hidden container used for documents intentionally uploaded without a folder.
    isRoot: { type: Boolean, default: false },
    parentFolder: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
    createBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    createdDate: { type: Date, default: Date.now },
    updatedDate: { type: Date, default: Date.now },
    deleted: { type: Boolean, default: false },
});

documentSchema.index({ createBy: 1, parentFolder: 1, folderName: 1, deleted: 1 });
documentSchema.index({ createBy: 1, isRoot: 1, deleted: 1 });
documentSchema.index({ parentFolder: 1, deleted: 1, isRoot: 1 });
documentSchema.index({ 'file.sourceFileId': 1, deleted: 1 });
documentSchema.index({ 'file.attachmentRecords.entityId': 1, deleted: 1 });

// Create the model for the main document


module.exports = mongoose.model('Document', documentSchema, 'Document');
