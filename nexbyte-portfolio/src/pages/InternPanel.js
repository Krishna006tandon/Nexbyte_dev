import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './InternPanel.css';
import { useAuth } from '../context/AuthContext';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import CertificateResultCard from '../components/CertificateResultCard';
import { INTERN_PACKAGES } from '../constants/internPackages';

const InternPanel = () => {
  const { user, isIntern, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState('dashboard');
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Data states
  const [profile, setProfile] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [diaryEntries, setDiaryEntries] = useState([]);
  const [reports, setReports] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [resources, setResources] = useState([]);
  const [presentationTopics, setPresentationTopics] = useState([]);
  const [groupMeetings, setGroupMeetings] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [certificateData, setCertificateData] = useState(null);
  const [internReport, setInternReport] = useState(null);
  const [internOfWeek, setInternOfWeek] = useState(null);
  const [myInternOfWeekWins, setMyInternOfWeekWins] = useState(0);
  const [microProjects, setMicroProjects] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [checkInLoading, setCheckInLoading] = useState(false);

  // AI Growth analysis (generated on demand)
  const [growthAnalysis, setGrowthAnalysis] = useState(null);
  const [growthAnalysisLoading, setGrowthAnalysisLoading] = useState(false);
  const [growthAnalysisError, setGrowthAnalysisError] = useState(null);
  const [growthAnalysisNextAllowedAt, setGrowthAnalysisNextAllowedAt] = useState(null);
  
  // Form states
  const [offerLetter, setOfferLetter] = useState(null);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [updateStatus, setUpdateStatus] = useState('');
  const [updatePrUrl, setUpdatePrUrl] = useState('');
  const [updateDemoUrl, setUpdateDemoUrl] = useState('');
  const [diaryEntry, setDiaryEntry] = useState('');
  const [reportForm, setReportForm] = useState({
    skillsLearnedText: '',
    performanceScore: '',
    tasksCompleted: '',
    hoursWorked: '',
    feedback: '',
  });
  const [profileForm, setProfileForm] = useState({});
  const [skillsInput, setSkillsInput] = useState('');
  const [taskFilter, setTaskFilter] = useState('all');
  const [paperFiles, setPaperFiles] = useState({});
  const [submissionNotes, setSubmissionNotes] = useState({});
  const [submittingTopicId, setSubmittingTopicId] = useState(null);
  const [selectedPackageId, setSelectedPackageId] = useState('core_2m');
  const [resumeFile, setResumeFile] = useState(null);
  const [onboardingEducation, setOnboardingEducation] = useState('');
  const [onboardingExperience, setOnboardingExperience] = useState('Fresher');
  const [onboardingSkills, setOnboardingSkills] = useState('');
  const [onboardingCoverLetter, setOnboardingCoverLetter] = useState('');
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [settings, setSettings] = useState({
    emailNotifications: true,
    pushNotifications: false,
    theme: 'dark',
    language: 'en'
  });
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

  useEffect(() => {
    if (authLoading) return;
    
    if (!user) {
      navigate('/login');
      return;
    }
    
    if (user.role !== 'intern') {
      navigate('/dashboard');
      return;
    }
    
    fetchInternData();
  }, [user, isIntern, authLoading, navigate]);

  const fetchInternData = async () => {
    const token = localStorage.getItem('token');
    const headers = { 'x-auth-token': token };

    try {
      // Fetch all data in parallel with error handling for each endpoint
      const fetchWithErrorHandling = async (url, fallbackData = []) => {
        try {
          const response = await fetch(url, { headers });
          if (response.ok) {
            return await response.json();
          } else {
            console.warn(`Failed to fetch ${url}, using fallback data`);
            return fallbackData;
          }
        } catch (err) {
          console.warn(`Error fetching ${url}, using fallback data:`, err.message);
          return fallbackData;
        }
      };

      // Always fetch profile first; if fee is unpaid, block panel data loading.
      const profileData = await fetchWithErrorHandling('/api/profile', null);

      // Set data with fallbacks
      if (profileData) {
        setProfile(profileData);
        setOfferLetter(profileData.offerLetter);
        const loadedSkills = Array.isArray(profileData.skills) ? profileData.skills : [];
        setProfileForm({
          firstName: profileData.firstName || '',
          lastName: profileData.lastName || '',
          phone: profileData.phone || '',
          bio: profileData.bio || '',
          skills: loadedSkills
        });
        setSkillsInput(loadedSkills.join(', '));
        if (profileData.settings) {
          setSettings(prev => ({ ...prev, ...profileData.settings }));
        }
        if (profileData.internPackage) {
          setSelectedPackageId(profileData.internPackage);
        }
        if (loadedSkills.length > 0) {
          setOnboardingSkills(prev => prev || loadedSkills.join(', '));
        }
      }

      const onboardingLocked = Boolean(profileData?.internOnboardingStatus && profileData.internOnboardingStatus !== 'approved');
      if (profileData && (onboardingLocked || (profileData.offerStatus !== 'accepted' && profileData.internFeeStatus !== 'paid'))) {
        setTasks([]);
        setDiaryEntries([]);
        setReports([]);
        setNotifications([]);
        setResources([]);
        setPresentationTopics([]);
        setGroupMeetings([]);
        setTeamMembers([]);
        setCertificateData(null);
        return;
      }

      // Fetch remaining data with fallbacks
      const [tasksData, diaryData, reportsData, notificationsData, resourcesData, presentationTopicsData, groupMeetingsData, teamData, internshipRes, internReportRes, internOfWeekRes, myWinsRes, microProjectsRes, newCertRes, leaderboardRes] = await Promise.all([
        fetchWithErrorHandling('/api/tasks', []), // Uses intern auth middleware
        fetchWithErrorHandling('/api/diary', []),
        fetchWithErrorHandling('/api/reports', []),
        fetchWithErrorHandling('/api/notifications', []),
        fetchWithErrorHandling('/api/resources', []),
        fetchWithErrorHandling('/api/intern/presentation-topics', []),
        fetchWithErrorHandling('/api/intern/group-meetings', []),
        fetchWithErrorHandling('/api/team', []),
        fetchWithErrorHandling('/api/internships/me', null),
        fetchWithErrorHandling('/api/intern/my-report', null),
        fetchWithErrorHandling('/api/intern-of-week/current', null),
        fetchWithErrorHandling('/api/intern-of-week/me', { totalSelectionsForMe: 0 }),
        fetchWithErrorHandling('/api/intern/microprojects', []),
        fetchWithErrorHandling('/api/intern/my-certificate', null),
        fetchWithErrorHandling('/api/intern/leaderboard', [])
      ]);

      // Use new NexbyteCertificate if available, otherwise fallback to old certificate data
      if (newCertRes && newCertRes.success && newCertRes.certificate) {
        setCertificateData(newCertRes.certificate);
      } else if (internshipRes && internshipRes.certificateData) {
        setCertificateData(internshipRes.certificateData);
      } else {
        setCertificateData(null);
      }
      setTasks(tasksData);
      setDiaryEntries(diaryData);
      setReports(reportsData);
      setNotifications(notificationsData);
      setResources(resourcesData);
      setPresentationTopics(presentationTopicsData);
      setGroupMeetings(groupMeetingsData);
      setTeamMembers(teamData);
      setInternReport(internReportRes);
      setInternOfWeek(internOfWeekRes?.internOfWeek || null);
      setMyInternOfWeekWins(Number(myWinsRes?.totalSelectionsForMe || 0));
      setMicroProjects(Array.isArray(microProjectsRes) ? microProjectsRes : []);
      setLeaderboard(Array.isArray(leaderboardRes) ? leaderboardRes : []);

    } catch (err) {
      console.error('Error in fetchInternData:', err);
      setError(err.message);
    } finally {
      setDataLoading(false);
    }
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

  const handlePayInternshipFee = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      toast.error('Login required');
      return;
    }

    setIsProcessingPayment(true);
    try {
      const scriptLoaded = await loadRazorpayCheckout();
      if (!scriptLoaded) {
        throw new Error('Failed to load Razorpay checkout');
      }

      const orderRes = await fetch('/api/intern/razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
      });

      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok) {
        throw new Error(orderData.message || 'Failed to create payment order');
      }

      const options = {
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'NexByte',
        description: 'Internship Fee Payment',
        order_id: orderData.orderId,
        handler: async (response) => {
          try {
            const verifyRes = await fetch('/api/intern/verify-razorpay-payment', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-auth-token': token,
              },
              body: JSON.stringify(response),
            });

            const verifyData = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok) {
              throw new Error(verifyData.message || 'Payment verification failed');
            }

            toast.success('Payment successful. Access unlocked.');
            await fetchInternData();
          } catch (verifyError) {
            toast.error(verifyError.message || 'Payment verification failed');
          } finally {
            setIsProcessingPayment(false);
          }
        },
        prefill: {
          name: `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim(),
          email: profile?.email || '',
          contact: profile?.phone || '',
        },
        notes: {
          purpose: 'intern_fee',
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
      razorpay.on('payment.failed', (resp) => {
        const description = resp?.error?.description || 'Payment failed';
        toast.error(description);
        setIsProcessingPayment(false);
      });
      razorpay.open();
    } catch (err) {
      toast.error(err.message || 'Payment failed');
      setIsProcessingPayment(false);
    }
  };

  const handleDownloadOfferLetter = () => {
    if (!profile?.internshipStartDate || !profile?.internshipEndDate) {
      toast.error('Internship dates not available');
      return;
    }

    const startDate = new Date(profile.internshipStartDate).toLocaleDateString();
    const endDate = new Date(profile.internshipEndDate).toLocaleDateString();
    
    const offerContent = `
      <div style="font-family: 'Georgia', serif; padding: 60px; background: white; max-width: 800px; margin: 0 auto; border: 2px solid #2c3e50;">
        <div style="text-align: center; margin-bottom: 40px; border-bottom: 3px solid #3498db; padding-bottom: 20px;">
          <h1 style="color: #2c3e50; font-size: 32px; margin: 0; font-weight: bold;">NEXBYTE CORE</h1>
          <p style="color: #7f8c8d; font-size: 14px; margin: 5px 0 0 0;">Technology Solutions & Innovation</p>
        </div>
        
        <div style="margin-bottom: 30px;">
          <h2 style="color: #2c3e50; font-size: 24px; text-align: center; margin-bottom: 30px;">INTERNSHIP OFFER LETTER</h2>
        </div>
        
        <div style="margin-bottom: 30px;">
          <p style="color: #34495e; font-size: 16px; margin: 10px 0;"><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
          <p style="color: #34495e; font-size: 16px; margin: 10px 0;"><strong>To:</strong> ${user.email}</p>
          <p style="color: #34495e; font-size: 16px; margin: 10px 0;"><strong>Dear</strong> ${profileForm.firstName || 'Intern'},</p>
        </div>
        
        <div style="margin-bottom: 30px; line-height: 1.6;">
          <p style="color: #34495e; font-size: 16px; margin: 15px 0;">We are pleased to offer you the position of <strong>Intern Developer</strong> at NexByte Core. This internship opportunity will provide you with valuable hands-on experience in a dynamic technology environment.</p>
          
          <p style="color: #34495e; font-size: 16px; margin: 15px 0;"><strong>Internship Details:</strong></p>
          <ul style="color: #34495e; font-size: 16px; margin: 15px 0; padding-left: 20px;">
            <li style="margin: 8px 0;"><strong>Position:</strong> Intern Developer</li>
            <li style="margin: 8px 0;"><strong>Duration:</strong> ${startDate} to ${endDate}</li>
            <li style="margin: 8px 0;"><strong>Location:</strong> Remote</li>
            <li style="margin: 8px 0;"><strong>Department:</strong> Technology & Development</li>
          </ul>
          
          <p style="color: #34495e; font-size: 16px; margin: 15px 0;">During your internship, you will have the opportunity to work on real-world projects, collaborate with experienced developers, and enhance your technical skills in modern web and application development technologies.</p>
        </div>
        
        <div style="margin-bottom: 40px;">
          <p style="color: #34495e; font-size: 16px; margin: 15px 0;">We are excited to have you join our team and look forward to your contributions to NexByte Core.</p>
        </div>
        
        <div style="margin-top: 50px; border-top: 1px solid #bdc3c7; padding-top: 20px;">
          <p style="color: #34495e; font-size: 16px; margin: 10px 0;">Sincerely,</p>
          <p style="color: #2c3e50; font-size: 18px; font-weight: bold; margin: 10px 0;">The NexByte Core Team</p>
          <p style="color: #7f8c8d; font-size: 14px; margin: 5px 0;">Human Resources Department</p>
          </div>
      </div>
    `;

    const element = document.createElement('div');
    element.innerHTML = offerContent;
    
    window.html2pdf().from(element).save(`offer_letter_${user.email}.pdf`);
  };

  const handleAcceptOffer = async () => {
    if (!window.confirm('Are you sure you want to accept this internship offer?')) return;
    try {
      setIsSubmitting(true);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/intern/accept-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify({ status: 'accepted' })
      });

      if (response.ok) {
        toast.success('Offer accepted successfully!');
        await fetchInternData();
        setActiveSection('dashboard');
      } else {
        throw new Error('Failed to accept offer');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectOffer = async () => {
    if (!rejectionReason.trim()) {
      toast.error('Please provide a reason for rejection');
      return;
    }
    try {
      setIsSubmitting(true);
      const token = localStorage.getItem('token');
      const response = await fetch('/api/intern/reject-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify({ 
          status: 'rejected',
          reason: rejectionReason
        })
      });

      if (response.ok) {
        toast.success('Offer rejected successfully');
        setShowRejectForm(false);
        setRejectionReason('');
        await fetchInternData();
      } else {
        throw new Error('Failed to reject offer');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickStatusUpdate = async (taskId, newStatus) => {
    try {
      const token = localStorage.getItem('token');
      
      // Try intern-specific endpoint first
      let response = await fetch(`/api/intern/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify({ status: newStatus })
      });
      
      // If intern endpoint fails, try direct task update
      if (!response.ok && response.status === 403) {
        response = await fetch(`/api/tasks/${taskId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-auth-token': token
          },
          body: JSON.stringify({ status: newStatus })
        });
      }
      
      if (response.ok) {
        // Update local state
        setTasks(tasks.map(task => 
          task._id === taskId ? { ...task, status: newStatus } : task
        ));
        toast.success('✅ Task status updated successfully!');
      } else {
        const errorData = await response.json().catch(() => ({}));
        console.error('Update failed:', response.status, errorData);
        
        // Update locally if server update fails
        setTasks(tasks.map(task => 
          task._id === taskId ? { ...task, status: newStatus } : task
        ));
        toast.warning('⚠️ Updated locally only - server sync failed');
      }
    } catch (err) {
      console.error('Error updating task status:', err);
      // Update locally on error
      setTasks(tasks.map(task => 
        task._id === taskId ? { ...task, status: newStatus } : task
      ));
      toast.warning('⚠️ Updated locally only - network error');
    }
  };

  const handleTaskUpdate = async (taskId) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: 'GET',
        headers: { 'x-auth-token': token }
      });
      
      if (response.ok) {
        const task = await response.json();
        setSelectedTask(task);
        setUpdateStatus(task.status);
        setUpdatePrUrl(task.prUrl || '');
        setUpdateDemoUrl(task.demoUrl || '');
        setShowUpdateModal(true);
      }
    } catch (err) {
      console.error('Error fetching task:', err);
      toast.error('Error loading task details');
    }
  };

  const handleUpdateSubmit = async () => {
    if (!selectedTask || !updateStatus) return;
    
    try {
      const token = localStorage.getItem('token');
      
      // Update via intern-specific endpoint (supports PR & demo links)
      let response = await fetch(`/api/intern/tasks/${selectedTask._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify({
          status: updateStatus,
          prUrl: updatePrUrl,
          demoUrl: updateDemoUrl,
        })
      });

      // Fallback if needed
      if (!response.ok && (response.status === 403 || response.status === 404)) {
        response = await fetch(`/api/tasks/${selectedTask._id}/status`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-auth-token': token
          },
          body: JSON.stringify({ status: updateStatus })
        });
      }
      
      if (response.ok) {
        const updatedTask = await response.json().catch(() => null);
        setTasks(prevTasks => prevTasks.map(task =>
          task._id === selectedTask._id
            ? { ...task, ...(updatedTask && updatedTask._id ? updatedTask : {}), status: updatedTask?.status || updateStatus }
            : task
        ));
        toast.success('Task status saved to backend successfully!');
        setShowUpdateModal(false);
        setSelectedTask(null);
        setUpdateStatus('');
      } else {
        const errorData = await response.json().catch(() => ({}));
        console.error('All update attempts failed:', response.status, errorData);
        toast.error(`Failed to update task: ${errorData.message || errorData.msg || 'Permission denied'}`);
      }
    } catch (err) {
      console.error('Error updating task:', err);
      toast.error('Error updating task status');
    }
  };

  const handleTaskView = async (taskId) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: 'GET',
        headers: { 'x-auth-token': token }
      });
      
      if (response.ok) {
        const task = await response.json();
        setSelectedTask(task);
        setShowViewModal(true);
      }
    } catch (err) {
      console.error('Error viewing task:', err);
      toast.error('Error loading task details');
    }
  };

  const handleDiarySubmit = async () => {
    if (!diaryEntry.trim()) {
      toast.error('Please write something in your diary');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/diary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify({ content: diaryEntry })
      });

      if (response.ok) {
        toast.success('Diary entry saved!');
        setDiaryEntry('');
        fetchInternData();
      } else {
        throw new Error('Failed to save diary entry');
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleGenerateGrowthAnalysis = async () => {
    try {
      setGrowthAnalysisLoading(true);
      setGrowthAnalysisError(null);
      setGrowthAnalysisNextAllowedAt(null);

      const token = localStorage.getItem('token');
      const response = await fetch('/api/intern/growth-analysis', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify({ windowDays: 30 }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429 && data?.cooldown?.nextAllowedAt) {
          setGrowthAnalysisNextAllowedAt(data.cooldown.nextAllowedAt);
        }
        throw new Error(data.message || 'Failed to generate growth analysis');
      }

      setGrowthAnalysis(data);
      toast.success('AI growth analysis generated');
    } catch (e) {
      setGrowthAnalysisError(e.message);
      toast.error(e.message);
    } finally {
      setGrowthAnalysisLoading(false);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Login required');

      const skillsLearned = String(reportForm.skillsLearnedText || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30);

      const payload = {
        skillsLearned,
        performanceScore: reportForm.performanceScore === '' ? undefined : Number(reportForm.performanceScore),
        tasksCompleted: reportForm.tasksCompleted === '' ? 0 : Number(reportForm.tasksCompleted),
        hoursWorked: reportForm.hoursWorked === '' ? 0 : Number(reportForm.hoursWorked),
        feedback: reportForm.feedback,
      };

      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to submit report');
      }

      toast.success('Report submitted');
      setReportForm({
        skillsLearnedText: '',
        performanceScore: '',
        tasksCompleted: '',
        hoursWorked: '',
        feedback: '',
      });
      await fetchInternData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleProfileUpdate = async () => {
    try {
      const token = localStorage.getItem('token');
      const parsedSkills = String(skillsInput || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const payload = { ...profileForm, skills: parsedSkills };
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        toast.success('Profile updated successfully!');
        fetchInternData();
      } else {
        throw new Error('Failed to update profile');
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSettingsUpdate = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-auth-token': token
        },
        body: JSON.stringify(settings)
      });

      if (response.ok) {
        toast.success('Settings updated successfully!');
      } else {
        throw new Error('Failed to update settings');
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePaperFileChange = (topicId, file) => {
    setPaperFiles((currentFiles) => ({
      ...currentFiles,
      [topicId]: file || null,
    }));
  };

  const handleTopicNotesChange = (topicId, value) => {
    setSubmissionNotes((currentNotes) => ({
      ...currentNotes,
      [topicId]: value,
    }));
  };

  const handleResearchPaperSubmit = async (topicId) => {
    const file = paperFiles[topicId];
    if (!file) {
      toast.error('Please choose a PDF research paper first.');
      return;
    }

    try {
      setSubmittingTopicId(topicId);
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('researchPaper', file);
      formData.append('submissionNotes', submissionNotes[topicId] || '');

      const response = await fetch(`/api/intern/presentation-topics/${topicId}/submit`, {
        method: 'POST',
        headers: {
          'x-auth-token': token,
        },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to submit research paper');
      }

      setPresentationTopics((currentTopics) =>
        currentTopics.map((topic) => (topic._id === data._id ? data : topic))
      );
      setPaperFiles((currentFiles) => ({ ...currentFiles, [topicId]: null }));
      setSubmissionNotes((currentNotes) => ({ ...currentNotes, [topicId]: '' }));
      toast.success('Research paper submitted successfully.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmittingTopicId(null);
    }
  };

  const normalizeTaskStatus = (s) => String(s || '').trim().toLowerCase();
  const isCompletedTask = (status) => {
    const st = normalizeTaskStatus(status);
    return st === 'completed' || st === 'done' || st === 'approved';
  };
  const isPendingTask = (status) => {
    const st = normalizeTaskStatus(status);
    return st === 'pending' || st === 'to do' || st === 'todo' || st === 'backlog';
  };
  const isInProgressTask = (status) => {
    const st = normalizeTaskStatus(status);
    return st === 'in-progress' || st === 'in progress' || st === 'review' || st === 'testing' || st === 'needs review';
  };

  const filteredTasks = tasks.filter(task => {
    if (taskFilter === 'pending') return isPendingTask(task.status);
    if (taskFilter === 'in-progress') return isInProgressTask(task.status);
    if (taskFilter === 'completed') return isCompletedTask(task.status);
    return true;
  });

  const getTaskStats = () => {
    const total = tasks.length;
    const completed = tasks.filter(t => isCompletedTask(t.status)).length;
    const pending = tasks.filter(t => isPendingTask(t.status)).length;
    const inProgress = tasks.filter(t => isInProgressTask(t.status)).length;

    return { total, completed, pending, inProgress };
  };

  const getGrowthData = () => {
    return reports.map(report => ({
      date: new Date(report.date).toLocaleDateString(),
      skills: report.skillsLearned || [],
      performance: report.performanceScore || 0,
      feedback: report.feedback || ''
    }));
  };

  if (authLoading) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
        <p>Checking authentication...</p>
      </div>
    );
  }

  if (dataLoading) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
        <p>Loading Intern Panel...</p>
      </div>
    );
  }

  const handleResumeFileChange = (e) => {
    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
    if (!file) {
      setResumeFile(null);
      return;
    }

    const isPdf =
      file.type === 'application/pdf' ||
      (typeof file.name === 'string' && file.name.toLowerCase().endsWith('.pdf'));

    if (!isPdf) {
      toast.error('Only PDF files are allowed for CV / Resume upload.');
      e.target.value = '';
      setResumeFile(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('CV / Resume file must be under 5MB.');
      e.target.value = '';
      setResumeFile(null);
      return;
    }

    setResumeFile(file);
  };

  const handleSubmitOnboardingRequest = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    if (!token) {
      toast.error('Please login again.');
      return;
    }
    if (!selectedPackageId) {
      toast.error('Please select an internship package first.');
      return;
    }
    if (!resumeFile) {
      toast.error('Please upload your CV / Resume (PDF).');
      return;
    }

    setOnboardingSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('packageId', selectedPackageId);
      formData.append('resume', resumeFile);
      formData.append('education', onboardingEducation);
      formData.append('experience', onboardingExperience);
      formData.append('skills', onboardingSkills);
      formData.append('coverLetter', onboardingCoverLetter);

      const res = await fetch('/api/internship/onboarding-request', {
        method: 'POST',
        headers: {
          'x-auth-token': token,
        },
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to submit onboarding request.');
      }

      toast.success(data.message || 'Onboarding request submitted! Waiting for admin approval.');
      setResumeFile(null);
      await fetchInternData();
    } catch (err) {
      console.error('Onboarding submission error:', err);
      toast.error(err.message || 'Failed to submit onboarding request.');
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  const handleDailyCheckIn = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setCheckInLoading(true);
    try {
      const res = await fetch('/api/intern/check-in', {
        method: 'POST',
        headers: { 'x-auth-token': token },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Check-in failed');
      toast.success(data.message || 'Checked in for today!');
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              internCurrentStreak: data.currentStreak,
              internLongestStreak: data.longestStreak,
              internLastCheckInDate: data.lastCheckInDate,
              internCheckInDates: Array.from(new Set([...(prev.internCheckInDates || []), data.lastCheckInDate])),
            }
          : prev
      );
    } catch (err) {
      toast.error(err.message || 'Could not record check-in');
    } finally {
      setCheckInLoading(false);
    }
  };

  if (error) {
    return <div className="intern-panel-error">Error: {error}</div>;
  }

  if (profile && profile.internOnboardingStatus && profile.internOnboardingStatus !== 'approved') {
    const selectedPkg = INTERN_PACKAGES.find((p) => p.id === selectedPackageId) || INTERN_PACKAGES[1];

    if (profile.internOnboardingStatus === 'pending_review') {
      return (
        <div className="intern-panel-container">
          <ToastContainer position="top-right" autoClose={5000} />
          <div className="onboarding-gate-wrapper">
            <div className="onboarding-gate-card pending-review-card">
              <div className="gate-lock-badge pending">
                <i className="fas fa-hourglass-half"></i>
                <span>Pending Admin Approval</span>
              </div>
              <h2>Your Intern Onboarding Request Is Under Review</h2>
              <p className="gate-subtitle">
                All Intern Panel modules (Tasks, Micro-Projects, Diary, Resources, Certificates) remain locked until an admin reviews and approves your package and CV.
              </p>

              <div className="pending-summary-grid">
                <div className="pending-summary-item">
                  <span>Selected Package</span>
                  <strong>{profile.internPackageTitle || 'Selected Package'}</strong>
                </div>
                <div className="pending-summary-item">
                  <span>Request Status</span>
                  <strong>Pending Admin Review</strong>
                </div>
                <div className="pending-summary-item">
                  <span>Uploaded CV / Resume</span>
                  <strong>{profile.internResumeName || 'Resume.pdf'}</strong>
                </div>
                <div className="pending-summary-item">
                  <span>Submitted On</span>
                  <strong>
                    {profile.internOnboardingSubmittedAt
                      ? new Date(profile.internOnboardingSubmittedAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Recently'}
                  </strong>
                </div>
              </div>

              <div className="gate-locked-preview">
                <span><i className="fas fa-lock"></i> Tasks & Sprints</span>
                <span><i className="fas fa-lock"></i> Micro-Projects</span>
                <span><i className="fas fa-lock"></i> Daily Diary</span>
                <span><i className="fas fa-lock"></i> Resources & Meetings</span>
                <span><i className="fas fa-lock"></i> Certificates</span>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={fetchInternData}
                style={{ marginTop: '20px' }}
              >
                <i className="fas fa-sync-alt"></i> Check Approval Status
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="intern-panel-container">
        <ToastContainer position="top-right" autoClose={5000} />
        <div className="onboarding-gate-wrapper">
          <div className="onboarding-gate-card">
            <div className="gate-lock-badge">
              <i className="fas fa-lock"></i>
              <span>Intern Panel Locked</span>
            </div>
            <h2>Complete Internship Onboarding to Request Access</h2>
            <p className="gate-subtitle">
              Choose your internship package, upload your CV / Resume (PDF), and send an onboarding request. Nothing in the Intern Panel will unlock until your request is submitted and approved.
            </p>

            {profile.internOnboardingStatus === 'rejected' && (
              <div className="gate-rejection-alert">
                <strong>Previous Request Not Approved:</strong>{' '}
                {profile.internOnboardingRejectionReason || 'Please update your package or CV and submit again.'}
              </div>
            )}

            <div className="onboarding-steps-bar">
              <div className={`step-pill ${selectedPackageId ? 'done' : 'active'}`}>1. Choose Package</div>
              <div className={`step-pill ${resumeFile ? 'done' : 'active'}`}>2. Upload CV / Resume</div>
              <div className="step-pill">3. Send Request & Wait for Approval</div>
            </div>

            <form onSubmit={handleSubmitOnboardingRequest} className="onboarding-form">
              <div className="onboarding-section-label">Step 1: Select Internship Package</div>
              <div className="package-grid">
                {INTERN_PACKAGES.map((pkg) => {
                  const isSelected = selectedPackageId === pkg.id;
                  return (
                    <button
                      type="button"
                      key={pkg.id}
                      className={`package-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedPackageId(pkg.id)}
                    >
                      <div className="package-card-top">
                        <span className="package-badge">{pkg.badge}</span>
                      </div>
                      <h3>{pkg.title}</h3>
                      <div className="package-duration">{pkg.durationLabel}</div>
                      <p className="package-desc">{pkg.description}</p>
                      <ul className="package-features">
                        {pkg.features.map((feat, idx) => (
                          <li key={idx}>
                            <i className="fas fa-check"></i> {feat}
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>

              <div className="onboarding-section-label">Step 2: Upload Your CV / Resume (PDF, Max 5MB)</div>
              <div className="cv-upload-box">
                <input
                  id="intern-cv-upload"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleResumeFileChange}
                  required
                />
                <div className="cv-upload-hint">
                  {resumeFile ? (
                    <span className="cv-selected">
                      <i className="fas fa-file-pdf"></i> Selected: <strong>{resumeFile.name}</strong> ({(resumeFile.size / 1024).toFixed(0)} KB)
                    </span>
                  ) : (
                    <span>Upload your latest resume in PDF format (required before sending request).</span>
                  )}
                </div>
              </div>

              <div className="onboarding-details-grid">
                <div className="form-group">
                  <label>Education / College</label>
                  <input
                    type="text"
                    placeholder="e.g. B.Tech CSE, 3rd Year"
                    value={onboardingEducation}
                    onChange={(e) => setOnboardingEducation(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Experience Level</label>
                  <input
                    type="text"
                    placeholder="e.g. Fresher / 1 project"
                    value={onboardingExperience}
                    onChange={(e) => setOnboardingExperience(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '12px' }}>
                <label>Skills & Track</label>
                <input
                  type="text"
                  placeholder="e.g. React, Node.js, Python, UI/UX"
                  value={onboardingSkills}
                  onChange={(e) => setOnboardingSkills(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginTop: '12px' }}>
                <label>Short Note / Goals (Optional)</label>
                <textarea
                  rows="3"
                  placeholder="Tell us what you want to build or learn during this internship..."
                  value={onboardingCoverLetter}
                  onChange={(e) => setOnboardingCoverLetter(e.target.value)}
                />
              </div>

              <div className="onboarding-submit-row">
                <div className="selected-pkg-summary">
                  Selected: <strong>{selectedPkg.title} ({selectedPkg.durationLabel})</strong>
                </div>
                <button
                  type="submit"
                  className="btn btn-success"
                  disabled={onboardingSubmitting || !resumeFile}
                >
                  <i className="fas fa-paper-plane"></i>{' '}
                  {onboardingSubmitting ? 'Submitting Request...' : 'Send Onboarding Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (profile && profile.offerStatus !== 'accepted' && profile.internFeeStatus !== 'paid') {
    return (
      <div className="intern-panel-container">
        <ToastContainer position="top-right" autoClose={5000} />
        <div className="intern-panel-content" style={{ padding: '24px', width: '100%' }}>
          <div className="dashboard-card" style={{ maxWidth: '720px', margin: '0 auto' }}>
            <h2>Complete Payment to Access Intern Panel</h2>
            <p style={{ marginTop: '10px' }}>
              Internship Fee:{' '}
              <strong>{profile?.internFeeAmountInINR ?? 600} INR</strong>
            </p>
            <p style={{ opacity: 0.9, marginTop: '6px' }}>
              Your access will unlock automatically after Razorpay verification.
            </p>
            <button
              className="btn btn-success"
              onClick={handlePayInternshipFee}
              disabled={isProcessingPayment}
              style={{ marginTop: '14px' }}
            >
              {isProcessingPayment ? 'Opening Razorpay...' : 'Pay via Razorpay'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stats = getTaskStats();
  const growthData = getGrowthData();
  const internGrowthScore = internReport?.statistics?.growthScore ?? (growthData.length > 0 ? growthData[growthData.length - 1].performance : 0);

  return (
    <div className="intern-panel-container">
      <ToastContainer position="top-right" autoClose={5000} />
      
      {/* Sidebar Navigation */}
      <aside className="intern-sidebar">
        <div className="sidebar-header">
          <div className="intern-logo">
            <h3>NexByte</h3>
            <span>Intern Portal</span>
          </div>
        </div>
        
        <nav className="sidebar-nav">
          <ul>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'dashboard' ? 'active' : ''}`}
                onClick={() => setActiveSection('dashboard')}
              >
                <i className="fas fa-home"></i>
                Dashboard
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'offer' ? 'active' : ''}`}
                onClick={() => setActiveSection('offer')}
              >
                <i className="fas fa-file-contract"></i>
                Offer Letter
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'tasks' ? 'active' : ''}`}
                onClick={() => setActiveSection('tasks')}
              >
                <i className="fas fa-tasks"></i>
                Tasks
              </button>
            </li>
            <li>
              <button
                className={`nav-btn ${activeSection === 'microprojects' ? 'active' : ''}`}
                onClick={() => setActiveSection('microprojects')}
              >
                <i className="fas fa-briefcase"></i>
                Microprojects
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'profile' ? 'active' : ''}`}
                onClick={() => setActiveSection('profile')}
              >
                <i className="fas fa-user"></i>
                Profile
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'diary' ? 'active' : ''}`}
                onClick={() => setActiveSection('diary')}
              >
                <i className="fas fa-book"></i>
                Daily Diary
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'reports' ? 'active' : ''}`}
                onClick={() => setActiveSection('reports')}
              >
                <i className="fas fa-chart-line"></i>
                Growth Report
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'certificate' ? 'active' : ''}`}
                onClick={() => setActiveSection('certificate')}
              >
                <i className="fas fa-award"></i>
                Certificate
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'resources' ? 'active' : ''}`}
                onClick={() => setActiveSection('resources')}
              >
                <i className="fas fa-book-open"></i>
                Resources
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'presentation-topics' ? 'active' : ''}`}
                onClick={() => setActiveSection('presentation-topics')}
              >
                <i className="fas fa-file-pdf"></i>
                Presentation Topics
              </button>
            </li>
            <li>
              <button
                className={`nav-btn ${activeSection === 'meetings' ? 'active' : ''}`}
                onClick={() => setActiveSection('meetings')}
              >
                <i className="fas fa-video"></i>
                Group Meetings
              </button>
            </li>
            <li>
              <button 
                className={`nav-btn ${activeSection === 'settings' ? 'active' : ''}`}
                onClick={() => setActiveSection('settings')}
              >
                <i className="fas fa-cog"></i>
                Settings
              </button>
            </li>
          </ul>
        </nav>
        
        <div className="sidebar-footer">
          <div className="user-info">
            <div className="user-details">
              <p className="user-name">{profileForm.firstName || user.email.split('@')[0]}</p>
              <p className="user-role">Intern</p>
            </div>
          </div>
          <button 
            className="logout-btn"
            onClick={() => {
              localStorage.removeItem('token');
              navigate('/login');
            }}
          >
            <i className="fas fa-sign-out-alt"></i>
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="intern-main-content">
        <header className="content-header">
          <div className="header-left">
            <h1>Welcome back, {profileForm.firstName || 'Intern'}!</h1>
            <p>Here's what's happening with your internship today.</p>
          </div>
          <div className="header-right">
            <div className="notification-bell">
              <i className="fas fa-bell"></i>
              {notifications.length > 0 && (
                <span className="notification-badge">{notifications.length}</span>
              )}
            </div>
          </div>
        </header>

        <div className="content-body">
          {/* Dashboard Section */}
          {activeSection === 'dashboard' && (
            <div className="dashboard-section">
              <div className="stats-grid">
                <div className="stat-card total-tasks">
                  <div className="stat-icon">
                    <i className="fas fa-clipboard-list"></i>
                  </div>
                  <div className="stat-info">
                    <h3>{stats.total}</h3>
                    <p>Total Tasks</p>
                  </div>
                </div>
                
                <div className="stat-card completed-tasks">
                  <div className="stat-icon">
                    <i className="fas fa-check-circle"></i>
                  </div>
                  <div className="stat-info">
                    <h3>{stats.completed}</h3>
                    <p>Completed</p>
                  </div>
                </div>
                
                <div className="stat-card pending-tasks">
                  <div className="stat-icon">
                    <i className="fas fa-clock"></i>
                  </div>
                  <div className="stat-info">
                    <h3>{stats.pending}</h3>
                    <p>Pending</p>
                  </div>
                </div>
                
                <div className="stat-card growth-score">
                  <div className="stat-icon">
                    <i className="fas fa-chart-line"></i>
                  </div>
                  <div className="stat-info">
                    <h3>{internGrowthScore}%</h3>
                    <p>Growth Score</p>
                  </div>
                </div>
              </div>

              <div className="dashboard-grid">
                <div className="dashboard-card">
                  <h3>Intern of the Week</h3>
                  <div className="iow-card">
                    <div className="iow-row">
                      <span className="iow-label">This week</span>
                      <span className="iow-value">
                        {internOfWeek?.intern?.email ? internOfWeek.intern.email : 'Not announced yet'}
                      </span>
                    </div>
                    <div className="iow-row">
                      <span className="iow-label">Their total wins</span>
                      <span className="iow-value">{internOfWeek?.totalSelectionsForIntern ?? '—'}</span>
                    </div>
                    <div className="iow-row">
                      <span className="iow-label">Your total wins</span>
                      <span className="iow-value">{myInternOfWeekWins}</span>
                    </div>
                    {internOfWeek?.intern?._id && (user?._id || user?.id) && internOfWeek.intern._id === (user._id || user.id) && (
                      <div className="iow-highlight">You are Intern of the Week.</div>
                    )}
                  </div>
                </div>

                <div className="dashboard-card recent-tasks">
                  <h3>Recent Tasks</h3>
                  <div className="task-list-mini">
                    {tasks.slice(0, 3).map(task => (
                      <div key={task._id} className="task-item-mini">
                        <div className="task-info">
                          <h4>{task.title}</h4>
                          <span className={`status-badge ${task.status}`}>{task.status}</span>
                        </div>
                        {task.dueDate && (
                          <small>Due: {new Date(task.dueDate).toLocaleDateString()}</small>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="dashboard-card recent-diary">
                  <h3>Latest Diary Entry</h3>
                  {diaryEntries.length > 0 ? (
                    <div className="diary-preview">
                      <p className="diary-date">
                        {new Date(diaryEntries[0].date).toLocaleDateString()}
                      </p>
                      <p className="diary-content">
                        {diaryEntries[0].content.substring(0, 150)}...
                      </p>
                    </div>
                  ) : (
                    <p className="no-entries">No diary entries yet</p>
                  )}
                </div>

                <div className="dashboard-card">
                  <h3>Daily Check-In Streak</h3>
                  {(() => {
                    const istToday = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
                    const checkedInToday = profile?.internLastCheckInDate === istToday;
                    const streak = profile?.internCurrentStreak || 0;
                    const best = profile?.internLongestStreak || 0;
                    const totalDays = Array.isArray(profile?.internCheckInDates) ? profile.internCheckInDates.length : 0;
                    return (
                      <div style={{ display: 'grid', gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '1.35rem', fontWeight: 700, color: '#fbbf24' }}>
                            🔥 {streak} Day Streak
                          </span>
                          <small style={{ color: '#94a3b8' }}>Best: {best}d • Total: {totalDays}d</small>
                        </div>
                        <button
                          type="button"
                          className={`btn ${checkedInToday ? 'btn-secondary' : 'btn-success'}`}
                          onClick={handleDailyCheckIn}
                          disabled={checkInLoading || checkedInToday}
                        >
                          {checkedInToday ? 'Checked In Today ✓' : checkInLoading ? 'Checking In...' : 'Check In Today'}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                <div className="dashboard-card">
                  <h3>Certificate Readiness</h3>
                  {(() => {
                    const completedCount = stats.completed || 0;
                    const diaryCount = diaryEntries.length || 0;
                    const submittedPres = presentationTopics.filter((t) => t.status === 'submitted' || t.status === 'reviewed').length;
                    const taskScore = Math.min(completedCount / 3, 1) * 50;
                    const diaryScore = Math.min(diaryCount / 3, 1) * 30;
                    const presScore = Math.min(submittedPres / 1, 1) * 20;
                    const readinessPct = Math.round(taskScore + diaryScore + presScore);
                    return (
                      <div style={{ display: 'grid', gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                          <span>Overall Eligibility</span>
                          <strong style={{ color: readinessPct >= 100 ? '#34d399' : '#38bdf8' }}>{readinessPct}%</strong>
                        </div>
                        <div style={{ height: '10px', borderRadius: '999px', background: 'rgba(148,163,184,0.2)', overflow: 'hidden' }}>
                          <div style={{ width: `${readinessPct}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #34d399)' }} />
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                          Tasks: {Math.min(completedCount, 3)}/3 • Diary: {Math.min(diaryCount, 3)}/3 • Presentation: {Math.min(submittedPres, 1)}/1
                        </small>
                      </div>
                    );
                  })()}
                </div>

                <div className="dashboard-card">
                  <h3>Top Interns Leaderboard</h3>
                  {leaderboard.length > 0 ? (
                    <div style={{ display: 'grid', gap: '8px' }}>
                      {leaderboard.slice(0, 5).map((entry, idx) => (
                        <div
                          key={entry._id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            background: entry.isMe ? 'rgba(56, 189, 248, 0.14)' : 'rgba(15, 23, 42, 0.45)',
                            border: entry.isMe ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
                            fontSize: '0.86rem',
                          }}
                        >
                          <span>
                            <strong>#{idx + 1}</strong> {entry.displayName} {entry.isMe ? '(You)' : ''}
                          </span>
                          <span style={{ color: '#34d399', fontWeight: 600 }}>{entry.points} pts</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="no-entries">Leaderboard updates as tasks are completed.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Offer Letter Section */}
          {activeSection === 'offer' && (
            <div className="offer-section">
              <div className="section-header">
                <h2>Internship Offer Letter</h2>
                <p>Review and respond to your internship offer</p>
              </div>
              
              {offerLetter ? (
                <div className="offer-card">
                  <div className="offer-content" dangerouslySetInnerHTML={{ __html: offerLetter }} />
                  
                  <div className="offer-actions">
                    <button 
                      className="btn btn-primary"
                      onClick={handleDownloadOfferLetter}
                    >
                      <i className="fas fa-download"></i>
                      Download Offer Letter
                    </button>
                    
                    {(!profile?.offerStatus || profile?.offerStatus === 'pending') && (
                      <>
                        {profile?.internFeeStatus !== 'paid' ? (
                          <div style={{ width: '100%', marginTop: '12px' }}>
                            <div className="reject-form" style={{ background: 'rgba(255,255,255,0.05)' }}>
                              <h4>Internship Fee Payment</h4>
                              <p style={{ marginTop: '6px' }}>
                                Amount: <strong>{profile?.internFeeAmountInINR ?? 600} INR</strong>
                              </p>
                              <button
                                className="btn btn-success"
                                onClick={handlePayInternshipFee}
                                disabled={isProcessingPayment}
                                style={{ marginTop: '10px' }}
                              >
                                {isProcessingPayment ? 'Opening Razorpay...' : 'Pay via Razorpay'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button 
                              className="btn btn-success"
                              onClick={handleAcceptOffer}
                              disabled={isSubmitting}
                            >
                              <i className="fas fa-check"></i>
                              {isSubmitting ? 'Processing...' : 'Accept Offer'}
                            </button>
                            
                            <button 
                              className="btn btn-danger"
                              onClick={() => setShowRejectForm(!showRejectForm)}
                              disabled={isSubmitting}
                            >
                              <i className="fas fa-times"></i>
                              {showRejectForm ? 'Cancel' : 'Reject Offer'}
                            </button>
                          </>
                        )}
                        
                        {showRejectForm && (
                          <div className="reject-form">
                            <h4>Reason for Rejection</h4>
                            <textarea
                              placeholder="Please provide a reason for rejecting the offer"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              rows="4"
                              required
                            />
                            <button 
                              className="btn btn-danger"
                              onClick={handleRejectOffer}
                              disabled={!rejectionReason.trim() || isSubmitting}
                            >
                              {isSubmitting ? 'Submitting...' : 'Submit Rejection'}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    
                    {profile?.offerStatus === 'accepted' && (
                      <div className="offer-status accepted">
                        <i className="fas fa-check-circle"></i>
                        <span>Offer Accepted</span>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setActiveSection('dashboard')}
                          style={{ marginLeft: 12 }}
                        >
                          Go to Dashboard
                        </button>
                      </div>
                    )}
                    
                    {profile?.offerStatus === 'rejected' && (
                      <div className="offer-status rejected">
                        <i className="fas fa-times-circle"></i>
                        <span>Offer Rejected</span>
                        {profile.rejectionReason && (
                          <div className="rejection-reason">
                            <strong>Reason:</strong> {profile.rejectionReason}
                          </div>
                        )}
                      </div>
                    )}

                    {profile?.offerStatus === 'expired' && (
                      <div className="offer-status rejected">
                        <i className="fas fa-exclamation-triangle"></i>
                        <span>Offer Expired</span>
                        <div className="rejection-reason">
                          <strong>Note:</strong> Acceptance deadline passed. Please contact admin for next steps.
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="no-offer">
                  <i className="fas fa-file-contract"></i>
                  <h3>No Offer Letter Available</h3>
                  <p>Your offer letter hasn't been generated yet. Please check back later.</p>
                </div>
              )}
            </div>
          )}

          {/* Tasks Section */}
          {activeSection === 'tasks' && (
            <div className="tasks-section">
              <div className="section-header">
                <h2>Your Tasks</h2>
                <div className="task-filters">
                  <button
                    className={`filter-btn ${taskFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('all')}
                  >
                    All
                  </button>
                  <button
                    className={`filter-btn ${taskFilter === 'pending' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('pending')}
                  >
                    Pending
                  </button>
                  <button
                    className={`filter-btn ${taskFilter === 'in-progress' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('in-progress')}
                  >
                    In Progress
                  </button>
                  <button
                    className={`filter-btn ${taskFilter === 'completed' ? 'active' : ''}`}
                    onClick={() => setTaskFilter('completed')}
                  >
                    Completed
                  </button>
                </div>
              </div>
              
              {filteredTasks.length > 0 ? (
                <div className="task-list">
                  {filteredTasks.map(task => (
                    <div key={task._id} className={`task-card ${task.status}`}>
                      <div className="task-header">
                        <div className="task-title">
                          <h3>{task.title}</h3>
                          <span className={`priority-badge ${task.priority || 'medium'}`}>
                            {task.priority || 'Medium'}
                          </span>
                        </div>
                        <span className={`status-badge ${task.status}`}>
                          {task.status}
                        </span>
                      </div>
                      
                      <p className="task-description">{task.description}</p>
                      
                      <div className="task-meta">
                        {task.dueDate && (
                          <div className="due-date">
                            <i className="fas fa-calendar"></i>
                            Due: {new Date(task.dueDate).toLocaleDateString()}
                          </div>
                        )}
                        {task.assignedBy && (
                          <div className="assigned-by">
                            <i className="fas fa-user"></i>
                            Assigned by: {task.assignedBy}
                          </div>
                        )}
                        {task.prUrl && (
                          <div>
                            <a href={task.prUrl} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>
                              <i className="fas fa-code-branch"></i> PR Link ↗
                            </a>
                          </div>
                        )}
                        {task.demoUrl && (
                          <div>
                            <a href={task.demoUrl} target="_blank" rel="noreferrer" style={{ color: '#34d399' }}>
                              <i className="fas fa-external-link-alt"></i> Live Demo ↗
                            </a>
                          </div>
                        )}
                      </div>
                      
                      <div className="task-actions">
                        <div className="status-update-group">
                          <label>Update Status:</label>
                          <select
                            value={task.status}
                            onChange={(e) => handleQuickStatusUpdate(task._id, e.target.value)}
                            className="status-select"
                          >
                            <option value="pending">Pending</option>
                            <option value="in-progress">In Progress</option>
                            <option value="review">Under Review</option>
                            <option value="testing">Testing</option>
                            <option value="completed">Completed</option>
                            <option value="on-hold">On Hold</option>
                          </select>
                        </div>
                        <button 
                          className="btn btn-sm btn-primary"
                          onClick={() => handleTaskView(task._id)}
                        >
                          <i className="fas fa-eye"></i> View
                        </button>
                        <button 
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleTaskUpdate(task._id)}
                        >
                          <i className="fas fa-edit"></i> Details
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <i className="fas fa-tasks"></i>
                  <h3>No tasks assigned yet</h3>
                  <p>Check back later for new assignments.</p>
                </div>
              )}
            </div>
          )}

          {/* Microprojects Section */}
          {activeSection === 'microprojects' && (
            <div className="microprojects-section">
              <div className="section-header microprojects-header">
                <div>
                  <h2>Your Microprojects</h2>
                  <p>Focused assignments from the team, including individual and group work.</p>
                </div>
                <div className="microprojects-summary">
                  <span className="microprojects-summary-count">{microProjects.length}</span>
                  <span className="microprojects-summary-label">Assigned</span>
                </div>
              </div>

              {microProjects.length > 0 ? (
                <div className="microprojects-grid">
                  {microProjects.map((mp, index) => {
                    const assignedInterns = Array.isArray(mp.assignedInterns) ? mp.assignedInterns : [];
                    const assignmentType = assignedInterns.length > 1 ? 'Group' : 'Individual';
                    const createdDate = mp.createdAt
                      ? new Date(mp.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Recently assigned';

                    return (
                      <article key={mp._id} className="microproject-card">
                        <div className="microproject-card-top">
                          <div className="microproject-icon">
                            <i className="fas fa-layer-group"></i>
                          </div>
                          <div className="microproject-title-block">
                            <span className="microproject-eyebrow">Microproject #{index + 1}</span>
                            <h3>{mp.title}</h3>
                          </div>
                          <span className={`microproject-type ${assignmentType.toLowerCase()}`}>
                            {assignmentType}
                          </span>
                        </div>

                        <div className="microproject-details">
                          <h4>Project Details</h4>
                          <p>{mp.details}</p>
                        </div>

                        <div className="microproject-meta-grid">
                          <div className="microproject-meta-item">
                            <span className="microproject-meta-label">Assigned On</span>
                            <span className="microproject-meta-value">{createdDate}</span>
                          </div>
                          <div className="microproject-meta-item">
                            <span className="microproject-meta-label">Team Size</span>
                            <span className="microproject-meta-value">{Math.max(assignedInterns.length, 1)}</span>
                          </div>
                        </div>

                        <div className="microproject-assignees">
                          <div className="microproject-assignees-title">
                            <i className="fas fa-users"></i>
                            Assigned Interns
                          </div>
                          <div className="microproject-assignee-list">
                            {assignedInterns.length > 0 ? (
                              assignedInterns.map((intern) => (
                                <span key={intern._id || intern.email} className="microproject-assignee-chip">
                                  {intern.email || 'Intern'}
                                </span>
                              ))
                            ) : (
                              <span className="microproject-assignee-chip">You</span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="microprojects-empty">
                  <div className="microprojects-empty-icon">
                    <i className="fas fa-briefcase"></i>
                  </div>
                  <h3>No microprojects assigned yet</h3>
                  <p>New individual or group microprojects will appear here once the admin assigns them.</p>
                </div>
              )}
            </div>
          )}

          {/* Profile Section */}
          {activeSection === 'profile' && (
            <div className="profile-section">
              <div className="section-header">
                <h2>Profile Information</h2>
                <p>Update your personal information and skills</p>
              </div>
              
              <div className="profile-card">
                <div className="profile-form">
                  <div className="form-row">
                    <div className="form-group">
                      <label>First Name</label>
                      <input
                        type="text"
                        value={profileForm.firstName}
                        onChange={(e) => setProfileForm({...profileForm, firstName: e.target.value})}
                      />
                    </div>
                    <div className="form-group">
                      <label>Last Name</label>
                      <input
                        type="text"
                        value={profileForm.lastName}
                        onChange={(e) => setProfileForm({...profileForm, lastName: e.target.value})}
                      />
                    </div>
                  </div>
                  
                  <div className="form-group">
                    <label>Email</label>
                    <input type="email" value={user.email} disabled />
                  </div>
                  
                  <div className="form-group">
                    <label>Phone</label>
                    <input
                      type="tel"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm({...profileForm, phone: e.target.value})}
                    />
                  </div>
                  
                  <div className="form-group">
                    <label>Bio</label>
                    <textarea
                      value={profileForm.bio}
                      onChange={(e) => setProfileForm({...profileForm, bio: e.target.value})}
                      rows="4"
                      placeholder="Tell us about yourself..."
                    />
                  </div>
                  
                  <div className="form-group">
                    <label>Skills</label>
                    <input
                      type="text"
                      value={skillsInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setSkillsInput(raw);
                        setProfileForm({
                          ...profileForm,
                          skills: raw.split(',').map(s => s.trim()).filter(Boolean)
                        });
                      }}
                      placeholder="JavaScript, React, Node.js..."
                    />
                  </div>
                  
                  <button className="btn btn-primary" onClick={handleProfileUpdate}>
                    <i className="fas fa-save"></i>
                    Save Profile
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Daily Diary Section */}
          {activeSection === 'diary' && (
            <div className="diary-section">
              <div className="section-header">
                <h2>Daily Diary</h2>
                <p>Document your daily learning and experiences</p>
              </div>
              
              <div className="diary-card">
                <div className="diary-form">
                  <h3>Today's Entry</h3>
                  <textarea
                    value={diaryEntry}
                    onChange={(e) => setDiaryEntry(e.target.value)}
                    placeholder="What did you learn today? What challenges did you face? What accomplishments are you proud of?"
                    rows="6"
                  />
                  <button className="btn btn-primary" onClick={handleDiarySubmit}>
                    <i className="fas fa-save"></i>
                    Save Entry
                  </button>
                </div>
                
                <div className="diary-history">
                  <h3>Previous Entries</h3>
                  {diaryEntries.length > 0 ? (
                    <div className="diary-list">
                      {diaryEntries.map((entry, index) => (
                        <div key={entry._id || index} className="diary-item">
                          <div className="diary-header">
                            <span className="diary-date">
                              {new Date(entry.date).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="diary-content">{entry.content}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="no-entries">No previous entries found</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Growth Report Section */}
          {activeSection === 'reports' && (
            <div className="reports-section">
              <div className="section-header">
                <h2>Growth & Performance Report</h2>
                <p>Track your progress and skill development</p>
              </div>

              {internReport?.statistics && (
                <div className="dashboard-card" style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <h3 style={{ margin: 0 }}>Your Growth Snapshot</h3>
                    <span style={{ opacity: 0.85 }}>
                      Growth Score: <strong>{internReport.statistics.growthScore}%</strong>
                    </span>
                  </div>
                  <div className="stats-grid" style={{ marginTop: 12 }}>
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
                      <h4>Pending</h4>
                      <div className="stat-number">{internReport.statistics.pendingTasks}</div>
                    </div>
                  </div>
                </div>
              )}
               
              <div className="reports-grid">
                <div className="report-card performance-chart">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <h3 style={{ margin: 0 }}>AI Growth Analysis</h3>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleGenerateGrowthAnalysis}
                      disabled={growthAnalysisLoading}
                      style={{ padding: '8px 14px', fontSize: 14 }}
                    >
                      {growthAnalysisLoading ? 'Generating...' : 'Generate'}
                    </button>
                  </div>

                  {growthAnalysisNextAllowedAt && (
                    <p style={{ marginTop: 10, opacity: 0.9 }}>
                      Next available:{' '}
                      <strong>{new Date(growthAnalysisNextAllowedAt).toLocaleString()}</strong>
                    </p>
                  )}

                  {growthAnalysisError && (
                    <p style={{ marginTop: 12, color: '#ff6b6b' }}>{growthAnalysisError}</p>
                  )}

                  {growthAnalysis?.metrics ? (
                    <div style={{ marginTop: 14 }}>
                      <p style={{ margin: '6px 0' }}>
                        <strong>Window:</strong> {growthAnalysis.metrics.windowDays} days
                      </p>
                      <p style={{ margin: '6px 0' }}>
                        <strong>Tasks:</strong> {growthAnalysis.metrics.tasks?.completed || 0} completed / {growthAnalysis.metrics.tasks?.total || 0} total
                      </p>
                      <p style={{ margin: '6px 0' }}>
                        <strong>Avg Score:</strong> {growthAnalysis.metrics.reports?.avgPerformanceScore ?? 'N/A'}
                      </p>
                    </div>
                  ) : (
                    <p style={{ marginTop: 12, opacity: 0.9 }}>
                      Generate an AI summary based on your tasks, diary entries, and reports.
                    </p>
                  )}

                  {growthAnalysis?.analysis && (
                    <div style={{ marginTop: 14 }}>
                      {typeof growthAnalysis.analysis.overall_score !== 'undefined' && (
                        <p style={{ margin: '6px 0' }}>
                          <strong>Overall Score:</strong> {growthAnalysis.analysis.overall_score}
                        </p>
                      )}
                      {growthAnalysis.analysis.summary && (
                        <p style={{ margin: '10px 0', lineHeight: 1.5 }}>{growthAnalysis.analysis.summary}</p>
                      )}

                      {Array.isArray(growthAnalysis.analysis.strengths) && growthAnalysis.analysis.strengths.length > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <strong>Strengths</strong>
                          <ul>
                            {growthAnalysis.analysis.strengths.slice(0, 6).map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Array.isArray(growthAnalysis.analysis.improvement_areas) && growthAnalysis.analysis.improvement_areas.length > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <strong>Improve Next</strong>
                          <ul>
                            {growthAnalysis.analysis.improvement_areas.slice(0, 6).map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Array.isArray(growthAnalysis.analysis.next_7_days_plan) && growthAnalysis.analysis.next_7_days_plan.length > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <strong>Next 7 Days Plan</strong>
                          <ul>
                            {growthAnalysis.analysis.next_7_days_plan.slice(0, 7).map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                
                <div className="report-card skills-progress">
                  <h3>Skills Development</h3>
                  <div className="skills-list">
                    {Array.isArray(growthAnalysis?.analysis?.suggested_skills) && growthAnalysis.analysis.suggested_skills.length > 0 ? (
                      growthAnalysis.analysis.suggested_skills.slice(0, 10).map((skill, index) => (
                        <div key={index} className="skill-item">
                          <span className="skill-name">{skill}</span>
                        </div>
                      ))
                    ) : Array.isArray(profileForm.skills) && profileForm.skills.length > 0 ? (
                      profileForm.skills.map((skill, index) => (
                        <div key={index} className="skill-item">
                          <span className="skill-name">{skill}</span>
                        </div>
                      ))
                    ) : (
                      <p>No skills added yet</p>
                    )}
                  </div>
                </div>
                
                <div className="report-card recent-reports">
                  <h3>Recent Reports</h3>
                  <form onSubmit={handleSubmitReport} style={{ margin: '12px 0 14px' }}>
                    <div style={{ display: 'grid', gap: 10 }}>
                      <input
                        className="form-control"
                        placeholder="Skills learned (comma separated)"
                        value={reportForm.skillsLearnedText}
                        onChange={(e) => setReportForm((s) => ({ ...s, skillsLearnedText: e.target.value }))}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                        <input
                          className="form-control"
                          type="number"
                          min="0"
                          max="100"
                          placeholder="Performance (0-100)"
                          value={reportForm.performanceScore}
                          onChange={(e) => setReportForm((s) => ({ ...s, performanceScore: e.target.value }))}
                        />
                        <input
                          className="form-control"
                          type="number"
                          min="0"
                          placeholder="Tasks completed"
                          value={reportForm.tasksCompleted}
                          onChange={(e) => setReportForm((s) => ({ ...s, tasksCompleted: e.target.value }))}
                        />
                        <input
                          className="form-control"
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="Hours worked"
                          value={reportForm.hoursWorked}
                          onChange={(e) => setReportForm((s) => ({ ...s, hoursWorked: e.target.value }))}
                        />
                      </div>
                      <textarea
                        className="form-control"
                        rows={3}
                        placeholder="Feedback / Notes"
                        value={reportForm.feedback}
                        onChange={(e) => setReportForm((s) => ({ ...s, feedback: e.target.value }))}
                      />
                      <button className="btn btn-success" type="submit">
                        Submit Report
                      </button>
                    </div>
                  </form>
                  {reports.length > 0 ? (
                    <div className="report-list">
                      {reports.map((report, index) => (
                        <div key={report._id || index} className="report-item">
                          <div className="report-header">
                            <span className="report-date">
                              {new Date(report.date).toLocaleDateString()}
                            </span>
                            <span className="report-score">
                              Score: {report.performanceScore || 'N/A'}%
                            </span>
                          </div>
                          <p className="report-feedback">{report.feedback || 'No feedback available'}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>No reports available yet</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeSection === 'certificate' && (
            <div className="certificate-section animate-fade-in">
              <div className="section-header">
                <h2><i className="fas fa-award"></i> My Certificate</h2>
                <p>View your official NexByte Core internship certificate</p>
              </div>
              <div className="certificate-content" style={{ display: 'flex', justifyContent: 'center', padding: '20px' }}>
                {certificateData ? (
                  <CertificateResultCard certificate={certificateData} />
                ) : (
                  <div className="empty-state" style={{ textAlign: 'center', padding: '40px', backgroundColor: '#F8FAFC', borderRadius: '12px', width: '100%' }}>
                    <i className="fas fa-file-contract" style={{ fontSize: '48px', color: '#cbd5e1', marginBottom: '16px' }}></i>
                    <h3>Certificate Not Available</h3>
                    <p style={{ color: '#64748b' }}>Your certificate has not been issued yet. It will appear here once it is generated by the administration.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Resources Section */}
          {activeSection === 'resources' && (
            <div className="resources-section">
              <div className="section-header">
                <h2>Learning Resources</h2>
                <p>Access company documentation and learning materials</p>
              </div>
              
              <div className="resources-grid">
                {resources.length > 0 ? (
                  resources.map((resource, index) => (
                    <div key={resource._id || index} className="resource-card">
                      <div className="resource-icon">
                        <i className={`fas ${resource.type === 'document' ? 'fa-file-alt' : 'fa-video'}`}></i>
                      </div>
                      <h4>{resource.title}</h4>
                      <p>{resource.description}</p>
                      {resource.document ? (
                        <a href={resource.document} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                          <i className="fas fa-external-link-alt"></i>
                          Open Document
                        </a>
                      ) : resource.url ? (
                        <a href={resource.url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                          <i className="fas fa-external-link-alt"></i>
                          Open Resource
                        </a>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <i className="fas fa-book-open"></i>
                    <h3>No resources available</h3>
                    <p>Learning materials will be added soon.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === 'presentation-topics' && (
            <div className="presentation-topics-section">
              <div className="section-header">
                <h2>Presentation Topics</h2>
                <p>View assigned topics and submit your research paper in PDF format</p>
              </div>

              <div className="presentation-topic-list">
                {presentationTopics.length > 0 ? (
                  presentationTopics.map((topic) => (
                    <div key={topic._id} className="presentation-topic-card">
                      <div className="resource-admin-meta">
                        <span>{topic.status}</span>
                        <span>{topic.dueDate ? new Date(topic.dueDate).toLocaleDateString() : 'No Due Date'}</span>
                      </div>
                      <h3>{topic.title}</h3>
                      <p>{topic.description}</p>
                      {topic.researchPaperUrl ? (
                        <div className="presentation-topic-links">
                          <a href={topic.researchPaperUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                            <i className="fas fa-external-link-alt"></i>
                            View Submitted Paper
                          </a>
                          <p className="resource-tags">
                            Submitted: {topic.researchPaperOriginalName || 'Research Paper.pdf'}
                          </p>
                        </div>
                      ) : (
                        <p className="resource-tags">Research paper not submitted yet.</p>
                      )}

                      <div className="presentation-submit-box">
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={(e) => handlePaperFileChange(topic._id, e.target.files && e.target.files[0])}
                        />
                        <textarea
                          placeholder="Optional notes for admin"
                          value={submissionNotes[topic._id] || ''}
                          onChange={(e) => handleTopicNotesChange(topic._id, e.target.value)}
                        />
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => handleResearchPaperSubmit(topic._id)}
                          disabled={submittingTopicId === topic._id}
                        >
                          <i className="fas fa-upload"></i>
                          {submittingTopicId === topic._id ? 'Submitting...' : topic.researchPaperUrl ? 'Resubmit Paper' : 'Submit Paper'}
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <i className="fas fa-file-alt"></i>
                    <h3>No presentation topics assigned</h3>
                    <p>Admin will assign a presentation topic here when ready.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === 'meetings' && (
            <div className="resources-section">
              <div className="section-header">
                <h2>Group Meetings</h2>
                <p>Check upcoming intern meetings and join directly from here</p>
              </div>

              <div className="resources-grid">
                {groupMeetings.length > 0 ? (
                  groupMeetings.map((meeting) => (
                    <div key={meeting._id} className="resource-card">
                      <div className="resource-icon">
                        <i className="fas fa-video"></i>
                      </div>
                      <div className="resource-content">
                        <h3>{meeting.title}</h3>
                        <p>{meeting.description}</p>
                        <p><strong>Date:</strong> {formatMeetingDate(meeting.scheduledAt)}</p>
                        <p><strong>Time:</strong> {formatMeetingTime(meeting.scheduledAt)}</p>
                        <p><strong>Duration:</strong> {meeting.durationMinutes} minutes</p>
                        <a href={meeting.meetLink} target="_blank" rel="noreferrer" className="btn btn-primary">
                          Join Meet
                        </a>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <i className="fas fa-video-slash"></i>
                    <h3>No group meetings scheduled</h3>
                    <p>Admin jab next intern meet schedule karega to woh yahan dikh jayegi.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Team Section */}
          {activeSection === 'team' && (
            <div className="team-section">
              <div className="section-header">
                <h2>Team Directory</h2>
                <p>Meet your team members and mentors</p>
              </div>
              
              <div className="team-grid">
                {teamMembers.length > 0 ? (
                  teamMembers.map((member, index) => (
                    <div key={member._id || index} className="team-card">
                      <div className="member-avatar">
                        <i className="fas fa-user-circle"></i>
                      </div>
                      <h4>{member.name}</h4>
                      <p className="member-role">{member.role}</p>
                      <p className="member-email">{member.email}</p>
                      <div className="member-actions">
                        <button className="btn btn-primary btn-sm">
                          <i className="fas fa-envelope"></i>
                          Contact
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <i className="fas fa-users"></i>
                    <h3>No team members found</h3>
                    <p>Team directory will be updated soon.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Settings Section */}
          {activeSection === 'settings' && (
            <div className="settings-section">
              <div className="section-header">
                <h2>Settings</h2>
                <p>Manage your account preferences</p>
              </div>
              
              <div className="settings-card">
                <div className="setting-group">
                  <h3>Notifications</h3>
                  <div className="setting-item">
                    <label className="setting-toggle">
                      <input
                        type="checkbox"
                        checked={settings.emailNotifications}
                        onChange={(e) => setSettings({...settings, emailNotifications: e.target.checked})}
                      />
                      <span>Email Notifications</span>
                    </label>
                  </div>
                  <div className="setting-item">
                    <label className="setting-toggle">
                      <input
                        type="checkbox"
                        checked={settings.pushNotifications}
                        onChange={(e) => setSettings({...settings, pushNotifications: e.target.checked})}
                      />
                      <span>Push Notifications</span>
                    </label>
                  </div>
                </div>
                
                <div className="setting-group">
                  <h3>Appearance</h3>
                  <div className="setting-item">
                    <label>Theme</label>
                    <select
                      value={settings.theme}
                      onChange={(e) => setSettings({...settings, theme: e.target.value})}
                    >
                      <option value="dark">Dark</option>
                      <option value="light">Light</option>
                      <option value="auto">Auto</option>
                    </select>
                  </div>
                </div>
                
                <div className="setting-group">
                  <h3>Language</h3>
                  <div className="setting-item">
                    <select
                      value={settings.language}
                      onChange={(e) => setSettings({...settings, language: e.target.value})}
                    >
                      <option value="en">English</option>
                      <option value="hi">Hindi</option>
                      <option value="es">Spanish</option>
                    </select>
                  </div>
                </div>
                
                <button className="btn btn-primary" onClick={handleSettingsUpdate}>
                  <i className="fas fa-save"></i>
                  Save Settings
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
      
      {/* View Modal */}
      {showViewModal && selectedTask && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Task Details</h3>
              <button 
                className="modal-close-btn"
                onClick={() => {
                  setShowViewModal(false);
                  setSelectedTask(null);
                }}
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div className="modal-body">
              <div className="task-info">
                <h4>{selectedTask.title}</h4>
                <p><strong>Description:</strong> {selectedTask.description}</p>
                <p><strong>Status:</strong> <span className="current-status">{selectedTask.status}</span></p>
                <p><strong>Priority:</strong> <span className="priority-info">{selectedTask.priority || 'Medium'}</span></p>
                {selectedTask.dueDate && (
                  <p><strong>Due Date:</strong> {new Date(selectedTask.dueDate).toLocaleDateString()}</p>
                )}
              </div>
              
              <div className="modal-actions">
                <button 
                  className="btn btn-primary"
                  onClick={() => {
                    setShowViewModal(false);
                    setSelectedTask(null);
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Update Modal */}
      {showUpdateModal && selectedTask && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <h3>Update Task Status</h3>
              <button 
                className="modal-close-btn"
                onClick={() => {
                  setShowUpdateModal(false);
                  setSelectedTask(null);
                  setUpdateStatus('');
                }}
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div className="modal-body">
              <div className="task-info">
                <h4>{selectedTask.title}</h4>
                <p><strong>Description:</strong> {selectedTask.description}</p>
                <p><strong>Current Status:</strong> <span className="current-status">{selectedTask.status}</span></p>
                <p><strong>Priority:</strong> <span className="priority-info">{selectedTask.priority || 'Medium'}</span></p>
                {selectedTask.dueDate && (
                  <p><strong>Due Date:</strong> {new Date(selectedTask.dueDate).toLocaleDateString()}</p>
                )}
              </div>
              
              <div className="update-form">
                <label htmlFor="status-select">New Status:</label>
                <select
                  id="status-select"
                  value={updateStatus}
                  onChange={(e) => setUpdateStatus(e.target.value)}
                  className="status-select"
                >
                  <option value="">Select Status</option>
                  <option value="pending">Pending</option>
                  <option value="in-progress">In Progress</option>
                  <option value="review">Under Review</option>
                  <option value="testing">Testing</option>
                  <option value="approved">Approved</option>
                  <option value="completed">Completed</option>
                  <option value="on-hold">On Hold</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <label htmlFor="pr-url-input" style={{ marginTop: '10px', display: 'block' }}>GitHub PR / Commit Link (Optional):</label>
                <input
                  id="pr-url-input"
                  type="url"
                  placeholder="https://github.com/..."
                  value={updatePrUrl}
                  onChange={(e) => setUpdatePrUrl(e.target.value)}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', marginBottom: '8px' }}
                />

                <label htmlFor="demo-url-input" style={{ display: 'block' }}>Live Demo / Preview URL (Optional):</label>
                <input
                  id="demo-url-input"
                  type="url"
                  placeholder="https://..."
                  value={updateDemoUrl}
                  onChange={(e) => setUpdateDemoUrl(e.target.value)}
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', marginBottom: '10px' }}
                />
                
                <div className="modal-actions">
                  <button 
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowUpdateModal(false);
                      setSelectedTask(null);
                      setUpdateStatus('');
                      setUpdatePrUrl('');
                      setUpdateDemoUrl('');
                    }}
                  >
                    Cancel
                  </button>
                  <button 
                    className="btn btn-primary"
                    onClick={handleUpdateSubmit}
                    disabled={
                      !updateStatus ||
                      (updateStatus === selectedTask.status &&
                        updatePrUrl === (selectedTask.prUrl || '') &&
                        updateDemoUrl === (selectedTask.demoUrl || ''))
                    }
                  >
                    Update Task
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InternPanel;
