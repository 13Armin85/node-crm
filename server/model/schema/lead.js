const mongoose = require('mongoose');

const fetchSchemaFields = async () => {
    const CustomFieldModel = mongoose.model('CustomField');
    return await CustomFieldModel.find({ moduleName: "Leads" });
};

const leadSchema = new mongoose.Schema({
    leadName: String,
    leadLastName: String,
    assignUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    conversion: { type: mongoose.Schema.Types.Mixed, default: {} },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Leads', default: null },
    contact: { type: mongoose.Schema.Types.ObjectId, ref: 'Contacts', default: null },
    partnerCustomer: { type: mongoose.Schema.Types.ObjectId, ref: 'PartnerCustomers', default: null },
    associatedListing: { type: mongoose.Schema.Types.ObjectId, ref: 'Properties', default: null },
    relatedOpportunities: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' }],
    // // Lead Information:
    // leadName: String,
    // leadEmail: String,
    // leadPhoneNumber: String,
    // leadAddress: String,
    // // Lead Source and Details:
    // leadSource: String,
    // leadStatus: String,
    // leadSourceDetails: String,
    // leadCampaign: String,
    // leadSourceChannel: String,
    // leadSourceMedium: String,
    // leadSourceCampaign: String,
    // leadSourceReferral: String,
    // // Lead Assignment and Ownership:
    // leadAssignedAgent: String,
    // leadOwner: String,
    // // Lead Dates and Follow - up:
    // leadCreationDate: Date,
    // leadConversionDate: Date,
    // leadFollowUpDate: Date,
    // leadFollowUpStatus: String,
    // // Lead Interaction and Communication:
    // // leadInteractionHistory: [{ leadHistory }],
    // leadNotes: String,
    // leadCommunicationPreferences: String,
    // // Lead Scoring and Nurturing:
    // leadScore: Number,
    // leadNurturingWorkflow: String,
    // leadEngagementLevel: String,
    // leadConversionRate: Number,
    // leadNurturingStage: String,
    // leadNextAction: String,
    deleted: {
        type: Boolean,
        default: false,
    },
    updatedDate: {
        type: Date,
        default: Date.now
    },
    createdDate: {
        type: Date,
    },
    createBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
});

const initializeLeadSchema = async () => {
    const schemaFieldsData = await fetchSchemaFields();
    schemaFieldsData[0]?.fields?.forEach((item) => {
        // Built-in relationships keep their types, defaults and population metadata.
        if (['createBy', 'assignUser', 'assignedBy', 'lead', 'contact', 'partnerCustomer', 'associatedListing', 'relatedOpportunities', 'listedFor'].includes(item.name)) return;
        let fieldData;

        if (item.ref) {
            fieldData = {
                [item.name]: {
                    type: mongoose.Schema.ObjectId,
                    ref: item.ref
                }
            };
        } else {
            fieldData = { [item.name]: item.backendType };
        }

        leadSchema.add(fieldData);
    });
};

leadSchema.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Leads' });
leadSchema.plugin(require('../../services/duplicateRecords').duplicateRecords, { moduleName: 'Leads' });
leadSchema.plugin(require('../../services/leadWorkflow').leadWorkflow);
leadSchema.plugin(require('../../services/customerHistory').sharedRequestType, { moduleName: 'Leads' });
leadSchema.index({ contact: 1 });
leadSchema.index({ lead: 1 });
leadSchema.index({ 'conversion.contactId': 1 });
leadSchema.index({ 'conversion.opportunityId': 1 });
const Lead = mongoose.model('Leads', leadSchema, 'Leads');
module.exports = { Lead, initializeLeadSchema };
