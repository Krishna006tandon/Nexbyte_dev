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
  return st === 'in-progress' || st === 'in progress';
};

const isDefectStatus = (s) => normalizeStatus(s) === 'defect';

const getPriorityWeight = (priority) => {
  const p = String(priority || 'medium').trim().toLowerCase();
  if (p === 'high') return 3;
  if (p === 'low') return 1;
  return 2;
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
 * Extreme Strict Automatic Performance & Credit Payout Calculator:
 * 1. Priority-weighted completion (High=3x, Med=2x, Low=1x) with convex power curve (ratio^1.35).
 * 2. Strict efficiency factor (0.30x..1.05x): slow execution penalized heavily; zero timer = 0.85x.
 * 3. Consistency volume cap: 1 task <= 65%, 2 tasks <= 85%, 3+ tasks = full 100% cap.
 * 4. Hard SLA deductions: overdue incomplete (-12 / -18 high), late completion (-8), defects (-15), strikes (-4).
 */
function calculateMemberPerformance(user, tasks, config) {
  const nowMs = Date.now();
  const activeTasks = (Array.isArray(tasks) ? tasks : []).filter(
    (t) => normalizeStatus(t?.status) !== 'cancelled'
  );
  const completedTaskList = activeTasks.filter((t) => isCompletedStatus(t?.status));

  const totalTasks = activeTasks.length;
  const completedTasks = completedTaskList.length;
  const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

  let totalWeight = 0;
  let completedWeight = 0;
  let overdueCount = 0;
  let overduePenalty = 0;
  let lateCompletedCount = 0;
  let latePenalty = 0;
  let defectCount = 0;
  let defectPenalty = 0;
  let overdueStrikePenalty = 0;
  let totalReopens = 0;
  let reopenPenalty = 0;

  for (const t of activeTasks) {
    const w = getPriorityWeight(t?.priority);
    totalWeight += w;
    const completed = isCompletedStatus(t?.status);
    const dueMs = t?.dueDate ? new Date(t.dueDate).getTime() : NaN;
    const hasDue = Number.isFinite(dueMs);

    if (completed) {
      completedWeight += w;
      if (hasDue && t?.completedAt) {
        const compMs = new Date(t.completedAt).getTime();
        if (Number.isFinite(compMs) && compMs > dueMs) {
          lateCompletedCount += 1;
          latePenalty += 8;
        }
      }
    } else if (hasDue && dueMs < nowMs) {
      overdueCount += 1;
      overduePenalty += String(t?.priority || '').toLowerCase() === 'high' ? 18 : 12;
    }

    if (isDefectStatus(t?.status)) {
      defectCount += 1;
      defectPenalty += 15;
    }

    const strikes = Math.max(0, Number(t?.inProgressOverdueNotifyCount || 0));
    if (strikes > 0) {
      overdueStrikePenalty += strikes * 4;
    }

    const reopens = Math.max(0, Number(t?.reopenCount || 0));
    if (reopens > 0) {
      totalReopens += reopens;
      reopenPenalty += reopens * 12;
    }
  }

  const weightedRatio = totalWeight > 0 ? completedWeight / totalWeight : 0;
  const weightedCompletionRate = weightedRatio * 100;
  const convexBase = Math.pow(weightedRatio, 1.35) * 100;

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

  let strictEfficiencyFactor = 0.85;
  if (completedTasks === 0) {
    strictEfficiencyFactor = 0;
  } else if (efficiencyRatio != null) {
    if (efficiencyRatio < 1) {
      strictEfficiencyFactor = Math.max(0.3, Math.pow(efficiencyRatio, 1.35));
    } else {
      strictEfficiencyFactor = 1 + Math.min(0.05, (efficiencyRatio - 1) * 0.1);
    }
  }

  let consistencyFactor = 1;
  if (completedTasks === 0) consistencyFactor = 0;
  else if (completedTasks === 1) consistencyFactor = 0.65;
  else if (completedTasks === 2) consistencyFactor = 0.85;

  const totalPenalties =
    overduePenalty + latePenalty + defectPenalty + overdueStrikePenalty + reopenPenalty;
  const prePenaltyScore = convexBase * strictEfficiencyFactor * consistencyFactor;
  const rawStrictScore = completedTasks === 0 ? 0 : Math.max(0, prePenaltyScore - totalPenalties);
  const performanceScore = Math.round(Math.max(0, Math.min(100, rawStrictScore)));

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
      const baseScoreForCalc = upperBound > 100 ? rawStrictScore : performanceScore;
      multiplierPercent = Math.round(Math.min(upperBound, baseScoreForCalc));
      performanceTierLabel = `${multiplierPercent}% Strict`;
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
    weightedCompletionRate: Math.round(weightedCompletionRate * 10) / 10,
    efficiencyRatio: efficiencyRatio == null ? null : Math.round(efficiencyRatio * 100) / 100,
    strictEfficiencyFactor: Math.round(strictEfficiencyFactor * 100) / 100,
    consistencyFactor,
    overdueCount,
    lateCompletedCount,
    defectCount,
    totalReopens,
    reopenPenalty,
    totalPenalties,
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
