import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { isActivelyTimedTask, getLiveTaskSeconds, formatClockDuration } from '../utils/taskTime';
import './Member.css';

const MEMBER_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'To Do', label: 'To Do' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'review', label: 'Submit for Review' },
  { value: 'testing', label: 'Testing' },
  { value: 'on-hold', label: 'On Hold' },
  { value: 'cancelled', label: 'Cancelled' },
];

const ADMIN_STATUS_OPTIONS = [
  ...MEMBER_STATUS_OPTIONS,
  { value: 'completed', label: 'Completed (Award Credits)' },
  { value: 'approved', label: 'Approved (Award Credits)' },
];

const COMPLETED_STATUSES = new Set(['done', 'completed', 'approved']);
const IN_PROGRESS_STATUSES = new Set(['in progress', 'in-progress', 'review', 'under review', 'needs review', 'testing']);
const PENDING_STATUSES = new Set(['pending', 'to do', 'todo', 'backlog', 'on-hold', 'on hold', 'defect']);

function getStatusBucket(status) {
  const normalized = String(status || '').trim().toLowerCase();
  if (COMPLETED_STATUSES.has(normalized)) return 'completed';
  if (IN_PROGRESS_STATUSES.has(normalized)) return 'in_progress';
  if (PENDING_STATUSES.has(normalized)) return 'pending';
  return 'other';
}

function normalizeSelectStatus(status, options = ADMIN_STATUS_OPTIONS) {
  const s = String(status || '').trim();
  const exact = options.find((opt) => opt.value.toLowerCase() === s.toLowerCase());
  if (exact) return exact.value;
  if (s.toLowerCase() === 'done') return 'completed';
  if (s.toLowerCase() === 'todo' || s.toLowerCase() === 'backlog') return 'To Do';
  if (s.toLowerCase() === 'needs review' || s.toLowerCase() === 'under review') return 'review';
  return 'pending';
}

function computeProgressStats(taskList) {
  const list = Array.isArray(taskList) ? taskList : [];
  let completedTasks = 0;
  let inProgressTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;
  let earnedRewards = 0;
  let pendingReviewCredits = 0;
  let totalTrackedSeconds = 0;
  const now = new Date();

  list.forEach((task) => {
    const normalized = String(task.status || '').trim().toLowerCase();
    const bucket = getStatusBucket(task.status);
    const reward = Number(task.reward_amount_in_INR || 0);

    if (bucket === 'completed') {
      completedTasks += 1;
      earnedRewards += reward;
    } else if (bucket === 'in_progress') {
      inProgressTasks += 1;
      if (['review', 'under review', 'needs review', 'testing'].includes(normalized)) {
        pendingReviewCredits += reward;
      }
    } else if (bucket === 'pending') {
      pendingTasks += 1;
    }

    if (bucket !== 'completed' && normalized !== 'cancelled') {
      if (task.dueDate && new Date(task.dueDate) < now) {
        overdueTasks += 1;
      }
    }

    totalTrackedSeconds += Number(task.totalActiveSeconds || 0);
  });

  const totalTasks = list.length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    completedTasks,
    inProgressTasks,
    pendingTasks,
    overdueTasks,
    earnedRewards,
    pendingReviewCredits,
    totalTrackedSeconds,
    totalTasks,
    completionRate,
  };
}

function renderTaskClockBar(task, nowMs) {
  const st = String(task?.status || '').trim().toLowerCase();
  const running = isActivelyTimedTask(task);
  const isReview = st === 'review' || st === 'under review' || st === 'needs review';
  const isCompleted = COMPLETED_STATUSES.has(st);
  const clockClass = running ? 'is-running' : isReview ? 'is-review' : '';
  const stateLabel = running
    ? 'Clock Running'
    : isReview
      ? 'Stopped (Review)'
      : isCompleted
        ? 'Completed Time'
        : 'Clock Paused';

  return (
    <div className={`task-clock-bar ${clockClass}`}>
      <span className="task-clock-left">
        <span className="task-clock-dot" />
        <span className="task-clock-state">{stateLabel}</span>
      </span>
      <span className="task-clock-readout">{formatClockDuration(getLiveTaskSeconds(task, nowMs))}</span>
    </div>
  );
}

function getStatusColor(status) {
  const s = String(status || '').trim().toLowerCase();
  if (COMPLETED_STATUSES.has(s)) return '#059669';
  if (s === 'in progress' || s === 'in-progress') return '#0284c7';
  if (s === 'review' || s === 'under review' || s === 'needs review') return '#d97706';
  if (s === 'testing') return '#6d28d9';
  if (s === 'on-hold' || s === 'on hold') return '#b45309';
  if (s === 'cancelled' || s === 'defect') return '#dc2626';
  return '#5e6065';
}

function getPriorityColor(priority) {
  switch (String(priority || '').toLowerCase()) {
    case 'high':
      return '#dc2626';
    case 'medium':
      return '#d97706';
    case 'low':
      return '#059669';
    default:
      return '#5e6065';
  }
}

const Member = () => {
  const { logout, setUser: setAuthUser } = useAuth();
  const navigate = useNavigate();

  const [userData, setUserData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [resources, setResources] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [activeSection, setActiveSection] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const hasRunning = tasks.some((t) => isActivelyTimedTask(t));
    if (!hasRunning) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tasks]);

  // Task filters
  const [taskSearch, setTaskSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [updatingTaskId, setUpdatingTaskId] = useState(null);

  // Resource filter
  const [resourceSearch, setResourceSearch] = useState('');

  // Task Detail Modal (comments + PR/Demo URLs)
  const [selectedTask, setSelectedTask] = useState(null);
  const [deliverablesForm, setDeliverablesForm] = useState({ prUrl: '', demoUrl: '' });
  const [savingDeliverables, setSavingDeliverables] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Profile Edit Modal
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    bio: '',
    skills: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password Modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPassword, setSavingPassword] = useState(false);

  // Add Custom Task Modal
  const [showCustomTaskModal, setShowCustomTaskModal] = useState(false);
  const [customTaskForm, setCustomTaskForm] = useState({
    title: '',
    description: '',
    credits: '',
    estimated_effort_hours: '2',
    priority: 'medium',
    dueDate: '',
  });
  const [creatingTask, setCreatingTask] = useState(false);

  const showBanner = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadWorkspaceData = useCallback(async (userObj, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'x-auth-token': token };

      const [tasksRes, resourcesRes, notifRes, profileRes] = await Promise.allSettled([
        axios.get('/api/tasks/my-tasks', { headers }),
        axios.get('/api/resources', { headers }),
        axios.get('/api/user/notifications', { headers }),
        isRefresh ? axios.get('/api/profile', { headers }) : Promise.resolve(null),
      ]);

      if (isRefresh && profileRes.status === 'fulfilled' && profileRes.value?.data) {
        const updatedProfile = {
          ...profileRes.value.data,
          role: String(profileRes.value.data.role || userObj?.role || 'member').toLowerCase(),
        };
        setUserData(updatedProfile);
        setAuthUser?.(updatedProfile);
      }

      if (tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value.data)) {
        const currentUserId = String(userObj?._id || userObj?.id || '');
        const filtered = tasksRes.value.data.filter((t) => {
          const assignedId = String(t.assignedTo?._id || t.assignedTo || '');
          return assignedId && assignedId === currentUserId;
        });
        setTasks(filtered);
      } else {
        setTasks([]);
      }

      if (resourcesRes.status === 'fulfilled' && Array.isArray(resourcesRes.value.data)) {
        setResources(resourcesRes.value.data);
      }

      if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value.data?.items)) {
        setNotifications(notifRes.value.data.items);
      }
    } catch (err) {
      showBanner('error', 'Failed to refresh workspace data.');
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, [showBanner, setAuthUser]);

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          navigate('/login');
          return;
        }

        const res = await axios.get('/api/profile', {
          headers: { 'x-auth-token': token },
        });

        if (!res.data || !res.data.role) {
          throw new Error('Invalid user data received');
        }

        const allowedRoles = ['admin', 'member'];
        const userRole = res.data.role.toLowerCase();

        if (!allowedRoles.includes(userRole)) {
          navigate('/');
          return;
        }

        const normalizedUser = { ...res.data, role: userRole };
        setUserData(normalizedUser);
        setProfileForm({
          firstName: normalizedUser.firstName || '',
          lastName: normalizedUser.lastName || '',
          phone: normalizedUser.phone || '',
          bio: normalizedUser.bio || '',
          skills: Array.isArray(normalizedUser.skills) ? normalizedUser.skills.join(', ') : '',
        });
        await loadWorkspaceData(normalizedUser, false);
        setLoading(false);
      } catch (err) {
        setError('Failed to load your Member workspace. Please log in again.');
        setLoading(false);
        logout();
        navigate('/login');
      }
    };

    fetchUserData();
  }, [navigate, logout, loadWorkspaceData]);

  const progressData = useMemo(() => computeProgressStats(tasks), [tasks]);

  const filteredTasks = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    const now = new Date();
    return tasks.filter((task) => {
      const bucket = getStatusBucket(task.status);
      const isOverdue =
        bucket !== 'completed' &&
        String(task.status || '').toLowerCase() !== 'cancelled' &&
        task.dueDate &&
        new Date(task.dueDate) < now;

      if (statusFilter === 'overdue' && !isOverdue) return false;
      if (statusFilter !== 'all' && statusFilter !== 'overdue' && bucket !== statusFilter) return false;

      if (priorityFilter !== 'all' && String(task.priority || '').toLowerCase() !== priorityFilter) {
        return false;
      }

      if (query) {
        const hay = `${task.title || ''} ${task.description || ''} ${task.project?.projectName || ''} ${task.client?.clientName || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [tasks, taskSearch, statusFilter, priorityFilter]);

  const filteredResources = useMemo(() => {
    const query = resourceSearch.trim().toLowerCase();
    if (!query) return resources;
    return resources.filter((resItem) => {
      const hay = `${resItem.title || ''} ${resItem.description || ''} ${resItem.category || ''} ${(resItem.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(query);
    });
  }, [resources, resourceSearch]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSectionSelect = (section) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const handleTaskStatusUpdate = async (taskId, newStatus) => {
    const token = localStorage.getItem('token');
    setUpdatingTaskId(taskId);
    try {
      const response = await fetch(`/api/member/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to update task status');
      }

      setTasks((prev) => prev.map((t) => (t._id === taskId ? data : t)));
      if (selectedTask?._id === taskId) {
        setSelectedTask(data);
      }
      if (['completed', 'done', 'approved'].includes(String(data.status || '').toLowerCase())) {
        await loadWorkspaceData(userData, true);
      }
      showBanner('success', `Task status updated to "${data.status}".`);
    } catch (err) {
      showBanner('error', err.message || 'Could not save task status.');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const openTaskModal = (task) => {
    setSelectedTask(task);
    setDeliverablesForm({
      prUrl: task.prUrl || '',
      demoUrl: task.demoUrl || '',
    });
    setNewComment('');
  };

  const handleSaveDeliverables = async (e) => {
    e.preventDefault();
    if (!selectedTask) return;
    setSavingDeliverables(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/member/tasks/${selectedTask._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({
          prUrl: deliverablesForm.prUrl,
          demoUrl: deliverablesForm.demoUrl,
        }),
      });
      const updated = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to save deliverable links');
      }
      setTasks((prev) => prev.map((t) => (t._id === selectedTask._id ? updated : t)));
      setSelectedTask(updated);
      showBanner('success', 'Deliverable links saved successfully.');
    } catch (err) {
      showBanner('error', err.message || 'Failed to save deliverable links.');
    } finally {
      setSavingDeliverables(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!selectedTask || !newComment.trim()) return;
    setPostingComment(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/tasks/${selectedTask._id}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ body: newComment.trim() }),
      });
      const updated = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to post comment');
      }
      setTasks((prev) =>
        prev.map((t) => (t._id === selectedTask._id ? { ...t, comments: updated.comments } : t))
      );
      setSelectedTask((prev) => (prev ? { ...prev, comments: updated.comments } : prev));
      setNewComment('');
      showBanner('success', 'Comment added.');
    } catch (err) {
      showBanner('error', err.message || 'Could not post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const token = localStorage.getItem('token');
      const skillsArray = profileForm.skills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await axios.put(
        '/api/profile',
        {
          firstName: profileForm.firstName.trim(),
          lastName: profileForm.lastName.trim(),
          phone: profileForm.phone.trim(),
          bio: profileForm.bio.trim(),
          skills: skillsArray,
        },
        { headers: { 'x-auth-token': token } }
      );

      const updated = {
        ...res.data,
        role: (res.data.role || userData.role).toLowerCase(),
        performanceMetrics: userData?.performanceMetrics,
      };
      setUserData(updated);
      setAuthUser?.(updated);
      setShowEditProfile(false);
      showBanner('success', 'Profile updated successfully.');
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.newPassword.length < 6) {
      showBanner('error', 'New password must be at least 6 characters.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showBanner('error', 'New password and confirm password do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        '/api/profile/change-password',
        {
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        },
        { headers: { 'x-auth-token': token } }
      );
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setShowPasswordModal(false);
      showBanner('success', res.data?.message || 'Password updated successfully.');
    } catch (err) {
      showBanner('error', err.response?.data?.message || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateCustomTask = async (e) => {
    e.preventDefault();
    setCreatingTask(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/member/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({
          title: customTaskForm.title,
          description: customTaskForm.description,
          credits: Number(customTaskForm.credits || 0),
          estimated_effort_hours: Number(customTaskForm.estimated_effort_hours || 1),
          priority: customTaskForm.priority,
          dueDate: customTaskForm.dueDate || undefined,
        }),
      });
      const created = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(created.message || 'Failed to create custom task');
      }
      setTasks((prev) => [created, ...prev]);
      setCustomTaskForm({
        title: '',
        description: '',
        credits: '',
        estimated_effort_hours: '2',
        priority: 'medium',
        dueDate: '',
      });
      setShowCustomTaskModal(false);
      setActiveSection('tasks');
      showBanner('success', 'Custom task created! Submit it for review once done to earn credits.');
    } catch (err) {
      showBanner('error', err.message || 'Could not create custom task.');
    } finally {
      setCreatingTask(false);
    }
  };

  const displayName =
    [userData?.firstName, userData?.lastName].filter(Boolean).join(' ') ||
    userData?.name ||
    userData?.email;

  if (loading) {
    return <div className="loading">Loading Member Workspace...</div>;
  }

  if (error) {
    return <div className="error">{error}</div>;
  }

  return (
    <div className="member-container">
      <aside className={`member-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <img src="/nexbyte-logo.png" alt="Nexbyte Core" className="member-sidebar-logo" />
          <span className="sidebar-subtitle">Member Workspace</span>
        </div>
        <nav className="sidebar-nav">
          <ul>
            <li className={activeSection === 'dashboard' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('dashboard')}>
                Dashboard
              </button>
            </li>
            <li className={activeSection === 'tasks' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('tasks')}>
                My Tasks
                {tasks.length > 0 && <span className="nav-count">{tasks.length}</span>}
              </button>
            </li>
            <li className={activeSection === 'progress' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('progress')}>
                Progress Report
              </button>
            </li>
            <li className={activeSection === 'credits' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('credits')}>
                Credits &amp; Rewards
                <span className="nav-count">₹{Number(userData?.credits || 0).toLocaleString('en-IN')}</span>
              </button>
            </li>
            <li className={activeSection === 'resources' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('resources')}>
                Resources
              </button>
            </li>
            <li className={activeSection === 'profile' ? 'active' : ''}>
              <button type="button" onClick={() => handleSectionSelect('profile')}>
                My Profile
              </button>
            </li>
          </ul>
        </nav>
        <div className="sidebar-footer">
          <button type="button" onClick={handleLogout} className="logout-btn">
            Logout
          </button>
        </div>
      </aside>

      <main className="member-main-content">
        <div className="member-header">
          <div className="member-header-left">
            <button
              type="button"
              className="mobile-sidebar-toggle"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? 'Close Menu' : 'Menu'}
            </button>
            <h1>Member Dashboard</h1>
          </div>
          <div className="user-info">
            <button
              type="button"
              className="refresh-btn"
              onClick={() => loadWorkspaceData(userData, true)}
              disabled={refreshing}
            >
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
            <span>Welcome, {displayName}</span>
            <span className="role-badge">{userData?.role}</span>
          </div>
        </div>

        {feedback && (
          <div className={`member-feedback ${feedback.type}`}>
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss message">
              &times;
            </button>
          </div>
        )}

        <div className="dashboard-content">
          {activeSection === 'dashboard' && (
            <>
              <div className="welcome-card">
                <h2>Welcome back, {displayName}!</h2>
                <p>
                  Track your assigned tasks, submit PR/demo deliverables, collaborate via task comments,
                  and monitor your completion metrics in one workspace.
                </p>
              </div>

              {notifications.length > 0 && (
                <div className="member-alerts-strip">
                  {notifications.map((n) => (
                    <div key={n.id} className={`member-alert-card ${n.type || 'info'}`}>
                      <div>
                        <strong>{n.title}</strong>
                        <p>{n.message}</p>
                      </div>
                      <button
                        type="button"
                        className="action-btn-outline"
                        onClick={() => {
                          setActiveSection('tasks');
                          setStatusFilter(n.id === 'member-overdue' ? 'overdue' : 'all');
                        }}
                      >
                        View Tasks
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="stats-grid" style={{ marginBottom: '24px' }}>
                <div className="stat-card">
                  <h4>Total Tasks</h4>
                  <p className="stat-number">{progressData.totalTasks}</p>
                </div>
                <div className="stat-card">
                  <h4>In Progress</h4>
                  <p className="stat-number">{progressData.inProgressTasks}</p>
                </div>
                <div className="stat-card">
                  <h4>Completed</h4>
                  <p className="stat-number">{progressData.completedTasks}</p>
                </div>
                <div className="stat-card">
                  <h4>Current Credits</h4>
                  <p className="stat-number">{Number(userData?.credits || 0).toLocaleString('en-IN')} cr</p>
                </div>
              </div>

              <div className="info-grid">
                <div className="info-card">
                  <h3>Profile Summary</h3>
                  <div className="profile-details">
                    <p><strong>Name:</strong> {displayName}</p>
                    <p><strong>Email:</strong> {userData?.email}</p>
                    <p><strong>Role:</strong> {userData?.role}</p>
                    <p><strong>Current Credits:</strong> {Number(userData?.credits || 0).toLocaleString('en-IN')} cr</p>
                    <p><strong>Paid Credits:</strong> {Number(userData?.paidCredits || 0).toLocaleString('en-IN')} cr (₹{Number(userData?.paidAmountInINR || 0).toLocaleString('en-IN')})</p>
                    <p>
                      <strong>Payable Amount (Est.):</strong>{' '}
                      ₹{Number(userData?.performanceMetrics?.unpaidPayableAmountInINR ?? 0).toLocaleString('en-IN')}{' '}
                      <span style={{ fontSize: '0.8rem', color: userData?.performanceMetrics?.isEligibleForPayout === false ? '#dc2626' : '#5e6065' }}>
                        ({userData?.performanceMetrics?.isEligibleForPayout === false
                          ? `Not Payable — need ≥ ${userData?.performanceMetrics?.minThresholdPercent ?? 0}% performance`
                          : `${Number(userData?.performanceMetrics?.multiplierPercent ?? 0)}% payout`})
                      </span>
                    </p>
                    <p>
                      <strong>Member Since:</strong>{' '}
                      {userData?.createdAt ? new Date(userData.createdAt).toLocaleDateString('en-IN') : 'N/A'}
                    </p>
                  </div>
                </div>

                <div className="info-card">
                  <h3>Work &amp; Progress</h3>
                  <div className="task-stats">
                    <p><strong>Pending / To Do:</strong> {progressData.pendingTasks}</p>
                    <p><strong>Overdue:</strong> {progressData.overdueTasks}</p>
                    <p><strong>Completion Rate:</strong> {progressData.completionRate}%</p>
                    <p>
                      <strong>Strict Performance Score:</strong>{' '}
                      {Number(userData?.performanceMetrics?.performanceScore ?? 0)}%
                      {userData?.performanceMetrics?.performanceTierLabel
                        ? ` (${userData.performanceMetrics.performanceTierLabel})`
                        : ''}
                    </p>
                    {userData?.performanceMetrics && (
                      <p style={{ fontSize: '0.82rem', color: '#5e6065' }}>
                        <strong>Score Breakdown:</strong> Weighted {userData.performanceMetrics.weightedCompletionRate}%
                        {userData?.performanceMetrics.totalPenalties > 0
                          ? ` • Penalties: -${userData.performanceMetrics.totalPenalties} pts`
                          : ' • Penalties: 0 pts'}
                        {userData?.performanceMetrics.totalReopens > 0
                          ? ` (${userData.performanceMetrics.totalReopens}x Reverted)`
                          : ''}
                        {userData.performanceMetrics.consistencyFactor < 1
                          ? ` • Min-3 Task Cap: ${Math.round(userData.performanceMetrics.consistencyFactor * 100)}%`
                          : ''}
                      </p>
                    )}
                    <p><strong>Active Time Logged:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{formatClockDuration(tasks.reduce((sum, t) => sum + getLiveTaskSeconds(t, nowMs), 0))}</span></p>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeSection === 'tasks' && (
            <div className="tasks-section">
              <div className="tasks-toolbar">
                <h2>My Assigned Tasks</h2>
                <div className="tasks-filters">
                  <button
                    type="button"
                    className="action-btn"
                    onClick={() => setShowCustomTaskModal(true)}
                  >
                    + Add Custom Task
                  </button>
                  <input
                    type="text"
                    placeholder="Search title, project, client..."
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    className="task-search-input"
                  />
                  <select
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="task-filter-select"
                  >
                    <option value="all">All Priorities</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div className="status-filter-pills">
                {[
                  { key: 'all', label: `All (${tasks.length})` },
                  { key: 'pending', label: `Pending (${progressData.pendingTasks})` },
                  { key: 'in_progress', label: `In Progress (${progressData.inProgressTasks})` },
                  { key: 'completed', label: `Completed (${progressData.completedTasks})` },
                  { key: 'overdue', label: `Overdue (${progressData.overdueTasks})` },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    className={`filter-pill ${statusFilter === tab.key ? 'active' : ''}`}
                    onClick={() => setStatusFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredTasks.length === 0 ? (
                <div className="no-tasks">
                  <p>{tasks.length === 0 ? 'No tasks assigned to you yet.' : 'No tasks match your current filters.'}</p>
                </div>
              ) : (
                <div className="tasks-grid">
                  {filteredTasks.map((task) => {
                    const isOverdue =
                      getStatusBucket(task.status) !== 'completed' &&
                      String(task.status || '').toLowerCase() !== 'cancelled' &&
                      task.dueDate &&
                      new Date(task.dueDate) < new Date();

                    return (
                      <div key={task._id} className="task-card">
                        <div className="task-header">
                          <div>
                            <h3>{task.title}</h3>
                            {(task.project?.projectName || task.client?.clientName) && (
                              <div className="task-project-tag">
                                {[task.project?.projectName, task.client?.clientName].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </div>
                          <div className="task-badges">
                            <span
                              className="status-badge"
                              style={{ backgroundColor: getStatusColor(task.status) }}
                            >
                              {task.status}
                            </span>
                            <span
                              className="priority-badge"
                              style={{ backgroundColor: getPriorityColor(task.priority) }}
                            >
                              {task.priority || 'medium'}
                            </span>
                            {task.isCustomTask && <span className="custom-task-badge">Custom</span>}
                            {isOverdue && <span className="overdue-badge">Overdue</span>}
                          </div>
                        </div>

                        <div className="task-description">
                          <p>{task.description}</p>
                        </div>

                        {renderTaskClockBar(task, nowMs)}

                        <div className="task-meta">
                          <p>
                            <strong>Due Date:</strong>{' '}
                            {task.dueDate ? new Date(task.dueDate).toLocaleDateString('en-IN') : 'Not set'}
                          </p>
                          <p><strong>Effort:</strong> {task.estimated_effort_hours || 0}h</p>
                          <p><strong>Reward:</strong> ₹{Number(task.reward_amount_in_INR || 0).toLocaleString('en-IN')}</p>
                          {Number(task.reopenCount || 0) > 0 && (
                            <p style={{ color: '#dc2626', fontWeight: 600 }}>
                              <strong>Reverted:</strong> {task.reopenCount}x (-{task.reopenCount * 12} pts)
                            </p>
                          )}
                        </div>

                        <div className="task-card-footer">
                          {getStatusBucket(task.status) === 'completed' && userData?.role !== 'admin' ? (
                            <span className="credits-verified-pill">
                              {task.creditsAwarded ? 'Verified & Credits Awarded' : 'Completed'}
                            </span>
                          ) : (
                            <select
                              value={normalizeSelectStatus(
                                task.status,
                                userData?.role === 'admin' ? ADMIN_STATUS_OPTIONS : MEMBER_STATUS_OPTIONS
                              )}
                              disabled={updatingTaskId === task._id}
                              onChange={(e) => handleTaskStatusUpdate(task._id, e.target.value)}
                              className="status-select"
                            >
                              {(userData?.role === 'admin' ? ADMIN_STATUS_OPTIONS : MEMBER_STATUS_OPTIONS).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          <button
                            type="button"
                            className="action-btn-outline"
                            onClick={() => openTaskModal(task)}
                          >
                            Details &amp; Comments ({task.comments?.length || 0})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeSection === 'progress' && (
            <div className="progress-section">
              <h2>My Progress Report</h2>
              <div className="progress-report">
                <div className="progress-stats">
                  <div className="stat-item">
                    <span className="stat-value">{progressData.completedTasks}</span>
                    <span className="stat-label">Completed</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-value">{progressData.inProgressTasks}</span>
                    <span className="stat-label">In Progress</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-value">{progressData.pendingTasks}</span>
                    <span className="stat-label">Pending</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-value" style={{ fontFamily: 'monospace' }}>
                      {formatClockDuration(tasks.reduce((sum, t) => sum + getLiveTaskSeconds(t, nowMs), 0))}
                    </span>
                    <span className="stat-label">Time Logged</span>
                  </div>
                </div>
                <div className="progress-summary">
                  <div className="progress-header">
                    <span>Task Completion</span>
                    <span>{progressData.completionRate}%</span>
                  </div>
                  <div className="progress-bar-container">
                    <div className="progress-bar" style={{ width: `${progressData.completionRate}%` }}>
                      {progressData.completionRate}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="recent-tasks">
                <h3>Recent Tasks</h3>
                {tasks.length === 0 ? (
                  <p className="no-tasks">No recent task activity.</p>
                ) : (
                  tasks.slice(0, 5).map((task) => (
                    <div key={task._id} className="task-item" onClick={() => openTaskModal(task)}>
                      <div className="task-title">{task.title}</div>
                      <div className="task-status" style={{ color: getStatusColor(task.status) }}>
                        {task.status}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeSection === 'credits' && (
            <div className="progress-section">
              <div className="tasks-toolbar">
                <h2>Credits &amp; Rewards Ledger</h2>
                <span className="credits-policy-note">
                  Credits convert to ₹ automatically based on your task performance &amp; Admin's payout formula.
                </span>
              </div>

              <div className="progress-stats" style={{ marginTop: '16px' }}>
                <div className="stat-item">
                  <span className="stat-value">
                    {userData?.performanceMetrics?.isEligibleForPayout === false && Number(userData?.credits || 0) > 0
                      ? 'Not Payable'
                      : `₹${Number(userData?.performanceMetrics?.unpaidPayableAmountInINR ?? 0).toLocaleString('en-IN')}`}
                  </span>
                  <span className="stat-label">
                    {userData?.performanceMetrics?.isEligibleForPayout === false && Number(userData?.credits || 0) > 0
                      ? `Need ≥ ${userData?.performanceMetrics?.minThresholdPercent ?? 0}% performance`
                      : 'Estimated Payable Amount'}
                  </span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{Number(userData?.credits || 0).toLocaleString('en-IN')} cr</span>
                  <span className="stat-label">Current Credits</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">₹{Number(userData?.paidAmountInINR || 0).toLocaleString('en-IN')}</span>
                  <span className="stat-label">
                    Paid ({Number(userData?.paidCredits || 0).toLocaleString('en-IN')} cr)
                  </span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">
                    {Number(userData?.performanceMetrics?.performanceScore ?? 0)}%
                  </span>
                  <span className="stat-label">
                    Performance ({Number(userData?.performanceMetrics?.multiplierPercent ?? 0)}% payout)
                  </span>
                </div>
              </div>

              <div className="recent-tasks">
                <h3>Transaction History</h3>
                {(!Array.isArray(userData?.creditHistory) || userData.creditHistory.length === 0) ? (
                  <p className="no-tasks">
                    No credit transactions recorded yet. Submit completed work for admin review to earn credits.
                  </p>
                ) : (
                  <div className="credit-history-list">
                    {[...userData.creditHistory].reverse().map((entry, idx) => {
                      const amt = Number(entry.amount || 0);
                      const isPositive = amt >= 0;
                      return (
                        <div key={entry._id || idx} className="credit-history-row">
                          <div>
                            <div className="credit-reason">{entry.reason || 'Credit update'}</div>
                            <div className="credit-meta">
                              <span className={`credit-type-pill ${entry.type || 'earned'}`}>{entry.type || 'earned'}</span>
                              <span>{entry.date ? new Date(entry.date).toLocaleString('en-IN') : ''}</span>
                              {entry.payoutAmountInINR != null && (
                                <span>
                                  Settled: ₹{Number(entry.payoutAmountInINR).toLocaleString('en-IN')} ({entry.performanceScore ?? 0}% perf)
                                </span>
                              )}
                            </div>
                          </div>
                          <div className={`credit-amount ${isPositive ? 'positive' : 'negative'}`}>
                            {isPositive ? '+' : '-'}{Math.abs(amt).toLocaleString('en-IN')} cr
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === 'resources' && (
            <div className="tasks-section">
              <div className="tasks-toolbar">
                <h2>Team Resources &amp; Guides</h2>
                <input
                  type="text"
                  placeholder="Search resources..."
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  className="task-search-input"
                />
              </div>

              {filteredResources.length === 0 ? (
                <div className="no-tasks">
                  <p>No resources available right now.</p>
                </div>
              ) : (
                <div className="tasks-grid">
                  {filteredResources.map((resItem) => {
                    const href = resItem.url || resItem.document;
                    return (
                      <div key={resItem._id} className="task-card">
                        <div className="task-header">
                          <h3>{resItem.title}</h3>
                          <span className="resource-type-pill">{resItem.category || resItem.type || 'Guide'}</span>
                        </div>
                        <div className="task-description">
                          <p>{resItem.description}</p>
                        </div>
                        {Array.isArray(resItem.tags) && resItem.tags.length > 0 && (
                          <div className="resource-tags">
                            {resItem.tags.map((tag, idx) => (
                              <span key={idx}>{tag}</span>
                            ))}
                          </div>
                        )}
                        {href && (
                          <div className="task-card-footer">
                            <a href={href} target="_blank" rel="noreferrer" className="action-btn">
                              Open Resource
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeSection === 'profile' && (
            <div className="profile-section">
              <h2>My Profile</h2>
              <div className="profile-card">
                <h3>Personal Information</h3>
                <div className="profile-details">
                  <p><strong>Full Name:</strong> {displayName}</p>
                  <p><strong>Email:</strong> {userData?.email}</p>
                  <p><strong>Phone:</strong> {userData?.phone || 'Not added'}</p>
                  <p><strong>Role:</strong> {userData?.role}</p>
                  <p><strong>Credits:</strong> {userData?.credits || 0}</p>
                  <p><strong>Bio:</strong> {userData?.bio || 'No bio added yet.'}</p>
                  <p>
                    <strong>Skills:</strong>{' '}
                    {Array.isArray(userData?.skills) && userData.skills.length > 0
                      ? userData.skills.join(', ')
                      : 'No skills listed'}
                  </p>
                  <p>
                    <strong>Member Since:</strong>{' '}
                    {userData?.createdAt ? new Date(userData.createdAt).toLocaleDateString('en-IN') : 'N/A'}
                  </p>
                </div>
                <div className="action-buttons-row">
                  <button
                    type="button"
                    className="action-btn"
                    onClick={() => setShowEditProfile(true)}
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => setShowPasswordModal(true)}
                  >
                    Change Password
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Task Detail, PR/Demo Links & Comments Modal */}
      {selectedTask && (
        <div className="member-modal-overlay" onClick={() => setSelectedTask(null)}>
          <div className="member-modal" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <div>
                <h3>{selectedTask.title}</h3>
                <span className="modal-sub">
                  Status: <strong>{selectedTask.status}</strong> &bull; Priority:{' '}
                  <strong>{selectedTask.priority || 'medium'}</strong>
                </span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setSelectedTask(null)}>
                &times;
              </button>
            </div>

            <div className="member-modal-body">
              {renderTaskClockBar(selectedTask, nowMs)}
              <p className="modal-desc">{selectedTask.description}</p>

              <form onSubmit={handleSaveDeliverables} className="deliverables-form">
                <h4>Deliverable Links</h4>
                <div className="modal-form-grid">
                  <div>
                    <label>Pull Request / Repo URL</label>
                    <input
                      type="url"
                      placeholder="https://github.com/..."
                      value={deliverablesForm.prUrl}
                      onChange={(e) => setDeliverablesForm({ ...deliverablesForm, prUrl: e.target.value })}
                    />
                  </div>
                  <div>
                    <label>Live Demo / Preview URL</label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={deliverablesForm.demoUrl}
                      onChange={(e) => setDeliverablesForm({ ...deliverablesForm, demoUrl: e.target.value })}
                    />
                  </div>
                </div>
                <div className="modal-form-actions">
                  <button type="submit" className="action-btn" disabled={savingDeliverables}>
                    {savingDeliverables ? 'Saving...' : 'Save Deliverables'}
                  </button>
                  <button
                    type="button"
                    className="action-btn-outline"
                    onClick={() => navigate(`/admin/task/${selectedTask._id}`)}
                  >
                    Open Full Page
                  </button>
                </div>
              </form>

              <div className="modal-comments-section">
                <h4>Comments ({selectedTask.comments?.length || 0})</h4>
                <form onSubmit={handleAddComment} className="comment-input-row">
                  <input
                    type="text"
                    placeholder="Write a progress note or question..."
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    required
                  />
                  <button type="submit" className="action-btn" disabled={postingComment}>
                    {postingComment ? 'Posting...' : 'Post'}
                  </button>
                </form>

                <div className="modal-comments-list">
                  {(!selectedTask.comments || selectedTask.comments.length === 0) ? (
                    <p className="empty-comments">No comments yet.</p>
                  ) : (
                    selectedTask.comments.map((c, idx) => (
                      <div key={c._id || idx} className="modal-comment-item">
                        <div className="comment-meta">
                          <strong>
                            {[c.user?.firstName, c.user?.lastName].filter(Boolean).join(' ') ||
                              c.user?.email ||
                              'Team Member'}
                          </strong>
                          <span>{c.date ? new Date(c.date).toLocaleString('en-IN') : ''}</span>
                        </div>
                        <p>{c.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div className="member-modal-overlay" onClick={() => setShowEditProfile(false)}>
          <div className="member-modal" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h3>Edit Profile</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowEditProfile(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="member-modal-body modal-stack-form">
              <div className="modal-form-grid">
                <div>
                  <label>First Name</label>
                  <input
                    type="text"
                    value={profileForm.firstName}
                    onChange={(e) => setProfileForm({ ...profileForm, firstName: e.target.value })}
                  />
                </div>
                <div>
                  <label>Last Name</label>
                  <input
                    type="text"
                    value={profileForm.lastName}
                    onChange={(e) => setProfileForm({ ...profileForm, lastName: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label>Phone</label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                />
              </div>
              <div>
                <label>Skills (comma-separated)</label>
                <input
                  type="text"
                  placeholder="React, Node.js, MongoDB"
                  value={profileForm.skills}
                  onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
                />
              </div>
              <div>
                <label>Bio</label>
                <textarea
                  rows="3"
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                />
              </div>
              <div className="modal-form-actions">
                <button type="submit" className="action-btn" disabled={savingProfile}>
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
                <button type="button" className="action-btn-outline" onClick={() => setShowEditProfile(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div className="member-modal-overlay" onClick={() => setShowPasswordModal(false)}>
          <div className="member-modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h3>Change Password</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowPasswordModal(false)}>
                &times;
              </button>
            </div>
            <div style={{ padding: '0 24px 24px' }}>
              <form onSubmit={handleChangePassword} className="modal-stack-form">
                <div>
                  <label>Current Password</label>
                  <input
                    type="password"
                    required
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                  />
                </div>
                <div>
                  <label>New Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                  />
                </div>
                <div>
                  <label>Confirm New Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                  />
                </div>
                <div className="modal-form-actions">
                  <button type="submit" className="action-btn" disabled={savingPassword}>
                    {savingPassword ? 'Updating...' : 'Update Password'}
                  </button>
                  <button type="button" className="action-btn-outline" onClick={() => setShowPasswordModal(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Task Modal */}
      {showCustomTaskModal && (
        <div className="member-modal-overlay" onClick={() => setShowCustomTaskModal(false)}>
          <div className="member-modal" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <div>
                <h3>Add Custom Task</h3>
                <span className="modal-sub">Credits will be awarded once admin verifies &amp; approves completion.</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowCustomTaskModal(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateCustomTask} className="member-modal-body modal-stack-form">
              <div>
                <label>Task Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Build Client Invoice Email Template"
                  value={customTaskForm.title}
                  onChange={(e) => setCustomTaskForm({ ...customTaskForm, title: e.target.value })}
                />
              </div>
              <div>
                <label>Description *</label>
                <textarea
                  rows="3"
                  required
                  placeholder="Describe what you are building or fixing..."
                  value={customTaskForm.description}
                  onChange={(e) => setCustomTaskForm({ ...customTaskForm, description: e.target.value })}
                />
              </div>
              <div className="modal-form-grid">
                <div>
                  <label>Task Credits / Reward (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="e.g. 500"
                    value={customTaskForm.credits}
                    onChange={(e) => setCustomTaskForm({ ...customTaskForm, credits: e.target.value })}
                  />
                </div>
                <div>
                  <label>Estimated Effort (Hours)</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={customTaskForm.estimated_effort_hours}
                    onChange={(e) => setCustomTaskForm({ ...customTaskForm, estimated_effort_hours: e.target.value })}
                  />
                </div>
                <div>
                  <label>Priority</label>
                  <select
                    value={customTaskForm.priority}
                    onChange={(e) => setCustomTaskForm({ ...customTaskForm, priority: e.target.value })}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div>
                  <label>Due Date (Optional)</label>
                  <input
                    type="date"
                    value={customTaskForm.dueDate}
                    onChange={(e) => setCustomTaskForm({ ...customTaskForm, dueDate: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-form-actions">
                <button type="submit" className="action-btn" disabled={creatingTask}>
                  {creatingTask ? 'Creating...' : 'Create Task'}
                </button>
                <button type="button" className="action-btn-outline" onClick={() => setShowCustomTaskModal(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Member;
