const mongoose = require('mongoose');

const PaymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
  },
  transactionId: {
    type: String,
    required: true,
  },
  date: {
    type: Date,
    default: Date.now,
  },
});

const RazorpayOrderSchema = new mongoose.Schema({
  orderId: {
    type: String,
    required: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  paymentId: {
    type: String,
  },
  signature: {
    type: String,
  },
  status: {
    type: String,
    enum: ['created', 'paid', 'failed'],
    default: 'created',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  verifiedAt: {
    type: Date,
  },
});

const BillSchema = new mongoose.Schema({
  client: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Client',
    required: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  paidAmount: {
    type: Number,
    default: 0,
  },
  currentPaid: {
    type: Number,
    default: 0,
  },
  dueDate: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: ['Paid', 'Unpaid', 'Overdue', 'Verification Pending', 'Partially Paid'],
    default: 'Unpaid',
  },
  description: {
    type: String,
  },
  items: [
    {
      description: { type: String },
      amount: { type: Number },
    },
  ],
  otherDetails: {
    type: String,
  },
  paymentHistory: [
    {
      label: { type: String },
      date: { type: Date },
      amount: { type: Number },
    },
  ],
  futurePayments: [
    {
      label: { type: String },
      dueDate: { type: Date },
      amount: { type: Number },
    },
  ],
  invoiceFile: {
    type: String, // URL to the uploaded invoice file in Vercel Blob
  },
  project: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
  },
  billDate: {
    type: Date,
    default: Date.now,
  },
  pendingPayments: [PaymentSchema],
  razorpayOrders: [RazorpayOrderSchema],
});

module.exports = mongoose.model('Bill', BillSchema);
