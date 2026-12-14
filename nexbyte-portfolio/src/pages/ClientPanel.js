import React, { useState, useEffect } from 'react';
import Modal from '../components/Modal';
import ProjectTracker from '../components/ProjectTracker'; // Import ProjectTracker
import { buildCenteredBrandCrestInvoiceHtml } from '../utils/invoiceTemplate';
import './ClientPanel.css';

const ClientPanel = () => {
  const [data, setData] = useState(null);
  const [bills, setBills] = useState([]);
  const [error, setError] = useState(null);
  const [activeView, setActiveView] = useState('dashboard'); // 'dashboard' or 'srs'
  const [message, setMessage] = useState('');
  const [messageStatus, setMessageStatus] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordMessageStatus, setPasswordMessageStatus] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [projects, setProjects] = useState([]);
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [briefForm, setBriefForm] = useState({
    projectName: '',
    projectType: '',
    projectRequirements: '',
    targetBudget: '',
    projectDeadline: '',
  });
  const [briefSaving, setBriefSaving] = useState(false);
  const [briefStatus, setBriefStatus] = useState('');
  const [srsDraftInput, setSrsDraftInput] = useState({ targetUsers: '', keyFeatures: '' });
  const [srsDraftText, setSrsDraftText] = useState('');
  const [srsDraftLoading, setSrsDraftLoading] = useState(false);
  const [milestoneComments, setMilestoneComments] = useState({});
  const [milestoneSubmittingId, setMilestoneSubmittingId] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'General', priority: 'medium', message: '' });
  const [ticketCreating, setTicketCreating] = useState(false);
  const [ticketReplies, setTicketReplies] = useState({});
  const [clientMeetings, setClientMeetings] = useState([]);

  const handlePayNow = (bill) => {
    setSelectedBill(bill);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedBill(null);
    setIsProcessingPayment(false);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setPasswordMessage('New passwords do not match');
      setPasswordMessageStatus('error');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/client/change-password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setPasswordMessage('Password changed successfully');
        setPasswordMessageStatus('success');
        setShowPasswordChange(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordMessage(data.message || 'Failed to change password');
        setPasswordMessageStatus('error');
      }
    } catch (err) {
      setPasswordMessage('Server error. Please try again.');
      setPasswordMessageStatus('error');
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          setError('No token found, please log in.');
          return;
        }

        const res = await fetch('/api/client/data', {
          headers: {
            'x-auth-token': token,
          },
        });

        if (!res.ok) {
          throw new Error('Failed to fetch client data. Please check your network connection and login status.');
        }

        const clientData = await res.json();
        setData(clientData);
        if (clientData?.clientData) {
          setBriefForm({
            projectName: clientData.clientData.project || '',
            projectType: clientData.clientData.projectType || '',
            projectRequirements: clientData.clientData.projectRequirements || '',
            targetBudget: clientData.clientData.totalBudget || '',
            projectDeadline: clientData.clientData.dueDate
              ? new Date(clientData.clientData.dueDate).toISOString().split('T')[0]
              : '',
          });
        }
      } catch (err) {
        setError(err.message);
      }
    };

    fetchData();
  }, []);

  const resolvedClientId = data?.clientData?._id || data?.clientData?.id;

  // Fetch projects data
  useEffect(() => {
    const fetchProjects = async () => {
      if (resolvedClientId) {
        try {
          const token = localStorage.getItem('token');
          const res = await fetch(`/api/clients/${resolvedClientId}/projects`, {
            headers: {
              'x-auth-token': token,
            },
          });

          if (!res.ok) {
            throw new Error('Failed to fetch projects');
          }

          const projectsData = await res.json();
          setProjects(projectsData);
        } catch (err) {
          console.error('Failed to fetch projects:', err);
        }
      }
    };

    fetchProjects();
  }, [resolvedClientId]);

  useEffect(() => {
    const fetchBills = async () => {
      if (resolvedClientId) {
        try {
          const token = localStorage.getItem('token');
          const res = await fetch(`/api/bills/client/${resolvedClientId}`, {
            headers: {
              'x-auth-token': token,
            },
          });

          if (!res.ok) {
            throw new Error('Failed to fetch bills');
          }

          const billsData = await res.json();
          setBills(billsData);
        } catch (err) {
          setError(err.message);
        }
      }
    };

    fetchBills();
  }, [resolvedClientId]);

  useEffect(() => {
    const fetchTickets = async () => {
      if (!resolvedClientId) return;
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('/api/client/tickets', { headers: { 'x-auth-token': token } });
        if (res.ok) {
          const dataList = await res.json();
          setTickets(Array.isArray(dataList) ? dataList : []);
        }
      } catch (err) {
        console.error('Failed to fetch support tickets:', err);
      }
    };
    fetchTickets();
  }, [resolvedClientId]);

  useEffect(() => {
    const fetchMeetings = async () => {
      if (!resolvedClientId) return;
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('/api/client/meetings', { headers: { 'x-auth-token': token } });
        if (res.ok) {
          const list = await res.json();
          setClientMeetings(Array.isArray(list) ? list : []);
        }
      } catch (err) {
        console.error('Failed to fetch client meetings:', err);
      }
    };
    fetchMeetings();
  }, [resolvedClientId]);

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setTicketCreating(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/client/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify(ticketForm),
      });
      const created = await res.json();
      if (!res.ok) throw new Error(created.message || 'Failed to create ticket');
      setTickets((prev) => [created, ...prev]);
      setTicketForm({ subject: '', category: 'General', priority: 'medium', message: '' });
    } catch (err) {
      alert(err.message || 'Could not create ticket');
    } finally {
      setTicketCreating(false);
    }
  };

  const handleReplyTicket = async (ticketId) => {
    const text = (ticketReplies[ticketId] || '').trim();
    if (!text) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/client/tickets/${ticketId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify({ text }),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated.message || 'Failed to send reply');
      setTickets((prev) => prev.map((t) => (t._id === ticketId ? updated : t)));
      setTicketReplies((prev) => ({ ...prev, [ticketId]: '' }));
    } catch (err) {
      alert(err.message || 'Failed to send reply');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    setMessageStatus('Sending...');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/client/message', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ message }),
      });

      if (!res.ok) {
        throw new Error('Failed to send message');
      }

      const result = await res.json();
      setMessageStatus(result.message);
      setMessage('');
    } catch (err) {
      setMessageStatus(err.message);
    }
  };

  const handleSaveProjectBrief = async (e) => {
    e.preventDefault();
    setBriefSaving(true);
    setBriefStatus('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/client/project-brief', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(briefForm),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.message || 'Failed to save project brief');
      }
      setBriefStatus('Project brief saved!');
      if (result.project) {
        setProjects((prev) => {
          const exists = prev.some((p) => p._id === result.project._id);
          return exists
            ? prev.map((p) => (p._id === result.project._id ? result.project : p))
            : [result.project, ...prev];
        });
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              clientData: {
                ...prev.clientData,
                project: briefForm.projectName || prev.clientData.project,
                projectType: briefForm.projectType || prev.clientData.projectType,
                projectRequirements: briefForm.projectRequirements,
                totalBudget: Number(result.totalBudget ?? prev.clientData.totalBudget) || 0,
              },
            }
          : prev
      );
    } catch (err) {
      setBriefStatus(err.message);
    } finally {
      setBriefSaving(false);
    }
  };

  const handleGenerateSrsDraft = async (e) => {
    e.preventDefault();
    setSrsDraftLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/client/generate-srs-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({
          projectName: briefForm.projectName || projects[0]?.projectName || data?.clientData?.project,
          projectType: briefForm.projectType || projects[0]?.projectType || data?.clientData?.projectType,
          requirements: briefForm.projectRequirements || projects[0]?.projectDescription || data?.clientData?.projectRequirements,
          targetUsers: srsDraftInput.targetUsers,
          keyFeatures: srsDraftInput.keyFeatures,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.message || 'Failed to generate AI SRS draft');
      }
      setSrsDraftText(result.srsContent || '');
    } catch (err) {
      alert(err.message || 'Could not generate SRS draft');
    } finally {
      setSrsDraftLoading(false);
    }
  };

  const handleDownloadSrsDraft = () => {
    if (!srsDraftText) return;
    const blob = new Blob([srsDraftText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(briefForm.projectName || projects[0]?.projectName || data?.clientData?.project || 'project').replace(/\s+/g, '_')}_SRS_Draft.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMilestoneFeedback = async (projectId, status) => {
    setMilestoneSubmittingId(projectId);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/client/projects/${projectId}/milestone-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify({ status, comment: milestoneComments[projectId] || '' }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || 'Failed to submit feedback');
      setProjects((prev) => prev.map((p) => (p._id === projectId ? result.project : p)));
      setMilestoneComments((prev) => ({ ...prev, [projectId]: '' }));
    } catch (err) {
      alert(err.message || 'Failed to submit milestone feedback');
    } finally {
      setMilestoneSubmittingId(null);
    }
  };

  const handleDownloadReceipt = (bill) => {
    if (!window.html2pdf) {
      alert('PDF generator is still loading. Please try again.');
      return;
    }
    const receiptHtml = `
      <div style="font-family: Arial, sans-serif; color: #0f172a; padding: 36px; max-width: 700px; margin: auto; border: 1px solid #cbd5e1; border-radius: 8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0ea5e9; padding-bottom:16px; margin-bottom:20px;">
          <div>
            <h2 style="margin:0; color:#0369a1;">PAYMENT RECEIPT</h2>
            <p style="margin:4px 0 0; color:#475569;">NexByte Core Studio</p>
          </div>
          <div style="text-align:right;">
            <strong style="color:#059669; font-size:1.1rem;">PAID ✓</strong>
            <div style="font-size:12px; color:#64748b;">Receipt #${bill._id}</div>
          </div>
        </div>
        <p><strong>Received From:</strong> ${data?.clientData?.contactPerson} (${data?.clientData?.name})</p>
        <p><strong>Project:</strong> ${bill.project?.projectName || data?.clientData?.project || 'Project'}</p>
        <p><strong>Description:</strong> ${bill.description || 'Project Milestone Payment'}</p>
        <p><strong>Total Bill Amount:</strong> ₹${Number(bill.amount || 0).toFixed(2)}</p>
        <p><strong>Amount Paid:</strong> ₹${Number(bill.paidAmount || 0).toFixed(2)}</p>
        <p><strong>Payment Date:</strong> ${new Date(bill.paidAt || bill.updatedAt || Date.now()).toLocaleDateString()}</p>
        <p style="margin-top:32px; font-size:12px; color:#64748b; text-align:center;">Thank you for partnering with NexByte Core!</p>
      </div>
    `;
    const el = document.createElement('div');
    el.innerHTML = receiptHtml;
    window.html2pdf().from(el).set({
      margin: 0.2,
      filename: `receipt_${bill._id}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    }).save();
  };

  const loadRazorpayCheckout = () => {
    if (window.Razorpay) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleRazorpayPayment = async () => {
    if (!selectedBill) {
      return;
    }

    setIsProcessingPayment(true);
    try {
      const token = localStorage.getItem('token');
      const scriptLoaded = await loadRazorpayCheckout();
      if (!scriptLoaded) {
        throw new Error('Failed to load Razorpay checkout');
      }

      const orderRes = await fetch(`/api/bills/${selectedBill._id}/razorpay-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        throw new Error(orderData.message || 'Failed to create payment order');
      }

      const options = {
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'NexByte',
        description: `Bill payment for ${selectedBill._id}`,
        order_id: orderData.orderId,
        handler: async (response) => {
          try {
            const verifyRes = await fetch(`/api/bills/${selectedBill._id}/verify-razorpay-payment`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-auth-token': token,
              },
              body: JSON.stringify(response),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(verifyData.message || 'Payment verification failed');
            }

            setBills((currentBills) =>
              currentBills.map((bill) => (bill._id === verifyData._id ? verifyData : bill))
            );
            setMessageStatus('Payment completed successfully.');
            closeModal();
          } catch (verifyError) {
            setMessageStatus(verifyError.message || 'Payment verification failed');
            setIsProcessingPayment(false);
          }
        },
        prefill: {
          name: data?.clientData?.name || '',
          email: data?.clientData?.email || '',
          contact: data?.clientData?.phone || '',
        },
        notes: {
          billId: selectedBill._id,
        },
        theme: {
          color: '#1f7a8c',
        },
        modal: {
          ondismiss: () => {
            setIsProcessingPayment(false);
          },
        },
      };

      const razorpay = new window.Razorpay(options);
      razorpay.on('payment.failed', (response) => {
        const description = response?.error?.description || 'Payment failed';
        setMessageStatus(description);
        setIsProcessingPayment(false);
      });
      razorpay.open();
    } catch (err) {
      setMessageStatus(err.message);
      setIsProcessingPayment(false);
    }
  };

  const handleDownloadBill = (bill) => {
    if (bill.invoiceFile) {
      window.open(bill.invoiceFile, '_blank');
      return;
    }
    if (!data || !data.clientData) {
      alert('Client data is not yet loaded. Please wait a moment and try again.');
      return;
    }

    const projectName = bill.project?.projectName || data.clientData.project || 'Nexbyte Core Project';
    const invoiceContent = buildCenteredBrandCrestInvoiceHtml({
      bill,
      client: data.clientData,
      projectName,
      items: bill.items,
    });

    const element = document.createElement('div');
    element.innerHTML = invoiceContent;

    const opt = {
      margin:       0,
      filename:     `invoice_${bill._id}.pdf`,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2, backgroundColor: '#ffffff' },
      jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
    };

    window.html2pdf().from(element).set(opt).save();
  };

  if (error) {
    return (
      <div className="client-panel-error" style={{ padding: '20px', margin: '20px', border: '1px solid red', backgroundColor: '#ffebeb' }}>
        <h2 style={{ color: '#d8000c' }}>An Error Occurred</h2>
        <p>{error}</p>
        <p><strong>Troubleshooting Tips:</strong></p>
        <ul>
          <li>Please ensure you are logged in with a client account.</li>
          <li>If this is a new deployment, please verify that the environment variables (e.g., <code>MONGODB_URI</code>, <code>JWT_SECRET</code>) are correctly set in your hosting environment (like Vercel).</li>
          <li>Check your internet connection.</li>
        </ul>
      </div>
    );
  }

  if (!data) {
    return <div className="client-panel-loading">Loading...</div>;
  }

  const renderDashboard = () => (
    <div className="client-data">
      {projects.length > 0 ? projects.map(project => {
        const projectBills = bills.filter(b => b.project === project._id || (b.project && b.project._id === project._id) || (projects.length === 1 && !b.project));
        const totalPaid = projectBills.reduce((acc, bill) => acc + (bill.paidAmount || 0), 0);
        const totalBudgetNum = Number(project.totalBudget) || 0;
        const totalRemaining = Math.max(totalBudgetNum - totalPaid, 0);

        return (
        <div key={project._id} style={{ marginBottom: '30px', padding: '20px', border: '1px solid #30363d', borderRadius: '8px', backgroundColor: '#161b22' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ margin: 0 }}>Project: {project.projectName}</h2>
            {Array.isArray(project.associatedClients) && project.associatedClients.length > 1 && (
              <span style={{ fontSize: '0.8rem', padding: '4px 10px', borderRadius: '999px', background: 'rgba(88, 166, 255, 0.14)', color: '#58a6ff', border: '1px solid rgba(88, 166, 255, 0.35)' }}>
                Shared with: {project.associatedClients.map((c) => c?.clientName).filter(Boolean).join(', ') || `${project.associatedClients.length} clients`}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '20px', marginBottom: '20px', flexWrap: 'wrap' }}>
             <div style={{ background: '#21262d', padding: '15px', borderRadius: '8px', flex: 1, minWidth: '160px', border: '1px solid #30363d' }}>
               <h4 style={{ margin: '0 0 10px 0', color: '#8b949e' }}>Total Budget</h4>
               <p style={{ margin: 0, fontSize: '1.5em', color: '#58a6ff' }}>₹{totalBudgetNum.toLocaleString()}</p>
             </div>
             <div style={{ background: '#21262d', padding: '15px', borderRadius: '8px', flex: 1, minWidth: '160px', border: '1px solid #30363d' }}>
               <h4 style={{ margin: '0 0 10px 0', color: '#8b949e' }}>Total Paid</h4>
               <p style={{ margin: 0, fontSize: '1.5em', color: '#3fb950' }}>₹{totalPaid.toLocaleString()}</p>
             </div>
             <div style={{ background: '#21262d', padding: '15px', borderRadius: '8px', flex: 1, minWidth: '160px', border: '1px solid #30363d' }}>
               <h4 style={{ margin: '0 0 10px 0', color: '#8b949e' }}>Remaining</h4>
               <p style={{ margin: 0, fontSize: '1.5em', color: '#f85149' }}>₹{totalRemaining.toLocaleString()}</p>
             </div>
          </div>
          <ProjectTracker currentMilestone={project.milestone} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '20px' }}>
            <p><strong>Type:</strong> {project.projectType}</p>
            <p><strong>Status:</strong> {project.status}</p>
            <p><strong>Requirements:</strong> {project.projectDescription || project.projectRequirements}</p>
            <p><strong>Due Date:</strong> {project.projectDeadline ? new Date(project.projectDeadline).toLocaleDateString() : 'TBD'}</p>
            <p><strong>Maint. Charge:</strong> ₹{(project.monthlyMaintenanceCharge || 0).toLocaleString()}</p>
          </div>

          {(project.deliverables?.stagingUrl || project.deliverables?.figmaUrl || project.deliverables?.repoUrl) && (
            <div style={{ marginTop: '14px', padding: '12px', borderRadius: '8px', background: '#21262d', border: '1px solid #30363d', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <strong style={{ color: '#e6edf3' }}>Deliverables:</strong>
              {project.deliverables.stagingUrl && (
                <a href={project.deliverables.stagingUrl} target="_blank" rel="noreferrer" style={{ color: '#58a6ff' }}>Live Staging ↗</a>
              )}
              {project.deliverables.figmaUrl && (
                <a href={project.deliverables.figmaUrl} target="_blank" rel="noreferrer" style={{ color: '#a78bfa' }}>Figma Design ↗</a>
              )}
              {project.deliverables.repoUrl && (
                <a href={project.deliverables.repoUrl} target="_blank" rel="noreferrer" style={{ color: '#3fb950' }}>Repository ↗</a>
              )}
            </div>
          )}

          <div style={{ marginTop: '16px', padding: '14px', borderRadius: '8px', background: '#0d1117', border: '1px solid #30363d' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
              <strong>Milestone Sign-Off ({project.milestone || 'Planning'})</strong>
              <span style={{ fontSize: '0.85rem', color: project.clientApproval?.status === 'approved' ? '#3fb950' : project.clientApproval?.status === 'changes_requested' ? '#f85149' : '#8b949e' }}>
                Status: {project.clientApproval?.status || 'pending'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Optional feedback or revision notes..."
                value={milestoneComments[project._id] || ''}
                onChange={(e) => setMilestoneComments((prev) => ({ ...prev, [project._id]: e.target.value }))}
                style={{ flex: 1, minWidth: '200px', padding: '8px 10px', borderRadius: '6px', border: '1px solid #30363d', background: '#161b22', color: '#fff' }}
              />
              <button
                type="button"
                className="download-btn"
                disabled={milestoneSubmittingId === project._id}
                onClick={() => handleMilestoneFeedback(project._id, 'approved')}
              >
                Approve Milestone ✓
              </button>
              <button
                type="button"
                className="pay-now-btn"
                disabled={milestoneSubmittingId === project._id}
                onClick={() => handleMilestoneFeedback(project._id, 'changes_requested')}
              >
                Request Changes
              </button>
            </div>
          </div>
        </div>
      )}) : <p>No projects found yet.</p>}

      {(projects.length === 0 || projects.some((p) => String(p.associatedClient?._id || p.associatedClient) === String(resolvedClientId))) && (
      <div style={{ marginTop: '24px', padding: '20px', border: '1px solid #30363d', borderRadius: '8px', backgroundColor: '#161b22' }}>
        <h3>Project Brief & Requirements</h3>
        <p style={{ color: '#8b949e', marginBottom: '15px' }}>Update your project scope, target budget, or deadline anytime for our engineering team.</p>
        <form onSubmit={handleSaveProjectBrief} style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <input
              type="text"
              placeholder="Project Name"
              value={briefForm.projectName}
              onChange={(e) => setBriefForm({ ...briefForm, projectName: e.target.value })}
              required
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            />
            <input
              type="text"
              placeholder="Project Type (e.g., SaaS Web App)"
              value={briefForm.projectType}
              onChange={(e) => setBriefForm({ ...briefForm, projectType: e.target.value })}
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <input
              type="number"
              min="0"
              placeholder="Target Budget (INR)"
              value={briefForm.targetBudget}
              onChange={(e) => setBriefForm({ ...briefForm, targetBudget: e.target.value })}
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            />
            <input
              type="date"
              value={briefForm.projectDeadline}
              onChange={(e) => setBriefForm({ ...briefForm, projectDeadline: e.target.value })}
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            />
          </div>
          <textarea
            rows="4"
            placeholder="Describe your features, goals, and requirements..."
            value={briefForm.projectRequirements}
            onChange={(e) => setBriefForm({ ...briefForm, projectRequirements: e.target.value })}
            required
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button type="submit" className="download-btn" disabled={briefSaving}>
              {briefSaving ? 'Saving...' : 'Save Project Brief'}
            </button>
            {briefStatus && <span style={{ color: '#3fb950', fontSize: '0.9rem' }}>{briefStatus}</span>}
          </div>
        </form>
      </div>
      )}
    </div>
  );

  const renderBilling = () => {
    const totalPaid = bills.reduce((acc, bill) => acc + (bill.paidAmount || 0), 0);
    const totalBilled = bills.reduce((acc, bill) => acc + (bill.amount || 0), 0);
    const totalBudgetNum =
      projects.length > 0
        ? projects.reduce((acc, p) => acc + (Number(p.totalBudget) || 0), 0)
        : Number(data.clientData.totalBudget) || 0;
    const remainingBudget = Math.max(totalBudgetNum - totalPaid, 0);

    return (
      <div className="billing-view">
        <h2>Billing Information</h2>

        <div className="billing-summary">
          <div className="summary-card">
            <h4>Total Budget</h4>
            <p>₹{totalBudgetNum.toLocaleString()}</p>
          </div>
          <div className="summary-card">
            <h4>Total Billed</h4>
            <p>₹{totalBilled.toLocaleString()}</p>
          </div>
          <div className="summary-card">
            <h4>Total Paid</h4>
            <p>₹{totalPaid.toLocaleString()}</p>
          </div>
          <div className="summary-card remaining">
            <h4>Remaining Budget</h4>
            <p>₹{remainingBudget.toLocaleString()}</p>
          </div>
        </div>

        <div className="bills-list">
          {bills.map((bill) => {
            let status = bill.status;
            if (status === 'Unpaid' && new Date(bill.dueDate) < new Date()) {
              status = 'Overdue';
            }

            return (
              <div key={bill._id} className={`bill-card ${status.toLowerCase()}`}>
                <div className="bill-header">
                  <h3>{bill.project?.projectName || data.clientData.project || 'Project Invoice'}</h3>
                  <span>{bill._id}</span>
                </div>
                <div className="bill-details">
                  <p><strong>Bill Amount:</strong> ₹{bill.amount}</p>
                  <p><strong>Current Paid:</strong> ₹{bill.currentPaid ?? (bill.paidAmount || 0)}</p>
                  <p><strong>Total Paid:</strong> ₹{bill.paidAmount || 0}</p>
                  <p><strong>Remaining Amount:</strong> ₹{Math.max((bill.amount || 0) - (bill.paidAmount || 0), 0)}</p>
                  <p><strong>Due Date:</strong> {new Date(bill.dueDate).toLocaleDateString()}</p>
                  <p><strong>Status:</strong> <span className={`status ${status.toLowerCase()}`}>{status}</span></p>
                </div>
                  <div className="bill-actions">
                    {status !== 'Paid' && (
                      <button className="pay-now-btn" onClick={() => handlePayNow(bill)}>Pay Now</button>
                    )}
                    <button className="download-btn" onClick={() => handleDownloadBill(bill)}>Download Bill</button>
                    {(status === 'Paid' || (bill.paidAmount || 0) > 0) && (
                      <button className="download-btn" onClick={() => handleDownloadReceipt(bill)}>Download Receipt</button>
                    )}
                  </div>
              </div>
            );
          })}
          {bills.length === 0 && (
            <div className="no-bills">
              <p>You have no outstanding bills.</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderProfile = () => (
    <div className="profile-view">
      <h2>Profile Information</h2>
      <div className="profile-info">
        <p><strong>Client Name:</strong> {data.clientData.name}</p>
        <p><strong>Contact Person:</strong> {data.clientData.contactPerson}</p>
        <p><strong>Email:</strong> {data.clientData.email}</p>
        <p><strong>Assigned Project(s):</strong> {projects.length > 0 ? projects.map((p) => p.projectName).join(', ') : (data.clientData.project || 'N/A')}</p>
      </div>
      <div className="password-section">
        <h3>Change Password</h3>
        <button onClick={() => setShowPasswordChange(true)} className="change-password-btn">
          Change Password
        </button>
      </div>
      {passwordMessage && (
        <div className={`message ${passwordMessageStatus}`}>
          {passwordMessage}
        </div>
      )}
    </div>
  );

  const handleDownloadSrs = (project) => {
    if (!project || !project.srsDocument) {
      alert('SRS document is not available for this project.');
      return;
    }
    window.open(project.srsDocument, '_blank');
  };

  const renderSrs = () => (
    <div className="srs-view">
      <h2>Software Requirement Specifications</h2>
      {data?.clientData?.srsDocument && (
        <div style={{ marginBottom: '20px', padding: '15px', border: '1px solid #30363d', borderRadius: '8px' }}>
          <h3>{data.clientData.project || 'Main Project SRS'}</h3>
          <div className="srs-actions">
            <button className="download-btn" onClick={() => handleDownloadSrs({ srsDocument: data.clientData.srsDocument })}>
              Download / View SRS
            </button>
          </div>
        </div>
      )}
      {projects.length > 0 ? projects.map(project => (
        <div key={project._id} style={{ marginBottom: '20px', padding: '15px', border: '1px solid #30363d', borderRadius: '8px' }}>
          <h3>{project.projectName}</h3>
          {project.srsDocument ? (
            <div className="srs-actions">
              <button className="download-btn" onClick={() => handleDownloadSrs(project)}>
                Download / View SRS
              </button>
            </div>
          ) : (
            <p>No SRS document uploaded for this project yet.</p>
          )}
        </div>
      )) : (!data?.clientData?.srsDocument && <p>No projects found.</p>)}
      <div className="message-section" style={{ marginTop: '30px', padding: '20px', border: '1px solid #30363d', borderRadius: '8px', backgroundColor: '#161b22' }}>
        <h3>AI SRS Draft Generator</h3>
        <p style={{ color: '#8b949e', marginBottom: '12px' }}>Generate an instant technical SRS draft from your project brief to review or share with our architects.</p>
        <form onSubmit={handleGenerateSrsDraft} style={{ display: 'grid', gap: '10px' }}>
          <input
            type="text"
            placeholder="Target Users (e.g., Customers, Store Admins)"
            value={srsDraftInput.targetUsers}
            onChange={(e) => setSrsDraftInput({ ...srsDraftInput, targetUsers: e.target.value })}
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
          />
          <input
            type="text"
            placeholder="Key Features (comma-separated, e.g., Auth, Razorpay Checkout, Admin Analytics)"
            value={srsDraftInput.keyFeatures}
            onChange={(e) => setSrsDraftInput({ ...srsDraftInput, keyFeatures: e.target.value })}
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
          />
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="submit" className="download-btn" disabled={srsDraftLoading}>
              {srsDraftLoading ? 'Generating AI Draft...' : 'Generate AI SRS Draft'}
            </button>
            {srsDraftText && (
              <button type="button" className="download-btn" onClick={handleDownloadSrsDraft}>
                Download Draft (.md)
              </button>
            )}
          </div>
        </form>
        {srsDraftText && (
          <pre style={{ marginTop: '15px', whiteSpace: 'pre-wrap', background: '#0d1117', padding: '15px', borderRadius: '6px', border: '1px solid #30363d', maxHeight: '360px', overflowY: 'auto', color: '#e6edf3' }}>
            {srsDraftText}
          </pre>
        )}
      </div>

      <div className="message-section" style={{ marginTop: '30px' }}>
        <h3>Request Changes or Send a Message</h3>
        <form onSubmit={handleSendMessage}>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Enter your message here..."
            rows="5"
            required
          ></textarea>
          <button type="submit">Send Message</button>
        </form>
        {messageStatus && <p>{messageStatus}</p>}
      </div>
    </div>
  );

  const renderTickets = () => (
    <div className="srs-view">
      <h2>Support Tickets & Discussion</h2>
      <div style={{ marginBottom: '24px', padding: '18px', border: '1px solid #30363d', borderRadius: '8px', background: '#161b22' }}>
        <h3>Open a New Support Ticket</h3>
        <form onSubmit={handleCreateTicket} style={{ display: 'grid', gap: '10px', marginTop: '10px' }}>
          <input
            type="text"
            placeholder="Subject (e.g., Need staging domain update)"
            value={ticketForm.subject}
            onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
            required
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <select
              value={ticketForm.category}
              onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            >
              <option value="General">General</option>
              <option value="Feature Request">Feature Request</option>
              <option value="Bug / Issue">Bug / Issue</option>
              <option value="Billing">Billing</option>
            </select>
            <select
              value={ticketForm.priority}
              onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
              style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
          </div>
          <textarea
            rows="3"
            placeholder="Describe your question or issue..."
            value={ticketForm.message}
            onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
            required
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
          />
          <button type="submit" className="download-btn" disabled={ticketCreating} style={{ width: 'fit-content' }}>
            {ticketCreating ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </form>
      </div>

      <div style={{ display: 'grid', gap: '16px' }}>
        {tickets.length > 0 ? tickets.map((t) => (
          <div key={t._id} style={{ padding: '16px', border: '1px solid #30363d', borderRadius: '8px', background: '#161b22' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h3 style={{ margin: 0 }}>{t.subject}</h3>
              <span style={{ fontSize: '0.82rem', padding: '4px 10px', borderRadius: '999px', background: t.status === 'resolved' ? 'rgba(16,185,129,0.2)' : 'rgba(56,189,248,0.2)', color: t.status === 'resolved' ? '#34d399' : '#38bdf8' }}>
                {t.category} • {t.priority} • {t.status}
              </span>
            </div>
            <div style={{ marginTop: '12px', display: 'grid', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
              {(t.messages || []).map((m, idx) => (
                <div key={idx} style={{ padding: '8px 12px', borderRadius: '8px', background: m.senderRole === 'admin' ? 'rgba(56,189,248,0.12)' : '#0d1117', border: '1px solid #30363d' }}>
                  <div style={{ fontSize: '0.78rem', color: '#8b949e' }}>
                    <strong>{m.senderRole === 'admin' ? 'NexByte Support' : 'You'}</strong> • {new Date(m.createdAt).toLocaleString()}
                  </div>
                  <p style={{ margin: '4px 0 0' }}>{m.text}</p>
                </div>
              ))}
            </div>
            {t.status !== 'resolved' && (
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                <input
                  type="text"
                  placeholder="Write a reply..."
                  value={ticketReplies[t._id] || ''}
                  onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t._id]: e.target.value }))}
                  style={{ flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid #30363d', background: '#0d1117', color: '#fff' }}
                />
                <button type="button" className="download-btn" onClick={() => handleReplyTicket(t._id)}>
                  Reply
                </button>
              </div>
            )}
          </div>
        )) : <p>No support tickets yet.</p>}
      </div>
    </div>
  );

  const renderMeetings = () => (
    <div className="srs-view">
      <h2>Scheduled Google Meetings</h2>
      {clientMeetings.length > 0 ? (
        <div style={{ display: 'grid', gap: '16px', marginTop: '14px' }}>
          {clientMeetings.map((meet) => {
            const when = meet.scheduledAt ? new Date(meet.scheduledAt) : null;
            return (
              <div
                key={meet._id}
                style={{
                  padding: '18px',
                  border: '1px solid #30363d',
                  borderRadius: '8px',
                  background: '#161b22',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 style={{ margin: 0 }}>{meet.title}</h3>
                  <span style={{ fontSize: '0.84rem', color: '#8b949e' }}>
                    {when ? `${when.toLocaleDateString('en-IN')} • ${when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''} ({meet.durationMinutes || 45} mins)
                  </span>
                </div>
                {meet.project?.projectName && (
                  <p style={{ margin: '8px 0 4px', color: '#9ca3af', fontSize: '0.9rem' }}>
                    <strong>Project:</strong> {meet.project.projectName}
                  </p>
                )}
                <p style={{ margin: '8px 0 14px', whiteSpace: 'pre-line', color: '#d1d5db' }}>
                  {meet.description}
                </p>
                <a
                  href={meet.meetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="download-btn"
                  style={{ display: 'inline-block', textDecoration: 'none' }}
                >
                  Join Google Meet ↗
                </a>
              </div>
            );
          })}
        </div>
      ) : (
        <p>No meetings scheduled yet. When NexByte schedules a Google Meet with you, full details &amp; the link will appear here and in your email.</p>
      )}
    </div>
  );

  return (
    <div className="client-panel-container">
      <div className="sidebar">
        <h2>Client Panel</h2>
        <ul>
          <li onClick={() => setActiveView('dashboard')} className={activeView === 'dashboard' ? 'active' : ''}>
            Dashboard
          </li>
          <li onClick={() => setActiveView('srs')} className={activeView === 'srs' ? 'active' : ''}>
            SRS Document
          </li>
          <li onClick={() => setActiveView('billing')} className={activeView === 'billing' ? 'active' : ''}>
            Billing
          </li>
          <li onClick={() => setActiveView('meetings')} className={activeView === 'meetings' ? 'active' : ''}>
            Meetings ({clientMeetings.length})
          </li>
          <li onClick={() => setActiveView('tickets')} className={activeView === 'tickets' ? 'active' : ''}>
            Support Tickets
          </li>
          <li onClick={() => setActiveView('profile')} className={activeView === 'profile' ? 'active' : ''}>
            Profile
          </li>
        </ul>
      </div>
      <div className="main-content">
        <h1>{data.message}</h1>
        {activeView === 'dashboard' && renderDashboard()}
        {activeView === 'srs' && renderSrs()}
        {activeView === 'billing' && renderBilling()}
        {activeView === 'meetings' && renderMeetings()}
        {activeView === 'tickets' && renderTickets()}
        {activeView === 'profile' && renderProfile()}

        {isModalOpen && selectedBill && (
          <Modal isOpen={isModalOpen} onClose={closeModal}>
            <div className="manual-payment-modal">
              <h2>Complete Payment</h2>
              <p>Proceed with Razorpay secure checkout to pay this bill.</p>
              <div className="transaction-id-input">
                <label>Amount Due</label>
                <input
                  type="text"
                  value={`₹${Math.max((selectedBill.amount || 0) - (selectedBill.paidAmount || 0), 0).toFixed(2)}`}
                  readOnly
                />
              </div>
              <div className="transaction-id-input">
                <label>Payment Method</label>
                <input
                  type="text"
                  value="Razorpay Secure Checkout"
                  readOnly
                />
              </div>
              <div className="modal-actions">
                <button
                  onClick={handleRazorpayPayment}
                  disabled={isProcessingPayment}>
                  {isProcessingPayment ? 'Processing...' : 'Continue to Razorpay'}
                </button>
                <button onClick={closeModal}>Cancel</button>
              </div>
            </div>
          </Modal>
        )}
        {showPasswordChange && (
          <Modal isOpen={showPasswordChange} onClose={() => setShowPasswordChange(false)}>
            <div className="password-change-modal">
              <h2>Change Password</h2>
              <form onSubmit={handlePasswordChange}>
                <div className="password-input">
                  <label htmlFor="currentPassword">Current Password</label>
                  <input
                    type="password"
                    id="currentPassword"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="password-input">
                  <label htmlFor="newPassword">New Password</label>
                  <input
                    type="password"
                    id="newPassword"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="password-input">
                  <label htmlFor="confirmPassword">Confirm New Password</label>
                  <input
                    type="password"
                    id="confirmPassword"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-actions">
                  <button type="submit">Change Password</button>
                  <button type="button" onClick={() => setShowPasswordChange(false)}>Cancel</button>
                </div>
              </form>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
};

export default ClientPanel;
