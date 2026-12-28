const mongoose = require('mongoose');

const meetingHistory = new mongoose.Schema({
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    agenda: { type: String, required: true },
    attendes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Contact',
    }],
    attendesLead: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
    }],
    location: String,
    related: String,
    dateTime: String,
    notes: String,
    // meetingReminders: { type: String, required: true },
    createBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        require: true,
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    deleted: {
        type: Boolean,
        default: false,
    },
})

meetingHistory.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Meetings' });
module.exports = mongoose.model('Meetings', meetingHistory, 'Meetings');
