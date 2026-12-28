
const mongoose = require('mongoose');

const Task = new mongoose.Schema({
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' },
    leadCallFor: { type: mongoose.Schema.Types.ObjectId, ref: 'Leads' },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    title: String,
    category: String,
    description: String,
    notes: String,
    assignTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Contact",
    },
    assignToLead: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Lead",
    },
    assignedToUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        index: true,
    },
    delegatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    reminder: String,
    start: String,
    end: String,
    backgroundColor: String,
    borderColor: String,
    textColor: String,
    display: String,
    url: String,
    allDay: Boolean,
    createBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    updatedDate: {
        type: Date,
        default: Date.now
    },
    status: {
        type: String,
        enum: ['todo', 'inProgress', 'pending', 'onHold', 'completed'],
        default: "todo"
    },
    priority: {
        type: String,
        enum: ['low', 'normal', 'high', 'urgent'],
        default: 'normal',
        index: true,
    },
    createdDate: {
        type: Date,
    },
    deleted: {
        type: Boolean,
        default: false,
    },
})

Task.index({ assignedToUser: 1, deleted: 1, status: 1 });
Task.index({ leadCallFor: 1 }, { unique: true, partialFilterExpression: { deleted: false, leadCallFor: { $type: 'objectId' } } });
Task.index({ createBy: 1, deleted: 1 });
Task.index({ deleted: 1, status: 1 });

Task.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Tasks' });
module.exports = mongoose.model('Tasks', Task, 'Tasks');
