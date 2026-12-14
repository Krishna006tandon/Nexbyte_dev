import React, { useState, useEffect, useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './Admin.css';
import Sidebar from '../components/Sidebar';
import { SrsContext } from '../context/SrsContext';
import { useAuth } from '../context/AuthContext';
import TaskGenerator from '../components/TaskGenerator';
import TaskList from '../components/TaskList';
import ProjectTracker from '../components/ProjectTracker';
import ProjectTaskManagement from '../components/ProjectTaskManagement';
import TaskMonitoringDashboard from '../components/TaskMonitoringDashboard';
import InternshipDashboard from './InternshipDashboard';
import ApplicationList from './ApplicationList';
import ApplicationDetail from './ApplicationDetail';
import EmailAutomation from './EmailAutomation';
import RoleManagement from './RoleManagement';
import Modal from '../components/Modal';
import CertificateAdminPanel from '../components/CertificateAdminPanel';
import { buildCenteredBrandCrestInvoiceHtml } from '../utils/invoiceTemplate';
import { formatClockDuration, getLiveTaskSeconds, isActivelyTimedTask } from '../utils/taskTime';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title as ChartTitle,
  Tooltip as ChartTooltip,
  Legend as ChartLegend,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, ChartTitle, ChartTooltip, ChartLegend);

const Admin = () => {
  const [contacts, setContacts] = useState([]);
  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [bills, setBills] = useState([]);
  const [resources, setResources] = useState([]);
  const [resourceInterns, setResourceInterns] = useState([]);
  const [presentationTopics, setPresentationTopics] = useState([]);
  const [groupMeetings, setGroupMeetings] = useState([]);
  const [clientMeetings, setClientMeetings] = useState([]);
  const [resendingClientMeetId, setResendingClientMeetId] = useState(null);
  const [sendingReminderMeetId, setSendingReminderMeetId] = useState(null);
  const [sendingBillEmailFor, setSendingBillEmailFor] = useState(null);
  const [customMemberTasks, setCustomMemberTasks] = useState([]);
  const [updatingCustomTaskId, setUpdatingCustomTaskId] = useState(null);
  const [aboutTeamMembers, setAboutTeamMembers] = useState([]);
  const [aboutTeamLoading, setAboutTeamLoading] = useState(false);
  const [aboutTeamError, setAboutTeamError] = useState('');
  const [aboutTeamForm, setAboutTeamForm] = useState({
    name: '',
    role: '',
    imageUrl: '',
    bio: '',
    github: '',
    linkedin: '',
    order: 0,
    isActive: true,
  });
  const [aboutTeamImageFile, setAboutTeamImageFile] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [internType, setInternType] = useState('free');
  const [internshipStartDate, setInternshipStartDate] = useState('');
  const [internshipEndDate, setInternshipEndDate] = useState('');
  const [acceptanceDate, setAcceptanceDate] = useState('');
  const [clientPasswords, setClientPasswords] = useState({});
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [taskPageClientId, setTaskPageClientId] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedClientForTracker, setSelectedClientForTracker] = useState(null);
  const [milestone, setMilestone] = useState(null);
  const [isTrackerModalOpen, setIsTrackerModalOpen] = useState(false);
  const [showInternReport, setShowInternReport] = useState(false);
  const [selectedInternForReport, setSelectedInternForReport] = useState(null);
  const [internReport, setInternReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [expandedBill, setExpandedBill] = useState(null);
  const [editingScheduleBillId, setEditingScheduleBillId] = useState(null);
  const [schedulePaymentHistory, setSchedulePaymentHistory] = useState([]);
  const [scheduleFuturePayments, setScheduleFuturePayments] = useState([]);
  const [savingBillSchedule, setSavingBillSchedule] = useState(false);
  const [regeneratingBillId, setRegeneratingBillId] = useState(null);
  const [showProjectTaskManagement, setShowProjectTaskManagement] = useState(false);
  const [selectedProjectForTasks, setSelectedProjectForTasks] = useState(null);
  const [paymentReminderSendingTo, setPaymentReminderSendingTo] = useState(null);
  const [paymentStatusUpdatingFor, setPaymentStatusUpdatingFor] = useState(null);
  const [paymentReferenceByInternId, setPaymentReferenceByInternId] = useState({});
  const [internOfWeekCurrent, setInternOfWeekCurrent] = useState(null);
  const [internOfWeekCountByInternId, setInternOfWeekCountByInternId] = useState({});
  const [internOfWeekUpdatingFor, setInternOfWeekUpdatingFor] = useState(null);
  const [onboardingUpdatingFor, setOnboardingUpdatingFor] = useState(null);
  const [onboardingModal, setOnboardingModal] = useState({
    open: false,
    member: null,
    status: 'approved',
    feeOverrideINR: '',
    rejectionReason: '',
  });
  const [leads, setLeads] = useState([]);
  const [leadTypeFilter, setLeadTypeFilter] = useState('all');
  const [leadStatusFilter, setLeadStatusFilter] = useState('all');
  const [leadUpdatingId, setLeadUpdatingId] = useState(null);
  const [adminOverview, setAdminOverview] = useState(null);
  const [deliverablesModal, setDeliverablesModal] = useState({
    open: false,
    projectId: '',
    projectName: '',
    stagingUrl: '',
    figmaUrl: '',
    repoUrl: '',
  });
  const [adminTickets, setAdminTickets] = useState([]);
  const [adminTicketReplies, setAdminTicketReplies] = useState({});
  const [adminBlogs, setAdminBlogs] = useState([]);
  const [blogForm, setBlogForm] = useState({
    title: '',
    category: 'Engineering',
    excerpt: '',
    content: '',
    tags: '',
    readTime: '4 min read',
  });

  const exportToCsv = (filename, headers, rows) => {
    const escapeCell = (val) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const csvLines = [headers.map(escapeCell).join(',')];
    for (const row of rows) {
      csvLines.push(row.map(escapeCell).join(','));
    }
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  const [microProjects, setMicroProjects] = useState([]);
  const [microProjectForm, setMicroProjectForm] = useState({ title: '', details: '', assignedInternIds: [] });
  const [microProjectLoading, setMicroProjectLoading] = useState(false);
  const [microProjectSubmitting, setMicroProjectSubmitting] = useState(false);
  const [editingClientId, setEditingClientId] = useState(null);
  const activeTrackerMilestone = milestone || selectedClientForTracker?.milestone;
  const formatMeetingDate = (value) =>
    new Date(value).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  const formatMeetingTime = (value) =>
    new Date(value).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

  const formatPaymentStatus = (member) => {
    if (member?.role !== 'intern') return 'N/A';
    return member?.internFeeStatus === 'paid' ? 'Paid' : 'Unpaid';
  };

  const refreshMembers = async () => {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/users', { headers: { 'x-auth-token': token } });
    const data = await res.json();
    if (res.ok) setMembers(data);
  };

  const refreshInternOfWeek = async () => {
    const token = localStorage.getItem('token');
    const headers = { 'x-auth-token': token };

    const [currentRes, statsRes] = await Promise.all([
      fetch('/api/intern-of-week/current', { headers }),
      fetch('/api/admin/intern-of-week/stats', { headers }),
    ]);

    const currentData = await currentRes.json().catch(() => ({}));
    const statsData = await statsRes.json().catch(() => ({}));

    if (currentRes.ok) setInternOfWeekCurrent(currentData?.internOfWeek || null);
    if (statsRes.ok) {
      const map = {};
      (statsData?.stats || []).forEach((row) => {
        const id = row?.intern?._id;
        if (id) map[id] = row?.selections || 0;
      });
      setInternOfWeekCountByInternId(map);
    }
  };

  const handleSetInternOfWeek = async (internId) => {
    const token = localStorage.getItem('token');
    setInternOfWeekUpdatingFor(internId);
    try {
      const res = await fetch('/api/admin/intern-of-week', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify({ internId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to set Intern of the Week');
      setSuccessMessage('Intern of the Week updated');
      await refreshInternOfWeek();
    } catch (e) {
      setErrorMessage(e.message);
    } finally {
      setInternOfWeekUpdatingFor(null);
    }
  };

  const handleClearInternOfWeek = async () => {
    const token = localStorage.getItem('token');
    setInternOfWeekUpdatingFor('CLEAR');
    try {
      const res = await fetch('/api/admin/intern-of-week', {
        method: 'DELETE',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to clear Intern of the Week');
      setSuccessMessage('Intern of the Week cleared');
      await refreshInternOfWeek();
    } catch (e) {
      setErrorMessage(e.message);
    } finally {
      setInternOfWeekUpdatingFor(null);
    }
  };

  const refreshMicroProjects = async () => {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/admin/microprojects', { headers: { 'x-auth-token': token } });
    const data = await res.json().catch(() => []);
    if (res.ok) setMicroProjects(Array.isArray(data) ? data : []);
  };

  const handleMicroProjectInternToggle = (internId) => {
    setMicroProjectForm((prev) => {
      const exists = prev.assignedInternIds.includes(internId);
      return {
        ...prev,
        assignedInternIds: exists
          ? prev.assignedInternIds.filter((id) => id !== internId)
          : [...prev.assignedInternIds, internId],
      };
    });
  };

  const handleCreateMicroProject = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setMicroProjectSubmitting(true);
    try {
      const res = await fetch('/api/admin/microprojects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify(microProjectForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to create microproject');
      setSuccessMessage('Microproject created');
      setMicroProjectForm({ title: '', details: '', assignedInternIds: [] });
      await refreshMicroProjects();
    } catch (e2) {
      setErrorMessage(e2.message);
    } finally {
      setMicroProjectSubmitting(false);
    }
  };

  const handleDeleteMicroProject = async (id) => {
    const ok = window.confirm('Delete this microproject?');
    if (!ok) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/admin/microprojects/${id}`, {
        method: 'DELETE',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to delete microproject');
      setSuccessMessage('Microproject deleted');
      await refreshMicroProjects();
    } catch (e2) {
      setErrorMessage(e2.message);
    }
  };

  const fetchAboutTeamMembers = async () => {
    setAboutTeamLoading(true);
    setAboutTeamError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/admin/team-members', {
        headers: { 'x-auth-token': token },
      });
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data?.message || 'Failed to load team members');
      setAboutTeamMembers(Array.isArray(data) ? data : []);
    } catch (e) {
      setAboutTeamError(e.message);
    } finally {
      setAboutTeamLoading(false);
    }
  };

  const handleAboutTeamFormChange = (e) => {
    const { name, value, type, checked } = e.target;
    setAboutTeamForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleAboutTeamImageChange = (e) => {
    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
    setAboutTeamImageFile(file);
  };

  const handleAddAboutTeamMember = async (e) => {
    e.preventDefault();
    setAboutTeamError('');
    try {
      const token = localStorage.getItem('token');
      let uploadedImageUrl = '';
      if (aboutTeamImageFile) {
        const form = new FormData();
        form.append('image', aboutTeamImageFile);
        const upRes = await fetch('/api/admin/team-members/upload-image', {
          method: 'POST',
          headers: { 'x-auth-token': token },
          body: form,
        });
        const upData = await upRes.json().catch(() => ({}));
        if (!upRes.ok) throw new Error(upData?.message || 'Failed to upload image');
        uploadedImageUrl = upData.url || '';
      }

      const payload = {
        ...aboutTeamForm,
        imageUrl: uploadedImageUrl || aboutTeamForm.imageUrl,
        order: Number(aboutTeamForm.order) || 0,
      };
      const res = await fetch('/api/admin/team-members', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to add team member');
      setAboutTeamForm({
        name: '',
        role: '',
        imageUrl: '',
        bio: '',
        github: '',
        linkedin: '',
        order: 0,
        isActive: true,
      });
      setAboutTeamImageFile(null);
      await fetchAboutTeamMembers();
      setSuccessMessage('Team member added');
    } catch (e2) {
      setAboutTeamError(e2.message);
    }
  };

  const handleDeleteAboutTeamMember = async (id) => {
    if (!window.confirm('Delete this team member?')) return;
    setAboutTeamError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/admin/team-members/${id}`, {
        method: 'DELETE',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to delete team member');
      await fetchAboutTeamMembers();
      setSuccessMessage('Team member deleted');
    } catch (e) {
      setAboutTeamError(e.message);
    }
  };

  const handleToggleAboutTeamActive = async (member) => {
    setAboutTeamError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/admin/team-members/${member._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ isActive: !member.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to update team member');
      await fetchAboutTeamMembers();
    } catch (e) {
      setAboutTeamError(e.message);
    }
  };

  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { setSrsFullData } = useContext(SrsContext);

  const taskMgmtMatch = location.pathname.match(/^\/admin\/task-management\/([^/]+)\/?$/);
  const taskMgmtProjectId = taskMgmtMatch ? taskMgmtMatch[1] : null;
  const isTaskManagementRoute = location.pathname === '/admin/task-management' || Boolean(taskMgmtProjectId);

  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'admin')) {
      navigate('/login');
    }
  }, [authLoading, user, navigate]);

  // Check if we have navigation state from TaskGenerator
  useEffect(() => {
    console.log('Checking navigation state:', location.state); // Debug log
    console.log('Available projects:', projects); // Debug log
    if (location.state?.fromTaskGenerator && location.state?.selectedProjectId) {
      // Find the project and set it for task management
      const project = projects.find(p => p._id === location.state.selectedProjectId);
      console.log('Found project:', project); // Debug log
      if (project) {
        setSelectedProjectForTasks(project);
        setShowProjectTaskManagement(true);
        console.log('Set project for task management'); // Debug log
      }
      // Clear the state to prevent re-triggering
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, projects, navigate, location.pathname]);

  useEffect(() => {
    if (taskMgmtProjectId && projects.length > 0) {
      const project = projects.find(p => p._id === taskMgmtProjectId);
      if (project) {
        setSelectedProjectForTasks(project);
        setShowProjectTaskManagement(true);
      }
    }
  }, [taskMgmtProjectId, projects]);

  useEffect(() => {
    if (authLoading || !user || user.role !== 'admin') return;
    if (location.pathname === '/admin/about-us') {
      fetchAboutTeamMembers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, authLoading, user]);

  const [clientData, setClientData] = useState({
    clientName: '',
    contactPerson: '',
    email: '',
    alternateEmail: '',
    phone: '',
    companyAddress: '',
    projectName: '',
    projectType: '',
    projectRequirements: '',
    projectDeadline: '',
    totalBudget: '',
    monthlyMaintenanceCharge: '',
    billingAddress: '',
    gstNumber: '',
    paymentTerms: '',
    paymentMethod: '',
    domainRegistrarLogin: '',
    webHostingLogin: '',
    logoAndBrandingFiles: '',
    content: '',
  });

  const [billData, setBillData] = useState({
    client: '',
    project: '',
    amount: '',
    dueDate: '',
    description: '',
    status: 'Unpaid',
  });
  const [billInvoiceFile, setBillInvoiceFile] = useState(null);
  const [creditModal, setCreditModal] = useState({
    open: false,
    userId: '',
    email: '',
    currentCredits: 0,
    type: 'adjustment',
    amount: '',
    reason: '',
  });
  const [creditSaving, setCreditSaving] = useState(false);
  const [payingCreditsFor, setPayingCreditsFor] = useState(null);
  const [payoutConfig, setPayoutConfig] = useState({
    mode: 'percentage',
    creditRateInINR: 1,
    minMultiplierPercent: 0,
    maxMultiplierPercent: 100,
    tiers: [
      { minScore: 90, multiplierPercent: 110, label: 'Top Performer' },
      { minScore: 75, multiplierPercent: 100, label: 'Strong' },
      { minScore: 50, multiplierPercent: 75, label: 'Average' },
      { minScore: 0, multiplierPercent: 50, label: 'Needs Improvement' },
    ],
  });
  const [savingPayoutConfig, setSavingPayoutConfig] = useState(false);

  const computeMemberPayoutSummary = (member, cfg = payoutConfig) => {
    const pm = member?.performanceMetrics || {};
    const score = Number(pm.performanceScore ?? 0);
    const completionRate = Number(pm.completionRate ?? 0);
    const totalTasks = Number(pm.totalTasks ?? 0);
    const completedTasks = Number(pm.completedTasks ?? 0);
    const efficiencyRatio = pm.efficiencyRatio ?? null;

    let multiplierPercent = 0;
    let tierLabel = 'No Tasks';
    let isEligibleForPayout = true;
    let minThresholdPercent = 0;

    if (cfg?.mode === 'tiers') {
      const sorted = [...(cfg.tiers || [])].sort((a, b) => Number(b.minScore) - Number(a.minScore));
      minThresholdPercent = sorted.length > 0 ? Number(sorted[sorted.length - 1].minScore || 0) : 0;
      const matched = sorted.find((t) => score >= Number(t.minScore || 0));
      if (!matched) {
        multiplierPercent = 0;
        isEligibleForPayout = false;
        tierLabel = `Not Payable (<${minThresholdPercent}%)`;
      } else {
        multiplierPercent = Number(matched?.multiplierPercent || 0);
        isEligibleForPayout = multiplierPercent > 0;
        tierLabel = matched?.label || `${multiplierPercent}% Tier`;
      }
    } else {
      const minP = Math.max(0, Number(cfg?.minMultiplierPercent ?? 0));
      const maxP = Number(cfg?.maxMultiplierPercent ?? 100);
      const upper = Math.max(minP, maxP);
      minThresholdPercent = minP;

      if (score < minP) {
        isEligibleForPayout = false;
        multiplierPercent = 0;
        tierLabel = `Not Payable (<${minP}%)`;
      } else {
        isEligibleForPayout = true;
        multiplierPercent = Math.round(Math.min(upper, score));
        tierLabel = `${multiplierPercent}% Strict`;
      }
    }

    const rate = Math.max(0, Number(cfg?.creditRateInINR ?? 1));
    const unpaidCredits = Math.max(0, Number(member?.credits || 0));
    const paidCredits = Math.max(0, Number(member?.paidCredits || 0));
    const totalCredits = unpaidCredits + paidCredits;
    const factor = isEligibleForPayout ? (multiplierPercent / 100) * rate : 0;
    const payableAmountInINR = Math.round(unpaidCredits * factor);
    const paidAmountInINR = Math.max(0, Number(member?.paidAmountInINR || 0));
    const totalValueInINR = Math.round(totalCredits * factor);

    return {
      score,
      completionRate,
      weightedCompletionRate: Number(pm.weightedCompletionRate ?? completionRate),
      totalTasks,
      completedTasks,
      efficiencyRatio,
      totalPenalties: Number(pm.totalPenalties ?? 0),
      overdueCount: Number(pm.overdueCount ?? 0),
      lateCompletedCount: Number(pm.lateCompletedCount ?? 0),
      defectCount: Number(pm.defectCount ?? 0),
      totalReopens: Number(pm.totalReopens ?? 0),
      reopenPenalty: Number(pm.reopenPenalty ?? 0),
      multiplierPercent,
      isEligibleForPayout,
      minThresholdPercent,
      tierLabel,
      rate,
      unpaidCredits,
      paidCredits,
      totalCredits,
      payableAmountInINR,
      paidAmountInINR,
      totalValueInINR,
    };
  };

  const handleSavePayoutConfig = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    try {
      setSavingPayoutConfig(true);
      setSuccessMessage('');
      setErrorMessage('');
      const token = localStorage.getItem('token');
      const res = await fetch('/api/admin/credit-payout-config', {
        method: 'PUT',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify(payoutConfig),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save payout formula');
      }
      setPayoutConfig(data);
      await refreshMembers();
      setSuccessMessage('Performance credit payout formula saved & member amounts updated.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save payout formula');
    } finally {
      setSavingPayoutConfig(false);
    }
  };

  const handleMarkCreditsPaid = async (member) => {
    const unpaid = Number(member.credits || 0);
    if (unpaid <= 0) return;
    const summary = computeMemberPayoutSummary(member);
    if (
      !window.confirm(
        `Mark ${unpaid.toLocaleString('en-IN')} unpaid credits as Paid for ${member.email}?\n` +
          `Auto Performance: ${summary.score}% (${summary.multiplierPercent}% payout)\n` +
          `Final Payable Amount: ₹${summary.payableAmountInINR.toLocaleString('en-IN')}`
      )
    ) {
      return;
    }
    try {
      setPayingCreditsFor(member._id);
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/admin/users/${member._id}/credits`, {
        method: 'POST',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: unpaid,
          type: 'redeemed',
        }),
      });
      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to mark credits as paid');
      }
      setMembers((prev) => prev.map((m) => (m._id === updated._id ? updated : m)));
      const settledINR = updated?.performanceMetrics
        ? summary.payableAmountInINR
        : summary.payableAmountInINR;
      setSuccessMessage(
        `Marked ${unpaid.toLocaleString('en-IN')} credits as Paid (₹${settledINR.toLocaleString('en-IN')} @ ${summary.score}% performance) for ${updated.email}.`
      );
    } catch (err) {
      setErrorMessage(err.message || 'Failed to mark credits as paid');
    } finally {
      setPayingCreditsFor(null);
    }
  };

  const [projectData, setProjectData] = useState({
    projectName: '',
    projectType: '',
    projectDescription: '',
    totalBudget: '',
    projectDeadline: '',
    clientType: 'non-client',
    associatedClient: '',
    associatedClients: [],
    monthlyMaintenanceCharge: '',
  });
  const [editingProjectId, setEditingProjectId] = useState(null);

  const [resourceData, setResourceData] = useState({
    title: '',
    description: '',
    url: '',
    type: 'documentation',
    category: 'general',
    difficulty: 'beginner',
    tags: '',
    assignmentMode: 'all',
    assignedInterns: [],
    document: '',
  });

  const [resourceDocumentFile, setResourceDocumentFile] = useState(null);

  const [presentationTopicData, setPresentationTopicData] = useState({
    internId: '',
    title: '',
    description: '',
    dueDate: '',
  });

  const [groupMeetingData, setGroupMeetingData] = useState({
    title: '',
    description: '',
    meetLink: '',
    scheduledAt: '',
    durationMinutes: 60,
    audience: 'all',
    invitedInterns: [],
  });

  const [clientMeetingData, setClientMeetingData] = useState({
    client: '',
    project: '',
    title: '',
    description: '',
    meetLink: '',
    scheduledAt: '',
    durationMinutes: 45,
  });

  const [localSrsData, setLocalSrsData] = useState({
    projectName: '',
    projectDescription: '',
    projectRequirements: '',
    targetAudience: '',
    functionalRequirements: '',
    nonFunctionalRequirements: '',
  });

  const [invoiceGenData, setInvoiceGenData] = useState({
    client: '',
    project: '',
    dueDate: '',
    status: 'Unpaid',
    paidAmount: 0,
    otherDetails: '',
    items: [{ id: Date.now(), description: '', amount: '' }],
  });

  useEffect(() => {
    if (authLoading || !user || user.role !== 'admin') return;
    const fetchData = async () => {
      const token = localStorage.getItem('token');
      const headers = { 'x-auth-token': token };

      try {
        if (location.pathname === '/admin/contacts') {
          const res = await fetch('/api/contacts', { headers });
          const data = await res.json();
          if (res.ok) {
            setContacts(data);
          } else {
            console.error(data.message);
          }
        } else if (['/admin', '/admin/'].includes(location.pathname)) {
          const res = await fetch('/api/admin/overview', { headers });
          const data = await res.json();
          if (res.ok) {
            setAdminOverview(data);
          } else {
            console.error(data.message);
          }
        } else if (location.pathname === '/admin/leads') {
          const res = await fetch('/api/admin/leads', { headers });
          const data = await res.json();
          if (res.ok) {
            setLeads(Array.isArray(data) ? data : []);
          } else {
            console.error(data.message);
          }
        } else if (location.pathname === '/admin/tickets') {
          const res = await fetch('/api/admin/tickets', { headers });
          const data = await res.json();
          if (res.ok) {
            setAdminTickets(Array.isArray(data) ? data : []);
          }
        } else if (location.pathname === '/admin/blogs') {
          const res = await fetch('/api/admin/blogs', { headers });
          const data = await res.json();
          if (res.ok) {
            setAdminBlogs(Array.isArray(data) ? data : []);
          }
        } else if (location.pathname === '/admin/messages') {
          const res = await fetch('/api/messages', { headers });
          const data = await res.json();
          if (res.ok) {
            setMessages(data);
          } else {
            console.error(data.message);
          }
        } else if (location.pathname === '/admin/members') {
          const [usersRes, configRes] = await Promise.all([
            fetch('/api/users', { headers }),
            fetch('/api/credit-payout-config', { headers }),
          ]);
          const usersData = await usersRes.json();
          if (usersRes.ok) {
            setMembers(usersData);
          } else {
            console.error(usersData.message);
          }
          if (configRes.ok) {
            const cfgData = await configRes.json();
            if (cfgData && cfgData.mode) {
              setPayoutConfig(cfgData);
            }
          }
          await refreshInternOfWeek();
        } else if (location.pathname === '/admin/reports') {
          const res = await fetch('/api/users', { headers });
          const data = await res.json();
          if (res.ok) {
            setMembers(data);
          } else {
            console.error(data.message);
          }
        } else if (['/admin/clients', '/admin/srs-generator', '/admin/billing', '/admin/tasks', '/admin/projects', '/admin/invoice-generator'].includes(location.pathname) || isTaskManagementRoute) {
          const res = await fetch('/api/clients', { headers });
          const data = await res.json();
          if (res.ok) {
            setClients(data);
          } else {
            console.error(data.message);
          }
        } else if (location.pathname === '/admin/resources') {
          const [resourceRes, usersRes] = await Promise.all([
            fetch('/api/resources', { headers }),
            fetch('/api/users', { headers })
          ]);
          const resourceData = await resourceRes.json();
          const usersData = await usersRes.json();
          if (resourceRes.ok) {
            setResources(resourceData);
          } else {
            console.error(resourceData.message);
          }
          if (usersRes.ok) {
            setResourceInterns(usersData.filter((member) => member.role === 'intern'));
          } else {
            console.error(usersData.message);
          }
        } else if (location.pathname === '/admin/client-meetings') {
          const [clientMeetRes, clientsRes, projectsRes] = await Promise.all([
            fetch('/api/client-meetings', { headers }),
            fetch('/api/clients', { headers }),
            fetch('/api/projects', { headers }),
          ]);
          const clientMeetData = await clientMeetRes.json();
          const clientsData = await clientsRes.json();
          const projectsData = await projectsRes.json();
          if (clientMeetRes.ok) {
            setClientMeetings(Array.isArray(clientMeetData) ? clientMeetData : []);
          } else {
            console.error(clientMeetData.message);
          }
          if (clientsRes.ok) {
            setClients(Array.isArray(clientsData) ? clientsData : []);
          }
          if (projectsRes.ok) {
            setProjects(Array.isArray(projectsData) ? projectsData : []);
          }
        } else if (location.pathname === '/admin/group-meetings') {
          const [meetingsRes, usersRes] = await Promise.all([
            fetch('/api/group-meetings', { headers }),
            fetch('/api/users', { headers })
          ]);
          const meetingsData = await meetingsRes.json();
          const usersData = await usersRes.json();
          if (meetingsRes.ok) {
            setGroupMeetings(meetingsData);
          } else {
            console.error(meetingsData.message);
          }
          if (usersRes.ok) {
            setResourceInterns(usersData.filter((member) => member.role === 'intern'));
          } else {
            console.error(usersData.message);
          }
        } else if (location.pathname === '/admin/presentation-topics') {
          const [topicsRes, usersRes] = await Promise.all([
            fetch('/api/presentation-topics', { headers }),
            fetch('/api/users', { headers })
          ]);
          const topicsData = await topicsRes.json();
          const usersData = await usersRes.json();
          if (topicsRes.ok) {
            setPresentationTopics(topicsData);
          } else {
            console.error(topicsData.message);
          }
          if (usersRes.ok) {
            setMembers(usersData);
          } else {
            console.error(usersData.message);
          }
        } else if (location.pathname === '/admin/microprojects') {
          setMicroProjectLoading(true);
          const [usersRes, microRes] = await Promise.all([
            fetch('/api/users', { headers }),
            fetch('/api/admin/microprojects', { headers }),
          ]);
          const usersData = await usersRes.json().catch(() => []);
          const microData = await microRes.json().catch(() => []);
          if (usersRes.ok) {
            setResourceInterns((Array.isArray(usersData) ? usersData : []).filter((member) => member.role === 'intern'));
          } else {
            console.error(usersData.message);
          }
          if (microRes.ok) {
            setMicroProjects(Array.isArray(microData) ? microData : []);
          } else {
            console.error(microData.message);
          }
          setMicroProjectLoading(false);
        }

        if (['/admin/projects', '/admin/billing', '/admin/invoice-generator'].includes(location.pathname) || isTaskManagementRoute) {
          const res = await fetch('/api/projects', { headers });
          const data = await res.json();
          if (res.ok) {
            setProjects(data);
          } else {
            console.error(data.message);
          }
          if (isTaskManagementRoute) {
            const customRes = await fetch('/api/tasks?customOnly=true', { headers });
            const customData = await customRes.json();
            if (customRes.ok) {
              setCustomMemberTasks(Array.isArray(customData) ? customData : []);
            }
          }
        }

        if (location.pathname === '/admin/billing') {
          const res = await fetch('/api/bills', { headers });
          const data = await res.json();
          if (res.ok) {
            setBills(data);
          } else {
            console.error(data.message);
          }
        }
      } catch (err) {
        console.error(err);
      }
    };

    fetchData();
  }, [location.pathname, authLoading, user, isTaskManagementRoute]);

  const handleTasksSaved = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleUpdateCustomTask = async (taskId, updates) => {
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      setUpdatingCustomTaskId(taskId);
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(updates),
      });
      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to update custom task');
      }
      setCustomMemberTasks((prev) => prev.map((t) => (t._id === taskId ? { ...t, ...updated } : t)));
      setSuccessMessage(
        updates.status === 'completed'
          ? `Custom task approved! Credits (${updated.reward_amount_in_INR || 0} cr) awarded if not already credited.`
          : 'Custom task updated.'
      );
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update custom task');
    } finally {
      setUpdatingCustomTaskId(null);
    }
  };

  const handleDeleteCustomTask = async (taskId) => {
    if (!window.confirm('Delete this member custom task?')) return;
    const token = localStorage.getItem('token');
    try {
      setUpdatingCustomTaskId(taskId);
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'DELETE',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to delete custom task');
      }
      setCustomMemberTasks((prev) => prev.filter((t) => t._id !== taskId));
      setSuccessMessage('Custom task deleted.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete custom task');
    } finally {
      setUpdatingCustomTaskId(null);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ 
          email, 
          password, 
          role, 
          internType: role === 'intern' ? internType : undefined, 
          internshipStartDate: role === 'intern' ? internshipStartDate : undefined, 
          internshipEndDate: role === 'intern' ? internshipEndDate : undefined, 
          acceptanceDate: role === 'intern' ? acceptanceDate : undefined 
        }),
      });
      const data = await res.json();
      if (res.ok) {
        // Clear form
        setEmail('');
        setPassword('');
        setInternType('free');
        setInternshipStartDate('');
        setInternshipEndDate('');
        setAcceptanceDate('');
        
        // Show success message (might include warning about email)
        setSuccessMessage(data.message);
        if (data.warning) {
          console.warn('Email warning:', data.warning);
        }

        // Refresh members list from server to get proper user objects
        const fetchRes = await fetch('/api/users', {
          headers: { 'x-auth-token': token },
        });
        const updatedMembers = await fetchRes.json();
        if (fetchRes.ok) {
          setMembers(updatedMembers);
        }
        setTimeout(() => setSuccessMessage(''), 8000);
      } else {
        setErrorMessage(data.message || 'Failed to add member');
        console.error(data.message);
      }
    } catch (err) {
      setErrorMessage('Server connection error. Please try again.');
      console.error(err);
    }
  };

  const handleDeleteMember = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: 'DELETE',
        headers: {
          'x-auth-token': token,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setMembers(members.filter((member) => member._id !== id));
      }
      else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendInternPaymentReminder = async (internId) => {
    const token = localStorage.getItem('token');
    try {
      setPaymentReminderSendingTo(internId);
      setSuccessMessage('');
      setErrorMessage('');

      const res = await fetch(`/api/users/${internId}/send-intern-payment-reminder`, {
        method: 'POST',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json();

      if (res.ok) {
        setSuccessMessage(data.message || 'Reminder email sent');
        setTimeout(() => setSuccessMessage(''), 8000);
      } else {
        setErrorMessage(data.message || 'Failed to send reminder email');
        setTimeout(() => setErrorMessage(''), 8000);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to send reminder email');
      setTimeout(() => setErrorMessage(''), 8000);
    } finally {
      setPaymentReminderSendingTo(null);
    }
  };

  const handleUpdateInternPaymentStatus = async (internId, nextStatus) => {
    const token = localStorage.getItem('token');
    try {
      setPaymentStatusUpdatingFor(internId);
      setSuccessMessage('');
      setErrorMessage('');

      const reference = paymentReferenceByInternId[internId] || '';
      const res = await fetch(`/api/users/${internId}/intern-payment`, {
        method: 'PATCH',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, reference }),
      });
      const data = await res.json();
      if (res.ok) {
        await refreshMembers();
        setSuccessMessage(`Payment marked as ${nextStatus}`);
        setTimeout(() => setSuccessMessage(''), 8000);
      } else {
        setErrorMessage(data.message || 'Failed to update payment status');
        setTimeout(() => setErrorMessage(''), 8000);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to update payment status');
      setTimeout(() => setErrorMessage(''), 8000);
    } finally {
      setPaymentStatusUpdatingFor(null);
    }
  };

  const handleViewInternCv = async (member) => {
    const token = localStorage.getItem('token');
    try {
      if (member.internApplicationId) {
        const res = await fetch(`/api/internship/applications/${member.internApplicationId}/resume`, {
          headers: { 'x-auth-token': token },
        });
        if (!res.ok) {
          throw new Error('Could not load CV/Resume');
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
      } else if (member.internResumeUrl && /^https?:\/\//i.test(member.internResumeUrl)) {
        window.open(member.internResumeUrl, '_blank', 'noopener,noreferrer');
      } else {
        setErrorMessage('No CV/Resume available for this intern yet.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to open CV/Resume');
    }
  };

  const openOnboardingModal = (member, status) => {
    setOnboardingModal({
      open: true,
      member,
      status,
      feeOverrideINR: member?.internFeeAmountInINR ?? '',
      rejectionReason: '',
    });
  };

  const handleUpdateLeadStatus = async (leadId, nextStatus) => {
    const token = localStorage.getItem('token');
    try {
      setLeadUpdatingId(leadId);
      const res = await fetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadStatus: nextStatus }),
      });
      const data = await res.json();
      if (res.ok) {
        setLeads((prev) => prev.map((l) => (l._id === leadId ? data : l)));
        setSuccessMessage(`Lead status updated to ${nextStatus}`);
      } else {
        setErrorMessage(data.message || 'Failed to update lead status');
      }
    } catch (err) {
      setErrorMessage('Failed to update lead status');
    } finally {
      setLeadUpdatingId(null);
    }
  };

  const handleConvertLeadToClient = async (leadId) => {
    const token = localStorage.getItem('token');
    try {
      setLeadUpdatingId(leadId);
      setSuccessMessage('');
      setErrorMessage('');
      const res = await fetch(`/api/admin/leads/${leadId}/convert-to-client`, {
        method: 'POST',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (res.ok) {
        setLeads((prev) => prev.map((l) => (l._id === leadId ? data.lead : l)));
        setSuccessMessage(
          data.tempPassword
            ? `${data.message} Temp password: ${data.tempPassword}`
            : data.message
        );
      } else {
        setErrorMessage(data.message || 'Failed to convert lead');
      }
    } catch (err) {
      setErrorMessage('Failed to convert lead');
    } finally {
      setLeadUpdatingId(null);
    }
  };

  const handleUpdateInternOnboardingStatus = async (internId, nextStatus, extra = {}) => {
    const token = localStorage.getItem('token');
    try {
      setOnboardingUpdatingFor(internId);
      setSuccessMessage('');
      setErrorMessage('');

      const res = await fetch(`/api/users/${internId}/intern-onboarding`, {
        method: 'PATCH',
        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(extra.rejectionReason ? { rejectionReason: extra.rejectionReason } : {}),
          ...(extra.feeOverrideINR !== undefined && extra.feeOverrideINR !== '' ? { feeOverrideINR: extra.feeOverrideINR } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        await refreshMembers();
        setOnboardingModal({ open: false, member: null, status: 'approved', feeOverrideINR: '', rejectionReason: '' });
        setSuccessMessage(`Intern onboarding ${nextStatus}`);
        setTimeout(() => setSuccessMessage(''), 8000);
      } else {
        setErrorMessage(data.message || 'Failed to update onboarding status');
        setTimeout(() => setErrorMessage(''), 8000);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to update onboarding status');
      setTimeout(() => setErrorMessage(''), 8000);
    } finally {
      setOnboardingUpdatingFor(null);
    }
  };


  const handleAddClient = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    try {
      const isEdit = !!editingClientId;
      const url = isEdit ? `/api/clients/${editingClientId}` : '/api/clients';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(clientData),
      });
      const data = await res.json();
      if (res.ok) {
        if (isEdit) {
          setClients(clients.map(c => c._id === editingClientId ? (data?.client || (data?._id ? data : c)) : c));
          setSuccessMessage('Client updated successfully');
        } else {
          setSuccessMessage('Client added successfully');
        }
        setEditingClientId(null);
        setClientData({
          clientName: '',
          contactPerson: '',
          email: '',
          alternateEmail: '',
          phone: '',
          companyAddress: '',
          projectName: '',
          projectType: '',
          projectRequirements: '',
          projectDeadline: '',
          totalBudget: '',
          billingAddress: '',
          gstNumber: '',
          paymentTerms: '',
          paymentMethod: '',
          domainRegistrarLogin: '',
          webHostingLogin: '',
          logoAndBrandingFiles: '',
          content: '',
        });
        const fetchRes = await fetch('/api/clients', {
          headers: { 'x-auth-token': token },
        });
        const updatedClients = await fetchRes.json();
        if (fetchRes.ok) {
          setClients(updatedClients);
        }
        setTimeout(() => setSuccessMessage(''), 5000);
      } else {
        setErrorMessage(data.message || 'Failed to save client');
        setTimeout(() => setErrorMessage(''), 5000);
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage('Server error');
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  const handleEditClientClick = (client) => {
    setEditingClientId(client._id);
    setClientData({
      clientName: client.clientName || '',
      contactPerson: client.contactPerson || '',
      email: client.email || '',
      alternateEmail: client.alternateEmail || '',
      phone: client.phone || '',
      companyAddress: client.companyAddress || '',
      projectName: client.projectName || '',
      projectType: client.projectType || '',
      projectRequirements: client.projectRequirements || '',
      projectDeadline: client.projectDeadline ? client.projectDeadline.split('T')[0] : '',
      totalBudget: client.totalBudget || '',
      billingAddress: client.billingAddress || '',
      gstNumber: client.gstNumber || '',
      paymentTerms: client.paymentTerms || '',
      paymentMethod: client.paymentMethod || '',
      domainRegistrarLogin: client.domainRegistrarLogin || '',
      webHostingLogin: client.webHostingLogin || '',
      logoAndBrandingFiles: client.logoAndBrandingFiles || '',
      content: client.content || '',
    });
    // Scroll to form
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };


  const handleDeleteClient = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: 'DELETE',
        headers: {
          'x-auth-token': token,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setClients(clients.filter((client) => client._id !== id));
      }
      else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleShowPassword = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/clients/${id}/password`, {
        method: 'POST',
        headers: {
          'x-auth-token': token,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setClientPasswords({ ...clientPasswords, [id]: data.password });
      }
      else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleClientChange = (e) => {
    setClientData({ ...clientData, [e.target.name]: e.target.value });
  };

  const getProjectClientIds = (project) => {
    if (!project) return [];
    const list = [];
    const pushId = (c) => {
      const id = c?._id || c;
      if (id && !list.includes(String(id))) list.push(String(id));
    };
    pushId(project.associatedClient);
    if (Array.isArray(project.associatedClients)) {
      project.associatedClients.forEach(pushId);
    }
    return list;
  };

  const getProjectClientNames = (project) => {
    if (!project) return [];
    const seen = new Set();
    const names = [];
    const pushClient = (c) => {
      if (!c) return;
      const id = String(c._id || c);
      if (seen.has(id)) return;
      seen.add(id);
      if (typeof c === 'object' && c.clientName) {
        names.push(c.clientName);
      } else {
        const matched = clients.find((item) => String(item._id) === id);
        if (matched?.clientName) names.push(matched.clientName);
      }
    };
    pushClient(project.associatedClient);
    if (Array.isArray(project.associatedClients)) {
      project.associatedClients.forEach(pushClient);
    }
    return names;
  };

  const handleProjectChange = (e) => {
    const { name, value } = e.target;
    if (name === 'clientType' && value !== 'client') {
      setProjectData({
        ...projectData,
        clientType: value,
        associatedClient: '',
        associatedClients: [],
      });
      return;
    }
    setProjectData({ ...projectData, [name]: value });
  };

  const handleProjectClientToggle = (clientId) => {
    setProjectData((prev) => {
      const idStr = String(clientId);
      const current = Array.isArray(prev.associatedClients) ? prev.associatedClients.map(String) : [];
      const exists = current.includes(idStr);
      const nextClients = exists ? current.filter((id) => id !== idStr) : [...current, idStr];
      const nextPrimary =
        prev.associatedClient && nextClients.includes(String(prev.associatedClient))
          ? prev.associatedClient
          : nextClients[0] || '';
      return {
        ...prev,
        associatedClients: nextClients,
        associatedClient: nextPrimary,
      };
    });
  };

  const handleAddProject = async (e) => {
    e.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');
    if (
      projectData.clientType === 'client' &&
      (!Array.isArray(projectData.associatedClients) || projectData.associatedClients.length === 0) &&
      !projectData.associatedClient
    ) {
      setErrorMessage('Please assign at least one client for a Client Project.');
      return;
    }
    const token = localStorage.getItem('token');
    try {
      const url = editingProjectId ? `/api/projects/${editingProjectId}` : '/api/projects';
      const method = editingProjectId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(projectData),
      });
      const data = await res.json();
      if (res.ok) {
        if (editingProjectId) {
          setProjects(projects.map(p => p._id === editingProjectId ? data : p));
          setEditingProjectId(null);
          setSuccessMessage('Project updated successfully!');
        } else {
          setProjects([...projects, data]);
          setSuccessMessage('Project added successfully!');
        }
        setProjectData({
          projectName: '',
          projectType: '',
          projectDescription: '',
          totalBudget: '',
          projectDeadline: '',
          clientType: 'non-client',
          associatedClient: '',
          associatedClients: [],
          monthlyMaintenanceCharge: '',
        });
        setTimeout(() => setSuccessMessage(''), 5000);
      } else {
        setErrorMessage(data.message || 'Failed to save project');
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(err.message || 'Failed to save project');
    }
  };

  const handleEditProjectClick = (project) => {
    const assignedIds = getProjectClientIds(project);
    setEditingProjectId(project._id);
    setProjectData({
      projectName: project.projectName || '',
      projectType: project.projectType || '',
      projectDescription: project.projectDescription || '',
      totalBudget: project.totalBudget || '',
      projectDeadline: project.projectDeadline ? project.projectDeadline.split('T')[0] : '',
      clientType: project.clientType || 'non-client',
      associatedClient: project.associatedClient?._id || project.associatedClient || assignedIds[0] || '',
      associatedClients: assignedIds,
      monthlyMaintenanceCharge: project.monthlyMaintenanceCharge || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteProject = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: 'DELETE',
        headers: {
          'x-auth-token': token,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setProjects(projects.filter((project) => project._id !== id));
      } else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleBillChange = (e) => {
    setBillData({ ...billData, [e.target.name]: e.target.value });
  };

  const handleResourceChange = (e) => {
    setResourceData({ ...resourceData, [e.target.name]: e.target.value });
  };

  const handleResourceDocumentChange = (e) => {
    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
    if (file) {
      const maxSize = 4 * 1024 * 1024; // 4MB limit for Vercel
      if (file.size > maxSize) {
        alert('File size must be less than 4MB');
        e.target.value = '';
        setResourceDocumentFile(null);
        return;
      }
    }
    setResourceDocumentFile(file);
  };

  const handleResourceInternToggle = (internId) => {
    setResourceData((current) => {
      const alreadySelected = current.assignedInterns.includes(internId);
      return {
        ...current,
        assignedInterns: alreadySelected
          ? current.assignedInterns.filter((id) => id !== internId)
          : [...current.assignedInterns, internId],
      };
    });
  };

  const handlePresentationTopicChange = (e) => {
    setPresentationTopicData({ ...presentationTopicData, [e.target.name]: e.target.value });
  };

  const handleGroupMeetingChange = (e) => {
    setGroupMeetingData({ ...groupMeetingData, [e.target.name]: e.target.value });
  };

  const handleGroupMeetingInternToggle = (internId) => {
    setGroupMeetingData((current) => {
      const alreadySelected = current.invitedInterns.includes(internId);
      return {
        ...current,
        invitedInterns: alreadySelected
          ? current.invitedInterns.filter((id) => id !== internId)
          : [...current.invitedInterns, internId],
      };
    });
  };

  const handleGenerateBillDescription = async () => {
    if (!billData.client || !billData.amount) {
      alert('Please select a client and enter an amount first.');
      return;
    }

    const selectedClient = clients.find(c => c._id === billData.client);
    if (!selectedClient) {
      alert('Selected client not found.');
      return;
    }

    try {
      const token = localStorage.getItem('token');

      // Find the last bill for the client
      const clientBills = bills.filter(b => (b.client?._id || b.client) === billData.client);
      const lastBill = clientBills.length > 0
        ? clientBills.reduce((latest, current) => new Date(latest.billDate) > new Date(current.billDate) ? latest : current)
        : null;
      const lastBillDate = lastBill ? new Date(lastBill.billDate) : null;

      // Fetch tasks for the client
      const tasksRes = await fetch(`/api/tasks?clientId=${billData.client}`, {
        headers: { 'x-auth-token': token },
      });
      if (!tasksRes.ok) {
        throw new Error('Failed to fetch tasks');
      }
      const tasks = await tasksRes.json();

      // Filter completed tasks since the last bill
      const completedTasks = tasks.filter(task => {
        const normalizedStatus = String(task.status || '').trim().toLowerCase();
        const isCompleted = normalizedStatus === 'done' || normalizedStatus === 'completed';
        if (!isCompleted || !task.completedAt) {
          return false;
        }
        if (lastBillDate) {
          return new Date(task.completedAt) > lastBillDate;
        }
        return true; // Include all completed tasks if no previous bill
      });

      const completedTaskTitles = completedTasks.map(task => task.title || task.task_title).filter(Boolean);

      const selectedProjectObj = billData.project
        ? projects.find((p) => p._id === billData.project)
        : null;

      const res = await fetch('/api/generate-bill-description', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({
          clientName: selectedClient.clientName,
          projectName: selectedProjectObj?.projectName || selectedClient.projectName || 'Project',
          amount: billData.amount,
          tasks: completedTaskTitles,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to generate description');
      }

      const { description } = await res.json();
      setBillData({ ...billData, description });
    } catch (err) {
      console.error(err);
      alert(`Failed to generate description. ${err.message}`);
    }
  };

  const resolveBillContext = (bill, clientOverride = null, projectOverrideName = '') => {
    const clientData =
      clientOverride ||
      clients.find((c) => c._id === (bill?.client?._id || bill?.client)) ||
      (typeof bill?.client === 'object' ? bill.client : null);
    const projectDetails = bill?.project
      ? projects.find((p) => p._id === (bill.project._id || bill.project))
      : null;
    const projectName =
      projectOverrideName ||
      bill?.project?.projectName ||
      projectDetails?.projectName ||
      clientData?.projectName ||
      'Nexbyte Core Project';
    return { clientData, projectName };
  };

  const buildBillPdfBlob = async ({ bill, clientData, projectName, items }) => {
    if (typeof window === 'undefined' || typeof window.html2pdf !== 'function') {
      return null;
    }
    const invoiceContent = buildCenteredBrandCrestInvoiceHtml({
      bill,
      client: clientData,
      projectName,
      items: items || bill?.items,
    });
    const element = document.createElement('div');
    element.innerHTML = invoiceContent;
    const opt = {
      margin: 0,
      filename: `invoice_${bill._id}.pdf`,
      image: { type: 'jpeg', quality: 0.94 },
      html2canvas: { scale: 2, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    };
    const worker = window.html2pdf().from(element).set(opt);
    return worker.outputPdf('blob');
  };

  const blobToBase64 = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to encode invoice PDF'));
      reader.readAsDataURL(blob);
    });

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const emailBillWithRenderedPdf = async ({
    bill,
    clientData,
    projectName,
    items,
    subject,
    introText,
    downloadCopy = false,
  }) => {
    const token = localStorage.getItem('token');
    const resolved =
      clientData && projectName
        ? { clientData, projectName }
        : resolveBillContext(bill, clientData, projectName);

    let pdfBlob = null;
    let invoicePdfBase64 = '';
    try {
      pdfBlob = await buildBillPdfBlob({
        bill,
        clientData: resolved.clientData,
        projectName: resolved.projectName,
        items: items || bill?.items,
      });
      if (pdfBlob) {
        invoicePdfBase64 = await blobToBase64(pdfBlob);
      }
    } catch (pdfErr) {
      console.warn('Browser html2pdf generation failed, server fallback will attach PDF:', pdfErr);
    }

    if (downloadCopy && pdfBlob) {
      triggerBlobDownload(pdfBlob, `invoice_${bill._id}.pdf`);
    }

    const res = await fetch(`/api/bills/${bill._id}/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-auth-token': token,
      },
      body: JSON.stringify({
        ...(subject ? { subject } : {}),
        ...(introText ? { introText } : {}),
        ...(invoicePdfBase64 ? { invoicePdfBase64 } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Failed to send invoice email');
    }
    return data;
  };

  const handleAddBill = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      const formData = new FormData();
      formData.append('client', billData.client);
      if (billData.project) formData.append('project', billData.project);
      formData.append('amount', billData.amount);
      formData.append('dueDate', billData.dueDate);
      if (billData.description) formData.append('description', billData.description);
      formData.append('status', billData.status);
      if (billInvoiceFile) {
        formData.append('invoiceFile', billInvoiceFile);
      } else {
        formData.append('deferEmail', 'true');
      }

      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: {
          'x-auth-token': token,
        },
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        if (!billInvoiceFile) {
          try {
            const { clientData, projectName } = resolveBillContext(data);
            await emailBillWithRenderedPdf({
              bill: data,
              clientData,
              projectName,
              subject: `Invoice Generated - ${projectName}`,
              introText: 'A new invoice has been generated for your project.',
            });
            setSuccessMessage('Bill added & exact invoice PDF emailed to client.');
          } catch (mailErr) {
            setErrorMessage(`Bill saved, but email failed: ${mailErr.message}`);
          }
        } else if (data.emailSent === false && data.emailError) {
          setErrorMessage(`Bill saved, but email failed: ${data.emailError}`);
        } else {
          setSuccessMessage(
            `Bill added! Invoice (${data.attachmentCount ?? 1} attachment) emailed to client.`
          );
        }

        setBills([...bills, data]);
        setBillData({
          client: '',
          project: '',
          amount: '',
          dueDate: '',
          description: '',
          status: 'Unpaid',
        });
        setBillInvoiceFile(null);
        const fetchRes = await fetch('/api/bills', {
          headers: { 'x-auth-token': token },
        });
        const updatedBills = await fetchRes.json();
        if (fetchRes.ok) {
          setBills(updatedBills);
        }
      } else {
        setErrorMessage(data.message || 'Failed to add bill');
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(err.message || 'Failed to add bill');
    }
  };

  const handleAddResource = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');

    try {
      let documentUrl = '';
      
      // Upload document if a file is selected
      if (resourceDocumentFile) {
        const formData = new FormData();
        formData.append('document', resourceDocumentFile);
        
        const uploadRes = await fetch('/api/resources/upload-document', {
          method: 'POST',
          headers: {
            'x-auth-token': token,
          },
          body: formData,
        });
        
        if (!uploadRes.ok) {
          let errorMessage = 'Failed to upload document';
          try {
            const uploadData = await uploadRes.json();
            errorMessage = uploadData.message || errorMessage;
          } catch (e) {
            errorMessage = uploadRes.statusText || errorMessage;
          }
          setErrorMessage(errorMessage);
          return;
        }
        
        const uploadData = await uploadRes.json();
        documentUrl = uploadData.url;
      }

      const resourcePayload = {
        ...resourceData,
        document: documentUrl,
      };

      const res = await fetch('/api/resources', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(resourcePayload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Failed to add resource');
        return;
      }

      setResources((currentResources) => [data, ...currentResources]);
      setResourceData({
        title: '',
        description: '',
        url: '',
        type: 'documentation',
        category: 'general',
        difficulty: 'beginner',
        tags: '',
        assignmentMode: 'all',
        assignedInterns: [],
        document: '',
      });
      setResourceDocumentFile(null);
      setSuccessMessage('Resource added successfully.');
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to add resource.');
    }
  };

  const handleDeleteResource = async (id) => {
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const res = await fetch(`/api/resources/${id}`, {
        method: 'DELETE',
        headers: {
          'x-auth-token': token,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Failed to delete resource');
        return;
      }

      setResources((currentResources) => currentResources.filter((resource) => resource._id !== id));
      setSuccessMessage('Resource deleted successfully.');
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to delete resource.');
    }
  };

  const handleAddPresentationTopic = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const res = await fetch('/api/presentation-topics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(presentationTopicData),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Failed to assign presentation topic');
        return;
      }

      setPresentationTopics((currentTopics) => [data, ...currentTopics]);
      setPresentationTopicData({
        internId: '',
        title: '',
        description: '',
        dueDate: '',
      });
      setSuccessMessage('Presentation topic assigned successfully.');
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to assign presentation topic.');
    }
  };

  const handleAddGroupMeeting = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const payload = {
        ...groupMeetingData,
        scheduledAt: new Date(groupMeetingData.scheduledAt).toISOString(),
        durationMinutes: Number(groupMeetingData.durationMinutes) || 60,
        invitedInterns: groupMeetingData.audience === 'selected' ? groupMeetingData.invitedInterns : [],
      };

      const res = await fetch('/api/group-meetings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Failed to schedule group meet');
        return;
      }

      setGroupMeetings((currentMeetings) => [data, ...currentMeetings]);
      setGroupMeetingData({
        title: '',
        description: '',
        meetLink: '',
        scheduledAt: '',
        durationMinutes: 60,
        audience: 'all',
        invitedInterns: [],
      });
      setSuccessMessage('Group meet scheduled and email notifications sent.');
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to schedule group meet.');
    }
  };

  const handleClientMeetingChange = (e) => {
    const { name, value } = e.target;
    setClientMeetingData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'client' ? { project: '' } : {}),
    }));
  };

  const handleAddClientMeeting = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');

    try {
      const payload = {
        ...clientMeetingData,
        scheduledAt: new Date(clientMeetingData.scheduledAt).toISOString(),
        durationMinutes: Number(clientMeetingData.durationMinutes) || 45,
      };

      const res = await fetch('/api/client-meetings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Failed to schedule client meeting');
        return;
      }

      setClientMeetings((prev) => [data, ...prev]);
      setClientMeetingData({
        client: '',
        project: '',
        title: '',
        description: '',
        meetLink: '',
        scheduledAt: '',
        durationMinutes: 45,
      });

      if (data.emailResult?.success) {
        setSuccessMessage(
          `Client Google Meet scheduled & full meeting details shared with ${data.client?.email || 'client'}.`
        );
      } else {
        setSuccessMessage('Client meeting saved (email delivery failed: check SMTP settings).');
        if (data.emailResult?.error) {
          setErrorMessage(`Email failed: ${data.emailResult.error}`);
        }
      }
    } catch (err) {
      console.error(err);
      setErrorMessage('Failed to schedule client meeting.');
    }
  };

  const handleResendClientMeeting = async (meetingId) => {
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      setResendingClientMeetId(meetingId);
      const res = await fetch(`/api/client-meetings/${meetingId}/resend`, {
        method: 'POST',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to resend meeting invite');
      }
      setClientMeetings((prev) =>
        prev.map((m) => (m._id === meetingId ? { ...m, emailSent: true } : m))
      );
      setSuccessMessage(data.message || 'Meeting invite resent to client.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to resend meeting invite');
    } finally {
      setResendingClientMeetId(null);
    }
  };

  const handleSendClientMeetingReminder = async (meetingId) => {
    const note = window.prompt(
      'Optional reminder note for client (leave blank for standard reminder, or Cancel to abort):',
      ''
    );
    if (note === null) return;
    const token = localStorage.getItem('token');
    setSuccessMessage('');
    setErrorMessage('');
    try {
      setSendingReminderMeetId(meetingId);
      const res = await fetch(`/api/client-meetings/${meetingId}/send-reminder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ note: note.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to send meeting reminder email');
      }
      setClientMeetings((prev) =>
        prev.map((m) =>
          m._id === meetingId
            ? {
                ...m,
                emailSent: true,
                reminderCount: data.reminderCount ?? Number(m.reminderCount || 0) + 1,
                lastReminderSentAt: data.lastReminderSentAt || new Date().toISOString(),
              }
            : m
        )
      );
      setSuccessMessage(data.message || 'Meeting reminder email sent to client.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to send meeting reminder email');
    } finally {
      setSendingReminderMeetId(null);
    }
  };

  const handleDeleteClientMeeting = async (meetingId) => {
    if (!window.confirm('Delete this scheduled client meeting?')) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/client-meetings/${meetingId}`, {
        method: 'DELETE',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to delete client meeting');
      }
      setClientMeetings((prev) => prev.filter((m) => m._id !== meetingId));
      setSuccessMessage('Client meeting removed.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete client meeting');
    }
  };

  const handleSendBillEmail = async (bill) => {
    setSuccessMessage('');
    setErrorMessage('');
    try {
      setSendingBillEmailFor(bill._id);
      const { clientData, projectName } = resolveBillContext(bill);
      const data = await emailBillWithRenderedPdf({
        bill,
        clientData,
        projectName,
      });
      setSuccessMessage(data.message || 'Exact invoice PDF sent to client.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to send invoice email');
    } finally {
      setSendingBillEmailFor(null);
    }
  };

  const handleMarkAsPaid = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/bills/${id}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-auth-token': token,
          },
          body: JSON.stringify({ status: 'Paid', deferEmail: true }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        try {
          const { clientData, projectName } = resolveBillContext(data);
          if (clientData?.email) {
            await emailBillWithRenderedPdf({
              bill: data,
              clientData,
              projectName,
              subject: `Updated Invoice (Paid) - ${projectName}`,
              introText: 'Your invoice status has been updated to <strong>Paid</strong>.',
            });
          }
        } catch (mailErr) {
          console.warn('Could not email Paid invoice:', mailErr);
        }
        const fetchRes = await fetch('/api/bills', {
          headers: { 'x-auth-token': token },
        });
        const updatedBills = await fetchRes.json();
        if (fetchRes.ok) {
          setBills(updatedBills);
        }
      } else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePaymentNotDone = async (id) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/bills/${id}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-auth-token': token,
          },
          body: JSON.stringify({ status: 'Unpaid', paidAmount: 0 }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        const fetchRes = await fetch('/api/bills', {
          headers: { 'x-auth-token': token },
        });
        const updatedBills = await fetchRes.json();
        if (fetchRes.ok) {
          setBills(updatedBills);
        }
      } else {
        console.error(data.message);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) {
      return 'N/A';
    }
    const dateParts = dateString.split('T')[0].split('-');
    const date = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);
    return date.toLocaleDateString();
  };

  const handleDownloadBill = async (bill) => {
    if (!bill.client) {
      alert('Client data is not available for this bill.');
      return;
    }
    const { clientData, projectName } = resolveBillContext(bill);
    if (!clientData) {
      alert('Full client data not found for this bill.');
      return;
    }
    const pdfBlob = await buildBillPdfBlob({
      bill,
      clientData,
      projectName,
      items: bill.items,
    });
    if (pdfBlob) {
      triggerBlobDownload(pdfBlob, `invoice_${bill._id}.pdf`);
    }
  };

  const handleRegenerateBillPdf = async (bill) => {
    if (!bill.client) {
      alert('Client data is not available for this bill.');
      return;
    }
    const { clientData, projectName } = resolveBillContext(bill);
    if (!clientData) {
      alert('Full client data not found for this bill.');
      return;
    }
    try {
      setRegeneratingBillId(bill._id);
      const pdfBlob = await buildBillPdfBlob({
        bill,
        clientData,
        projectName,
        items: bill.items,
      });
      if (!pdfBlob) {
        throw new Error('Could not generate PDF in browser.');
      }
      const formData = new FormData();
      formData.append('invoiceFile', pdfBlob, `invoice_${bill._id}_${Date.now()}.pdf`);
      const res = await fetch(`/api/bills/${bill._id}/upload`, {
        method: 'POST',
        headers: {
          'x-auth-token': localStorage.getItem('token'),
        },
        body: formData,
      });
      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to save regenerated invoice');
      }
      setBills((prev) =>
        prev.map((b) => (b._id === bill._id ? { ...b, invoiceFile: updated.invoiceFile } : b))
      );
      alert('Invoice regenerated and saved with new template (No email sent).');
    } catch (err) {
      alert(err.message || 'Failed to regenerate invoice PDF');
    } finally {
      setRegeneratingBillId(null);
    }
  };

  const handleApprovePayment = async (billId, paymentId) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/bills/${billId}/approve-payment`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ paymentId, deferEmail: true }),
      });
      const updatedBill = await res.json();
      if (res.ok) {
        setBills(bills.map(b => b._id === billId ? updatedBill : b));
        try {
          const { clientData, projectName } = resolveBillContext(updatedBill);
          if (clientData?.email) {
            await emailBillWithRenderedPdf({
              bill: updatedBill,
              clientData,
              projectName,
              subject: `Payment Approved & Updated Invoice - ${projectName}`,
              introText: 'Your payment has been verified and approved.',
            });
          }
        } catch (mailErr) {
          console.warn('Could not email approved invoice:', mailErr);
        }
      } else {
        throw new Error(updatedBill.message || 'Failed to approve payment');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRejectPayment = async (billId, paymentId) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/bills/${billId}/reject-payment`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ paymentId }),
      });
      const updatedBill = await res.json();
      if (res.ok) {
        setBills(bills.map(b => b._id === billId ? updatedBill : b));
      } else {
        throw new Error(updatedBill.message || 'Failed to reject payment');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownloadSrs = (project) => {
    if (!project || !project.srsDocument) {
      alert('SRS document is not available for this project.');
      return;
    }
    window.open(project.srsDocument, '_blank');
  };



  const handleShowInternReport = async (internId) => {
    setSelectedInternForReport(internId);
    setReportLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/users/intern-report/${internId}`, {
        headers: {
          'x-auth-token': token,
        },
      });
      if (res.ok) {
        const reportData = await res.json();
        setInternReport(reportData);
        setShowInternReport(true);
      } else {
        console.error("Failed to fetch intern report");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setReportLoading(false);
    }
  };

  const closeInternReport = () => {
    setShowInternReport(false);
    setSelectedInternForReport(null);
    setInternReport(null);
  };

  const handleSrsChange = (e) => {
    setLocalSrsData({ ...localSrsData, [e.target.name]: e.target.value });
  };

  const handleGenerateSrs = (e) => {
    e.preventDefault();
    const selectedClient = clients.find(client => client._id === selectedClientId);
    const fullSrsData = {
      ...localSrsData,
      client: selectedClient,
    };
    setSrsFullData(fullSrsData);
    navigate('/srs-generator');
  };

  const handleClientSelect = (clientId) => {
    setSelectedClientId(clientId);
    const selectedClient = clients.find(client => client._id === clientId);
    if (selectedClient) {
      setLocalSrsData({
        projectName: selectedClient.projectName || '',
        projectDescription: selectedClient.projectRequirements || '',
        projectRequirements: selectedClient.projectRequirements || '',
        targetAudience: '',
        functionalRequirements: '',
        nonFunctionalRequirements: '',
      });
    }
  };

  const handleShowTracker = async (client) => {
    setSelectedClientForTracker(client);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/clients/${client._id}/milestone`, {
        headers: {
          'x-auth-token': token,
        },
      });
      if (res.ok) {
        const clientWithMilestone = await res.json();
        setMilestone(clientWithMilestone.milestone);
        setIsTrackerModalOpen(true);
      } else {
        console.error("Failed to fetch milestone");
      }
    } catch (err) {
      console.error(err);
    }
  };

  

  const handleUpdateProjectMilestone = async (projectId, milestone) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/projects/${projectId}/milestone`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify({ milestone })
      });
      if (res.ok) {
        setSuccessMessage('Milestone updated');
        setTimeout(() => setSuccessMessage(''), 3000);
        const fetchRes = await fetch('/api/projects', { headers: { 'x-auth-token': token } });
        const updatedProjects = await fetchRes.json();
        if (fetchRes.ok) setProjects(updatedProjects);
      }
    } catch(err) { console.error(err); }
  };

  const handleUploadSrs = async (projectId, file) => {
    if (!file) return;
    try {
      setSuccessMessage('Uploading SRS...');
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('srsFile', file);
      const res = await fetch(`/api/projects/${projectId}/srs`, {
        method: 'POST',
        headers: { 'x-auth-token': token },
        body: formData
      });
      if (res.ok) {
        setSuccessMessage('SRS Uploaded successfully');
        setTimeout(() => setSuccessMessage(''), 3000);
        const fetchRes = await fetch('/api/projects', { headers: { 'x-auth-token': token } });
        const updatedProjects = await fetchRes.json();
        if (fetchRes.ok) setProjects(updatedProjects);
      }
    } catch(err) { console.error(err); }
  };

  const handleUploadInvoice = async (billId, file) => {
    if (!file) return;
    try {
      setSuccessMessage('Uploading Invoice...');
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('invoiceFile', file);
      const res = await fetch(`/api/bills/${billId}/upload`, {
        method: 'POST',
        headers: { 'x-auth-token': token },
        body: formData
      });
      if (res.ok) {
        setSuccessMessage('Invoice Uploaded successfully');
        setTimeout(() => setSuccessMessage(''), 3000);
        const fetchRes = await fetch('/api/bills', { headers: { 'x-auth-token': token } });
        const updatedBills = await fetchRes.json();
        if (fetchRes.ok) setBills(updatedBills);
      }
    } catch(err) { console.error(err); }
  };

  const handleInvoiceGenChange = (e) => {
    setInvoiceGenData({ ...invoiceGenData, [e.target.name]: e.target.value });
  };

  const handleInvoiceItemChange = (id, field, value) => {
    setInvoiceGenData({
      ...invoiceGenData,
      items: invoiceGenData.items.map(item => item.id === id ? { ...item, [field]: value } : item)
    });
  };

  const handleAddInvoiceItem = () => {
    setInvoiceGenData({
      ...invoiceGenData,
      items: [...invoiceGenData.items, { id: Date.now(), description: '', amount: 0 }]
    });
  };

  const handleRemoveInvoiceItem = (id) => {
    if (invoiceGenData.items.length === 1) return;
    setInvoiceGenData({
      ...invoiceGenData,
      items: invoiceGenData.items.filter(item => item.id !== id)
    });
  };

  const handleGenerateAndSaveInvoice = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    
    const totalAmount = invoiceGenData.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const combinedDescription = invoiceGenData.items.map(i => i.description).join(', ');

    try {
      const normalizedItems = invoiceGenData.items.map((item) => ({
        description: item.description,
        amount: Number(item.amount || 0),
      }));
      const resolvedPaidAmount =
        invoiceGenData.status === 'Paid'
          ? totalAmount
          : Number(invoiceGenData.paidAmount || 0);

      const payload = {
        client: invoiceGenData.client,
        project: invoiceGenData.project || null,
        amount: totalAmount,
        paidAmount: resolvedPaidAmount,
        currentPaid: resolvedPaidAmount,
        dueDate: invoiceGenData.dueDate,
        status: invoiceGenData.status,
        description: combinedDescription,
        items: normalizedItems,
        otherDetails: invoiceGenData.otherDetails,
        deferEmail: true,
      };

      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(payload),
      });

      const savedBill = await res.json();
      if (!res.ok) {
        throw new Error(savedBill.message || 'Failed to save bill');
      }

      const clientDetails = clients.find(c => c._id === invoiceGenData.client);
      const projectDetails = projects.find(p => p._id === invoiceGenData.project);
      const projectName = projectDetails?.projectName || clientDetails?.projectName || 'Nexbyte Core Project';

      setSuccessMessage('Invoice saved, downloading & emailing exact PDF...');
      try {
        const mailResp = await emailBillWithRenderedPdf({
          bill: savedBill,
          clientData: clientDetails,
          projectName,
          items: normalizedItems,
          subject: `Invoice Generated - ${projectName}`,
          introText: 'A new invoice has been generated for your project.',
          downloadCopy: true,
        });
        setSuccessMessage(
          mailResp.message || 'Exact invoice PDF downloaded and emailed to client!'
        );
      } catch (mailErr) {
        setErrorMessage(`Invoice saved & downloaded, but email failed: ${mailErr.message}`);
      }

      setTimeout(() => setSuccessMessage(''), 5000);
      
      setInvoiceGenData({
        client: '', project: '', dueDate: '', status: 'Unpaid', paidAmount: 0,
        items: [{ id: Date.now(), description: '', amount: 0 }],
        otherDetails: '',
      });

    } catch (err) {
      console.error(err);
      setErrorMessage(err.message);
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  console.log('Bills:', bills);
  return (
    <div className="admin-container">
      <Sidebar />
      <div className="main-content">
        <div className="card">
          <h1>Admin Dashboard</h1>
          {successMessage && <div className="success-message">{successMessage}</div>}
          {errorMessage && <div className="error-message" style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '10px', borderRadius: '5px', marginBottom: '20px', border: '1px solid #fecaca' }}>{errorMessage}</div>}
          {location.pathname === '/admin/leads' && (
            <div>
              <h2>Leads & Bookings CRM</h2>
              <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                <select
                  value={leadTypeFilter}
                  onChange={(e) => setLeadTypeFilter(e.target.value)}
                  style={{ maxWidth: '200px' }}
                >
                  <option value="all">All Types</option>
                  <option value="call_booking">Call Bookings</option>
                  <option value="quote_request">Quote Requests</option>
                  <option value="inquiry">General Inquiries</option>
                </select>
                <select
                  value={leadStatusFilter}
                  onChange={(e) => setLeadStatusFilter(e.target.value)}
                  style={{ maxWidth: '200px' }}
                >
                  <option value="all">All Statuses</option>
                  <option value="new">New</option>
                  <option value="call_booked">Call Booked</option>
                  <option value="proposal_sent">Proposal Sent</option>
                  <option value="converted">Converted</option>
                  <option value="closed">Closed</option>
                </select>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    exportToCsv(
                      'nexbyte_leads.csv',
                      ['Name', 'Email', 'Mobile', 'Type', 'Status', 'Date', 'Message'],
                      leads.map((l) => [l.name, l.email, l.mobile, l.leadType || 'inquiry', l.leadStatus || 'new', new Date(l.date).toISOString(), l.message])
                    )
                  }
                >
                  Export CSV
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Lead</th>
                    <th>Type</th>
                    <th>Details</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {leads
                    .filter((l) => (leadTypeFilter === 'all' ? true : (l.leadType || 'inquiry') === leadTypeFilter))
                    .filter((l) => (leadStatusFilter === 'all' ? true : (l.leadStatus || 'new') === leadStatusFilter))
                    .map((lead) => (
                      <tr key={lead._id}>
                        <td>
                          <strong>{lead.name}</strong>
                          <div style={{ fontSize: '0.85rem', opacity: 0.85 }}>{lead.email}</div>
                          <div style={{ fontSize: '0.8rem', opacity: 0.75 }}>{lead.mobile}</div>
                        </td>
                        <td>{lead.leadType || 'inquiry'}</td>
                        <td style={{ maxWidth: '340px', whiteSpace: 'pre-wrap', fontSize: '0.85rem' }}>
                          {lead.message}
                        </td>
                        <td>
                          <select
                            value={lead.leadStatus || 'new'}
                            onChange={(e) => handleUpdateLeadStatus(lead._id, e.target.value)}
                            disabled={leadUpdatingId === lead._id}
                          >
                            <option value="new">New</option>
                            <option value="call_booked">Call Booked</option>
                            <option value="proposal_sent">Proposal Sent</option>
                            <option value="converted">Converted</option>
                            <option value="closed">Closed</option>
                          </select>
                        </td>
                        <td>{new Date(lead.date).toLocaleDateString()}</td>
                        <td>
                          {lead.leadStatus !== 'converted' ? (
                            <button
                              onClick={() => handleConvertLeadToClient(lead._id)}
                              className="btn btn-success"
                              disabled={leadUpdatingId === lead._id}
                            >
                              {leadUpdatingId === lead._id ? 'Converting...' : 'Convert to Client'}
                            </button>
                          ) : (
                            <span style={{ color: '#10b981', fontWeight: 600 }}>Converted ✓</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/tickets' && (
            <div>
              <h2>Client Support Tickets</h2>
              <div style={{ display: 'grid', gap: '16px', marginTop: '14px' }}>
                {adminTickets.length > 0 ? adminTickets.map((t) => (
                  <div key={t._id} style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <h3 style={{ margin: 0 }}>{t.subject}</h3>
                        <small style={{ color: '#94a3b8' }}>
                          {t.client?.clientName || 'Client'} ({t.client?.email}) • {t.category} • Priority: {t.priority}
                        </small>
                      </div>
                      <select
                        value={t.status}
                        onChange={async (e) => {
                          const nextStatus = e.target.value;
                          const token = localStorage.getItem('token');
                          const res = await fetch(`/api/admin/tickets/${t._id}/status`, {
                            method: 'PATCH',
                            headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
                            body: JSON.stringify({ status: nextStatus }),
                          });
                          if (res.ok) {
                            const updated = await res.json();
                            setAdminTickets((prev) => prev.map((x) => (x._id === t._id ? updated : x)));
                          }
                        }}
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                    <div style={{ marginTop: '12px', display: 'grid', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
                      {(t.messages || []).map((m, idx) => (
                        <div key={idx} style={{ padding: '8px 12px', borderRadius: '8px', background: m.senderRole === 'admin' ? 'rgba(56, 189, 248, 0.14)' : '#0f172a', border: '1px solid #334155' }}>
                          <small style={{ color: '#94a3b8' }}>
                            <strong>{m.senderRole === 'admin' ? 'Admin' : m.senderName || 'Client'}</strong> • {new Date(m.createdAt).toLocaleString()}
                          </small>
                          <p style={{ margin: '4px 0 0' }}>{m.text}</p>
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <input
                        type="text"
                        placeholder="Write reply to client..."
                        value={adminTicketReplies[t._id] || ''}
                        onChange={(e) => setAdminTicketReplies((prev) => ({ ...prev, [t._id]: e.target.value }))}
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={async () => {
                          const text = (adminTicketReplies[t._id] || '').trim();
                          if (!text) return;
                          const token = localStorage.getItem('token');
                          const res = await fetch(`/api/client/tickets/${t._id}/reply`, {
                            method: 'POST',
                            headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
                            body: JSON.stringify({ text }),
                          });
                          if (res.ok) {
                            const updated = await res.json();
                            setAdminTickets((prev) => prev.map((x) => (x._id === t._id ? updated : x)));
                            setAdminTicketReplies((prev) => ({ ...prev, [t._id]: '' }));
                          }
                        }}
                      >
                        Send Reply
                      </button>
                    </div>
                  </div>
                )) : <p>No support tickets yet.</p>}
              </div>
            </div>
          )}

          {location.pathname === '/admin/blogs' && (
            <div>
              <h2>Engineering Blog Publisher</h2>
              <div className="form-container">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const token = localStorage.getItem('token');
                    const res = await fetch('/api/admin/blogs', {
                      method: 'POST',
                      headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
                      body: JSON.stringify(blogForm),
                    });
                    const created = await res.json();
                    if (res.ok) {
                      setAdminBlogs((prev) => [created, ...prev]);
                      setBlogForm({ title: '', category: 'Engineering', excerpt: '', content: '', tags: '', readTime: '4 min read' });
                      setSuccessMessage('Blog post published!');
                    } else {
                      setErrorMessage(created.message || 'Failed to publish post');
                    }
                  }}
                >
                  <h3>Publish New Article</h3>
                  <input type="text" placeholder="Article Title" value={blogForm.title} onChange={(e) => setBlogForm({ ...blogForm, title: e.target.value })} required />
                  <input type="text" placeholder="Category (e.g., Architecture, AI Engineering)" value={blogForm.category} onChange={(e) => setBlogForm({ ...blogForm, category: e.target.value })} />
                  <input type="text" placeholder="Tags (comma-separated, e.g., React, Node.js)" value={blogForm.tags} onChange={(e) => setBlogForm({ ...blogForm, tags: e.target.value })} />
                  <input type="text" placeholder="Read Time (e.g., 4 min read)" value={blogForm.readTime} onChange={(e) => setBlogForm({ ...blogForm, readTime: e.target.value })} />
                  <textarea rows="2" placeholder="Short Excerpt" value={blogForm.excerpt} onChange={(e) => setBlogForm({ ...blogForm, excerpt: e.target.value })} required />
                  <textarea rows="6" placeholder="Full Article Content" value={blogForm.content} onChange={(e) => setBlogForm({ ...blogForm, content: e.target.value })} required />
                  <button type="submit" className="btn btn-primary">Publish Article</button>
                </form>
              </div>
              <h3>Published Articles ({adminBlogs.length})</h3>
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {adminBlogs.map((b) => (
                    <tr key={b._id}>
                      <td>{b.title}</td>
                      <td>{b.category}</td>
                      <td>{new Date(b.createdAt).toLocaleDateString()}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={async () => {
                            const token = localStorage.getItem('token');
                            const res = await fetch(`/api/admin/blogs/${b._id}`, {
                              method: 'DELETE',
                              headers: { 'x-auth-token': token },
                            });
                            if (res.ok) {
                              setAdminBlogs((prev) => prev.filter((x) => x._id !== b._id));
                            }
                          }}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/contacts' && (
            <div>
              <h2>Contact Messages</h2>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Mobile</th>
                    <th>Message</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((contact) => (
                    <tr key={contact._id}>
                      <td>{contact.name}</td>
                      <td>{contact.email}</td>
                      <td>{contact.mobile}</td>
                      <td>{contact.message}</td>
                      <td>{new Date(contact.date).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/messages' && (
            <div>
              <h2>Client Messages</h2>
              <table>
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Message</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {messages.map((message) => (
                    <tr key={message._id}>
                      <td>{message.client?.clientName || 'N/A'}</td>
                      <td>{message.message}</td>
                      <td>{new Date(message.date).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/members' && (
            <div>
              <h2>Manage Members</h2>
              <div className="form-container">
                <form onSubmit={handleAddMember}>
                  <h3>Add New Member</h3>
                  <input
                    type="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                    <option value="intern">Intern</option>
                  </select>
                  {role === 'intern' && (
                    <>
                      <label>Intern Type:</label>
                      <select value={internType} onChange={(e) => setInternType(e.target.value)}>
                        <option value="free">Free Intern (no money in no money out)</option>
                        <option value="stipend">Stipend Intern (Intern gets money based on growth)</option>
                      </select>
                      <label>Internship Start Date:</label>
                      <input
                        type="date"
                        placeholder="Internship Start Date"
                        value={internshipStartDate}
                        onChange={(e) => setInternshipStartDate(e.target.value)}
                        required
                      />
                      <label>Internship End Date:</label>
                      <input
                        type="date"
                        placeholder="Internship End Date"
                        value={internshipEndDate}
                        onChange={(e) => setInternshipEndDate(e.target.value)}
                        required
                      />
                      <label>Offer Acceptance Deadline:</label>
                      <input
                        type="date"
                        placeholder="Acceptance Date"
                        value={acceptanceDate}
                        onChange={(e) => setAcceptanceDate(e.target.value)}
                        required
                      />
                    </>
                  )}
                  <button type="submit" className="btn btn-primary">Add Member</button>
                </form>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0 }}>All Members</h3>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    exportToCsv(
                      'nexbyte_members.csv',
                      [
                        'Email',
                        'Role',
                        'InternType',
                        'Onboarding',
                        'Package',
                        'FeeINR',
                        'FeeStatus',
                        'StreakDays',
                        'PerformanceScore%',
                        'PayoutMultiplier%',
                        'UnpaidCredits',
                        'PaidCredits',
                        'TotalCredits',
                        'PayableAmountINR',
                        'PaidAmountINR',
                      ],
                      members.map((m) => {
                        const s = computeMemberPayoutSummary(m);
                        return [
                          m.email,
                          m.role,
                          m.internType || '',
                          m.internOnboardingStatus || '',
                          m.internPackageTitle || '',
                          m.internFeeAmountInINR ?? '',
                          m.internFeeStatus || '',
                          m.internCurrentStreak || 0,
                          s.score,
                          s.multiplierPercent,
                          s.unpaidCredits,
                          s.paidCredits,
                          s.totalCredits,
                          s.payableAmountInINR,
                          s.paidAmountInINR,
                        ];
                      })
                    )
                  }
                >
                  Export CSV
                </button>
              </div>
              <div className="iow-admin-card">
                <div className="iow-admin-title">Intern of the Week</div>
                <div className="iow-admin-row">
                  <span className="iow-admin-label">Current</span>
                  <span className="iow-admin-value">
                    {internOfWeekCurrent?.intern?.email ? internOfWeekCurrent.intern.email : 'Not set'}
                  </span>
                </div>
                <div className="iow-admin-actions">
                  <button
                    onClick={handleClearInternOfWeek}
                    className="btn btn-warning"
                    disabled={internOfWeekUpdatingFor === 'CLEAR'}
                  >
                    {internOfWeekUpdatingFor === 'CLEAR' ? 'Clearing...' : 'Clear This Week'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleSavePayoutConfig}
                className="iow-admin-card"
                style={{ marginTop: '14px', marginBottom: '16px', display: 'block' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <div className="iow-admin-title" style={{ marginBottom: '2px' }}>
                      Performance & Credit Payout Calculation
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#9ca3af' }}>
                      Performance Score is auto-calculated from task completion rate & time efficiency. Configure how total credits convert into payable ₹ amount.
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={savingPayoutConfig}>
                    {savingPayoutConfig ? 'Saving...' : 'Save Formula'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}>Calculation Mode</label>
                    <select
                      className="form-control"
                      value={payoutConfig.mode || 'percentage'}
                      onChange={(e) => setPayoutConfig((prev) => ({ ...prev, mode: e.target.value }))}
                    >
                      <option value="percentage">Direct Performance % (Credits × Rate × Perf%)</option>
                      <option value="tiers">Performance Tiers / Slabs</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}>1 Credit Base Value (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      className="form-control"
                      value={payoutConfig.creditRateInINR ?? 1}
                      onChange={(e) => setPayoutConfig((prev) => ({ ...prev, creditRateInINR: e.target.value }))}
                    />
                  </div>
                  {payoutConfig.mode !== 'tiers' && (
                    <>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}>
                          Min Qualifying Score % (&lt; = Not Payable)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="300"
                          className="form-control"
                          value={payoutConfig.minMultiplierPercent ?? 0}
                          onChange={(e) => setPayoutConfig((prev) => ({ ...prev, minMultiplierPercent: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}>Max Payout %</label>
                        <input
                          type="number"
                          min="0"
                          max="300"
                          className="form-control"
                          value={payoutConfig.maxMultiplierPercent ?? 100}
                          onChange={(e) => setPayoutConfig((prev) => ({ ...prev, maxMultiplierPercent: e.target.value }))}
                        />
                      </div>
                    </>
                  )}
                </div>

                {payoutConfig.mode === 'tiers' && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <strong style={{ fontSize: '0.85rem' }}>Performance Tiers (matched highest Min Score first)</strong>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        onClick={() =>
                          setPayoutConfig((prev) => ({
                            ...prev,
                            tiers: [...(prev.tiers || []), { minScore: 60, multiplierPercent: 80, label: 'Custom Tier' }],
                          }))
                        }
                      >
                        + Add Tier
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {(payoutConfig.tiers || []).map((tier, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr auto', gap: '8px', alignItems: 'center' }}>
                          <input
                            type="number"
                            min="0"
                            max="150"
                            className="form-control"
                            placeholder="Min Score %"
                            value={tier.minScore}
                            onChange={(e) =>
                              setPayoutConfig((prev) => ({
                                ...prev,
                                tiers: prev.tiers.map((t, i) => (i === idx ? { ...t, minScore: e.target.value } : t)),
                              }))
                            }
                          />
                          <input
                            type="number"
                            min="0"
                            max="300"
                            className="form-control"
                            placeholder="Payout %"
                            value={tier.multiplierPercent}
                            onChange={(e) =>
                              setPayoutConfig((prev) => ({
                                ...prev,
                                tiers: prev.tiers.map((t, i) => (i === idx ? { ...t, multiplierPercent: e.target.value } : t)),
                              }))
                            }
                          />
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Tier Label"
                            value={tier.label}
                            onChange={(e) =>
                              setPayoutConfig((prev) => ({
                                ...prev,
                                tiers: prev.tiers.map((t, i) => (i === idx ? { ...t, label: e.target.value } : t)),
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                            disabled={(payoutConfig.tiers || []).length <= 1}
                            onClick={() =>
                              setPayoutConfig((prev) => ({
                                ...prev,
                                tiers: prev.tiers.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </form>

              {successMessage && <p className="resource-message success">{successMessage}</p>}
              {errorMessage && <p className="resource-message error">{errorMessage}</p>}
              <table>
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Intern Type</th>
                    <th>Start Date</th>
                    <th>End Date</th>
                    <th>Acceptance Date</th>
                    <th>Payment</th>
                    <th>Performance (Auto)</th>
                    <th>Credits & Payout</th>
                    <th>Intern of Week</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => {
                    const summary = computeMemberPayoutSummary(member);
                    return (
                    <tr key={member._id}>
                      <td>{member.email}</td>
                      <td>{member.role}</td>
                      <td>
                        {member.role === 'intern' ? (
                          <>
                            {member.internType === 'free' ? 'Free' : 'Stipend'}
                            <div style={{ fontSize: '0.78rem', color: '#fbbf24' }}>
                              🔥 {member.internCurrentStreak || 0}d streak
                            </div>
                          </>
                        ) : 'N/A'}
                      </td>
                      <td>{member.role === 'intern' ? formatDate(member.internshipStartDate) : 'N/A'}</td>
                      <td>{member.role === 'intern' ? formatDate(member.internshipEndDate) : 'N/A'}</td>
                      <td>{formatDate(member.acceptanceDate)}</td>
                      <td>{formatPaymentStatus(member)}</td>
                      <td>
                        <div>
                          <strong>{summary.score}%</strong>{' '}
                          <span style={{ fontSize: '0.75rem', color: '#9ca3af' }}>({summary.tierLabel})</span>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#9ca3af' }}>
                          {summary.completedTasks}/{summary.totalTasks} tasks (Wt: {summary.weightedCompletionRate}%)
                        </div>
                        {summary.efficiencyRatio != null && (
                          <div style={{ fontSize: '0.74rem', color: '#9ca3af' }}>
                            Efficiency: {summary.efficiencyRatio}x
                          </div>
                        )}
                        {summary.totalPenalties > 0 && (
                          <div style={{ fontSize: '0.74rem', color: '#ef4444' }}>
                            Penalties: -{summary.totalPenalties} pts
                            {summary.totalReopens > 0 ? ` (${summary.totalReopens}x revert)` : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>
                          <strong style={{ color: !summary.isEligibleForPayout && summary.unpaidCredits > 0 ? '#ef4444' : undefined }}>
                            {!summary.isEligibleForPayout && summary.unpaidCredits > 0
                              ? `Not Payable (< ${summary.minThresholdPercent}%)`
                              : `Payable: ₹${summary.payableAmountInINR.toLocaleString('en-IN')}`}
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: summary.unpaidCredits > 0 ? '#d97706' : '#6b7280' }}>
                          Current: {summary.unpaidCredits.toLocaleString('en-IN')} cr ({summary.multiplierPercent}%)
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#059669' }}>
                          Paid: {summary.paidCredits.toLocaleString('en-IN')} cr (₹{summary.paidAmountInINR.toLocaleString('en-IN')})
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#9ca3af' }}>
                          Total Credits: {summary.totalCredits.toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td>
                        {member.role === 'intern' ? (
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600 }}>
                              {internOfWeekCurrent?.intern?._id === member._id ? 'Current • ' : ''}
                              Wins: {internOfWeekCountByInternId[member._id] ?? 0}
                            </span>
                            <button
                              onClick={() => handleSetInternOfWeek(member._id)}
                              className="btn btn-primary"
                              disabled={internOfWeekUpdatingFor === member._id}
                            >
                              {internOfWeekUpdatingFor === member._id ? 'Setting...' : 'Set'}
                            </button>
                          </div>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      <td>
                        <button onClick={() => handleDeleteMember(member._id)} className="btn btn-danger">Delete</button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ marginLeft: '6px' }}
                          onClick={() =>
                            setCreditModal({
                              open: true,
                              userId: member._id,
                              email: member.email,
                              currentCredits: Number(member.credits || 0),
                              type: 'adjustment',
                              amount: '',
                              reason: '',
                            })
                          }
                        >
                          Credits +/-
                        </button>
                        {summary.unpaidCredits > 0 && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ marginLeft: '6px' }}
                            disabled={!summary.isEligibleForPayout || payingCreditsFor === member._id}
                            title={
                              !summary.isEligibleForPayout
                                ? `Performance (${summary.score}%) must be >= ${summary.minThresholdPercent}% to pay credits`
                                : 'Mark all current credits as Paid and reset balance to 0'
                            }
                            onClick={() => handleMarkCreditsPaid(member)}
                          >
                            {payingCreditsFor === member._id
                              ? 'Paying...'
                              : !summary.isEligibleForPayout
                                ? `Not Payable (<${summary.minThresholdPercent}%)`
                                : `Pay Credits (₹${summary.payableAmountInINR.toLocaleString('en-IN')})`}
                          </button>
                        )}
                        {(member.role === 'intern' || member.role === 'user' || member.role === 'member') && (
                          <button onClick={() => handleShowInternReport(member._id)} className="btn btn-info">
                            {reportLoading && selectedInternForReport === member._id ? 'Loading...' : 'View Report'}
                          </button>
                        )}
                        {member.role === 'intern' && member.internResumeName && (
                          <button
                            onClick={() => handleViewInternCv(member)}
                            className="btn btn-secondary"
                            style={{ marginLeft: '6px' }}
                            title={member.aiSummary || member.internResumeName}
                          >
                            View CV{typeof member.aiMatchScore === 'number' ? ` (${member.aiMatchScore}%)` : ''}
                          </button>
                        )}
                        {member.role === 'intern' && member.internOnboardingStatus && member.internOnboardingStatus !== 'approved' && (
                          <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', marginLeft: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.8rem', color: '#fbbf24' }}>
                              Onboarding: {member.internOnboardingStatus}
                              {member.internPackageTitle ? ` (${member.internPackageTitle})` : ''}
                            </span>
                            {member.internOnboardingStatus === 'pending_review' && (
                              <>
                                <button
                                  onClick={() => openOnboardingModal(member, 'approved')}
                                  className="btn btn-success"
                                  disabled={onboardingUpdatingFor === member._id}
                                >
                                  {onboardingUpdatingFor === member._id ? 'Updating...' : 'Approve Onboarding'}
                                </button>
                                <button
                                  onClick={() => openOnboardingModal(member, 'rejected')}
                                  className="btn btn-danger"
                                  disabled={onboardingUpdatingFor === member._id}
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        )}
                        {member.role === 'intern' && member.internFeeStatus !== 'paid' && (
                          <button
                            onClick={() => handleSendInternPaymentReminder(member._id)}
                            className="btn btn-secondary"
                            disabled={paymentReminderSendingTo === member._id}
                          >
                            {paymentReminderSendingTo === member._id ? 'Sending...' : 'Send Payment Mail'}
                          </button>
                        )}
                        {member.role === 'intern' && (
                          <>
                            <input
                              type="text"
                              placeholder="Payment ref (optional)"
                              value={paymentReferenceByInternId[member._id] || ''}
                              onChange={(e) =>
                                setPaymentReferenceByInternId((prev) => ({ ...prev, [member._id]: e.target.value }))
                              }
                              style={{ marginLeft: '8px', maxWidth: '180px' }}
                            />
                            {member.internFeeStatus === 'paid' ? (
                              <button
                                onClick={() => handleUpdateInternPaymentStatus(member._id, 'unpaid')}
                                className="btn btn-warning"
                                disabled={paymentStatusUpdatingFor === member._id}
                              >
                                {paymentStatusUpdatingFor === member._id ? 'Updating...' : 'Mark Unpaid'}
                              </button>
                            ) : (
                              <button
                                onClick={() => handleUpdateInternPaymentStatus(member._id, 'paid')}
                                className="btn btn-success"
                                disabled={paymentStatusUpdatingFor === member._id}
                              >
                                {paymentStatusUpdatingFor === member._id ? 'Updating...' : 'Mark Paid'}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/clients' && (
            <div>
              <h2>Manage Clients</h2>
              <div className="form-container">
                <form onSubmit={handleAddClient}>
                  <h3>{editingClientId ? 'Edit Client' : 'Add New Client'}</h3>
                  <input type="text" name="clientName" placeholder="Client/Company Name" value={clientData.clientName} onChange={handleClientChange} required />
                  <input type="text" name="contactPerson" placeholder="Contact Person's Name" value={clientData.contactPerson} onChange={handleClientChange} required />
                  <input type="email" name="email" placeholder="Primary Email Address" value={clientData.email} onChange={handleClientChange} required />
                  <input type="email" name="alternateEmail" placeholder="Alternate Email Address (Optional)" value={clientData.alternateEmail} onChange={handleClientChange} />
                  <input type="text" name="phone" placeholder="Phone Number" value={clientData.phone} onChange={handleClientChange} />
                  <input type="text" name="companyAddress" placeholder="Company Address" value={clientData.companyAddress} onChange={handleClientChange} />
                  <input type="text" name="projectName" placeholder="Project Name / Scope Label (Optional for Co-Client / Finance)" value={clientData.projectName} onChange={handleClientChange} />
                  <input type="text" name="projectType" placeholder="Project Type" value={clientData.projectType} onChange={handleClientChange} />
                  <textarea name="projectRequirements" placeholder="Project Requirements" value={clientData.projectRequirements} onChange={handleClientChange}></textarea>
                  <input type="date" name="projectDeadline" placeholder="Project Deadline" value={clientData.projectDeadline} onChange={handleClientChange} />
                  <input type="number" name="totalBudget" placeholder="Total Budget" value={clientData.totalBudget} onChange={handleClientChange} />
                  <input type="number" name="monthlyMaintenanceCharge" placeholder="Monthly Maintenance Charge" value={clientData.monthlyMaintenanceCharge} onChange={handleClientChange} />
                  <input type="text" name="billingAddress" placeholder="Billing Address" value={clientData.billingAddress} onChange={handleClientChange} />
                  <input type="text" name="gstNumber" placeholder="GST Number" value={clientData.gstNumber} onChange={handleClientChange} />
                  <input type="text" name="paymentTerms" placeholder="Payment Terms" value={clientData.paymentTerms} onChange={handleClientChange} />
                  <input type="text" name="paymentMethod" placeholder="Payment Method" value={clientData.paymentMethod} onChange={handleClientChange} />
                  <input type="text" name="domainRegistrarLogin" placeholder="Domain Registrar Login" value={clientData.domainRegistrarLogin} onChange={handleClientChange} />
                  <input type="text" name="webHostingLogin" placeholder="Web Hosting Login" value={clientData.webHostingLogin} onChange={handleClientChange} />
                  <input type="text" name="logoAndBrandingFiles" placeholder="Logo and Branding Files (URL)" value={clientData.logoAndBrandingFiles} onChange={handleClientChange} />
                  <input type="text" name="content" placeholder="Content (URL)" value={clientData.content} onChange={handleClientChange} />
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="submit" className="btn btn-primary">{editingClientId ? 'Update Client' : 'Add Client'}</button>
                    {editingClientId && (
                      <button type="button" className="btn btn-secondary" onClick={() => {
                        setEditingClientId(null);
                        setClientData({
                          clientName: '', contactPerson: '', email: '', alternateEmail: '', phone: '',
                          companyAddress: '', projectName: '', projectType: '', projectRequirements: '',
                          projectDeadline: '', totalBudget: '', monthlyMaintenanceCharge: '', billingAddress: '', gstNumber: '',
                          paymentTerms: '', paymentMethod: '', domainRegistrarLogin: '', webHostingLogin: '',
                          logoAndBrandingFiles: '', content: ''
                        });
                      }}>Cancel Edit</button>
                    )}
                  </div>
                </form>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0 }}>All Clients</h3>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    exportToCsv(
                      'nexbyte_clients.csv',
                      ['ClientName', 'ContactPerson', 'Email', 'Phone', 'ProjectName', 'Milestone', 'TotalBudget'],
                      clients.map((c) => [c.clientName, c.contactPerson, c.email, c.phone || '', c.projectName || '', c.milestone || '', c.totalBudget || 0])
                    )
                  }
                >
                  Export CSV
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Client Name</th>
                    <th>Contact Person</th>
                    <th>Emails</th>
                    <th>Project Name</th>
                    <th>Password</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => (
                    <tr key={client._id}>
                      <td>{client.clientName}</td>
                      <td>{client.contactPerson}</td>
                      <td>
                        {client.email}
                        {client.alternateEmail ? <><br/><small>{client.alternateEmail}</small></> : null}
                      </td>
                      <td>{client.projectName}</td>
                      <td>
                        {clientPasswords[client._id] ? (
                          clientPasswords[client._id]
                        ) : (
                          <button onClick={() => handleShowPassword(client._id)} className="btn btn-secondary">Show Password</button>
                        )}
                      </td>
                      <td>
                        <button onClick={() => handleEditClientClick(client)} className="btn btn-warning" style={{ marginRight: '5px' }}>Edit</button>
                        <button onClick={() => handleDeleteClient(client._id)} className="btn btn-danger" style={{ marginRight: '5px' }}>Delete</button>
                        <button onClick={() => handleShowTracker(client)} className="btn btn-info">Show Tracker</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/projects' && (
            <div>
              <h2>Manage Projects</h2>
              <div className="form-container">
                <form onSubmit={handleAddProject}>
                  <h3>{editingProjectId ? 'Edit Project' : 'Add New Project'}</h3>
                  <input type="text" name="projectName" placeholder="Project Name" value={projectData.projectName} onChange={handleProjectChange} required />
                  <input type="text" name="projectType" placeholder="Project Type" value={projectData.projectType} onChange={handleProjectChange} />
                  <textarea name="projectDescription" placeholder="Project Description" value={projectData.projectDescription} onChange={handleProjectChange}></textarea>
                  <input type="number" name="totalBudget" placeholder="Total Budget" value={projectData.totalBudget} onChange={handleProjectChange} />
                  <input type="date" name="projectDeadline" placeholder="Project Deadline" value={projectData.projectDeadline} onChange={handleProjectChange} />
                  <select name="clientType" value={projectData.clientType} onChange={handleProjectChange} required>
                    <option value="non-client">Non-Client Project</option>
                    <option value="client">Client Project</option>
                  </select>
                  {projectData.clientType === 'client' && (
                    <>
                      <div style={{ marginBottom: '12px', padding: '12px', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#f8fafc' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                          <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                            Assign Clients / Co-Clients ({Array.isArray(projectData.associatedClients) ? projectData.associatedClients.length : 0} selected)
                          </strong>
                          <span style={{ fontSize: '0.78rem', color: '#475569' }}>
                            Checked clients get full access (SRS, Milestones, Deliverables, Bills &amp; Meetings) ONLY for this project.
                          </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '8px', maxHeight: '190px', overflowY: 'auto', padding: '4px 0' }}>
                          {clients.map((client) => {
                            const selectedIds = Array.isArray(projectData.associatedClients) ? projectData.associatedClients.map(String) : [];
                            const isChecked = selectedIds.includes(String(client._id));
                            return (
                              <label
                                key={client._id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '8px',
                                  padding: '8px 10px',
                                  borderRadius: '6px',
                                  border: isChecked ? '1px solid #0284c7' : '1px solid #e2e8f0',
                                  background: isChecked ? '#e0f2fe' : '#ffffff',
                                  cursor: 'pointer',
                                  fontSize: '0.86rem',
                                  color: '#0f172a',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleProjectClientToggle(client._id)}
                                  style={{ width: 'auto', margin: 0 }}
                                />
                                <span>
                                  <strong>{client.clientName}</strong>
                                  <span style={{ display: 'block', fontSize: '0.76rem', color: '#475569' }}>
                                    {client.email || client.projectName || 'Client Account'}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                          {clients.length === 0 && (
                            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>No client accounts found yet.</span>
                          )}
                        </div>
                      </div>
                      <input type="number" name="monthlyMaintenanceCharge" placeholder="Monthly Maintenance Charge" value={projectData.monthlyMaintenanceCharge} onChange={handleProjectChange} />
                    </>
                  )}
                  {errorMessage && location.pathname === '/admin/projects' && (
                    <p className="resource-message error">{errorMessage}</p>
                  )}
                  {successMessage && location.pathname === '/admin/projects' && (
                    <p className="resource-message success">{successMessage}</p>
                  )}
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="submit" className="btn btn-primary">{editingProjectId ? 'Update Project' : 'Add Project'}</button>
                    {editingProjectId && (
                      <button type="button" className="btn btn-secondary" onClick={() => {
                        setEditingProjectId(null);
                        setProjectData({
                          projectName: '', projectType: '', projectDescription: '', totalBudget: '',
                          projectDeadline: '', clientType: 'non-client', associatedClient: '', associatedClients: [], monthlyMaintenanceCharge: ''
                        });
                      }}>Cancel Edit</button>
                    )}
                  </div>
                </form>
              </div>

              <h3>All Projects</h3>
              <table>
                <thead>
                  <tr>
                    <th>Project Name</th>
                    <th>Project Type</th>
                    <th>Description</th>
                    <th>Total Budget</th>
                    <th>Maint. Charge</th>
                    <th>Deadline</th>
                    <th>Associated Client</th>
                    <th>Status & SRS</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr key={project._id}>
                      <td>{project.projectName}</td>
                      <td>{project.projectType}</td>
                      <td>{project.projectDescription}</td>
                      <td>{project.totalBudget}</td>
                      <td>{project.monthlyMaintenanceCharge || 0}</td>
                      <td>{project.projectDeadline ? new Date(project.projectDeadline).toLocaleDateString() : 'N/A'}</td>
                      <td>
                        {(() => {
                          const clientNames = getProjectClientNames(project);
                          return clientNames.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {clientNames.map((name, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    display: 'inline-block',
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    fontSize: '0.78rem',
                                    background: '#e0f2fe',
                                    color: '#0369a1',
                                    fontWeight: 600,
                                  }}
                                >
                                  {name}
                                </span>
                              ))}
                            </div>
                          ) : 'N/A';
                        })()}
                      </td>
                      <td>
                        <div>
                          <select 
                            value={project.milestone || 'Planning'} 
                            onChange={(e) => handleUpdateProjectMilestone(project._id, e.target.value)}
                            style={{ marginBottom: '5px' }}
                          >
                            <option value="Planning">Planning</option>
                            <option value="Design">Design</option>
                            <option value="Development">Development</option>
                            <option value="Testing">Testing</option>
                            <option value="Deployment">Deployment</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                        <div>
                          <input type="file" onChange={(e) => handleUploadSrs(project._id, e.target.files[0])} />
                        </div>
                        {project.srsDocument && (
                          <div style={{ marginTop: '5px' }}>
                            <a href={project.srsDocument} target="_blank" rel="noreferrer">View SRS</a>
                          </div>
                        )}
                        {project.clientApproval?.status && project.clientApproval.status !== 'pending' && (
                          <div style={{ marginTop: '5px', fontSize: '0.8rem', color: project.clientApproval.status === 'approved' ? '#34d399' : '#f87171' }}>
                            Client: {project.clientApproval.status}
                            {project.clientApproval.comment ? ` — "${project.clientApproval.comment}"` : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        <button
                          onClick={() =>
                            setDeliverablesModal({
                              open: true,
                              projectId: project._id,
                              projectName: project.projectName,
                              stagingUrl: project.deliverables?.stagingUrl || '',
                              figmaUrl: project.deliverables?.figmaUrl || '',
                              repoUrl: project.deliverables?.repoUrl || '',
                            })
                          }
                          className="btn btn-secondary"
                          style={{ marginRight: '5px' }}
                        >
                          Deliverables
                        </button>
                        <button onClick={() => handleEditProjectClick(project)} className="btn btn-warning" style={{ marginRight: '5px' }}>Edit</button>
                        <button onClick={() => handleDeleteProject(project._id)} className="btn btn-danger">Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {location.pathname === '/admin/billing' && (() => {
            const billsByClient = bills.reduce((acc, bill) => {
              const client = bill.client;
              if (!client) return acc;

              if (!acc[client._id]) {
                acc[client._id] = {
                  ...client,
                  bills: [],
                };
              }
              acc[client._id].bills.push(bill);
              return acc;
            }, {});

            return (
              <div>
                <h2>Manage Billing</h2>
                <div className="form-container">
                  <form onSubmit={handleAddBill}>
                    <h3>Add New Bill</h3>
                    <select name="client" onChange={handleBillChange} value={billData.client} required>
                      <option value="">Select a Client</option>
                      {clients.map(client => (
                        <option key={client._id} value={client._id}>
                          {client.clientName}{client.projectName ? ` - ${client.projectName}` : ''} ({client.email})
                        </option>
                      ))}
                    </select>
                    <select name="project" onChange={handleBillChange} value={billData.project || ''}>
                      <option value="">Select a Project (Recommended for Multi-Client Scoping)</option>
                      {(() => {
                        if (!billData.client) {
                          return projects.map((project) => (
                            <option key={project._id} value={project._id}>{project.projectName}</option>
                          ));
                        }
                        const assigned = projects.filter((p) => getProjectClientIds(p).includes(String(billData.client)));
                        const others = projects.filter((p) => !getProjectClientIds(p).includes(String(billData.client)));
                        return (
                          <>
                            {assigned.length > 0 && (
                              <optgroup label="Assigned Projects for Selected Client">
                                {assigned.map((p) => (
                                  <option key={p._id} value={p._id}>{p.projectName}</option>
                                ))}
                              </optgroup>
                            )}
                            {others.length > 0 && (
                              <optgroup label="Other Projects">
                                {others.map((p) => (
                                  <option key={p._id} value={p._id}>{p.projectName}</option>
                                ))}
                              </optgroup>
                            )}
                          </>
                        );
                      })()}
                    </select>
                    <input type="number" name="amount" placeholder="Amount" value={billData.amount} onChange={handleBillChange} required />
                    <input type="date" name="dueDate" placeholder="Due Date" value={billData.dueDate} onChange={handleBillChange} required />
                    <textarea name="description" placeholder="Description" value={billData.description} onChange={handleBillChange}></textarea>
                    <button type="button" onClick={handleGenerateBillDescription} className="btn btn-secondary">Generate with AI</button>
                    <select name="status" onChange={handleBillChange} value={billData.status || 'Unpaid'}>
                      <option value="Unpaid">Unpaid</option>
                      <option value="Paid">Paid</option>
                    </select>
                    <input type="file" onChange={(e) => setBillInvoiceFile(e.target.files[0])} accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" />
                    <button type="submit" className="btn btn-primary">Add Bill</button>
                  </form>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <h3 style={{ margin: 0 }}>All Bills by Client</h3>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      exportToCsv(
                        'nexbyte_bills.csv',
                        ['BillID', 'Client', 'Amount', 'PaidAmount', 'Status', 'DueDate', 'Description'],
                        bills.map((b) => [b._id, b.client?.clientName || '', b.amount, b.paidAmount || 0, b.status, b.dueDate ? new Date(b.dueDate).toISOString().split('T')[0] : '', b.description || ''])
                      )
                    }
                  >
                    Export CSV
                  </button>
                </div>
                {Object.values(billsByClient).map(client => {
                  const totalBilled = client.bills.reduce((sum, bill) => sum + bill.amount, 0);

                  return (
                    <div key={client._id} className="client-billing-section">
                      <h4>{client.clientName} - {client.projectName}</h4>
                      <div className="billing-summary admin-summary">
                        <div className="summary-card">
                          <h5>Total Budget</h5>
                          <p>₹{client.totalBudget ? client.totalBudget.toLocaleString() : 'N/A'}</p>
                        </div>
                        <div className="summary-card">
                          <h5>Total Billed</h5>
                          <p>₹{totalBilled.toLocaleString()}</p>
                        </div>
                        <div className="summary-card">
                          <button onClick={() => handleDownloadSrs(client)} className="btn btn-success">
                            Download SRS
                          </button>
                        </div>
                      </div>

                      <table>
                        <thead>
                          <tr>
                            <th>Amount</th>
                            <th>Description</th>
                            <th>Due Date</th>
                            <th>Status</th>
                            <th>Action & Invoice</th>
                          </tr>
                        </thead>
                        <tbody>
                          {client.bills.map((bill) => (
                            <React.Fragment key={bill._id}>
                              <tr>
                                <td>
                                  <p>Total: ₹{bill.amount}</p>
                                  <p>Current Paid: ₹{bill.currentPaid ?? (bill.paidAmount || 0)}</p>
                                  <p>Total Paid: ₹{bill.paidAmount || 0}</p>
                                  <p>Remaining: ₹{Math.max((bill.amount || 0) - (bill.paidAmount || 0), 0)}</p>
                                </td>
                                <td>
                                  {bill.project?.projectName && (
                                    <div style={{ fontWeight: 600, marginBottom: '4px', color: '#0369a1' }}>
                                      Project: {bill.project.projectName}
                                    </div>
                                  )}
                                  {bill.description}
                                </td>
                                <td>{new Date(bill.dueDate).toLocaleDateString()}</td>
                                <td>{bill.status}</td>
                                <td>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                    {bill.status === 'Unpaid' && (
                                      <button onClick={() => handleMarkAsPaid(bill._id)} className="btn btn-success">Mark as Paid</button>
                                    )}
                                    {bill.status === 'Verification Pending' && (
                                      <button onClick={() => setExpandedBill(expandedBill === bill._id ? null : bill._id)} className="btn btn-primary">
                                        {expandedBill === bill._id ? 'Hide' : 'Show'} Pending
                                      </button>
                                    )}
                                    {bill.status === 'Paid' && (
                                      <button onClick={() => handlePaymentNotDone(bill._id)} className="btn btn-danger">Mark Unpaid</button>
                                    )}
                                    <button onClick={() => handleDownloadBill(bill)} className="btn btn-info">Download</button>
                                    <button
                                      type="button"
                                      onClick={() => handleRegenerateBillPdf(bill)}
                                      className="btn btn-primary"
                                      disabled={regeneratingBillId === bill._id}
                                    >
                                      {regeneratingBillId === bill._id ? 'Regenerating...' : 'Regenerate PDF (No Mail)'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (editingScheduleBillId === bill._id) {
                                          setEditingScheduleBillId(null);
                                        } else {
                                          setEditingScheduleBillId(bill._id);
                                          setSchedulePaymentHistory(
                                            Array.isArray(bill.paymentHistory)
                                              ? bill.paymentHistory.map((p) => ({
                                                  label: p.label || '',
                                                  date: p.date ? new Date(p.date).toISOString().slice(0, 10) : '',
                                                  amount: p.amount ?? '',
                                                }))
                                              : []
                                          );
                                          setScheduleFuturePayments(
                                            Array.isArray(bill.futurePayments)
                                              ? bill.futurePayments.map((p) => ({
                                                  label: p.label || '',
                                                  dueDate: p.dueDate ? new Date(p.dueDate).toISOString().slice(0, 10) : '',
                                                  amount: p.amount ?? '',
                                                }))
                                              : []
                                          );
                                        }
                                      }}
                                      className="btn btn-warning"
                                    >
                                      {editingScheduleBillId === bill._id ? 'Close Edit' : 'Edit History / Future'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSendBillEmail(bill)}
                                      className="btn btn-secondary"
                                      disabled={sendingBillEmailFor === bill._id}
                                    >
                                      {sendingBillEmailFor === bill._id ? 'Sending Mail...' : 'Send Invoice Mail'}
                                    </button>
                                    <input type="file" onChange={(e) => handleUploadInvoice(bill._id, e.target.files[0])} />
                                    {bill.invoiceFile && (
                                      <a href={bill.invoiceFile} target="_blank" rel="noreferrer">View Uploaded Invoice</a>
                                    )}
                                  </div>
                                </td>
                              </tr>
                              {editingScheduleBillId === bill._id && (
                                <tr>
                                  <td colSpan="5" style={{ background: '#f8fafc', padding: '14px' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                      <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                          <strong>Payment History (Optional)</strong>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-secondary"
                                            onClick={() => setSchedulePaymentHistory([...schedulePaymentHistory, { label: '', date: '', amount: '' }])}
                                          >
                                            + Add Paid
                                          </button>
                                        </div>
                                        {schedulePaymentHistory.map((item, idx) => (
                                          <div key={idx} style={{ display: 'flex', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                                            <input
                                              type="text"
                                              placeholder="Label (e.g. 1st Payment)"
                                              value={item.label}
                                              onChange={(e) => {
                                                const next = [...schedulePaymentHistory];
                                                next[idx] = { ...next[idx], label: e.target.value };
                                                setSchedulePaymentHistory(next);
                                              }}
                                              style={{ flex: 2, minWidth: '160px', padding: '4px 8px' }}
                                            />
                                            <input
                                              type="date"
                                              value={item.date}
                                              onChange={(e) => {
                                                const next = [...schedulePaymentHistory];
                                                next[idx] = { ...next[idx], date: e.target.value };
                                                setSchedulePaymentHistory(next);
                                              }}
                                              style={{ padding: '4px 8px' }}
                                            />
                                            <input
                                              type="number"
                                              placeholder="Amount"
                                              value={item.amount}
                                              onChange={(e) => {
                                                const next = [...schedulePaymentHistory];
                                                next[idx] = { ...next[idx], amount: e.target.value };
                                                setSchedulePaymentHistory(next);
                                              }}
                                              style={{ width: '110px', padding: '4px 8px' }}
                                            />
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-danger"
                                              onClick={() => setSchedulePaymentHistory(schedulePaymentHistory.filter((_, i) => i !== idx))}
                                            >
                                              Remove
                                            </button>
                                          </div>
                                        ))}
                                      </div>

                                      <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                          <strong>Future / Upcoming Payments (Optional)</strong>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-secondary"
                                            onClick={() => setScheduleFuturePayments([...scheduleFuturePayments, { label: '', dueDate: '', amount: '' }])}
                                          >
                                            + Add Future
                                          </button>
                                        </div>
                                        {scheduleFuturePayments.map((item, idx) => (
                                          <div key={idx} style={{ display: 'flex', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                                            <input
                                              type="text"
                                              placeholder="Label (e.g. 3rd Payment)"
                                              value={item.label}
                                              onChange={(e) => {
                                                const next = [...scheduleFuturePayments];
                                                next[idx] = { ...next[idx], label: e.target.value };
                                                setScheduleFuturePayments(next);
                                              }}
                                              style={{ flex: 2, minWidth: '160px', padding: '4px 8px' }}
                                            />
                                            <input
                                              type="date"
                                              value={item.dueDate}
                                              onChange={(e) => {
                                                const next = [...scheduleFuturePayments];
                                                next[idx] = { ...next[idx], dueDate: e.target.value };
                                                setScheduleFuturePayments(next);
                                              }}
                                              style={{ padding: '4px 8px' }}
                                            />
                                            <input
                                              type="number"
                                              placeholder="Amount"
                                              value={item.amount}
                                              onChange={(e) => {
                                                const next = [...scheduleFuturePayments];
                                                next[idx] = { ...next[idx], amount: e.target.value };
                                                setScheduleFuturePayments(next);
                                              }}
                                              style={{ width: '110px', padding: '4px 8px' }}
                                            />
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-danger"
                                              onClick={() => setScheduleFuturePayments(scheduleFuturePayments.filter((_, i) => i !== idx))}
                                            >
                                              Remove
                                            </button>
                                          </div>
                                        ))}
                                      </div>

                                      <div style={{ display: 'flex', gap: '8px' }}>
                                        <button
                                          type="button"
                                          className="btn btn-success"
                                          disabled={savingBillSchedule}
                                          onClick={async () => {
                                            try {
                                              setSavingBillSchedule(true);
                                              const res = await fetch(`/api/bills/${bill._id}`, {
                                                method: 'PUT',
                                                headers: {
                                                  'Content-Type': 'application/json',
                                                  'x-auth-token': localStorage.getItem('token'),
                                                },
                                                body: JSON.stringify({
                                                  paymentHistory: schedulePaymentHistory
                                                    .filter((p) => p.label || p.amount)
                                                    .map((p) => ({
                                                      label: p.label,
                                                      ...(p.date ? { date: p.date } : {}),
                                                      amount: Number(p.amount || 0),
                                                    })),
                                                  futurePayments: scheduleFuturePayments
                                                    .filter((p) => p.label || p.amount)
                                                    .map((p) => ({
                                                      label: p.label,
                                                      ...(p.dueDate ? { dueDate: p.dueDate } : {}),
                                                      amount: Number(p.amount || 0),
                                                    })),
                                                }),
                                              });
                                              if (!res.ok) throw new Error('Failed to save');
                                              const updatedBill = await res.json();
                                              setBills((prev) => prev.map((b) => (b._id === bill._id ? updatedBill : b)));
                                              setEditingScheduleBillId(null);
                                            } catch (err) {
                                              alert(err.message || 'Failed to save payment schedule');
                                            } finally {
                                              setSavingBillSchedule(false);
                                            }
                                          }}
                                        >
                                          {savingBillSchedule ? 'Saving...' : 'Save (No Mail)'}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-secondary"
                                          onClick={() => setEditingScheduleBillId(null)}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                              {expandedBill === bill._id && bill.pendingPayments && bill.pendingPayments.length > 0 && (
                                <tr>
                                  <td colSpan="5">
                                    <div className="pending-payments">
                                      <h4>Pending Payments</h4>
                                      <ul>
                                        {bill.pendingPayments.map(p => (
                                          <li key={p._id}>
                                            <span>Amount: ₹{p.amount}</span>
                                            <span>ID: {p.transactionId}</span>
                                            <span>
                                              <button onClick={() => handleApprovePayment(bill._id, p._id)} className="btn btn-success">Approve</button>
                                              <button onClick={() => handleRejectPayment(bill._id, p._id)} className="btn btn-danger">Reject</button>
                                            </span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {location.pathname === '/admin/resources' && (
            <div>
              <h2>Intern Resources</h2>
              <div className="form-container">
                <form onSubmit={handleAddResource}>
                  <h3>Add New Resource</h3>
                  <input
                    type="text"
                    name="title"
                    placeholder="Resource title"
                    value={resourceData.title}
                    onChange={handleResourceChange}
                    required
                  />
                  <textarea
                    name="description"
                    placeholder="Short description"
                    value={resourceData.description}
                    onChange={handleResourceChange}
                    required
                  />
                  <input
                    type="url"
                    name="url"
                    placeholder="https://example.com/resource"
                    value={resourceData.url}
                    onChange={handleResourceChange}
                  />
                  <input
                    type="file"
                    name="document"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                    onChange={handleResourceDocumentChange}
                  />
                  <select name="type" value={resourceData.type} onChange={handleResourceChange}>
                    <option value="documentation">Documentation</option>
                    <option value="tutorial">Tutorial</option>
                    <option value="video">Video</option>
                    <option value="article">Article</option>
                    <option value="tool">Tool</option>
                  </select>
                  <select name="category" value={resourceData.category} onChange={handleResourceChange}>
                    <option value="general">General</option>
                    <option value="frontend">Frontend</option>
                    <option value="backend">Backend</option>
                    <option value="fullstack">Fullstack</option>
                    <option value="devops">DevOps</option>
                    <option value="design">Design</option>
                  </select>
                  <select name="difficulty" value={resourceData.difficulty} onChange={handleResourceChange}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                  <select name="assignmentMode" value={resourceData.assignmentMode} onChange={handleResourceChange}>
                    <option value="all">All Interns</option>
                    <option value="selected">Selected Interns</option>
                  </select>
                  {resourceData.assignmentMode === 'selected' && (
                    <div className="resource-intern-picker">
                      <h4>Select Interns</h4>
                      {resourceInterns.length > 0 ? (
                        <div className="resource-intern-list">
                          {resourceInterns.map((intern) => (
                            <label key={intern._id} className="resource-intern-option">
                              <input
                                type="checkbox"
                                checked={resourceData.assignedInterns.includes(intern._id)}
                                onChange={() => handleResourceInternToggle(intern._id)}
                              />
                              <span>{intern.email}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="resource-tags">No interns available for assignment.</p>
                      )}
                    </div>
                  )}
                  <input
                    type="text"
                    name="tags"
                    placeholder="react, api, ui"
                    value={resourceData.tags}
                    onChange={handleResourceChange}
                  />
                  {successMessage && <p className="resource-message success">{successMessage}</p>}
                  {errorMessage && <p className="resource-message error">{errorMessage}</p>}
                  <button type="submit" className="btn btn-primary">Add Resource</button>
                </form>
              </div>

              <div className="resource-admin-grid">
                {resources.length > 0 ? (
                  resources.map((resource) => (
                    <div key={resource._id} className="resource-admin-card">
                      <div className="resource-admin-meta">
                        <span>{resource.type}</span>
                        <span>{resource.category}</span>
                        <span>{resource.difficulty}</span>
                        <span>{resource.assignmentMode === 'selected' ? 'Selected Interns' : 'All Interns'}</span>
                      </div>
                      <h3>{resource.title}</h3>
                      <p>{resource.description}</p>
                      {resource.document ? (
                        <a href={resource.document} target="_blank" rel="noreferrer" className="btn btn-secondary">
                          Open Document
                        </a>
                      ) : resource.url ? (
                        <a href={resource.url} target="_blank" rel="noreferrer" className="btn btn-secondary">
                          Open Resource
                        </a>
                      ) : null}
                      {resource.assignmentMode === 'selected' && resource.assignedInterns && resource.assignedInterns.length > 0 && (
                        <p className="resource-tags">
                          Assigned to: {resource.assignedInterns.map((intern) => intern.email).join(', ')}
                        </p>
                      )}
                      {resource.tags && resource.tags.length > 0 && (
                        <p className="resource-tags">{resource.tags.join(', ')}</p>
                      )}
                      <button onClick={() => handleDeleteResource(resource._id)} className="btn btn-danger">
                        Delete Resource
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="generated-srs">
                    <h3>No resources added yet</h3>
                    <p>Admin se add karoge to intern panel me yahin se resources dikh jayenge.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {location.pathname === '/admin/presentation-topics' && (
            <div>
              <h2>Presentation Topics</h2>
              <div className="form-container">
                <form onSubmit={handleAddPresentationTopic}>
                  <h3>Assign Topic to Intern</h3>
                  <select
                    name="internId"
                    value={presentationTopicData.internId}
                    onChange={handlePresentationTopicChange}
                    required
                  >
                    <option value="">Select an Intern</option>
                    {members.filter((member) => member.role === 'intern').map((intern) => (
                      <option key={intern._id} value={intern._id}>{intern.email}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    name="title"
                    placeholder="Presentation topic title"
                    value={presentationTopicData.title}
                    onChange={handlePresentationTopicChange}
                    required
                  />
                  <textarea
                    name="description"
                    placeholder="Topic details and expectations"
                    value={presentationTopicData.description}
                    onChange={handlePresentationTopicChange}
                    required
                  />
                  <input
                    type="date"
                    name="dueDate"
                    value={presentationTopicData.dueDate}
                    onChange={handlePresentationTopicChange}
                  />
                  {successMessage && <p className="resource-message success">{successMessage}</p>}
                  {errorMessage && <p className="resource-message error">{errorMessage}</p>}
                  <button type="submit" className="btn btn-primary">Assign Topic</button>
                </form>
              </div>

              <div className="resource-admin-grid">
                {presentationTopics.length > 0 ? (
                  presentationTopics.map((topic) => (
                    <div key={topic._id} className="resource-admin-card">
                      <div className="resource-admin-meta">
                        <span>{topic.status}</span>
                        <span>{topic.dueDate ? new Date(topic.dueDate).toLocaleDateString() : 'No Due Date'}</span>
                      </div>
                      <h3>{topic.title}</h3>
                      <p>{topic.description}</p>
                      <p className="resource-tags">Assigned to: {topic.intern?.email || 'Intern'}</p>
                      {topic.researchPaperUrl ? (
                        <a href={topic.researchPaperUrl} target="_blank" rel="noreferrer" className="btn btn-secondary">
                          View Research Paper
                        </a>
                      ) : (
                        <p className="resource-tags">Research paper not submitted yet.</p>
                      )}
                      {topic.submissionNotes && (
                        <p className="resource-tags">Submission Notes: {topic.submissionNotes}</p>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="generated-srs">
                    <h3>No presentation topics assigned</h3>
                    <p>Assign a topic to an intern and they will be able to submit their research paper from the intern panel.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {location.pathname === '/admin/client-meetings' && (
            <div>
              <h2>Client Meetings (Google Meet)</h2>
              <div className="form-container">
                <form onSubmit={handleAddClientMeeting}>
                  <h3>Schedule Client Google Meet</h3>
                  <select
                    name="client"
                    value={clientMeetingData.client}
                    onChange={handleClientMeetingChange}
                    required
                  >
                    <option value="">Select Client</option>
                    {clients.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.clientName} ({c.email})
                      </option>
                    ))}
                  </select>
                  <select
                    name="project"
                    value={clientMeetingData.project}
                    onChange={handleClientMeetingChange}
                  >
                    <option value="">Select Project (Optional)</option>
                    {projects
                      .filter((p) => {
                        if (!clientMeetingData.client) return true;
                        const assignedIds = getProjectClientIds(p);
                        return assignedIds.length === 0 || assignedIds.includes(String(clientMeetingData.client));
                      })
                      .map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.projectName}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    name="title"
                    placeholder="Meeting Title (e.g., Sprint Review & Project Demo)"
                    value={clientMeetingData.title}
                    onChange={handleClientMeetingChange}
                    required
                  />
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="url"
                      name="meetLink"
                      placeholder="Google Meet Link (https://meet.google.com/...)"
                      value={clientMeetingData.meetLink}
                      onChange={handleClientMeetingChange}
                      style={{ flex: 1, minWidth: '220px' }}
                      required
                    />
                    <a
                      href="https://meet.new"
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      Create Google Meet Link ↗
                    </a>
                  </div>
                  <input
                    type="datetime-local"
                    name="scheduledAt"
                    value={clientMeetingData.scheduledAt}
                    onChange={handleClientMeetingChange}
                    required
                  />
                  <input
                    type="number"
                    name="durationMinutes"
                    min="15"
                    step="15"
                    placeholder="Duration in minutes"
                    value={clientMeetingData.durationMinutes}
                    onChange={handleClientMeetingChange}
                    required
                  />
                  <textarea
                    name="description"
                    placeholder="Full Meeting Details & Agenda (topics to cover, demo notes, prep instructions)..."
                    value={clientMeetingData.description}
                    onChange={handleClientMeetingChange}
                    rows="4"
                    required
                  ></textarea>
                  {successMessage && <p className="resource-message success">{successMessage}</p>}
                  {errorMessage && <p className="resource-message error">{errorMessage}</p>}
                  <button type="submit" className="btn btn-primary">
                    Schedule &amp; Share Google Meet to Client
                  </button>
                </form>
              </div>

              <div className="resource-admin-grid">
                {clientMeetings.length > 0 ? (
                  clientMeetings.map((meeting) => (
                    <div key={meeting._id} className="resource-admin-card">
                      <div className="resource-admin-meta">
                        <span>{formatMeetingDate(meeting.scheduledAt)}</span>
                        <span>{formatMeetingTime(meeting.scheduledAt)}</span>
                        <span>{meeting.durationMinutes} mins</span>
                      </div>
                      <h3>{meeting.title}</h3>
                      <p className="resource-tags">
                        <strong>Client:</strong> {meeting.client?.clientName || 'Client'} ({meeting.client?.email || 'No email'})
                      </p>
                      {(meeting.project?.projectName || meeting.client?.projectName) && (
                        <p className="resource-tags">
                          <strong>Project:</strong> {meeting.project?.projectName || meeting.client?.projectName}
                        </p>
                      )}
                      <p>{meeting.description}</p>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                        <a href={meeting.meetLink} target="_blank" rel="noreferrer" className="btn btn-primary">
                          Join Google Meet ↗
                        </a>
                        <button
                          type="button"
                          className="btn btn-warning"
                          disabled={sendingReminderMeetId === meeting._id}
                          onClick={() => handleSendClientMeetingReminder(meeting._id)}
                        >
                          {sendingReminderMeetId === meeting._id ? 'Sending Reminder...' : 'Send Reminder Email'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={resendingClientMeetId === meeting._id}
                          onClick={() => handleResendClientMeeting(meeting._id)}
                        >
                          {resendingClientMeetId === meeting._id ? 'Sending...' : 'Resend Mail'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => handleDeleteClientMeeting(meeting._id)}
                        >
                          Delete
                        </button>
                      </div>
                      <p className="resource-tags" style={{ marginTop: '8px' }}>
                        Email Status: {meeting.emailSent ? 'Shared with client ✓' : 'Not sent'}
                        {Number(meeting.reminderCount || 0) > 0
                          ? ` • Reminders Sent: ${meeting.reminderCount}`
                          : ''}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="generated-srs">
                    <h3>No client meetings scheduled yet</h3>
                    <p>Schedule karne par client ko Google Meet link aur poori meeting detail email par share ho jayegi, aur unke Client Panel me bhi show hogi.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {location.pathname === '/admin/group-meetings' && (
            <div>
              <h2>Group Meetings</h2>
              <div className="form-container">
                <form onSubmit={handleAddGroupMeeting}>
                  <h3>Schedule a Group Meet</h3>
                  <input
                    type="text"
                    name="title"
                    placeholder="Meeting title"
                    value={groupMeetingData.title}
                    onChange={handleGroupMeetingChange}
                    required
                  />
                  <textarea
                    name="description"
                    placeholder="Agenda / meeting purpose"
                    value={groupMeetingData.description}
                    onChange={handleGroupMeetingChange}
                    required
                  />
                  <input
                    type="url"
                    name="meetLink"
                    placeholder="https://meet.google.com/..."
                    value={groupMeetingData.meetLink}
                    onChange={handleGroupMeetingChange}
                    required
                  />
                  <input
                    type="datetime-local"
                    name="scheduledAt"
                    value={groupMeetingData.scheduledAt}
                    onChange={handleGroupMeetingChange}
                    required
                  />
                  <input
                    type="number"
                    name="durationMinutes"
                    min="15"
                    step="15"
                    placeholder="Duration in minutes"
                    value={groupMeetingData.durationMinutes}
                    onChange={handleGroupMeetingChange}
                    required
                  />
                  <select
                    name="audience"
                    value={groupMeetingData.audience}
                    onChange={handleGroupMeetingChange}
                  >
                    <option value="all">All Interns</option>
                    <option value="selected">Selected Interns</option>
                  </select>
                  {groupMeetingData.audience === 'selected' && (
                    <div className="resource-intern-picker">
                      <h4>Select Interns</h4>
                      {resourceInterns.length > 0 ? (
                        <div className="resource-intern-list">
                          {resourceInterns.map((intern) => (
                            <label key={intern._id} className="resource-intern-option">
                              <input
                                type="checkbox"
                                checked={groupMeetingData.invitedInterns.includes(intern._id)}
                                onChange={() => handleGroupMeetingInternToggle(intern._id)}
                              />
                              <span>{intern.email}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="resource-tags">No interns available for meeting invitation.</p>
                      )}
                    </div>
                  )}
                  {successMessage && <p className="resource-message success">{successMessage}</p>}
                  {errorMessage && <p className="resource-message error">{errorMessage}</p>}
                  <button type="submit" className="btn btn-primary">Schedule Group Meet</button>
                </form>
              </div>

              <div className="resource-admin-grid">
                {groupMeetings.length > 0 ? (
                  groupMeetings.map((meeting) => (
                    <div key={meeting._id} className="resource-admin-card">
                      <div className="resource-admin-meta">
                        <span>{formatMeetingDate(meeting.scheduledAt)}</span>
                        <span>{formatMeetingTime(meeting.scheduledAt)}</span>
                        <span>{meeting.durationMinutes} mins</span>
                      </div>
                      <h3>{meeting.title}</h3>
                      <p>{meeting.description}</p>
                      <a href={meeting.meetLink} target="_blank" rel="noreferrer" className="btn btn-secondary">
                        Open Meet Link
                      </a>
                      <p className="resource-tags">
                        Audience: {meeting.audience === 'all' ? 'All interns' : (meeting.invitedInterns || []).map((intern) => intern.email).join(', ')}
                      </p>
                      <p className="resource-tags">
                        Created by: {meeting.createdBy?.email || 'Admin'}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="generated-srs">
                    <h3>No group meets scheduled yet</h3>
                    <p>Yahan se admin interns ke liye group meet schedule kar sakta hai aur mail notification automatically chali jayegi.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {location.pathname === '/admin/srs-generator' && (
            <div>
              <h2>SRS Generator</h2>
              <div className="form-container">
                <form onSubmit={handleGenerateSrs}>
                  <h3>Generate New SRS</h3>
                  <select onChange={(e) => handleClientSelect(e.target.value)} value={selectedClientId}>
                    <option value="">Select a Client</option>
                    {clients.map(client => (
                      <option key={client._id} value={client._id}>{client.clientName} - {client.projectName}</option>
                    ))}
                  </select>
                  <input type="text" name="projectName" placeholder="Project Name" value={localSrsData.projectName} onChange={handleSrsChange} required />
                  <textarea name="projectDescription" placeholder="Project Description" value={localSrsData.projectDescription} onChange={handleSrsChange}></textarea>
                  <textarea name="projectRequirements" placeholder="Project Requirements" value={localSrsData.projectRequirements} onChange={handleSrsChange}></textarea>
                  <textarea name="targetAudience" placeholder="Target Audience" value={localSrsData.targetAudience} onChange={handleSrsChange}></textarea>
                  <textarea name="functionalRequirements" placeholder="Functional Requirements" value={localSrsData.functionalRequirements} onChange={handleSrsChange}></textarea>
                  <textarea name="nonFunctionalRequirements" placeholder="Non-Functional Requirements" value={localSrsData.nonFunctionalRequirements} onChange={handleSrsChange}></textarea>
                  <button type="submit" className="btn btn-primary">
                    Generate SRS
                  </button>
                </form>
              </div>
            </div>
          )}

          {location.pathname === '/admin/reports' && (
            <div>
              <h2>User Performance Reports</h2>
              <div className="user-reports-container">
                <div className="user-selection">
                  <h3>Select User for Detailed Report</h3>
                  <select 
                    onChange={(e) => {
                      if (e.target.value) {
                        handleShowInternReport(e.target.value);
                      }
                    }}
                    defaultValue=""
                  >
                    <option value="" disabled>Select a user...</option>
                    {members.filter(member => member.role !== 'admin').map(member => (
                      <option key={member._id} value={member._id}>
                        {member.email} - {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                        {member.role === 'intern' && ` (${member.internType === 'free' ? 'Free' : 'Stipend'})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="all-users-summary">
                  <h3>All Users Summary</h3>
                  <table className="users-summary-table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Intern Type</th>
                        <th>Start Date</th>
                        <th>End Date</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.filter(member => member.role !== 'admin').map(member => (
                        <tr key={member._id}>
                          <td>{member.email}</td>
                          <td>
                            <span className={`role-badge ${member.role}`}>
                              {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                            </span>
                          </td>
                          <td>
                            {member.role === 'intern' ? (
                              <span className={`intern-type-badge ${member.internType}`}>
                                {member.internType === 'free' ? 'Free' : 'Stipend'}
                              </span>
                            ) : 'N/A'}
                          </td>
                          <td>{member.role === 'intern' && member.internshipStartDate ? formatDate(member.internshipStartDate) : 'N/A'}</td>
                          <td>{member.role === 'intern' && member.internshipEndDate ? formatDate(member.internshipEndDate) : 'N/A'}</td>
                          <td>
                            {member.role === 'intern' && (() => {
                              const now = new Date();
                              const endDate = new Date(member.internshipEndDate);
                              const startDate = new Date(member.internshipStartDate);
                              if (now < startDate) return 'Not Started';
                              if (now > endDate) return 'Completed';
                              return 'Active';
                            })()}
                            {member.role !== 'intern' && 'Active'}
                          </td>
                          <td>
                            <button 
                              onClick={() => handleShowInternReport(member._id)} 
                              className="btn btn-primary"
                            >
                              View Report
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {isTaskManagementRoute && (
            <div className="task-management-section">
              {showProjectTaskManagement && selectedProjectForTasks ? (
                <ProjectTaskManagement
                  projectId={selectedProjectForTasks._id}
                  projectName={selectedProjectForTasks.projectName}
                  onBack={() => {
                    setShowProjectTaskManagement(false);
                    setSelectedProjectForTasks(null);
                    if (taskMgmtProjectId) {
                      navigate('/admin/task-management');
                    }
                  }}
                />
              ) : (
                <div>
                  <h2>Project Task Management</h2>
                  <div className="project-selection">
                    <h3>Select a project to manage tasks</h3>
                    <div className="project-grid">
                      {projects.map(project => (
                        <div key={project._id} className="project-card">
                          <h4>{project.projectName}</h4>
                          <p>{project.projectDescription}</p>
                          <button
                            onClick={() => {
                              setSelectedProjectForTasks(project);
                              setShowProjectTaskManagement(true);
                            }}
                            className="btn btn-primary"
                          >
                            Manage Tasks
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ marginTop: '28px' }}>
                    <h3>Member Custom Tasks ({customMemberTasks.length})</h3>
                    <p style={{ fontSize: '0.86rem', color: '#6b7280', marginBottom: '12px' }}>
                      Custom tasks submitted by members with requested credits. Credits are awarded automatically only when Admin marks a task Completed.
                    </p>
                    {successMessage && <p className="resource-message success">{successMessage}</p>}
                    {errorMessage && <p className="resource-message error">{errorMessage}</p>}
                    {customMemberTasks.length === 0 ? (
                      <p>No member custom tasks submitted yet.</p>
                    ) : (
                      <table>
                        <thead>
                          <tr>
                            <th>Member</th>
                            <th>Custom Task</th>
                            <th>Time Taken &amp; Reverts</th>
                            <th>Credits</th>
                            <th>Status</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {customMemberTasks.map((ct) => {
                            const memberEmail = ct.assignedTo?.email || ct.createdBy?.email || 'Member';
                            const statusLower = String(ct.status || '').toLowerCase();
                            const isCompleted = statusLower === 'completed';
                            const canRevert = ['review', 'under review', 'needs review', 'testing', 'completed', 'done', 'approved'].includes(statusLower);
                            return (
                              <tr key={ct._id}>
                                <td>
                                  <div>{memberEmail}</div>
                                  {ct.project?.projectName && (
                                    <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>
                                      Project: {ct.project.projectName}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <strong>{ct.title}</strong>{' '}
                                  <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>({ct.priority || 'medium'})</span>
                                  <div style={{ fontSize: '0.8rem', color: '#6b7280', maxWidth: '300px' }}>
                                    {ct.description}
                                  </div>
                                  {ct.prUrl && (
                                    <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>
                                      <a href={ct.prUrl} target="_blank" rel="noreferrer">PR/Repo ↗</a>
                                    </div>
                                  )}
                                  {ct.demoUrl && (
                                    <div style={{ fontSize: '0.75rem' }}>
                                      <a href={ct.demoUrl} target="_blank" rel="noreferrer">Demo ↗</a>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.92rem' }}>
                                    {formatClockDuration(getLiveTaskSeconds(ct))}
                                    {isActivelyTimedTask(ct) ? ' (Running)' : ''}
                                  </div>
                                  <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>
                                    Est: {ct.estimated_effort_hours || 0}h
                                  </div>
                                  {Number(ct.reopenCount || 0) > 0 && (
                                    <div style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: 600 }}>
                                      Reverted: {ct.reopenCount}x (-{ct.reopenCount * 12} pts)
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <strong>{Number(ct.reward_amount_in_INR || 0).toLocaleString('en-IN')} cr</strong>
                                  <div style={{ fontSize: '0.75rem', color: ct.creditsAwarded ? '#059669' : '#d97706' }}>
                                    {ct.creditsAwarded ? 'Credited ✓' : 'Not credited yet'}
                                  </div>
                                </td>
                                <td>
                                  <select
                                    value={ct.status || 'pending'}
                                    disabled={updatingCustomTaskId === ct._id}
                                    onChange={(e) => handleUpdateCustomTask(ct._id, { status: e.target.value })}
                                  >
                                    <option value="pending">Pending</option>
                                    <option value="in-progress">In Progress</option>
                                    <option value="review">Under Review</option>
                                    <option value="testing">Testing</option>
                                    <option value="completed">Completed (Award Credits)</option>
                                    <option value="on-hold">On Hold</option>
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    {!isCompleted && (
                                      <button
                                        type="button"
                                        className="btn btn-primary"
                                        disabled={updatingCustomTaskId === ct._id}
                                        onClick={() => handleUpdateCustomTask(ct._id, { status: 'completed' })}
                                      >
                                        {updatingCustomTaskId === ct._id ? '...' : 'Approve & Award'}
                                      </button>
                                    )}
                                    {canRevert && (
                                      <button
                                        type="button"
                                        className="btn btn-warning"
                                        disabled={updatingCustomTaskId === ct._id}
                                        onClick={() => handleUpdateCustomTask(ct._id, { status: 'pending' })}
                                      >
                                        Revert to Pending
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      disabled={updatingCustomTaskId === ct._id}
                                      onClick={() => {
                                        const val = window.prompt('Update credits for this task:', String(ct.reward_amount_in_INR ?? 0));
                                        if (val !== null && val.trim() !== '' && Number.isFinite(Number(val))) {
                                          handleUpdateCustomTask(ct._id, { reward_amount_in_INR: Number(val) });
                                        }
                                      }}
                                    >
                                      Edit Credits
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-info"
                                      onClick={() => window.open(`/admin/task/${ct._id}`, '_blank')}
                                    >
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger"
                                      disabled={updatingCustomTaskId === ct._id}
                                      onClick={() => handleDeleteCustomTask(ct._id)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {location.pathname === '/admin/invoice-generator' && (
            <div>
              <h2>Invoice Generator</h2>
              <div className="form-container">
                <form onSubmit={handleGenerateAndSaveInvoice}>
                  <h3>Invoice Details</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                    <div>
                      <label>Select Client *</label>
                      <select name="client" value={invoiceGenData.client} onChange={handleInvoiceGenChange} required>
                        <option value="">Select a Client</option>
                        {clients.map(c => <option key={c._id} value={c._id}>{c.projectName || c.clientName || c.email}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Select Project (Optional)</label>
                      <select name="project" value={invoiceGenData.project} onChange={handleInvoiceGenChange}>
                        <option value="">None</option>
                        {projects.map(p => <option key={p._id} value={p._id}>{p.projectName}</option>)}
                      </select>
                    </div>
                    <div>
                      <label>Due Date *</label>
                      <input type="date" name="dueDate" value={invoiceGenData.dueDate} onChange={handleInvoiceGenChange} required />
                    </div>
                    <div>
                      <label>Status</label>
                      <select name="status" value={invoiceGenData.status} onChange={handleInvoiceGenChange}>
                        <option value="Unpaid">Unpaid</option>
                        <option value="Paid">Paid</option>
                        <option value="Overdue">Overdue</option>
                      </select>
                    </div>
                    <div>
                      <label>Paid Amount</label>
                      <input type="number" name="paidAmount" value={invoiceGenData.paidAmount} onChange={handleInvoiceGenChange} />
                    </div>
                  </div>

                  <div style={{ marginTop: '15px' }}>
                    <label>Other Details (Optional)</label>
                    <textarea 
                      name="otherDetails" 
                      value={invoiceGenData.otherDetails} 
                      onChange={handleInvoiceGenChange} 
                      placeholder="Any additional information..."
                      style={{ width: '100%', padding: '10px', minHeight: '60px', marginTop: '5px' }}
                    />
                  </div>

                  <h3 style={{ marginTop: '30px' }}>Line Items</h3>
                  {invoiceGenData.items.map((item, index) => (
                    <div key={item.id} style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '10px' }}>
                      <span style={{ fontWeight: 'bold' }}>{index + 1}.</span>
                      <input 
                        style={{ flex: 2 }}
                        type="text" 
                        placeholder="Description (e.g. Phase 1)" 
                        value={item.description} 
                        onChange={(e) => handleInvoiceItemChange(item.id, 'description', e.target.value)} 
                        required 
                      />
                      <input 
                        style={{ flex: 1 }}
                        type="number" 
                        placeholder="Amount (₹)" 
                        value={item.amount} 
                        onChange={(e) => handleInvoiceItemChange(item.id, 'amount', e.target.value)} 
                        required 
                      />
                      <button type="button" className="btn btn-danger" onClick={() => handleRemoveInvoiceItem(item.id)}>X</button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary" onClick={handleAddInvoiceItem} style={{ marginBottom: '20px' }}>+ Add Item</button>
                  
                  <div style={{ marginTop: '20px', borderTop: '1px solid #ddd', paddingTop: '20px' }}>
                    <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '15px', fontSize: '16px' }}>Generate & Save PDF Invoice</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {location.pathname === '/admin/tasks' && (
            <div>
              <TaskGenerator 
                clients={clients} 
                clientId={taskPageClientId} 
                onClientChange={setTaskPageClientId}
                onTasksSaved={handleTasksSaved}
              />
              <TaskList clientId={taskPageClientId} refreshTrigger={refreshTrigger} />
            </div>
          )}

          {location.pathname === '/admin/microprojects' && (
            <div>
              <h2>Microprojects (Intern Assignment)</h2>
              <div className="form-container">
                <form onSubmit={handleCreateMicroProject}>
                  <h3>Create Microproject</h3>
                  <input
                    type="text"
                    placeholder="Title"
                    value={microProjectForm.title}
                    onChange={(e) => setMicroProjectForm((p) => ({ ...p, title: e.target.value }))}
                    required
                  />
                  <textarea
                    placeholder="Details"
                    value={microProjectForm.details}
                    onChange={(e) => setMicroProjectForm((p) => ({ ...p, details: e.target.value }))}
                    rows={4}
                    required
                  />
                  <div style={{ marginTop: 10 }}>
                    <h4>Assign to Intern(s)</h4>
                    {resourceInterns.length > 0 ? (
                      <div style={{ display: 'grid', gap: 6, maxHeight: 220, overflow: 'auto', padding: 8, border: '1px solid #e5e7eb', borderRadius: 6 }}>
                        {resourceInterns.map((intern) => (
                          <label key={intern._id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input
                              type="checkbox"
                              checked={microProjectForm.assignedInternIds.includes(intern._id)}
                              onChange={() => handleMicroProjectInternToggle(intern._id)}
                            />
                            <span>{intern.email}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p>No interns found.</p>
                    )}
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={microProjectSubmitting}>
                    {microProjectSubmitting ? 'Creating...' : 'Create Microproject'}
                  </button>
                </form>
              </div>

              <h3>Assigned Microprojects</h3>
              {microProjectLoading ? (
                <p>Loading...</p>
              ) : microProjects.length > 0 ? (
                <table>
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Details</th>
                      <th>Assigned To</th>
                      <th>Created</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {microProjects.map((mp) => (
                      <tr key={mp._id}>
                        <td>{mp.title}</td>
                        <td style={{ maxWidth: 480, whiteSpace: 'pre-wrap' }}>{mp.details}</td>
                        <td>{(mp.assignedInterns || []).map((u) => u.email).join(', ') || '—'}</td>
                        <td>{mp.createdAt ? new Date(mp.createdAt).toLocaleString() : '—'}</td>
                        <td>
                          <button onClick={() => handleDeleteMicroProject(mp._id)} className="btn btn-danger">
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>No microprojects yet.</p>
              )}
            </div>
          )}

          {location.pathname === '/admin/task-monitoring' && (
            <div className="task-monitoring-section">
              <h2>Task Status Monitoring Dashboard</h2>
              <TaskMonitoringDashboard />
            </div>
          )}

          {location.pathname === '/admin/internship-dashboard' && (
            <InternshipDashboard />
          )}

          {location.pathname === '/admin/application-list' && (
            <ApplicationList />
          )}

          {location.pathname.startsWith('/admin/application-detail/') && (
            <ApplicationDetail />
          )}

          {location.pathname === '/admin/email-automation' && (
            <EmailAutomation />
          )}

          {location.pathname === '/admin/role-management' && (
            <RoleManagement />
          )}

          {location.pathname === '/admin/certificates' && (
            <CertificateAdminPanel />
          )}

          {location.pathname === '/admin/about-us' && (
            <div>
              <h2>About Us - Our Team</h2>
              <p style={{ color: '#6b7280', marginTop: 6 }}>
                Add, disable, or delete team members shown on the public About page.
              </p>

              {aboutTeamError && (
                <div className="error-message" style={{ marginTop: 12 }}>
                  {aboutTeamError}
                </div>
              )}

              <div className="card" style={{ marginTop: 16 }}>
                <h3>Add Team Member</h3>
                <form onSubmit={handleAddAboutTeamMember} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
                  <input
                    name="name"
                    placeholder="Name *"
                    value={aboutTeamForm.name}
                    onChange={handleAboutTeamFormChange}
                    required
                  />
                  <input
                    name="role"
                    placeholder="Role *"
                    value={aboutTeamForm.role}
                    onChange={handleAboutTeamFormChange}
                    required
                  />
                  <input
                    name="imageUrl"
                    placeholder="Image URL (e.g. /krishna.jpeg)"
                    value={aboutTeamForm.imageUrl}
                    onChange={handleAboutTeamFormChange}
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAboutTeamImageChange}
                  />
                  <textarea
                    name="bio"
                    placeholder="Bio"
                    value={aboutTeamForm.bio}
                    onChange={handleAboutTeamFormChange}
                    rows={3}
                  />
                  <input
                    name="github"
                    placeholder="GitHub URL"
                    value={aboutTeamForm.github}
                    onChange={handleAboutTeamFormChange}
                  />
                  <input
                    name="linkedin"
                    placeholder="LinkedIn URL"
                    value={aboutTeamForm.linkedin}
                    onChange={handleAboutTeamFormChange}
                  />
                  <input
                    name="order"
                    type="number"
                    placeholder="Order"
                    value={aboutTeamForm.order}
                    onChange={handleAboutTeamFormChange}
                  />
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      name="isActive"
                      type="checkbox"
                      checked={aboutTeamForm.isActive}
                      onChange={handleAboutTeamFormChange}
                    />
                    Active (visible on About page)
                  </label>
                  <button type="submit" className="btn btn-success">
                    Add
                  </button>
                </form>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <h3>Current Team</h3>
                {aboutTeamLoading ? (
                  <p>Loading...</p>
                ) : aboutTeamMembers.length === 0 ? (
                  <p>No team members found.</p>
                ) : (
                  <table style={{ width: '100%', marginTop: 10 }}>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Role</th>
                        <th>Order</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aboutTeamMembers.map((m) => (
                        <tr key={m._id}>
                          <td>{m.name}</td>
                          <td>{m.role}</td>
                          <td>{m.order ?? 0}</td>
                          <td>{m.isActive ? 'Active' : 'Hidden'}</td>
                          <td style={{ display: 'flex', gap: 8 }}>
                            <button
                              className="btn btn-secondary"
                              type="button"
                              onClick={() => handleToggleAboutTeamActive(m)}
                            >
                              {m.isActive ? 'Hide' : 'Show'}
                            </button>
                            <button
                              className="btn btn-danger"
                              type="button"
                              onClick={() => handleDeleteAboutTeamMember(m._id)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {['/admin', '/admin/'].includes(location.pathname) && (
            <div className="admin-command-center" style={{ display: 'grid', gap: '24px', marginTop: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Total Revenue</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#34d399' }}>
                    ₹{(adminOverview?.counts?.totalRevenue || 0).toLocaleString()}
                  </p>
                  <small style={{ color: '#94a3b8' }}>Pending: ₹{(adminOverview?.counts?.pendingRevenue || 0).toLocaleString()}</small>
                </div>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Active Projects</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#38bdf8' }}>
                    {adminOverview?.counts?.activeProjects ?? 0}
                  </p>
                  <small style={{ color: '#94a3b8' }}>Clients: {adminOverview?.counts?.totalClients ?? 0}</small>
                </div>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Pending Intern Requests</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#fbbf24' }}>
                    {adminOverview?.counts?.pendingInternOnboardingCount ?? 0}
                  </p>
                  <small style={{ color: '#94a3b8' }}>Total Interns: {adminOverview?.counts?.totalInterns ?? 0}</small>
                </div>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Open Leads CRM</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#a78bfa' }}>
                    {adminOverview?.counts?.openLeadsCount ?? 0}
                  </p>
                  <small style={{ color: '#94a3b8' }}>Total Leads: {adminOverview?.counts?.totalLeadsCount ?? 0}</small>
                </div>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Tasks Completed</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#60a5fa' }}>
                    {adminOverview?.counts?.completedTasks ?? 0} / {adminOverview?.counts?.totalTasks ?? 0}
                  </p>
                  <small style={{ color: '#94a3b8' }}>In Progress: {adminOverview?.counts?.inProgressTasks ?? 0}</small>
                </div>
                <div className="stat-card" style={{ padding: '16px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                  <h4 style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>Overdue Bills</h4>
                  <p style={{ margin: '8px 0 0', fontSize: '1.6rem', fontWeight: 700, color: '#f87171' }}>
                    {adminOverview?.counts?.overdueBills ?? 0}
                  </p>
                  <small style={{ color: '#94a3b8' }}>Needs follow-up</small>
                </div>
              </div>

              {adminOverview && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
                  <div style={{ padding: '18px', borderRadius: '12px', background: '#1e293b', border: '1px solid #334155' }}>
                    <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Leads & Conversion Funnel</h3>
                    <Bar
                      data={{
                        labels: ['Inquiries', 'Call Bookings', 'Quote Requests', 'Converted'],
                        datasets: [
                          {
                            label: 'Leads',
                            data: [
                              adminOverview.leadsBreakdown?.inquiry || 0,
                              adminOverview.leadsBreakdown?.call_booking || 0,
                              adminOverview.leadsBreakdown?.quote_request || 0,
                              adminOverview.leadsBreakdown?.converted || 0,
                            ],
                            backgroundColor: ['#38bdf8', '#a78bfa', '#fbbf24', '#34d399'],
                          },
                        ],
                      }}
                      options={{
                        responsive: true,
                        plugins: { legend: { display: false } },
                        scales: {
                          x: { ticks: { color: '#cbd5e1' } },
                          y: { beginAtZero: true, ticks: { color: '#cbd5e1', precision: 0 } },
                        },
                      }}
                    />
                  </div>

                  <div style={{ padding: '18px', borderRadius: '12px', background: '#1e293b', border: '1px solid #334155', maxHeight: '360px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <h3 style={{ marginTop: 0, fontSize: '1rem', alignSelf: 'flex-start' }}>Task Execution Overview</h3>
                    <div style={{ width: '240px', height: '240px' }}>
                      <Doughnut
                        data={{
                          labels: ['Completed', 'In Progress', 'Pending'],
                          datasets: [
                            {
                              data: [
                                adminOverview.counts?.completedTasks || 0,
                                adminOverview.counts?.inProgressTasks || 0,
                                adminOverview.counts?.pendingTasks || 0,
                              ],
                              backgroundColor: ['#34d399', '#38bdf8', '#fbbf24'],
                              borderWidth: 0,
                            },
                          ],
                        }}
                        options={{
                          plugins: {
                            legend: { position: 'bottom', labels: { color: '#cbd5e1' } },
                          },
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
                <div style={{ padding: '18px', borderRadius: '12px', background: '#1e293b', border: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>Pending Intern Requests</h3>
                    <button className="btn btn-primary" onClick={() => navigate('/admin/members')}>Open Members</button>
                  </div>
                  {adminOverview?.recentPendingInterns?.length > 0 ? (
                    adminOverview.recentPendingInterns.map((intern) => (
                      <div key={intern._id} style={{ padding: '8px 0', borderBottom: '1px solid #334155', fontSize: '0.9rem' }}>
                        <strong>{intern.name || intern.email}</strong>
                        <div style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                          {intern.internPackageTitle || 'Package'} • AI Match: {intern.aiMatchScore ?? '—'}%
                        </div>
                      </div>
                    ))
                  ) : (
                    <p style={{ color: '#94a3b8', margin: 0 }}>No pending intern requests.</p>
                  )}
                </div>

                <div style={{ padding: '18px', borderRadius: '12px', background: '#1e293b', border: '1px solid #334155' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>Recent Open Leads</h3>
                    <button className="btn btn-primary" onClick={() => navigate('/admin/leads')}>Open Leads CRM</button>
                  </div>
                  {adminOverview?.recentOpenLeads?.length > 0 ? (
                    adminOverview.recentOpenLeads.map((lead) => (
                      <div key={lead._id} style={{ padding: '8px 0', borderBottom: '1px solid #334155', fontSize: '0.9rem' }}>
                        <strong>{lead.name}</strong> ({lead.leadType || 'inquiry'})
                        <div style={{ color: '#94a3b8', fontSize: '0.82rem' }}>
                          {lead.email} • Status: {lead.leadStatus || 'new'}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p style={{ color: '#94a3b8', margin: 0 }}>No open leads right now.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>



        {isTrackerModalOpen && selectedClientForTracker && (
          <Modal isOpen={isTrackerModalOpen} onClose={() => setIsTrackerModalOpen(false)}>
            <div className="project-tracker-modal">
              <h2>Project Tracker for {selectedClientForTracker.projectName}</h2>
              <ProjectTracker currentMilestone={activeTrackerMilestone} />
            </div>
          </Modal>
        )}

        {showInternReport && internReport && (
          <Modal isOpen={showInternReport} onClose={closeInternReport} title="Intern Performance Report" size="xl">
            <div className="intern-report-modal">
              {reportLoading ? (
                <p>Loading report...</p>
              ) : (
                <div className="report-content">
                  <div className="report-header">
                    <h3>{internReport.user.email}</h3>
                    <p>
                      {internReport.user.role === 'intern' ? 
                        `Internship Period: ${new Date(internReport.user.internshipStartDate).toLocaleDateString()} - ${new Date(internReport.user.internshipEndDate).toLocaleDateString()}` :
                        `User Role: ${internReport.user.role.charAt(0).toUpperCase() + internReport.user.role.slice(1)}`
                      }
                    </p>
                    {internReport.user.role === 'intern' && (
                      <p>Intern Type: {internReport.user.internType === 'free' ? 'Free' : 'Stipend'}</p>
                    )}
                  </div>

                  <div className="stats-grid">
                    <div className="stat-card">
                      <h4>Total Tasks</h4>
                      <div className="stat-number">{internReport.statistics.totalTasks}</div>
                    </div>
                    <div className="stat-card">
                      <h4>Completed</h4>
                      <div className="stat-number">{internReport.statistics.completedTasks}</div>
                    </div>
                    <div className="stat-card">
                      <h4>In Progress</h4>
                      <div className="stat-number">{internReport.statistics.inProgressTasks}</div>
                    </div>
                    <div className="stat-card">
                      <h4>Completion Rate</h4>
                      <div className="stat-number">{internReport.statistics.completionRate}%</div>
                    </div>
                  </div>

                  <div className="report-section">
                    <h4>Task Priority Breakdown</h4>
                    <div className="priority-breakdown">
                      <div className="priority-item">
                        <span className="priority-label">High Priority:</span>
                        <span>{internReport.priorityBreakdown.high.completed} of {internReport.priorityBreakdown.high.total} completed ({internReport.priorityBreakdown.high.completionRate}%)</span>
                      </div>
                      <div className="priority-item">
                        <span className="priority-label">Medium Priority:</span>
                        <span>{internReport.priorityBreakdown.medium.completed} of {internReport.priorityBreakdown.medium.total} completed ({internReport.priorityBreakdown.medium.completionRate}%)</span>
                      </div>
                      <div className="priority-item">
                        <span className="priority-label">Low Priority:</span>
                        <span>{internReport.priorityBreakdown.low.completed} of {internReport.priorityBreakdown.low.total} completed ({internReport.priorityBreakdown.low.completionRate}%)</span>
                      </div>
                    </div>
                  </div>

                  <div className="report-section">
                    <h4>Recent Activity</h4>
                    <div className="recent-activity">
                      {internReport.recentActivity.map((task, index) => (
                        <div key={index} className="activity-item">
                          <div className="activity-header">
                            <span className="task-title">{task.title}</span>
                            <span className={`status-badge ${task.status.toLowerCase().replace(' ', '-')}`}>
                              {task.status}
                            </span>
                          </div>
                          <div className="activity-details">
                            <span>Priority: {task.priority}</span>
                            <span>Reward: ₹{task.reward}</span>
                            {task.completedAt && (
                              <span>Completed: {new Date(task.completedAt).toLocaleDateString()}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="report-footer">
                    <p>Report generated on: {new Date().toLocaleString()}</p>
                  </div>
                </div>
              )}
            </div>
          </Modal>
        )}

        {onboardingModal.open && onboardingModal.member && (
          <Modal
            isOpen={onboardingModal.open}
            onClose={() => setOnboardingModal({ open: false, member: null, status: 'approved', feeOverrideINR: '', rejectionReason: '' })}
            title={onboardingModal.status === 'approved' ? 'Approve Intern Onboarding' : 'Reject Intern Onboarding'}
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              <p>
                <strong>Intern:</strong> {onboardingModal.member.email}
              </p>
              <p>
                <strong>Package:</strong> {onboardingModal.member.internPackageTitle || 'N/A'}
              </p>
              {typeof onboardingModal.member.aiMatchScore === 'number' && (
                <div style={{ padding: '10px', borderRadius: '6px', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                  <strong>AI Resume Match: {onboardingModal.member.aiMatchScore}%</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>{onboardingModal.member.aiSummary}</p>
                </div>
              )}
              {onboardingModal.status === 'approved' ? (
                <div>
                  <label style={{ display: 'block', marginBottom: '6px' }}>
                    Custom Fee Override (INR) — Set 0 for Scholarship / Free Waiver
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={onboardingModal.feeOverrideINR}
                    onChange={(e) => setOnboardingModal((prev) => ({ ...prev, feeOverrideINR: e.target.value }))}
                    placeholder="Leave as package fee or enter custom INR"
                  />
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', marginBottom: '6px' }}>Rejection Reason</label>
                  <textarea
                    rows="3"
                    value={onboardingModal.rejectionReason}
                    onChange={(e) => setOnboardingModal((prev) => ({ ...prev, rejectionReason: e.target.value }))}
                    placeholder="Explain what needs to be updated (e.g., upload updated PDF resume)..."
                    style={{ width: '100%' }}
                  />
                </div>
              )}
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setOnboardingModal({ open: false, member: null, status: 'approved', feeOverrideINR: '', rejectionReason: '' })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={onboardingModal.status === 'approved' ? 'btn btn-success' : 'btn btn-danger'}
                  disabled={onboardingUpdatingFor === onboardingModal.member._id}
                  onClick={() =>
                    handleUpdateInternOnboardingStatus(onboardingModal.member._id, onboardingModal.status, {
                      feeOverrideINR: onboardingModal.feeOverrideINR,
                      rejectionReason: onboardingModal.rejectionReason,
                    })
                  }
                >
                  {onboardingUpdatingFor === onboardingModal.member._id
                    ? 'Saving...'
                    : onboardingModal.status === 'approved'
                    ? 'Confirm Approval'
                    : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </Modal>
        )}

        {deliverablesModal.open && (
          <Modal
            isOpen={deliverablesModal.open}
            onClose={() => setDeliverablesModal({ open: false, projectId: '', projectName: '', stagingUrl: '', figmaUrl: '', repoUrl: '' })}
            title={`Project Deliverables — ${deliverablesModal.projectName}`}
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              <input
                type="url"
                placeholder="Staging URL (https://...)"
                value={deliverablesModal.stagingUrl}
                onChange={(e) => setDeliverablesModal((prev) => ({ ...prev, stagingUrl: e.target.value }))}
              />
              <input
                type="url"
                placeholder="Figma Design URL (https://...)"
                value={deliverablesModal.figmaUrl}
                onChange={(e) => setDeliverablesModal((prev) => ({ ...prev, figmaUrl: e.target.value }))}
              />
              <input
                type="url"
                placeholder="GitHub Repo URL (https://...)"
                value={deliverablesModal.repoUrl}
                onChange={(e) => setDeliverablesModal((prev) => ({ ...prev, repoUrl: e.target.value }))}
              />
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDeliverablesModal({ open: false, projectId: '', projectName: '', stagingUrl: '', figmaUrl: '', repoUrl: '' })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      const token = localStorage.getItem('token');
                      const res = await fetch(`/api/projects/${deliverablesModal.projectId}/deliverables`, {
                        method: 'PUT',
                        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          stagingUrl: deliverablesModal.stagingUrl,
                          figmaUrl: deliverablesModal.figmaUrl,
                          repoUrl: deliverablesModal.repoUrl,
                        }),
                      });
                      const updated = await res.json();
                      if (res.ok) {
                        setProjects((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
                        setDeliverablesModal({ open: false, projectId: '', projectName: '', stagingUrl: '', figmaUrl: '', repoUrl: '' });
                        setSuccessMessage('Deliverables updated!');
                      } else {
                        setErrorMessage(updated.message || 'Failed to update deliverables');
                      }
                    } catch (err) {
                      setErrorMessage('Failed to update deliverables');
                    }
                  }}
                >
                  Save Deliverables
                </button>
              </div>
            </div>
          </Modal>
        )}

        {creditModal.open && (
          <Modal
            isOpen={creditModal.open}
            onClose={() =>
              setCreditModal({ open: false, userId: '', email: '', currentCredits: 0, type: 'adjustment', amount: '', reason: '' })
            }
            title={`Manage Credits — ${creditModal.email}`}
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              <p style={{ margin: 0 }}>
                <strong>Current Credits:</strong> {Number(creditModal.currentCredits || 0).toLocaleString('en-IN')} cr
              </p>
              <select
                value={creditModal.type}
                onChange={(e) => setCreditModal((prev) => ({ ...prev, type: e.target.value }))}
              >
                <option value="adjustment">Adjustment (Add / Deduct Bonus Credits)</option>
                <option value="redeemed">Mark Redeemed / Paid Out</option>
              </select>
              <input
                type="number"
                placeholder={creditModal.type === 'redeemed' ? 'Credits to settle / mark paid (cr)' : 'Credits amount (e.g. 500 or -200)'}
                value={creditModal.amount}
                onChange={(e) => setCreditModal((prev) => ({ ...prev, amount: e.target.value }))}
              />
              <input
                type="text"
                placeholder="Reason (e.g. Sprint bonus, Payout settled)"
                value={creditModal.reason}
                onChange={(e) => setCreditModal((prev) => ({ ...prev, reason: e.target.value }))}
              />
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setCreditModal({ open: false, userId: '', email: '', currentCredits: 0, type: 'adjustment', amount: '', reason: '' })
                  }
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={creditSaving}
                  onClick={async () => {
                    try {
                      setCreditSaving(true);
                      const token = localStorage.getItem('token');
                      const res = await fetch(`/api/admin/users/${creditModal.userId}/credits`, {
                        method: 'POST',
                        headers: { 'x-auth-token': token, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          amount: Number(creditModal.amount),
                          type: creditModal.type,
                          reason: creditModal.reason,
                        }),
                      });
                      const updated = await res.json();
                      if (!res.ok) {
                        throw new Error(updated.message || 'Failed to update credits');
                      }
                      setMembers((prev) => prev.map((m) => (m._id === updated._id ? updated : m)));
                      setCreditModal({ open: false, userId: '', email: '', currentCredits: 0, type: 'adjustment', amount: '', reason: '' });
                      setSuccessMessage(`Credits updated for ${updated.email}. Current Credits: ${updated.credits} cr`);
                    } catch (err) {
                      setErrorMessage(err.message || 'Failed to update credits');
                    } finally {
                      setCreditSaving(false);
                    }
                  }}
                >
                  {creditSaving ? 'Saving...' : 'Save Credits'}
                </button>
              </div>
            </div>
          </Modal>
        )}

      </div>
    </div>
  );
};

export default Admin;
