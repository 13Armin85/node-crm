const mongoose = require('mongoose');

const Opportunity = new mongoose.Schema({
    convertedLeads: { type: [mongoose.Schema.Types.Mixed], default: [] },
    convertedContacts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sourceContact: { type: mongoose.Schema.Types.ObjectId, ref: 'Contacts' },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    opportunityName: String,
    accountName: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PartnerCustomers',
    },
    contact: { type: mongoose.Schema.Types.ObjectId, ref: 'Contacts', default: null },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Leads', default: null },
    properties: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Properties' }],
    assignUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    type: String,
    leadSource: String,
    currency: String,
    opportunityAmount: String,
    amount: String,
    commission: { type: Number, min: 0 },
    leadStage: String,
    closedAt: Date,
    expectedCloseDate: Date,
    nextStep: String,
    salesStage: String,
    probability: String,
    description: String,
    createBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    modifiedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    createdDate: {
        type: Date,
        default: Date.now
    },
    modifiedDate: {
        type: Date,
        default: Date.now
    },
    deleted: {
        type: Boolean,
        default: false,
    },
})

Opportunity.index({ contact: 1, deleted: 1 });
Opportunity.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Opportunities' });
Opportunity.plugin(require('../../services/customerHistory').sharedRequestType, { moduleName: 'Opportunities' });
Opportunity.index({ sourceContact: 1 }, { unique: true, partialFilterExpression: { sourceContact: { $type: 'objectId' } } });
Opportunity.index({ lead: 1, deleted: 1 });
Opportunity.index({ 'convertedLeads.leadId': 1 });
Opportunity.index({ 'convertedContacts.contactId': 1 });
Opportunity.index({ accountName: 1, deleted: 1 });
Opportunity.index({ deleted: 1, closedAt: 1, currency: 1 });
Opportunity.index({ deleted: 1, createdDate: 1, currency: 1 });

module.exports = mongoose.model('Opportunities', Opportunity, 'Opportunities');
