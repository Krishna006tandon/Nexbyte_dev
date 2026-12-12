const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, default: 'member', enum: ['admin', 'member', 'client', 'intern', 'user'] },
  name: { type: String, trim: true },
  firstName: { type: String, trim: true },
  lastName: { type: String, trim: true },
  phone: { type: String, trim: true },
  bio: { type: String, trim: true },
  skills: [{ type: String }],
  credits: { type: Number, default: 0 },
  paidCredits: { type: Number, default: 0 },
  paidAmountInINR: { type: Number, default: 0 },
  creditHistory: [
    {
      amount: { type: Number, required: true },
      type: {
        type: String,
        enum: ['earned', 'reversed', 'adjustment', 'redeemed'],
        default: 'earned',
      },
      reason: { type: String, trim: true },
      payoutAmountInINR: { type: Number },
      performanceScore: { type: Number },
      taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
      createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      date: { type: Date, default: Date.now },
    },
  ],
  settings: {
    emailNotifications: { type: Boolean, default: true },
    pushNotifications: { type: Boolean, default: false },
    theme: { type: String, default: 'dark' },
    language: { type: String, default: 'en' },
  },

  // Internship & offer management
  offerLetter: { type: String },
  offerStatus: { type: String, enum: ['pending', 'accepted', 'rejected', 'expired'], default: 'pending' },
  offerAcceptedDate: { type: Date },
  offerRejectedDate: { type: Date },
  offerExpiredDate: { type: Date },
  rejectionReason: { type: String },

  internshipStartDate: { type: Date },
  internshipEndDate: { type: Date },
  acceptanceDate: { type: Date },
  internType: { type: String, enum: ['free', 'stipend'], default: 'free' },

  // Intern self-signup onboarding (package selection + CV upload + admin approval)
  internPackage: { type: String, trim: true },
  internPackageTitle: { type: String, trim: true },
  internPackageDurationMonths: { type: Number },
  internOnboardingStatus: {
    type: String,
    enum: ['not_submitted', 'pending_review', 'approved', 'rejected'],
    default: 'approved',
    index: true,
  },
  internOnboardingSubmittedAt: { type: Date },
  internOnboardingRejectionReason: { type: String, trim: true },
  internResumeUrl: { type: String, trim: true },
  internResumeName: { type: String, trim: true },
  internApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'InternshipApplication' },
  internPromoCode: { type: String, trim: true },
  aiMatchScore: { type: Number },
  aiSummary: { type: String, trim: true },
  aiExtractedSkills: [{ type: String }],
  resetPasswordToken: { type: String },
  resetPasswordExpires: { type: Date },
  internCurrentStreak: { type: Number, default: 0 },
  internLongestStreak: { type: Number, default: 0 },
  internLastCheckInDate: { type: String, default: '' },
  internCheckInDates: [{ type: String }],

  // Track current internship & certificate status
  internshipStatus: { 
    type: String, 
    enum: ['not_started', 'in_progress', 'completed'], 
    default: 'not_started' 
  },
  currentInternship: { type: mongoose.Schema.Types.ObjectId, ref: 'Internship' },

  // Internship fee payment (paid internship)
  internFeeStatus: {
    type: String,
    enum: ['unpaid', 'pending', 'paid'],
    default: 'unpaid',
    index: true,
  },
  internFeeAmountInINR: { type: Number, default: 600 },
  internFeeTransactionId: { type: String },
  internFeePaidAt: { type: Date },
  internFeeRazorpayOrderId: { type: String },
  internFeeRazorpayPaymentId: { type: String },
  internFeeRazorpaySignature: { type: String },

  // Intern payment tracking (set by admin/manual verification)
  internPaymentStatus: {
    type: String,
    enum: ['unpaid', 'paid'],
    default: 'unpaid',
    index: true,
  },
  internPaymentPaidAt: { type: Date },
  internPaymentReference: { type: String },

  // Intern AI usage limits
  internGrowthAnalysisLastAt: { type: Date },
}, {
  timestamps: true
});
// admin role added for admin user

const User = mongoose.model('User', userSchema);

module.exports = User;
