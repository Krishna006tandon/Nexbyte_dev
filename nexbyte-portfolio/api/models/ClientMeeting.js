const mongoose = require('mongoose');

const ClientMeetingSchema = new mongoose.Schema(
  {
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Client',
      required: true,
      index: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    meetLink: { type: String, required: true, trim: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 45, min: 15, max: 480 },
    status: {
      type: String,
      enum: ['scheduled', 'completed', 'cancelled'],
      default: 'scheduled',
    },
    emailSent: { type: Boolean, default: false },
    reminderCount: { type: Number, default: 0 },
    lastReminderSentAt: { type: Date },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('ClientMeeting', ClientMeetingSchema);
