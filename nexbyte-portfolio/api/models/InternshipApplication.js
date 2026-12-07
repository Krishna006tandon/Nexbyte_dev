const mongoose = require('mongoose');

const InternshipApplicationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  phone: {
    type: String,
    required: true
  },
  role: {
    type: String,
    required: true
  },
  education: {
    type: String,
    required: true
  },
  experience: {
    type: String,
    required: true
  },
  skills: {
    type: String,
    required: true
  },
  resume: {
    type: String, // filename of uploaded resume
    required: false
  },
  resumeUrl: {
    type: String,
    required: false
  },
  resumePublicId: {
    type: String,
    required: false
  },
  resumeBlobPath: {
    type: String,
    required: false
  },
  resumeOriginalName: {
    type: String,
    required: false
  },
  coverLetter: {
    type: String,
    required: false
  },
  dateApplied: {
    type: Date,
    default: Date.now
  },
  status: {
    type: String,
    enum: ['new', 'reviewing', 'approved', 'rejected', 'interview', 'hired'],
    default: 'new'
  },
  notes: {
    type: String,
    required: false
  },
  interviewDate: {
    type: Date,
    required: false
  },
  interviewAvailability: [{
    type: Date,
    required: false
  }],
  interviewMeetLink: {
    type: String,
    required: false
  },
  rejectionReason: {
    type: String,
    required: false
  },
  internUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false
  },
  internAccountCreatedAt: {
    type: Date,
    required: false
  },
  aiMatchScore: {
    type: Number,
    required: false
  },
  aiSummary: {
    type: String,
    required: false
  },
  aiExtractedSkills: [{
    type: String
  }]
}, {
  timestamps: true
});

module.exports = mongoose.model('InternshipApplication', InternshipApplicationSchema);
