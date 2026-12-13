import React, { useState, useEffect } from 'react';
import { formatClockDuration, getLiveTaskSeconds } from '../utils/taskTime';
import './TaskMonitoringDashboard.css';

const TaskMonitoringDashboard = () => {
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [taskOriginFilter, setTaskOriginFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUser, setSelectedUser] = useState('all');
  const [updatingTaskId, setUpdatingTaskId] = useState(null);

  useEffect(() => {
    fetchMonitoringData();
  }, []);

  const fetchMonitoringData = async () => {
    try {
      const token = localStorage.getItem('token');
      
      // Fetch all tasks and assignable users (members, interns, admins)
      const [tasksResponse, usersResponse] = await Promise.all([
        fetch('/api/tasks', {
          headers: { 'x-auth-token': token }
        }),
        fetch('/api/tasks/users', {
          headers: { 'x-auth-token': token }
        })
      ]);

      const tasksData = await tasksResponse.json();
      const usersData = await usersResponse.json();
      
      setTasks(Array.isArray(tasksData) ? tasksData : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (err) {
      console.error('Error fetching monitoring data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAdminStatusChange = async (taskId, nextStatus) => {
    try {
      setUpdatingTaskId(taskId);
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || 'Failed to update task status');
      }
      setTasks((prev) => prev.map((t) => (t._id === taskId ? { ...t, ...updated } : t)));
    } catch (err) {
      alert(err.message || 'Failed to update task status');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const getTaskStats = () => {
    const total = tasks.length;
    const pending = tasks.filter(t => t.status === 'pending' || t.status === 'Pending').length;
    const inProgress = tasks.filter(t => t.status === 'in-progress' || t.status === 'In Progress').length;
    const completed = tasks.filter(t => t.status === 'completed' || t.status === 'Done' || t.status === 'completed').length;
    const review = tasks.filter(t => t.status === 'review' || t.status === 'Under Review').length;
    const testing = tasks.filter(t => t.status === 'testing' || t.status === 'Testing').length;
    const onHold = tasks.filter(t => t.status === 'on-hold' || t.status === 'On Hold').length;

    return { total, pending, inProgress, completed, review, testing, onHold };
  };

  const getUserStats = () => {
    return users.map(user => {
      const userTasks = tasks.filter(task => {
        const assignedToId = task.assignedTo?._id || task.assignedTo;
        return assignedToId === user._id;
      });

      const completed = userTasks.filter(t => t.status === 'completed' || t.status === 'Done' || t.status === 'completed').length;
      const inProgress = userTasks.filter(t => t.status === 'in-progress' || t.status === 'In Progress').length;
      const pending = userTasks.filter(t => t.status === 'pending' || t.status === 'Pending').length;
      const total = userTasks.length;
      const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

      return {
        ...user,
        taskStats: { total, completed, inProgress, pending, completionRate }
      };
    });
  };

  const getFilteredTasks = () => {
    let filtered = tasks;

    // Filter by status
    if (filter !== 'all') {
      filtered = filtered.filter(task => {
        const status = (task.status || '').toLowerCase();
        return status.includes(filter.toLowerCase());
      });
    }

    // Filter by task origin (All vs Member Custom Tasks)
    if (taskOriginFilter === 'custom') {
      filtered = filtered.filter(task => Boolean(task.isCustomTask));
    }

    // Filter by user
    if (selectedUser !== 'all') {
      filtered = filtered.filter(task => {
        const assignedToId = task.assignedTo?._id || task.assignedTo;
        return assignedToId === selectedUser;
      });
    }

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(task =>
        (task.title || task.task_title || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (task.description || task.task_description || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    return filtered;
  };

  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case 'completed':
      case 'done': return '#27ae60';
      case 'in-progress':
      case 'in progress': return '#3498db';
      case 'review':
      case 'under review': return '#f39c12';
      case 'testing': return '#6610f2';
      case 'pending': return '#f39c12';
      case 'on-hold':
      case 'on hold': return '#ffc107';
      default: return '#95a5a6';
    }
  };

  const getPriorityColor = (priority) => {
    switch (priority?.toLowerCase()) {
      case 'high': return '#e74c3c';
      case 'medium': return '#f39c12';
      case 'low': return '#27ae60';
      default: return '#95a5a6';
    }
  };

  if (loading) {
    return (
      <div className="monitoring-loading">
        <div className="spinner"></div>
        <p>Loading task monitoring data...</p>
      </div>
    );
  }

  const stats = getTaskStats();
  const userStats = getUserStats();
  const filteredTasks = getFilteredTasks();

  return (
    <div className="task-monitoring-dashboard">
      {/* Stats Overview */}
      <div className="stats-overview">
        <h3>Task Overview</h3>
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-number">{stats.total}</div>
            <div className="stat-label">Total Tasks</div>
          </div>
          <div className="stat-card pending">
            <div className="stat-number">{stats.pending}</div>
            <div className="stat-label">Pending</div>
          </div>
          <div className="stat-card in-progress">
            <div className="stat-number">{stats.inProgress}</div>
            <div className="stat-label">In Progress</div>
          </div>
          <div className="stat-card review">
            <div className="stat-number">{stats.review}</div>
            <div className="stat-label">Under Review</div>
          </div>
          <div className="stat-card testing">
            <div className="stat-number">{stats.testing}</div>
            <div className="stat-label">Testing</div>
          </div>
          <div className="stat-card completed">
            <div className="stat-number">{stats.completed}</div>
            <div className="stat-label">Completed</div>
          </div>
        </div>
      </div>

      {/* User Performance */}
      <div className="user-performance">
        <h3>User Performance</h3>
        <div className="user-stats-grid">
          {userStats.map(user => (
            <div key={user._id} className="user-stat-card">
              <div className="user-header">
                <h4>{user.email}</h4>
                <span className={`role-badge ${user.role}`}>
                  {user.role}
                </span>
              </div>
              <div className="user-task-stats">
                <div className="mini-stat">
                  <span className="mini-number">{user.taskStats.total}</span>
                  <span className="mini-label">Total</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-number">{user.taskStats.completed}</span>
                  <span className="mini-label">Done</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-number">{user.taskStats.inProgress}</span>
                  <span className="mini-label">In Progress</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-number">{user.taskStats.completionRate}%</span>
                  <span className="mini-label">Rate</span>
                </div>
              </div>
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ width: `${user.taskStats.completionRate}%` }}
                ></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="filters-section">
        <h3>Task Filters</h3>
        <div className="filter-controls">
          <div className="filter-group">
            <label>Status:</label>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="in-progress">In Progress</option>
              <option value="review">Under Review</option>
              <option value="testing">Testing</option>
              <option value="completed">Completed</option>
              <option value="on-hold">On Hold</option>
            </select>
          </div>
          
          <div className="filter-group">
            <label>User:</label>
            <select value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}>
              <option value="all">All Users</option>
              {users.map(user => (
                <option key={user._id} value={user._id}>
                  {user.email} ({user.role})
                </option>
              ))}
            </select>
          </div>
          
          <div className="filter-group">
            <label>Task Source:</label>
            <select value={taskOriginFilter} onChange={(e) => setTaskOriginFilter(e.target.value)}>
              <option value="all">All Tasks</option>
              <option value="custom">Member Custom Tasks ({tasks.filter(t => t.isCustomTask).length})</option>
            </select>
          </div>

          <div className="filter-group">
            <label>Search:</label>
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Task List */}
      <div className="task-list-section">
        <h3>Tasks ({filteredTasks.length})</h3>
        <div className="task-table">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Assigned To</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Time Taken</th>
                <th>Reverts</th>
                <th>Due Date</th>
                <th>Reward</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.map((task) => {
                const stLower = String(task.status || '').trim().toLowerCase();
                const canRevert = ['review', 'under review', 'needs review', 'testing', 'completed', 'done', 'approved'].includes(stLower);
                return (
                <tr key={task._id}>
                  <td>
                    <div className="task-info">
                      <strong>
                        {task.title}{' '}
                        {task.isCustomTask && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginLeft: '6px',
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: '#1f2023',
                              color: '#ffffff',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                            }}
                          >
                            Custom
                          </span>
                        )}
                      </strong>
                      <small>{task.description?.substring(0, 60)}...</small>
                    </div>
                  </td>
                  <td>
                    {task.assignedTo ? (
                      <span className="assigned-user">
                        {task.assignedTo.email || task.assignedTo}
                      </span>
                    ) : (
                      <span className="unassigned">Unassigned</span>
                    )}
                  </td>
                  <td>
                    <span 
                      className="priority-badge"
                      style={{ backgroundColor: getPriorityColor(task.priority) }}
                    >
                      {task.priority || 'Medium'}
                    </span>
                  </td>
                  <td>
                    <span 
                      className="status-badge"
                      style={{ backgroundColor: getStatusColor(task.status) }}
                    >
                      {task.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.9rem' }}>
                      {formatClockDuration(getLiveTaskSeconds(task))}
                    </div>
                    <small style={{ color: '#6b7280' }}>Est: {task.estimated_effort_hours || 0}h</small>
                  </td>
                  <td>
                    {Number(task.reopenCount || 0) > 0 ? (
                      <span style={{ color: '#dc2626', fontWeight: 700, fontSize: '0.82rem' }}>
                        {task.reopenCount}x (-{task.reopenCount * 12} pts)
                      </span>
                    ) : (
                      <span style={{ color: '#6b7280', fontSize: '0.82rem' }}>0</span>
                    )}
                  </td>
                  <td>
                    {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No due date'}
                  </td>
                  <td>
                    {task.reward_amount_in_INR || 0} cr
                    {task.creditsAwarded ? ' (Awarded)' : ''}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {stLower !== 'completed' && (
                        <button
                          type="button"
                          className="action-btn"
                          style={{ background: '#059669' }}
                          disabled={updatingTaskId === task._id}
                          onClick={() => handleAdminStatusChange(task._id, 'completed')}
                        >
                          {updatingTaskId === task._id ? '...' : 'Approve'}
                        </button>
                      )}
                      {canRevert && (
                        <button
                          type="button"
                          className="action-btn"
                          style={{ background: '#d97706' }}
                          disabled={updatingTaskId === task._id}
                          onClick={() => handleAdminStatusChange(task._id, 'pending')}
                        >
                          {updatingTaskId === task._id ? '...' : 'Revert'}
                        </button>
                      )}
                      <button 
                        className="action-btn"
                        onClick={() => window.open(`/admin/task/${task._id}`, '_blank')}
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              );
              })}
            </tbody>
          </table>
          
          {filteredTasks.length === 0 && (
            <div className="no-tasks">
              <p>No tasks found matching the current filters.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TaskMonitoringDashboard;
