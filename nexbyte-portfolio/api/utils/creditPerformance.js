const CreditPayoutConfig = require('../models/CreditPayoutConfig');

const DEFAULT_TIERS = [
  { minScore: 90, multiplierPercent: 110, label: 'Top Performer' },
  { minScore: 75, multiplierPercent: 100, label: 'Strong' },
  { minScore: 50, multiplierPercent: 75, label: 'Average' },
  { minScore: 0, multiplierPercent: 50, label: 'Needs Improvement' },
];

const normalizeStatus = (s) => String(s || '').trim().toLowerCase();

const isCompletedStatus = (s) => {
  const st = normalizeStatus(s);
  return st === 'completed' || st === 'done' || st === 'approved';
};

const isInProgressStatus = (s) => {
  const st = normalizeStatus(s);
  return (
    st === 'in-progress' ||
    st === 'in progress' ||
    st === 'review' ||
    st === 'testing' ||
    st === 'under review' ||
    st === 'needs review'
  );
};

function getTaskActiveSeconds(task) {
  const base = Number(task?.totalActiveSeconds) || 0;
  if (!isInProgressStatus(task?.status)) return base;
  const since = task?.lastStatusChangedAt || task?.startedAt;
  if (!since) return base;
  const parsed = since instanceof Date ? since : new Date(since);
  if (Number.isNaN(parsed.getTime())) return base;
  const deltaSeconds = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  return base + deltaSeconds;
}

/**
 * Fetches or initializes the singleton credit payout formula configuration.
 */
async function getOrCreatePayoutConfig() {
  let config = await CreditPayoutConfig.findOne({ key: 'default' }).lean();
  if (!config) {
    const created = await CreditPayoutConfig.create({
      key: 'default',
      mode: 'percentage',
      creditRateInINR: 1,
      minMultiplierPercent: 0,
      maxMultiplierPercent: 100,
      tiers: DEFAULT_TIERS,
    });
    config = created.toObject();
  }
  return {
    mode: config.mode === 'tiers' ? 'tiers' : 'percentage',
    creditRateInINR: Number.isFinite(Number(config.creditRateInINR)) ? Number(config.creditRateInINR) : 1,
    minMultiplierPercent: Number.isFinite(Number(config.minMultiplierPercent))
      ? Number(config.minMultiplierPercent)
      : 0,
    maxMultiplierPercent: Number.isFinite(Number(config.maxMultiplierPercent))
      ? Number(config.maxMultiplierPercent)
      : 100,
    tiers:
      Array.isArray(config.tiers) && config.tiers.length > 0
        ? config.tiers
            .map((t) => ({
              minScore: Number(t.minScore) || 0,
              multiplierPercent: Number(t.multiplierPercent) || 0,
              label: String(t.label || '').trim(),
            }))
            .sort((a, b) => b.minScore - a.minScore)
        : DEFAULT_TIERS,
    updatedAt: config.updatedAt || null,
  };
}

/**
 * Computes purely automatic task-based performance score and INR payout amounts
 * for a single user using their assigned tasks and the active payout configuration.
 */
function calculateMemberPerformance(user, tasks, config) {
  const activeTasks = (Array.isArray(tasks) ? tasks : []).filter(
    (t) => normalizeStatus(t?.status) !== 'cancelled'
  );
  const completedTaskList = activeTasks.filter((t) => isCompletedStatus(t?.status));

  const totalTasks = activeTasks.length;
  const completedTasks = completedTaskList.length;
  const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

  const estimatedHoursCompleted = completedTaskList.reduce(
    (acc, t) => acc + (Number(t?.estimated_effort_hours) || 0),
    0
  );
  const actualHoursCompleted = completedTaskList.reduce(
    (acc, t) => acc + getTaskActiveSeconds(t) / 3600,
    0
  );

  const efficiencyRatio =
    actualHoursCompleted > 0 ? estimatedHoursCompleted / actualHoursCompleted : null;
  const efficiencyClamped =
    efficiencyRatio == null ? null : Math.max(0, Math.min(1.5, efficiencyRatio));

  const rawScore =
    totalTasks > 0 && efficiencyClamped != null
      ? completionRate * efficiencyClamped
      : completionRate;

  const performanceScore = Math.round(Math.max(0, Math.min(100, rawScore)));

  const safeConfig = config || {
    mode: 'percentage',
    creditRateInINR: 1,
    minMultiplierPercent: 0,
    maxMultiplierPercent: 100,
    tiers: DEFAULT_TIERS,
  };

  let multiplierPercent = 0;
  let performanceTierLabel = 'No Tasks';
  let isEligibleForPayout = true;
  let minThresholdPercent = 0;

  if (safeConfig.mode === 'tiers') {
    const sortedTiers = [...(safeConfig.tiers || DEFAULT_TIERS)].sort(
      (a, b) => Number(b.minScore) - Number(a.minScore)
    );
    minThresholdPercent =
      sortedTiers.length > 0 ? Number(sortedTiers[sortedTiers.length - 1].minScore || 0) : 0;
    const matched = sortedTiers.find((t) => performanceScore >= Number(t.minScore || 0));
    if (!matched) {
      multiplierPercent = 0;
      isEligibleForPayout = false;
      performanceTierLabel = `Not Payable (<${minThresholdPercent}%)`;
    } else {
      multiplierPercent = Number(matched.multiplierPercent || 0);
      isEligibleForPayout = multiplierPercent > 0;
      performanceTierLabel = matched.label || `${multiplierPercent}% Tier`;
    }
  } else {
    const minP = Math.max(0, Number(safeConfig.minMultiplierPercent ?? 0));
    const maxP = Number(safeConfig.maxMultiplierPercent ?? 100);
    const upperBound = Math.max(minP, maxP);
    minThresholdPercent = minP;

    if (performanceScore < minP) {
      isEligibleForPayout = false;
      multiplierPercent = 0;
      performanceTierLabel = `Not Payable (<${minP}%)`;
    } else {
      isEligibleForPayout = true;
      const baseScoreForCalc = upperBound > 100 ? rawScore : performanceScore;
      multiplierPercent = Math.round(Math.min(upperBound, baseScoreForCalc));
      performanceTierLabel = `${multiplierPercent}% Direct`;
    }
  }

  const rate = Math.max(0, Number(safeConfig.creditRateInINR ?? 1));
  const unpaidCredits = Math.max(0, Number(user?.credits || 0));
  const paidCredits = Math.max(0, Number(user?.paidCredits || 0));
  const totalCredits = unpaidCredits + paidCredits;
  const factor = isEligibleForPayout ? (multiplierPercent / 100) * rate : 0;

  const unpaidPayableAmountInINR = Math.round(unpaidCredits * factor);
  const totalPerformanceAmountInINR = Math.round(totalCredits * factor);
  const paidAmountInINR = Math.max(0, Number(user?.paidAmountInINR || 0));

  return {
    totalTasks,
    completedTasks,
    completionRate: Math.round(completionRate * 10) / 10,
    efficiencyRatio: efficiencyRatio == null ? null : Math.round(efficiencyRatio * 100) / 100,
    performanceScore,
    multiplierPercent,
    isEligibleForPayout,
    minThresholdPercent,
    performanceTierLabel,
    creditRateInINR: rate,
    formulaMode: safeConfig.mode,
    unpaidCredits,
    paidCredits,
    totalCredits,
    unpaidPayableAmountInINR,
    paidAmountInINR,
    totalPerformanceAmountInINR,
  };
}

module.exports = {
  DEFAULT_TIERS,
  getOrCreatePayoutConfig,
  calculateMemberPerformance,
};
