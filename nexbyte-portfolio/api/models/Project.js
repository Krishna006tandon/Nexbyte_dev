const mongoose = require('mongoose');

const ProjectSchema = new mongoose.Schema({
  projectName: {
    type: String,
    required: true,
    trim: true
  },
  projectType: {
    type: String,
    required: true,
    trim: true
  },
  projectDescription: {
    type: String,
    required: true,
    trim: true
  },
  totalBudget: {
    type: Number,
    required: true
  },
  projectDeadline: {
    type: Date,
    required: true
  },
  clientType: {
    type: String,
    enum: ['client', 'non-client'],
    default: 'non-client',
    required: true
  },
  associatedClient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Client',
    default: null
  },
  associatedClients: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Client'
  }],
  status: {
    type: String,
    enum: ['pending', 'in-progress', 'completed', 'on-hold'],
    default: 'pending'
  },
  projectRequirements: {
    type: String,
  },
  milestone: {
    type: String,
    enum: ['Planning', 'Design', 'Development', 'Testing', 'Deployment', 'Completed'],
    default: 'Planning'
  },
  milestoneHistory: [{
    milestone: String,
    date: { type: Date, default: Date.now }
  }],
  srsDocument: {
    type: String,
  },
  deliverables: {
    stagingUrl: { type: String, default: '' },
    figmaUrl: { type: String, default: '' },
    repoUrl: { type: String, default: '' }
  },
  clientApproval: {
    status: { type: String, enum: ['pending', 'approved', 'changes_requested'], default: 'pending' },
    comment: { type: String, default: '' },
    updatedAt: { type: Date }
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  monthlyMaintenanceCharge: {
    type: Number,
    default: 0
  }
});

// Update the updatedAt field on save
ProjectSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Project', ProjectSchema);
