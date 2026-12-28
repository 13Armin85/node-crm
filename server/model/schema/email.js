const mongoose = require("mongoose");

const email = new mongoose.Schema({
  opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  recipient: { type: String },
  deliveryStatus: { type: String, enum: ['PENDING', 'SENT', 'FAILED'] },
  deliveryError: String,
  sentAt: Date,
  // cc: { type: String },
  // bcc: { type: String },
  subject: { type: String },
  type: { type: String },
  property: [{
      type: mongoose.Schema.ObjectId,
      ref: "Properties"
  }],
  startDate: { type: String, default: Date.now },
  message: { type: String },
  html: { type: String },
  createByLead: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Lead",
  },
  createByContact: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Contact",
  },
  salesAgent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
  createBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  deleted: {
    type: Boolean,
    default: false,
  },
});

email.index({ timestamp: 1, sender: 1 });
email.index({ sender: 1, timestamp: 1 });
email.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Emails' });
module.exports = mongoose.model("Emails", email, "Emails");
