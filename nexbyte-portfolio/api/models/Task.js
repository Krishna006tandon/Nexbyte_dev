const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const TaskSchema = new Schema({
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  estimated_effort_hours: {
    type: Number,
    required: true
  },
  reward_amount_in_INR: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'in-progress', 'completed', 'To Do', 'In Progress', 'Needs Review', 'Defect', 'defect', 'todo', 'backlog', 'review', 'testing', 'on-hold', 'Under Review', 'Testing', 'On Hold', 'Done', 'approved', 'cancelled'],
    default: 'pending'
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'Low', 'Medium', 'High'],
    default: 'medium'
  },
  dueDate: {
    type: Date
  },
  client: {
    type: Schema.Types.ObjectId,
    ref: 'Client'
  },
  project: {
    type: Schema.Types.ObjectId,
    ref: 'Project'
  },
  assignedTo: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  isCustomTask: {
    type: Boolean,
    default: false
  },
  comments: [
    {
      body: { type: String, required: true },
      user: { type: Schema.Types.ObjectId, ref: 'User' },
      date: { type: Date, default: Date.now }
    }
  ],
  createdAt: {
    type: Date,
    default: Date.now
  },
  startedAt: {
    type: Date,
  },
  lastStatusChangedAt: {
    type: Date,
  },
  totalActiveSeconds: {
    type: Number,
    default: 0
  },
  inProgressOverdueNotifiedAt: {
    type: Date,
  },
  inProgressOverdueNotifyCount: {
    type: Number,
    default: 0
  },
  completedAt: {
    type: Date,
  },
  creditsAwarded: {
    type: Boolean,
    default: false
  },
  creditsAwardedAmount: {
    type: Number,
    default: 0
  },
  reopenCount: {
    type: Number,
    default: 0
  },
  lastReopenedAt: {
    type: Date
  },
  prUrl: {
    type: String,
    default: ''
  },
  demoUrl: {
    type: String,
    default: ''
  }
});

module.exports = mongoose.model('Task', TaskSchema);
