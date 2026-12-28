const mongoose = require("mongoose");

const phoneCall = new mongoose.Schema({
  opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunities' },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  recipient: { type: String },
  callDuration: { type: String },
  callNotes: { type: String },
  phoneNumber: { type: String },
  property: [{
      type: mongoose.Schema.ObjectId,
      ref: "Properties"
  }],
  startDate: { type: String, default: Date.now },
  createByLead: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Lead",
  },
  createByContact: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Contact",
  },
  createBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  salesAgent: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
  deleted: {
    type: Boolean,
    default: false,
  },
});

phoneCall.index({ timestamp: 1, sender: 1 });
phoneCall.index({ sender: 1, timestamp: 1 });
phoneCall.plugin(require('../../services/recordAttachments').recordAttachments, { moduleName: 'Calls' });
module.exports = mongoose.model("Calls", phoneCall, "Calls");
