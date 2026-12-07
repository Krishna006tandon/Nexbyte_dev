const INTERN_PACKAGES = [
  {
    id: 'starter_1m',
    title: 'Starter Track',
    durationLabel: '1 Month',
    durationMonths: 1,
    feeINR: 499,
    internType: 'free',
    badge: 'Foundation',
    description: 'Ideal for beginners looking to build foundational real-world project skills.',
    features: [
      'Weekly assigned engineering tasks',
      'Mentor check-in & code feedback',
      'Official Internship Offer Letter',
      'Verified Completion Certificate',
    ],
  },
  {
    id: 'core_2m',
    title: 'Growth Track',
    durationLabel: '2 Months',
    durationMonths: 2,
    feeINR: 600,
    internType: 'free',
    badge: 'Recommended',
    description: 'Standard production-style internship with micro-projects and AI growth reports.',
    features: [
      'Real production tasks & micro-projects',
      'Weekly group meetings & presentation review',
      'AI Growth & Performance Report',
      'Verified Certificate + Portfolio Credit',
    ],
  },
  {
    id: 'pro_3m',
    title: 'Career Pro Track',
    durationLabel: '3 Months',
    durationMonths: 3,
    feeINR: 999,
    internType: 'stipend',
    badge: 'Performance Stipend',
    description: 'Intensive 3-month sprint with client-grade work and performance stipend eligibility.',
    features: [
      'Live product sprints & 1-on-1 code reviews',
      'Performance-based stipend eligibility',
      'Letter of Recommendation (LOR) on top performance',
      'Verified Certificate + Placement Referral',
    ],
  },
];

const PROMO_CODES = {
  NEXBYTEFREE: { type: 'percent', value: 100, label: '100% Scholarship Waiver' },
  NEXBYTE50: { type: 'percent', value: 50, label: '50% Student Discount' },
  STUDENT20: { type: 'percent', value: 20, label: '20% Academic Discount' },
};

const resolveInternPromoCode = (rawCode, baseFeeINR) => {
  const code = String(rawCode || '').trim().toUpperCase();
  const base = Number(baseFeeINR) || 0;
  if (!code) return { valid: false, code: '', finalFeeINR: base, discountLabel: '' };
  const rule = PROMO_CODES[code];
  if (!rule) return { valid: false, code, finalFeeINR: base, discountLabel: '' };

  const discount = Math.round((base * rule.value) / 100);
  const finalFeeINR = Math.max(0, base - discount);
  return { valid: true, code, finalFeeINR, discountLabel: rule.label };
};

const getInternPackageById = (id) =>
  INTERN_PACKAGES.find((pkg) => pkg.id === String(id || '').trim()) || null;

module.exports = {
  INTERN_PACKAGES,
  getInternPackageById,
  resolveInternPromoCode,
};
