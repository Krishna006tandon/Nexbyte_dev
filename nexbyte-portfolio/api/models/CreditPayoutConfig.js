const mongoose = require('mongoose');

const payoutTierSchema = new mongoose.Schema(
  {
    minScore: { type: Number, required: true, min: 0, max: 150 },
    multiplierPercent: { type: Number, required: true, min: 0, max: 300 },
    label: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const creditPayoutConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true, index: true },
    mode: {
      type: String,
      enum: ['percentage', 'tiers'],
      default: 'percentage',
    },
    creditRateInINR: { type: Number, default: 1, min: 0 },
    minMultiplierPercent: { type: Number, default: 0, min: 0, max: 300 },
    maxMultiplierPercent: { type: Number, default: 100, min: 0, max: 300 },
    tiers: {
      type: [payoutTierSchema],
      default: [
        { minScore: 90, multiplierPercent: 110, label: 'Top Performer' },
        { minScore: 75, multiplierPercent: 100, label: 'Strong' },
        { minScore: 50, multiplierPercent: 75, label: 'Average' },
        { minScore: 0, multiplierPercent: 50, label: 'Needs Improvement' },
      ],
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CreditPayoutConfig', creditPayoutConfigSchema);
