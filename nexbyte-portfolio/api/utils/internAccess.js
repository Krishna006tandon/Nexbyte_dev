const isInternOnboardingApproved = (user) => {
  if (!user) return false;
  // Legacy intern records without internOnboardingStatus remain approved
  return !user.internOnboardingStatus || user.internOnboardingStatus === 'approved';
};

const isInternPanelUnlocked = (user) => {
  if (!user || user.role !== 'intern') return false;
  if (!isInternOnboardingApproved(user)) return false;
  return user.offerStatus === 'accepted' || user.internFeeStatus === 'paid';
};

const getInternLockMessage = (user) => {
  if (!user) return 'Access denied.';
  if (user.internOnboardingStatus === 'not_submitted') {
    return 'Please select an internship package, upload your CV/Resume, and submit your onboarding request.';
  }
  if (user.internOnboardingStatus === 'pending_review') {
    return 'Your onboarding request and CV are under admin review. Features remain locked until approved.';
  }
  if (user.internOnboardingStatus === 'rejected') {
    return 'Your onboarding request was not approved. Please update your package or CV and resubmit.';
  }
  return 'Payment required. Please complete internship fee payment.';
};

module.exports = {
  isInternOnboardingApproved,
  isInternPanelUnlocked,
  getInternLockMessage,
};
