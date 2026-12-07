const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const InternshipApplication = require('./models/InternshipApplication');
const User = require('./models/User');
const InternshipRole = require('./models/InternshipRole');
const { getInternPackageById, resolveInternPromoCode } = require('./constants/internPackages');
const { screenInternResume } = require('./utils/cvScreener');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mailSender = require('./mailSender');
const { createTransporter, formatEmailSendError, getFromAddress, getPreviewUrl } = require('./utils/emailTransport');

const auth = (req, res, next) => {
  const token = req.cookies?.token || req.header('x-auth-token');
  if (!token) return res.status(401).json({ message: 'No token, authorization denied' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded.user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Token is not valid' });
  }
};

const admin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Access denied' });
  }
  next();
};

// Note: Multer is configured below with memory storage (upload handled in route).
const getUploadsDir = () =>
  process.env.VERCEL ? '/tmp/uploads/resumes' : path.join(__dirname, '../uploads/resumes');

const ensureUploadsDir = (uploadsDir) => {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
};

const sanitizeFilename = (name) => String(name || 'resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');

const saveResumeToLocal = (file) => {
  const uploadsDir = getUploadsDir();
  ensureUploadsDir(uploadsDir);
  const filename = `${Date.now()}-${sanitizeFilename(file.originalname)}`;
  fs.writeFileSync(path.join(uploadsDir, filename), file.buffer);
  return filename;
};

const getCloudinaryConfig = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
};

const getVercelBlobToken = () =>
  process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_BLOB_READ_WRITE_TOKEN;

const uploadResumeToVercelBlob = async (file) => {
  const token = getVercelBlobToken();
  if (!token) return null;

  const { put } = await import('@vercel/blob');

  const safeName = sanitizeFilename(file.originalname || 'resume.pdf');
  const key = `resumes/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  const blob = new Blob([file.buffer], { type: file.mimetype || 'application/pdf' });

  const result = await put(key, blob, {
    access: 'public',
    contentType: file.mimetype || 'application/pdf',
    addRandomSuffix: false, token,
  });

  return { url: result.url, pathname: result.pathname };
};

const getCloudinarySignedDownloadUrl = ({ publicId }) => {
  const cfg = getCloudinaryConfig();
  if (!cfg) return null;
  if (!publicId) return null;

  // Signed "raw/download" URL. Cloudinary expects signature over the provided params.
  // Example URL parameters include: public_id, attachment, expires_at, timestamp, signature, api_key.
  // (public_id for raw assets should include extension, e.g. "file.pdf")
  const timestamp = Math.floor(Date.now() / 1000);
  const expiresAt = timestamp + 5 * 60; // 5 minutes

  const paramsToSign = {
    attachment: true,
    expires_at: expiresAt,
    public_id: publicId,
    timestamp,
  };

  const signature = buildCloudinarySignature(paramsToSign, cfg.apiSecret);

  const qs = new URLSearchParams({
    api_key: cfg.apiKey,
    public_id: publicId,
    attachment: 'true',
    expires_at: String(expiresAt),
    timestamp: String(timestamp),
    signature,
  });

  return `https://api.cloudinary.com/v1_1/${cfg.cloudName}/raw/download?${qs.toString()}`;
};

const sha1 = (input) => crypto.createHash('sha1').update(String(input)).digest('hex');

const buildCloudinarySignature = (params, apiSecret) => {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return sha1(`${toSign}${apiSecret}`);
};

const sha1Base64Url = (input) =>
  crypto
    .createHash('sha1')
    .update(String(input))
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const buildCloudinaryDeliverySignatureComponent = ({ pathToSign, apiSecret }) => {
  // Signature format: s--SIGNATURE-- where SIGNATURE is first 8 chars of url-safe sha1 base64 digest.
  // Cloudinary signs the path that follows the signature component and typically includes a leading '/'.
  // See: https://cloudinary.com/documentation/delivery_url_signatures
  const normalized = pathToSign.startsWith('/') ? pathToSign : `/${pathToSign}`;
  const digest = sha1Base64Url(`${normalized}${apiSecret}`);
  return `s--${digest.slice(0, 8)}--`;
};

const extractCloudinaryVersionFromUrl = (url) => {
  if (typeof url !== 'string') return null;
  const match = url.match(/\/v(\d+)\//);
  return match ? match[1] : null;
};

const extractCloudinaryCloudNameFromUrl = (url) => {
  if (typeof url !== 'string') return null;
  const match = url.match(/^https?:\/\/res\.cloudinary\.com\/([^/]+)\//i);
  return match ? match[1] : null;
};

const getCloudinaryAuthenticatedRawDeliveryUrl = ({ publicId, version }) => {
  const cfg = getCloudinaryConfig();
  if (!cfg) return null;
  if (!publicId) return null;

  // Build path that comes AFTER the signature component.
  const versionPart = version ? `v${version}/` : '';
  // Cloudinary expects URL-encoded public_id path segments.
  const encodedPublicId = String(publicId)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const pathToSign = `${versionPart}${encodedPublicId}`;
  const sigComponent = buildCloudinaryDeliverySignatureComponent({
    pathToSign,
    apiSecret: cfg.apiSecret,
  });

  return `https://res.cloudinary.com/${cfg.cloudName}/raw/authenticated/${sigComponent}/${pathToSign}`;
};

const uploadResumeToCloudinary = async (file) => {
  const cfg = getCloudinaryConfig();
  if (!cfg) return null;

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `nexbyte_resume_${crypto.randomUUID()}`;
  // Ensure files are publicly downloadable (avoid 401 on delivery)
  const accessMode = 'public';
  const signature = buildCloudinarySignature(
    { public_id: publicId, timestamp, access_mode: accessMode },
    cfg.apiSecret
  );

  const form = new FormData();
  const blob = new Blob([file.buffer], { type: file.mimetype || 'application/pdf' });
  form.append('file', blob, file.originalname || 'resume.pdf');
  form.append('api_key', cfg.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('public_id', publicId);
  form.append('access_mode', accessMode);
  form.append('signature', signature);

  const url = `https://api.cloudinary.com/v1_1/${cfg.cloudName}/raw/upload`;
  const response = await fetch(url, { method: 'POST', body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg =
      data && data.error && data.error.message
        ? data.error.message
        : `Cloudinary upload failed (${response.status})`;
    throw new Error(msg);
  }

  return { publicId: data.public_id, secureUrl: data.secure_url };
};

const isHttpUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

const buildCloudinaryRawUrl = (publicId) => {
  const cfg = getCloudinaryConfig();
  if (!cfg || !publicId) return null;
  const encodedPublicId = String(publicId)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `https://res.cloudinary.com/${cfg.cloudName}/raw/upload/${encodedPublicId}`;
};

const getApplicationResumeRedirectUrl = (application) => {
  if (!application) return null;
  if (isHttpUrl(application.resumeUrl)) return application.resumeUrl;
  if (isHttpUrl(application.resume)) return application.resume;
  if (application.resumePublicId) return buildCloudinaryRawUrl(application.resumePublicId);
  return null;
};

const isCloudinaryRawUploadUrl = (value) =>
  typeof value === 'string' && /^https?:\/\/res\.cloudinary\.com\/[^/]+\/raw\/upload\//i.test(value);

const toCloudinaryAttachmentUrl = (rawUploadUrl) => {
  if (!isCloudinaryRawUploadUrl(rawUploadUrl)) return null;
  // Insert `fl_attachment/` directly after `/raw/upload/`.
  if (/\/raw\/upload\/fl_attachment\//i.test(rawUploadUrl)) return rawUploadUrl;
  return rawUploadUrl.replace(/\/raw\/upload\//i, '/raw/upload/fl_attachment/');
};

// Configure multer for file uploads (memory storage; Cloudinary upload in route)
const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: function (req, file, cb) {
    // Allow only PDF files
    const isPdf =
      file.mimetype === 'application/pdf' ||
      (typeof file.originalname === 'string' && file.originalname.toLowerCase().endsWith('.pdf'));
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  }
});

const DEFAULT_ROLES = [
  {
    name: 'Web Development Intern',
    description: 'Learn full-stack web development with React, Node.js, and modern frameworks',
    duration: '3 months',
    isActive: true,
    requirements: 'Basic HTML, CSS, JavaScript knowledge',
    skills: ['HTML', 'CSS', 'JavaScript', 'React', 'Node.js', 'MongoDB'],
    mentor: 'John Doe',
    maxInterns: 5,
    currentInterns: 0,
  },
  {
    name: 'Frontend Intern',
    description: 'Focus on modern frontend technologies and UI/UX best practices',
    duration: '2 months',
    isActive: true,
    requirements: 'HTML, CSS, JavaScript basics',
    skills: ['HTML', 'CSS', 'JavaScript', 'React', 'Vue.js', 'TailwindCSS'],
    mentor: 'Jane Smith',
    maxInterns: 3,
    currentInterns: 0,
  },
  {
    name: 'Backend Intern',
    description: 'Learn server-side development, databases, and API design',
    duration: '3 months',
    isActive: true,
    requirements: 'Basic programming knowledge',
    skills: ['Node.js', 'Express', 'MongoDB', 'REST APIs'],
    mentor: 'Mike Johnson',
    maxInterns: 4,
    currentInterns: 0,
  },
  {
    name: 'UI/UX Intern',
    description: 'Design beautiful user interfaces and improve user experience',
    duration: '2 months',
    isActive: true,
    requirements: 'Basic design knowledge',
    skills: ['Figma', 'User Research', 'Prototyping'],
    mentor: 'Sarah Wilson',
    maxInterns: 2,
    currentInterns: 0,
  },
  {
    name: 'Digital Marketing Intern',
    description: 'Learn digital marketing strategies and campaign management',
    duration: '2 months',
    isActive: true,
    requirements: 'Basic marketing knowledge',
    skills: ['SEO', 'Social Media Marketing', 'Google Analytics'],
    mentor: 'Tom Brown',
    maxInterns: 3,
    currentInterns: 0,
  },
  // Requested new roles
  {
    name: 'Software Development',
    description: 'Work on software development tasks, backend APIs, and product features.',
    duration: '3 months',
    isActive: true,
    requirements: 'Programming basics, problem solving, and willingness to learn',
    skills: ['JavaScript', 'Node.js', 'Git'],
    mentor: 'NexByte Mentor',
    maxInterns: 5,
    currentInterns: 0,
  },
  {
    name: 'App Development',
    description: 'Build mobile app features and learn modern app development practices.',
    duration: '3 months',
    isActive: true,
    requirements: 'Programming basics and interest in mobile development',
    skills: ['React Native', 'JavaScript', 'APIs'],
    mentor: 'NexByte Mentor',
    maxInterns: 5,
    currentInterns: 0,
  },
];

const ensureDefaultRoles = async () => {
  try {
    for (const role of DEFAULT_ROLES) {
      await InternshipRole.updateOne(
        { name: role.name },
        { $setOnInsert: role },
        { upsert: true }
      );
    }
  } catch (e) {
    // Don't fail API initialization if seeding fails
    console.warn('Failed to ensure default internship roles:', e.message);
  }
};

let emailLogs = [];
let cachedTransporter = null;

const getTransporter = () => {
  if (cachedTransporter) return cachedTransporter;
  try {
    cachedTransporter = createTransporter();
    return cachedTransporter;
  } catch (e) {
    console.warn('WARNING: Email transport is not configured. Internship emails will not be sent.', e.message);
    cachedTransporter = null;
    return null;
  }
};

const logEmail = ({ type, recipient, subject, status, error, messageId, previewUrl }) => {
  emailLogs.push({
    id: Date.now(),
    type,
    recipient,
    subject,
    sentAt: new Date().toISOString(),
    status,
    error,
    messageId,
    previewUrl,
  });
};

const sendMailLogged = async ({ type, to, subject, html }) => {
  const transporter = getTransporter();
  if (!transporter) {
    logEmail({ type, recipient: to, subject, status: 'skipped', error: 'SMTP not configured' });
    return { success: false, error: 'SMTP not configured' };
  }

  try {
    const info = await transporter.sendMail({
      from: getFromAddress('NexByte'),
      to,
      subject,
      html,
    });

    const previewUrl = getPreviewUrl(info);
    logEmail({ type, recipient: to, subject, status: 'sent', messageId: info.messageId, previewUrl });
    if (previewUrl) console.log('Email preview URL:', previewUrl);
    return { success: true, messageId: info.messageId, previewUrl };
  } catch (e) {
    const friendly = formatEmailSendError(e);
    logEmail({ type, recipient: to, subject, status: 'failed', error: friendly });
    return { success: false, error: friendly };
  }
};

const generateTempPassword = () => {
  // 10 chars temp password
  return crypto.randomBytes(8).toString('base64url').slice(0, 10);
};

const parseDateOrNull = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseAvailabilitySlots = (raw) => {
  if (!raw) return [];

  let values = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      values = parsed;
    } catch (e) {
      values = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  if (!Array.isArray(values)) values = [values];

  const seen = new Set();
  const slots = [];
  for (const v of values) {
    const d = parseDateOrNull(v);
    if (!d) continue;
    const key = d.toISOString();
    if (seen.has(key)) continue;
    seen.add(key);
    slots.push(d);
    if (slots.length >= 10) break;
  }

  return slots;
};

const generateOfferLetterHtml = (email, startDate, endDate, acceptanceDate) => {
  const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'TBD');
  const date = fmt(new Date());
  return `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
      <p><strong>Date:</strong> ${date}</p>
      <p><strong>Subject: Offer of Internship at NexByte_Core</strong></p>
      <p>Dear ${email},</p>
      <p>We are pleased to offer you an internship position at NexByte_Core.</p>
      <p>Your internship will be from <strong>${fmt(startDate)}</strong> to <strong>${fmt(endDate)}</strong>.</p>
      <p>Please confirm your acceptance of this offer by <strong>${fmt(acceptanceDate)}</strong>.</p>
      <p>Sincerely,</p>
      <p>The Nexbyte_Core Team</p>
    </div>
  `;
};

// GET all applications
router.get('/applications', auth, admin, async (req, res) => {
  try {
    const applications = await InternshipApplication.find().sort({ dateApplied: -1 });
    res.json(applications);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST intern onboarding request (Package selection + CV/Resume upload)
router.post('/onboarding-request', auth, upload.single('resume'), async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'intern') {
      return res.status(403).json({ message: 'Only intern accounts can submit onboarding requests.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Intern user not found.' });
    }

    if (user.internOnboardingStatus === 'approved') {
      return res.status(400).json({ message: 'Your onboarding request is already approved.' });
    }

    const { packageId, education, experience, skills, coverLetter, track, promoCode } = req.body || {};
    const pkg = getInternPackageById(packageId);
    if (!pkg) {
      return res.status(400).json({ message: 'Please select a valid internship package.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Please upload your CV / Resume in PDF format.' });
    }

    const promoResult = resolveInternPromoCode(promoCode, pkg.feeINR);
    if (promoCode && String(promoCode).trim() && !promoResult.valid) {
      return res.status(400).json({ message: `Invalid promo code "${promoCode}". Leave blank or enter a valid code.` });
    }

    let resume = null;
    let resumeUrl = null;
    let resumePublicId = null;
    let resumeBlobPath = null;
    const resumeOriginalName = req.file.originalname || 'resume.pdf';

    try {
      const blobUploaded = await uploadResumeToVercelBlob(req.file);
      if (blobUploaded) {
        resume = blobUploaded.pathname;
        resumeUrl = blobUploaded.url;
        resumeBlobPath = blobUploaded.pathname;
      } else {
        const uploaded = await uploadResumeToCloudinary(req.file);
        if (uploaded) {
          resume = uploaded.publicId;
          resumePublicId = uploaded.publicId;
          resumeUrl = uploaded.secureUrl;
        } else {
          resume = saveResumeToLocal(req.file);
        }
      }
    } catch (e) {
      console.warn('Onboarding resume upload failed; falling back to local storage.', e.message);
      resume = saveResumeToLocal(req.file);
    }

    const chosenTrack = String(track || (Array.isArray(user.skills) && user.skills[0]) || 'Full-Stack Web Development').trim();
    const normalizedSkills = String(skills || chosenTrack).trim();
    const applicantName = user.name || [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email;

    const screening = await screenInternResume({
      fileBuffer: req.file.buffer,
      mimeType: req.file.mimetype,
      chosenTrack,
      packageTitle: `${pkg.title} (${pkg.durationLabel})`,
      declaredSkills: normalizedSkills,
      resumeName: resumeOriginalName,
    });

    const promoNote = promoResult.valid ? ` • Promo ${promoResult.code}: ${promoResult.discountLabel}` : '';
    const notesText = `Selected Package: ${pkg.title} (${pkg.durationLabel} - ₹${promoResult.finalFeeINR}${promoNote})`;

    let application = null;
    if (user.internApplicationId) {
      application = await InternshipApplication.findById(user.internApplicationId);
    }

    if (application) {
      application.name = applicantName;
      application.email = user.email;
      application.phone = user.phone || 'Not provided';
      application.role = `${pkg.title} (${pkg.durationLabel}) - ${chosenTrack}`;
      application.education = String(education || application.education || 'Pursuing / Graduate').trim();
      application.experience = String(experience || application.experience || 'Fresher').trim();
      application.skills = normalizedSkills;
      application.coverLetter = String(coverLetter || '').trim();
      application.resume = resume;
      application.resumeUrl = resumeUrl;
      application.resumePublicId = resumePublicId;
      application.resumeBlobPath = resumeBlobPath;
      application.resumeOriginalName = resumeOriginalName;
      application.status = 'new';
      application.rejectionReason = '';
      application.notes = notesText;
      application.aiMatchScore = screening.aiMatchScore;
      application.aiSummary = screening.aiSummary;
      application.aiExtractedSkills = screening.aiExtractedSkills;
      application.dateApplied = new Date();
      await application.save();
    } else {
      application = await InternshipApplication.create({
        name: applicantName,
        email: user.email,
        phone: user.phone || 'Not provided',
        role: `${pkg.title} (${pkg.durationLabel}) - ${chosenTrack}`,
        education: String(education || 'Pursuing / Graduate').trim(),
        experience: String(experience || 'Fresher').trim(),
        skills: normalizedSkills,
        coverLetter: String(coverLetter || '').trim(),
        resume,
        resumeUrl,
        resumePublicId,
        resumeBlobPath,
        resumeOriginalName,
        status: 'new',
        notes: notesText,
        aiMatchScore: screening.aiMatchScore,
        aiSummary: screening.aiSummary,
        aiExtractedSkills: screening.aiExtractedSkills,
        internUser: user._id,
        internAccountCreatedAt: user.createdAt || new Date(),
        dateApplied: new Date(),
      });
    }

    const mergedSkills = Array.from(
      new Set([
        ...normalizedSkills.split(',').map((s) => s.trim()).filter(Boolean),
        ...(screening.aiExtractedSkills || []),
      ])
    );

    user.internPackage = pkg.id;
    user.internPackageTitle = `${pkg.title} (${pkg.durationLabel})`;
    user.internPackageDurationMonths = pkg.durationMonths;
    user.internType = pkg.internType;
    user.internFeeAmountInINR = promoResult.finalFeeINR;
    user.internPromoCode = promoResult.valid ? promoResult.code : '';
    user.internOnboardingStatus = 'pending_review';
    user.internOnboardingSubmittedAt = new Date();
    user.internOnboardingRejectionReason = '';
    user.internResumeUrl = resumeUrl || resume || '';
    user.internResumeName = resumeOriginalName;
    user.internApplicationId = application._id;
    user.aiMatchScore = screening.aiMatchScore;
    user.aiSummary = screening.aiSummary;
    user.aiExtractedSkills = screening.aiExtractedSkills || [];
    if (mergedSkills.length > 0) {
      user.skills = mergedSkills;
    }
    await user.save();

    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER || '';
    if (adminEmail) {
      await sendMailLogged({
        type: 'intern_onboarding_admin',
        to: adminEmail,
        subject: `New Intern Onboarding Request: ${applicantName} (${pkg.title} • AI Match ${screening.aiMatchScore}%)`,
        html: `
          <p>An intern has submitted their package & CV for approval:</p>
          <ul>
            <li><strong>Name:</strong> ${applicantName}</li>
            <li><strong>Email:</strong> ${user.email}</li>
            <li><strong>Package:</strong> ${pkg.title} (${pkg.durationLabel} • ₹${promoResult.finalFeeINR}${promoNote})</li>
            <li><strong>Track:</strong> ${chosenTrack}</li>
            <li><strong>Resume:</strong> ${resumeOriginalName}</li>
            <li><strong>AI Match Score:</strong> ${screening.aiMatchScore}%</li>
            <li><strong>AI Summary:</strong> ${screening.aiSummary}</li>
          </ul>
          <p>Review and approve/reject this request in Admin → Internship Applications or Team Management.</p>
        `,
      });
    }

    await sendMailLogged({
      type: 'intern_onboarding_received',
      to: user.email,
      subject: 'Internship Onboarding Request Received - NexByte',
      html: `
        <p>Hi ${applicantName},</p>
        <p>We have received your internship package selection (<strong>${pkg.title} - ${pkg.durationLabel}</strong>) and CV (<strong>${resumeOriginalName}</strong>).</p>
        <p>Our team is reviewing your request. Once approved, your Intern Panel will be unlocked for next steps.</p>
        <p>Regards,<br/>NexByte Team</p>
      `,
    });

    const safeUser = user.toObject();
    delete safeUser.password;
    return res.status(201).json({
      message: 'Onboarding request submitted! Waiting for admin approval.',
      user: safeUser,
      applicationId: application._id,
    });
  } catch (error) {
    console.error('Error submitting intern onboarding request:', error);
    return res.status(400).json({ message: error.message || 'Failed to submit onboarding request.' });
  }
});

// POST new application
router.post('/applications', upload.single('resume'), async (req, res) => {
  try {
    let resume = null;
    let resumeUrl = null;
    let resumePublicId = null;
    let resumeBlobPath = null;
    let resumeOriginalName = null;

    if (req.file) {
      resumeOriginalName = req.file.originalname || null;
      try {
        const blobUploaded = await uploadResumeToVercelBlob(req.file);
        if (blobUploaded) {
          resume = blobUploaded.pathname;
          resumeUrl = blobUploaded.url;
          resumeBlobPath = blobUploaded.pathname;
        } else {
          const uploaded = await uploadResumeToCloudinary(req.file);
          if (uploaded) {
            resume = uploaded.publicId;
            resumePublicId = uploaded.publicId;
            resumeUrl = uploaded.secureUrl;
          } else {
            resume = saveResumeToLocal(req.file);
          }
        }
      } catch (e) {
        console.warn('Resume upload failed; falling back to local storage.', e.message);
        resume = saveResumeToLocal(req.file);
      }
    }

    const interviewAvailability = parseAvailabilitySlots(req.body.interviewAvailability);

    const { name, email, phone, role, education, experience, skills, coverLetter } = req.body || {};
    const application = new InternshipApplication({
      name, email, phone, role, education, experience, skills, coverLetter,
      resume,
      resumeUrl,
      resumePublicId,
      resumeBlobPath,
      resumeOriginalName,
      interviewAvailability,
      dateApplied: new Date()
    });
    
    const savedApplication = await application.save();

    // Send applicant confirmation + admin notification (do not block the request on email issues)
    const applicantSubject = 'Application Received - NexByte Internship';
    const applicantHtml = `
      <p>Dear ${savedApplication.name},</p>
      <p>Thank you for applying to the NexByte Internship program. We have received your application.</p>
      <p><strong>Role:</strong> ${savedApplication.role}</p>
      <p><strong>Date Applied:</strong> ${new Date(savedApplication.dateApplied).toLocaleString()}</p>
      <p>We will review your application and get back to you soon.</p>
      <p>Regards,<br/>NexByte Team</p>
    `;

    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER || '';
    const adminSubject = `New Internship Application - ${savedApplication.role}`;
    const adminHtml = `
      <p>New internship application received.</p>
      <ul>
        <li><strong>Name:</strong> ${savedApplication.name}</li>
        <li><strong>Email:</strong> ${savedApplication.email}</li>
        <li><strong>Phone:</strong> ${savedApplication.phone}</li>
        <li><strong>Role:</strong> ${savedApplication.role}</li>
        <li><strong>Date Applied:</strong> ${new Date(savedApplication.dateApplied).toLocaleString()}</li>
      </ul>
    `;

    await sendMailLogged({ type: 'application_received', to: savedApplication.email, subject: applicantSubject, html: applicantHtml });
    if (adminEmail) {
      await sendMailLogged({ type: 'application_received_admin', to: adminEmail, subject: adminSubject, html: adminHtml });
    }

    res.status(201).json(savedApplication);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// GET application by ID
router.get('/applications/:id', auth, admin, async (req, res) => {
  try {
    console.log('Fetching application with ID:', req.params.id);
    const application = await InternshipApplication.findById(req.params.id);
    if (!application) {
      console.log('Application not found for ID:', req.params.id);
      return res.status(404).json({ message: 'Application not found' });
    }
    console.log('Application found:', application);
    res.json(application);
  } catch (error) {
    console.error('Error fetching application:', error);
    res.status(500).json({ message: error.message });
  }
});

// GET application resume by application ID
router.get('/applications/:id/resume', auth, admin, async (req, res) => {
  try {
    const forceDownload =
      req.query.download === '1' || String(req.query.download || '').toLowerCase() === 'true';

    const application = await InternshipApplication.findById(req.params.id).select(
      'resume resumeUrl resumePublicId resumeBlobPath resumeOriginalName'
    );

    if (!application) {
      return res.status(404).json({ message: 'Application not found' });
    }

    const cloudinaryPublicId =
      application.resumePublicId ||
      (typeof application.resume === 'string' && application.resume.startsWith('nexbyte_resume_')
        ? application.resume
        : null);

    // Cloudinary: prefer forcing browser download when requested.
    if (cloudinaryPublicId) {
      if (forceDownload) {
        const signedDownloadUrl = getCloudinarySignedDownloadUrl({ publicId: cloudinaryPublicId });
        if (signedDownloadUrl) return res.redirect(302, signedDownloadUrl);

        const rawUrl = buildCloudinaryRawUrl(cloudinaryPublicId);
        const attachmentUrl = rawUrl ? toCloudinaryAttachmentUrl(rawUrl) : null;
        if (attachmentUrl) return res.redirect(302, attachmentUrl);
      }

      const rawUrl = buildCloudinaryRawUrl(cloudinaryPublicId);
      if (rawUrl) return res.redirect(302, rawUrl);
    }

    const redirectUrl = getApplicationResumeRedirectUrl(application);
    if (redirectUrl) {
      if (forceDownload) {
        const attachmentUrl = toCloudinaryAttachmentUrl(redirectUrl);
        if (attachmentUrl) return res.redirect(302, attachmentUrl);

        // For non-Cloudinary URLs (e.g. Vercel Blob), proxy the bytes so the browser downloads it.
        try {
          const r = await fetch(redirectUrl);
          if (!r.ok) {
            return res.status(502).json({ message: 'Failed to fetch remote resume' });
          }
          const contentType = r.headers.get('content-type') || 'application/pdf';
          const downloadName = sanitizeFilename(application.resumeOriginalName || 'resume.pdf');
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
          const buf = Buffer.from(await r.arrayBuffer());
          return res.send(buf);
        } catch (e) {
          return res.status(502).json({ message: 'Failed to proxy resume download' });
        }
      }
      return res.redirect(302, redirectUrl);
    }

    if (application.resume && !isHttpUrl(application.resume)) {
      const uploadsDir = getUploadsDir();
      const filePath = path.join(uploadsDir, application.resume);
      const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(filePath);
      if (fs.existsSync(absolutePath)) {
        const downloadName = sanitizeFilename(application.resumeOriginalName || application.resume);
        return forceDownload ? res.download(absolutePath, downloadName) : res.sendFile(absolutePath);
      }
    }

    return res.status(404).json({ message: 'Resume file not found' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

// GET resume file
router.get('/resumes/:filename', auth, admin, async (req, res) => {
  const filename = path.basename(String(req.params.filename || '')); if (!filename || filename === '.' || filename === '..') return res.status(400).json({ message: 'Invalid filename' });
  const uploadsDir = getUploadsDir();
  const filePath = path.join(uploadsDir, filename);

  const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(filePath);
  
  if (fs.existsSync(absolutePath)) {
    res.sendFile(absolutePath);
  } else {
    try {
      const application = await InternshipApplication.findOne({
        $or: [{ resume: filename }, { resumePublicId: filename }],
      }).select('resume resumeUrl resumePublicId');
      const redirectUrl = getApplicationResumeRedirectUrl(application);
      if (redirectUrl) {
        return res.redirect(redirectUrl);
      }
    } catch (e) {
      // ignore and fall through
    }
    res.status(404).json({ message: 'Resume file not found' });
  }
});

// UPDATE application status
router.put('/applications/:id/status', auth, admin, async (req, res) => {
  try {
    const application = await InternshipApplication.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ message: 'Application not found' });
    }
    
    const previousStatus = application.status;
    const { status, notes, interviewDate, interviewMeetLink, rejectionReason, internType, internshipStartDate, internshipEndDate, acceptanceDate } = req.body;

    const allowedStatuses = ['new', 'reviewing', 'approved', 'rejected', 'interview', 'hired']; if (status && !allowedStatuses.includes(status)) return res.status(400).json({ message: 'Invalid application status' }); if (status) application.status = status;
    if (typeof notes === 'string') application.notes = notes;
    if (typeof rejectionReason === 'string') application.rejectionReason = rejectionReason;

    if (typeof interviewDate !== 'undefined') {
      const parsedInterview = parseDateOrNull(interviewDate);
      application.interviewDate = parsedInterview;
    }

    if (typeof interviewMeetLink === 'string') {
      application.interviewMeetLink = interviewMeetLink.trim();
    }

    // If moving to interview stage, interview date + meet link are required
    if (status === 'interview') {
      if (!application.interviewDate) {
        return res.status(400).json({ message: 'Interview date is required for interview status' });
      }
      if (!application.interviewMeetLink) {
        return res.status(400).json({ message: 'Google Meet link is required for interview status' });
      }
      if (!/^https?:\/\//i.test(application.interviewMeetLink)) {
        return res.status(400).json({ message: 'Interview meet link must be a valid URL' });
      }
    }
    
    const updatedApplication = await application.save();

    // Send status email if status changed (best-effort)
    if (status && status !== previousStatus) {
      if (status === 'reviewing') {
        await sendMailLogged({
          type: 'application_reviewing',
          to: updatedApplication.email,
          subject: 'Your Internship Application is Under Review - NexByte',
          html: `
            <p>Dear ${updatedApplication.name},</p>
            <p>Your application for <strong>${updatedApplication.role}</strong> is now under review.</p>
            <p>We will reach out with next steps soon.</p>
            <p>Regards,<br/>NexByte Team</p>
          `,
        });
      } else if (status === 'interview') {
        const tz = process.env.AUTOMATION_TIMEZONE || 'Asia/Kolkata';
        const when = updatedApplication.interviewDate
          ? new Date(updatedApplication.interviewDate).toLocaleString('en-IN', {
              timeZone: tz,
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : null;

        const meetLink = updatedApplication.interviewMeetLink || '';
        await sendMailLogged({
          type: 'application_interview',
          to: updatedApplication.email,
          subject: 'Interview Scheduled - NexByte Internship',
          html: `
            <p>Dear ${updatedApplication.name},</p>
            <p>Your application for <strong>${updatedApplication.role}</strong> has moved to the interview stage.</p>
            ${when ? `<p><strong>Interview Date & Time:</strong> ${when} (${tz})</p>` : ``}
            ${meetLink ? `<p><strong>Google Meet Link:</strong> <a href="${meetLink}">${meetLink}</a></p>` : ``}
            <p>Please join the meeting on time. If you need to reschedule, reply to this email.</p>
            <p>Regards,<br/>NexByte Team</p>
          `,
        });
      } else if (status === 'approved') {
        // Auto-create intern account + email credentials (only once, to avoid resetting password repeatedly)
        if (!application.internUser) {
          const oneDayMs = 24 * 60 * 60 * 1000;
          const start = parseDateOrNull(internshipStartDate) || new Date();
          const end = parseDateOrNull(internshipEndDate) || new Date(Date.now() + 90 * oneDayMs);
          const acceptBy = parseDateOrNull(acceptanceDate) || new Date(Date.now() + 2 * oneDayMs);
          const safeInternType = internType === 'stipend' ? 'stipend' : 'free';

          const offerLetterContent = generateOfferLetterHtml(updatedApplication.email, start, end, acceptBy);
          const plainPassword = generateTempPassword();
          const salt = await bcrypt.genSalt(10);
          const hashedPassword = await bcrypt.hash(plainPassword, salt);

          let internUserDoc = await User.findOne({ email: updatedApplication.email });
          if (internUserDoc && internUserDoc.role === 'admin') { return res.status(400).json({ message: 'Cannot convert an admin account to an intern account.' }); } else if (!internUserDoc) {
            internUserDoc = new User({
              email: updatedApplication.email,
              password: hashedPassword,
              role: 'intern',
              internType: safeInternType,
              internshipStartDate: start,
              internshipEndDate: end,
              acceptanceDate: acceptBy,
              offerLetter: offerLetterContent,
              offerStatus: 'pending',
              internshipStatus: 'not_started',
            });
          } else {
            internUserDoc.password = hashedPassword;
            internUserDoc.role = 'intern';
            internUserDoc.internType = safeInternType;
            internUserDoc.internshipStartDate = start;
            internUserDoc.internshipEndDate = end;
            internUserDoc.acceptanceDate = acceptBy;
            internUserDoc.offerLetter = offerLetterContent;
            internUserDoc.offerStatus = internUserDoc.offerStatus || 'pending';
          }

          await internUserDoc.save();
          application.internUser = internUserDoc._id;
          application.internAccountCreatedAt = new Date();
          await application.save();

          const emailResult = await mailSender.sendUserCredentials(updatedApplication.email, {
            role: 'intern',
            password: plainPassword,
            internshipStartDate: start,
            internshipEndDate: end,
            acceptanceDate: acceptBy,
            offerLetterContent,
          });

          logEmail({
            type: 'intern_credentials',
            recipient: updatedApplication.email,
            subject: '🎓 Welcome to NexByte - Internship Account Created',
            status: emailResult.success ? 'sent' : 'failed',
            error: emailResult.success ? undefined : emailResult.error,
            messageId: emailResult.messageId,
            previewUrl: emailResult.previewUrl,
          });
        } else {
          // Linked intern account (e.g., self-signup intern onboarding request)
          const linkedIntern = await User.findById(application.internUser);
          if (linkedIntern) {
            const oneDayMs = 24 * 60 * 60 * 1000;
            const durationDays = (Number(linkedIntern.internPackageDurationMonths) || 2) * 30;
            const start = parseDateOrNull(internshipStartDate) || linkedIntern.internshipStartDate || new Date();
            const end = parseDateOrNull(internshipEndDate) || linkedIntern.internshipEndDate || new Date(start.getTime() + durationDays * oneDayMs);
            const acceptBy = parseDateOrNull(acceptanceDate) || linkedIntern.acceptanceDate || new Date(Date.now() + 2 * oneDayMs);

            linkedIntern.internOnboardingStatus = 'approved';
            linkedIntern.internOnboardingRejectionReason = '';
            if (internType === 'stipend' || internType === 'free') {
              linkedIntern.internType = internType;
            }
            linkedIntern.internshipStartDate = start;
            linkedIntern.internshipEndDate = end;
            linkedIntern.acceptanceDate = acceptBy;
            if (!linkedIntern.offerLetter) {
              linkedIntern.offerLetter = generateOfferLetterHtml(linkedIntern.email, start, end, acceptBy);
            }
            if (Number(linkedIntern.internFeeAmountInINR) === 0) {
              linkedIntern.internFeeStatus = 'paid';
              linkedIntern.internPaymentStatus = 'paid';
              linkedIntern.internFeePaidAt = linkedIntern.internFeePaidAt || new Date();
            }
            linkedIntern.offerStatus = linkedIntern.offerStatus || 'pending';
            await linkedIntern.save();
          }

          await sendMailLogged({
            type: 'application_approved',
            to: updatedApplication.email,
            subject: 'Your Internship Request is Approved - NexByte',
            html: `
              <p>Dear ${updatedApplication.name},</p>
              <p>Your onboarding request and CV for <strong>${updatedApplication.role}</strong> have been approved!</p>
              <p>Please log in to your Intern Panel to review your offer letter / complete next steps and unlock your dashboard.</p>
              <p>Regards,<br/>NexByte Team</p>
            `,
          });
        }
      } else if (status === 'rejected') {
        if (application.internUser) {
          await User.findByIdAndUpdate(application.internUser, {
            $set: {
              internOnboardingStatus: 'rejected',
              internOnboardingRejectionReason:
                updatedApplication.rejectionReason || 'Your request was not approved. Please review your details and resubmit.',
            },
          });
        }
        await sendMailLogged({
          type: 'application_rejected',
          to: updatedApplication.email,
          subject: 'Regarding Your Internship Application - NexByte',
          html: `
            <p>Dear ${updatedApplication.name},</p>
            <p>Thank you for applying for <strong>${updatedApplication.role}</strong>.</p>
            <p>After careful consideration, we are unable to proceed with your application at this time.</p>
            ${updatedApplication.rejectionReason ? `<p><strong>Reason:</strong> ${updatedApplication.rejectionReason}</p>` : ''}
            <p>We wish you the best in your future endeavors.</p>
            <p>Regards,<br/>NexByte Team</p>
          `,
        });
      } else if (status === 'hired') {
        await sendMailLogged({
          type: 'application_hired',
          to: updatedApplication.email,
          subject: 'Welcome Onboard - NexByte Internship',
          html: `
            <p>Dear ${updatedApplication.name},</p>
            <p>Great news! You have been marked as <strong>Hired</strong> for the <strong>${updatedApplication.role}</strong> internship.</p>
            <p>Please login to your intern dashboard for next steps. If you need help accessing your account, use “Forgot Password” or reply to this email.</p>
            <p>Regards,<br/>NexByte Team</p>
          `,
        });
      }
    }
    res.json(application);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE application
router.delete('/applications/:id', auth, admin, async (req, res) => {
  try {
    const application = await InternshipApplication.findByIdAndDelete(req.params.id);
    if (!application) {
      return res.status(404).json({ message: 'Application not found' });
    }
    res.json({ message: 'Application deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET email logs
router.get('/email-logs', auth, admin, (req, res) => {
  res.json(emailLogs);
});

// GET internship roles
router.get('/roles', (req, res) => {
  (async () => {
    await ensureDefaultRoles();
    const roles = await InternshipRole.find().sort({ createdAt: 1 });
    res.json(roles);
  })().catch((error) => res.status(500).json({ message: error.message }));
});

// POST new role
router.post('/roles', auth, admin, (req, res) => {
  (async () => {
    await ensureDefaultRoles();
    const role = new InternshipRole({
      ...req.body,
      currentInterns: req.body.currentInterns ?? 0,
      isActive: req.body.isActive ?? true,
    });
    await role.save();
    res.status(201).json(role);
  })().catch((error) => {
    res.status(400).json({ message: error.message });
  });
});

// PUT update role
router.put('/roles/:id', auth, admin, (req, res) => {
  (async () => {
    await ensureDefaultRoles();
    const updated = await InternshipRole.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!updated) return res.status(404).json({ message: 'Role not found' });
    res.json(updated);
  })().catch((error) => res.status(400).json({ message: error.message }));
});

// DELETE role
router.delete('/roles/:id', auth, admin, (req, res) => {
  (async () => {
    const deleted = await InternshipRole.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Role not found' });
    res.json({ message: 'Role deleted successfully' });
  })().catch((error) => res.status(500).json({ message: error.message }));
});

// Note: Email sending is implemented via SMTP using utils/emailTransport.

// Create uploads directory if it doesn't exist (local dev only)
// On Vercel, the filesystem is ephemeral and not suitable for persistent uploads.
if (!process.env.VERCEL) {
  const uploadsDir = path.join(__dirname, '../uploads/resumes');
  const uploadsParentDir = path.join(__dirname, '../uploads');

  try {
    if (!fs.existsSync(uploadsParentDir)) {
      fs.mkdirSync(uploadsParentDir, { recursive: true });
    }
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
  } catch (error) {
    console.error('Error creating upload directories:', error);
  }
}

// Multer / upload error handler (keeps errors JSON for the frontend)
router.use((err, req, res, next) => {
  if (!err) return next();

  // Multer errors (e.g. size limit)
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Resume file is too large. Max size is 5MB.' });
    }
    return res.status(400).json({ message: err.message || 'File upload failed' });
  }

  // File filter errors
  if (typeof err.message === 'string' && err.message.toLowerCase().includes('only pdf')) {
    return res.status(400).json({ message: 'Only PDF files are allowed for resume upload.' });
  }

  console.error('Internship router error:', err);
  return res.status(500).json({ message: 'Server error' });
});

module.exports = router;
