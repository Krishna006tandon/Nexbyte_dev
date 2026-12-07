const mongoose = require('mongoose');

const ContactSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  mobile: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true
  },
  leadType: {
    type: String,
    enum: ['inquiry', 'call_booking', 'quote_request'],
    default: 'inquiry',
    index: true
  },
  leadStatus: {
    type: String,
    enum: ['new', 'call_booked', 'proposal_sent', 'converted', 'closed'],
    default: 'new',
    index: true
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  adminNotes: {
    type: String,
    default: ''
  },
  convertedClientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Client',
    default: null
  },
  date: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Contact', ContactSchema);
