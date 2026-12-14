const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { put } = require('@vercel/blob');
const path = require('path');
const dotenv = require('dotenv');
const crypto = require('crypto');
const multer = require('multer');

// Prefer project-level env, then API-level env (without overriding already-set vars)
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const csurf = require('csurf');
const cookieParser = require('cookie-parser');


const User = require('./models/User');
const Client = require('./models/Client');
const Bill = require('./models/Bill');
const Task = require('./models/Task');
const TeamMember = require('./models/TeamMember');
const Diary = require('./models/Diary');
const Report = require('./models/Report');
const Notification = require('./models/Notification');
const GroupMeeting = require('./models/GroupMeeting');
const ClientMeeting = require('./models/ClientMeeting');
const Resource = require('./models/Resource');
const Project = require('./models/Project');
const Internship = require('./models/Internship');
const InternshipApplication = require('./models/InternshipApplication');
const Certificate = require('./models/Certificate');
const AutomationState = require('./models/AutomationState');
const PresentationTopic = require('./models/PresentationTopic');
const InternOfWeek = require('./models/InternOfWeek');
const MicroProject = require('./models/MicroProject');
const SupportTicket = require('./models/SupportTicket');
const BlogPost = require('./models/BlogPost');
const CreditPayoutConfig = require('./models/CreditPayoutConfig');
const { encryptCertificateData, decryptCertificateData } = require('./utils/certificateCrypto');
const { isInternOnboardingApproved, isInternPanelUnlocked, getInternLockMessage } = require('./utils/internAccess');
const { generateInvoicePdfBuffer } = require('./utils/invoicePdf');
const { formatINR } = require('./utils/invoiceTemplate');
const { getOrCreatePayoutConfig, calculateMemberPerformance } = require('./utils/creditPerformance');
const internshipRoutes = require('./internship');
const mailSender = require('./mailSender');
const nexbyteCertificateRoutes = require('./routes/nexbyteCertificateRoutes');

const app = express();

// Trust proxy for rate limiting behind load balancers/proxies
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "script-src": ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
      "connect-src": ["'self'", "https://api.razorpay.com"],
      "frame-src": ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
      "img-src": ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://*.razorpay.com"],
      "style-src": ["'self'", "'unsafe-inline'"],
    },
  },
}));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(cookieParser());

// Mount API routes
app.use('/api', nexbyteCertificateRoutes);

// Configure rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  keyGenerator: (req) => {
    // Use the ipKeyGenerator helper for proper IPv6 handling
    return rateLimit.ipKeyGenerator(req);
  },
  message: 'Too many requests from this IP, please try again after 15 minutes'
});

// Apply rate limiting to all requests
app.use(limiter);

// CSRF protection
const csrfProtection = csurf({ 
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict'
  }
});

const uri = process.env.MONGODB_URI;

if (!uri) {
    console.error('Error: MONGODB_URI is not defined. Please set it in your environment variables.');
    process.exit(1);
}

mongoose.connect(uri);

const connection = mongoose.connection;
connection.once('open', () => {
  console.log("MongoDB database connection established successfully");
});

connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
  if (err.message.includes('Authentication failed')) {
    console.error('MongoDB Authentication failed. Check your MONGODB_URI environment variable.');
    console.error('Ensure the username and password are correct in MongoDB Atlas.');
  }
  process.exit(1);
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // limit each IP to 10 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      message: 'Too many login attempts from this IP, please try again after 15 minutes',
    });
  },
  message: 'Too many login attempts from this IP, please try again after 15 minutes'
});

app.post('/api/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  // Set content type to JSON
  res.setHeader('Content-Type', 'application/json');

  try {
    let user = await User.findOne({ email });
    let role = 'member'; // Default role is now 'member' instead of 'user'
    let userId = '';

    if (user) {
      // Ensure the role is set correctly from the user document
      role = user.role || 'member'; // Fallback to 'member' if role is not set
      userId = user.id;
      
      // For backward compatibility, convert 'user' role to 'member'
      if (role === 'user') {
        role = 'member';
        // Optional: Update the user's role in the database
        await User.findByIdAndUpdate(userId, { role: 'member' });
      }
    } else {
      // Handle client login
      const client = await Client.findOne({ email });
      if (!client) {
        return res.status(400).json({ message: 'Invalid credentials', unlockForgotPassword: true });
      }
      user = client;
      role = 'client';
      userId = client.id;
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials', unlockForgotPassword: true });
    }

    const payload = {
      user: {
        id: userId,
        role: role,
      },
    };

    jwt.sign(
      payload,
      process.env.JWT_SECRET,
      { expiresIn: 3600 },
      (err, token) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ message: 'Error signing token' });
        }
        res.cookie('token', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });
        res.json({ token, role: role });
      }
    );
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/forgot-password
// @desc    Forgot password (public)
app.post('/api/forgot-password', loginLimiter, async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email is required' });
  }

  try {
    // Check in Users first
    let user = await User.findOne({ email });
    let isClient = false;
    
    if (!user) {
      user = await Client.findOne({ email });
      isClient = true;
    }

    if (!user) {
      return res.status(404).json({ message: 'Account not found with this email' });
    }

    // Generate new temporary password using CSPRNG
    const tempPassword = crypto.randomBytes(6).toString('base64url');
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(tempPassword, salt);

    // Send the password via email first so failed email does not lock out account
    try {
      console.log(`Attempting to send password reset email to ${email}...`);
      const emailResult = await mailSender.sendPasswordReset(
        email, 
        isClient ? (user.contactPerson || user.clientName) : (user.name || email), 
        tempPassword
      );
      
      if (emailResult.success) {
        user.password = hashedPassword;
        await user.save();
        return res.json({ message: 'A new temporary password has been sent to your email.' });
      } else {
        console.error('Failed to send reset email:', emailResult.error);
        return res.status(500).json({ message: 'Account found, but could not send email. Please contact support.' });
      }
    } catch (emailError) {
      console.error('Error in sendPasswordReset notification:', emailError);
      return res.status(500).json({ message: 'Error sending reset email.' });
    }
  } catch (err) {
    console.error('Forgot password error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/request-password-reset
// @desc    Send a secure reset-link token for password reset (User or Client)
// @access  Public
app.post('/api/request-password-reset', loginLimiter, async (req, res) => {
  const normalizedEmail = String(req.body?.email || '').toLowerCase().trim();
  if (!normalizedEmail) {
    return res.status(400).json({ message: 'Email is required' });
  }
  try {
    let account = await User.findOne({ email: normalizedEmail });
    if (!account) {
      account = await Client.findOne({ email: normalizedEmail });
    }
    if (!account) {
      return res.status(404).json({ message: 'Account not found with this email' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    account.resetPasswordToken = crypto.createHash('sha256').update(token).digest('hex');
    account.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
    await account.save();

    const baseUrl = process.env.FRONTEND_URL || req.headers.origin || 'https://nexbyte-dev.vercel.app';
    const resetLink = `${baseUrl.replace(/\/$/, '')}/reset-password/${token}`;

    const mailRes = await sendMailSafe(
      {
        from: getFromAddress('NexByte Account Security'),
        to: normalizedEmail,
        subject: 'Reset Your NexByte Password',
        html: `
          <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
            <h2>Password Reset Request</h2>
            <p>Click the link below to set a new password (valid for 1 hour):</p>
            <p><a href="${resetLink}" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#fff;text-decoration:none;border-radius:6px;">Reset Password</a></p>
            <p>If you did not request this, you can safely ignore this email.</p>
          </div>
        `,
      },
      'password-reset-link'
    );

    if (!mailRes.success) {
      return res.status(500).json({ message: 'Could not send reset email. Please check SMTP configuration.' });
    }
    return res.json({ message: 'Password reset link has been sent to your email.' });
  } catch (err) {
    console.error('Request password reset error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/reset-password/:token
// @desc    Reset password using token
// @access  Public
app.post('/api/reset-password/:token', loginLimiter, async (req, res) => {
  const { password } = req.body || {};
  if (!password || String(password).length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(String(req.params.token)).digest('hex');
    const now = new Date();
    let account = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: now },
    });
    if (!account) {
      account = await Client.findOne({
        resetPasswordToken: tokenHash,
        resetPasswordExpires: { $gt: now },
      });
    }
    if (!account) {
      return res.status(400).json({ message: 'Invalid or expired reset token.' });
    }

    const salt = await bcrypt.genSalt(10);
    account.password = await bcrypt.hash(String(password), salt);
    account.resetPasswordToken = undefined;
    account.resetPasswordExpires = undefined;
    await account.save();

    return res.json({ message: 'Password reset successfully! You can now log in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/csrf-token', csrfProtection, (req, res) => {
  res.json({ csrfToken: req.csrfToken() });
});

app.get('/api/hello', (req, res) => {
    res.json({ message: "Hello from server!" });
});

const Contact = require('./models/Contact');

const auth = (req, res, next) => {
  const token = req.cookies?.token || req.header('x-auth-token');

  if (!token) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded.user;
    next();
  } catch (err) {
    res.status(401).json({ message: 'Token is not valid' });
  }
};

const admin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Access denied' });
  }
  next();
};

const client = (req, res, next) => {
  if (req.user.role !== 'client') {
    return res.status(403).json({ message: 'Access denied' });
  }
  next();
};

const getUtcWeekStartMonday = (value = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const utcDay = date.getUTCDay(); // 0(Sun)..6(Sat)
  const diffToMonday = (utcDay + 6) % 7; // Mon=>0, Sun=>6
  const weekStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  weekStart.setUTCDate(weekStart.getUTCDate() - diffToMonday);
  weekStart.setUTCHours(0, 0, 0, 0);
  return weekStart;
};

const toWeekKey = (weekStart) => {
  const d = new Date(weekStart);
  const yyyy = String(d.getUTCFullYear()).padStart(4, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

app.get('/api/intern-of-week/current', auth, async (req, res) => {
  try {
    const weekStart = getUtcWeekStartMonday(new Date());
    const weekKey = toWeekKey(weekStart);

    const current = await InternOfWeek.findOne({ weekKey })
      .populate('intern', 'email role')
      .populate('setBy', 'email role')
      .lean();

    if (!current) {
      return res.json({ weekKey, weekStart, internOfWeek: null });
    }

    const totalSelectionsForIntern = await InternOfWeek.countDocuments({ intern: current.intern?._id });

    return res.json({
      weekKey,
      weekStart,
      internOfWeek: {
        ...current,
        totalSelectionsForIntern,
      },
    });
  } catch (err) {
    console.error('intern-of-week/current error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/intern-of-week/me', auth, async (req, res) => {
  try {
    if (req.user.role !== 'intern') return res.status(403).json({ message: 'Access denied' });
    const internUser = await User.findById(req.user.id).select('role offerStatus internFeeStatus internOnboardingStatus');
    if (!isInternPanelUnlocked(internUser)) {
      return res.status(403).json({ message: getInternLockMessage(internUser) });
    }
    const totalSelectionsForMe = await InternOfWeek.countDocuments({ intern: req.user.id });
    return res.json({ totalSelectionsForMe });
  } catch (err) {
    console.error('intern-of-week/me error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/admin/intern-of-week', auth, admin, async (req, res) => {
  try {
    const { internId, effectiveDate, note } = req.body || {};
    if (!internId) return res.status(400).json({ message: 'internId is required' });

    const internUser = await User.findById(internId).select('role email').lean();
    if (!internUser) return res.status(404).json({ message: 'Intern not found' });
    if (internUser.role !== 'intern') return res.status(400).json({ message: 'Selected user is not an intern' });

    const weekStart = getUtcWeekStartMonday(effectiveDate ? new Date(effectiveDate) : new Date());
    if (!weekStart) return res.status(400).json({ message: 'Invalid effectiveDate' });
    const weekKey = toWeekKey(weekStart);

    const updated = await InternOfWeek.findOneAndUpdate(
      { weekKey },
      {
        $set: {
          weekKey,
          weekStart,
          intern: internId,
          setBy: req.user.id,
          ...(typeof note === 'string' && note.trim() ? { note: note.trim() } : {}),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    )
      .populate('intern', 'email role')
      .populate('setBy', 'email role');

    return res.json({ message: 'Intern of the week updated', weekKey, weekStart, internOfWeek: updated });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ message: 'Intern of the week already set for this week. Try again.' });
    }
    console.error('admin/intern-of-week error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/admin/intern-of-week', auth, admin, async (req, res) => {
  try {
    const { weekKey, effectiveDate } = req.query || {};
    let key = weekKey;
    if (!key) {
      const weekStart = getUtcWeekStartMonday(effectiveDate ? new Date(effectiveDate) : new Date());
      if (!weekStart) return res.status(400).json({ message: 'Invalid effectiveDate' });
      key = toWeekKey(weekStart);
    }

    const deleted = await InternOfWeek.findOneAndDelete({ weekKey: key });
    if (!deleted) return res.status(404).json({ message: 'Intern of the week not set for this week' });
    return res.json({ message: 'Intern of the week cleared', weekKey: key });
  } catch (err) {
    console.error('admin/intern-of-week delete error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/admin/intern-of-week/stats', auth, admin, async (req, res) => {
  try {
    const stats = await InternOfWeek.aggregate([
      { $group: { _id: '$intern', selections: { $sum: 1 } } },
      { $sort: { selections: -1 } },
    ]);

    const internIds = stats.map((s) => s._id).filter(Boolean);
    const interns = await User.find({ _id: { $in: internIds } }).select('email role').lean();
    const internById = new Map(interns.map((u) => [String(u._id), u]));

    const enriched = stats.map((s) => ({
      intern: internById.get(String(s._id)) || { _id: s._id },
      selections: s.selections,
    }));

    return res.json({ stats: enriched });
  } catch (err) {
    console.error('admin/intern-of-week/stats error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/admin/microprojects', auth, admin, async (req, res) => {
  try {
    const items = await MicroProject.find({})
      .sort({ createdAt: -1 })
      .populate('assignedInterns', 'email role')
      .populate('createdBy', 'email role')
      .lean();
    return res.json(items);
  } catch (err) {
    console.error('admin/microprojects list error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/admin/microprojects', auth, admin, async (req, res) => {
  try {
    const { title, details, assignedInternIds } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ message: 'title is required' });
    if (!details || !String(details).trim()) return res.status(400).json({ message: 'details is required' });

    const ids = Array.isArray(assignedInternIds) ? assignedInternIds.filter(Boolean) : [];
    const uniqueIds = [...new Set(ids.map(String))];
    if (uniqueIds.length === 0) return res.status(400).json({ message: 'assignedInternIds must include at least 1 intern' });

    const internCount = await User.countDocuments({ _id: { $in: uniqueIds }, role: 'intern' });
    if (internCount !== uniqueIds.length) return res.status(400).json({ message: 'assignedInternIds contains invalid intern(s)' });

    const created = await MicroProject.create({
      title: String(title).trim(),
      details: String(details).trim(),
      assignedInterns: uniqueIds,
      createdBy: req.user.id,
    });

    const populated = await MicroProject.findById(created._id)
      .populate('assignedInterns', 'email role')
      .populate('createdBy', 'email role');

    return res.status(201).json(populated);
  } catch (err) {
    console.error('admin/microprojects create error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.put('/api/admin/microprojects/:id', auth, admin, async (req, res) => {
  try {
    const { title, details, assignedInternIds } = req.body || {};
    const update = {};

    if (title != null) update.title = String(title).trim();
    if (details != null) update.details = String(details).trim();

    if (assignedInternIds != null) {
      const ids = Array.isArray(assignedInternIds) ? assignedInternIds.filter(Boolean) : [];
      const uniqueIds = [...new Set(ids.map(String))];
      if (uniqueIds.length === 0) return res.status(400).json({ message: 'assignedInternIds must include at least 1 intern' });

      const internCount = await User.countDocuments({ _id: { $in: uniqueIds }, role: 'intern' });
      if (internCount !== uniqueIds.length) return res.status(400).json({ message: 'assignedInternIds contains invalid intern(s)' });
      update.assignedInterns = uniqueIds;
    }

    const updated = await MicroProject.findByIdAndUpdate(req.params.id, { $set: update }, { new: true })
      .populate('assignedInterns', 'email role')
      .populate('createdBy', 'email role');

    if (!updated) return res.status(404).json({ message: 'Microproject not found' });
    return res.json(updated);
  } catch (err) {
    console.error('admin/microprojects update error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/admin/microprojects/:id', auth, admin, async (req, res) => {
  try {
    const deleted = await MicroProject.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Microproject not found' });
    return res.json({ message: 'Microproject deleted' });
  } catch (err) {
    console.error('admin/microprojects delete error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/intern/microprojects', auth, async (req, res) => {
  try {
    if (req.user.role !== 'intern') return res.status(403).json({ message: 'Access denied' });
    const internUser = await User.findById(req.user.id).select('role offerStatus internFeeStatus internOnboardingStatus');
    if (!isInternPanelUnlocked(internUser)) {
      return res.status(403).json({ message: getInternLockMessage(internUser) });
    }

    const items = await MicroProject.find({ assignedInterns: req.user.id })
      .sort({ createdAt: -1 })
      .populate('assignedInterns', 'email role')
      .lean();

    return res.json(items);
  } catch (err) {
    console.error('intern/microprojects list error:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/contact', [
    body('name').trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('mobile').isMobilePhone('any').escape(),
    body('message').trim().escape()
  ], async (req, res) => {

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { name, email, mobile, message } = req.body;

  if (!name || !email || !mobile || !message) {
    return res.status(400).json({ message: 'Please enter all fields' });
  }

  try {
    const newContact = new Contact({
      name,
      email,
      mobile,
      message,
      leadType: 'inquiry',
      leadStatus: 'new'
    });

    await newContact.save();
    res.json({ message: 'Contact form submitted successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/ai/copilot
// @desc    Public AI Copilot for NexByte visitors
// @access  Public
app.post('/api/ai/copilot', async (req, res) => {
  try {
    const { message, history } = req.body || {};
    const userMsg = String(message || '').trim();
    if (!userMsg) {
      return res.status(400).json({ message: 'Message is required' });
    }

    const lower = userMsg.toLowerCase();
    let suggestedAction = 'estimator';
    let suggestedLabel = 'Open Quote Estimator';
    if (lower.includes('intern') || lower.includes('cv') || lower.includes('resume') || lower.includes('certificate')) {
      suggestedAction = 'internship';
      suggestedLabel = 'Explore Internship';
    } else if (lower.includes('call') || lower.includes('meet') || lower.includes('schedule') || lower.includes('contact')) {
      suggestedAction = 'contact';
      suggestedLabel = 'Book 15-Min Call';
    } else if (lower.includes('project') || lower.includes('portfolio') || lower.includes('case study') || lower.includes('work')) {
      suggestedAction = 'projects';
      suggestedLabel = 'View Case Studies';
    }

    let reply = '';
    if (process.env.GEMINI_API_KEY) {
      try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
        const recentHistory = Array.isArray(history)
          ? history.slice(-4).map((m) => `${m.role === 'user' ? 'Visitor' : 'NexByte AI'}: ${m.text}`).join('\n')
          : '';
        const prompt = `You are NexByte AI, a concise, helpful engineering consultant for NexByte Core (Full-Stack Web Apps, React Native Mobile Apps, AI Agents/LLM integrations, UI/UX, and Student Internships).
Pricing starts minimal: Corporate Websites from ₹4,500, Web App/SaaS MVPs from ₹8,000, E-Commerce from ₹9,500, AI Solutions from ₹11,000, Mobile Apps from ₹12,000.
Keep replies under 3-4 short sentences. Guide users to the Quote Estimator, 15-Min Call Booking, or Internship Signup when relevant.
${recentHistory ? `Conversation so far:\n${recentHistory}\n` : ''}Visitor: ${userMsg}
NexByte AI:`;
        const result = await model.generateContent(prompt);
        reply = result?.response?.text()?.trim() || '';
      } catch (aiErr) {
        console.warn('Copilot Gemini fallback:', aiErr.message);
      }
    }

    if (!reply) {
      if (suggestedAction === 'internship') {
        reply = 'NexByte offers 1, 2, and 3-month remote engineering internships with real startup tasks, mentor reviews, and verifiable certificates. Sign up as an Intern, choose your track package, and upload your PDF CV to apply!';
      } else if (suggestedAction === 'contact') {
        reply = 'You can book a free 15-minute discovery consultation directly from our Contact page or reach us on WhatsApp (+91 9175603240). We usually respond within a few business hours.';
      } else if (suggestedAction === 'projects') {
        reply = 'We build scalable SaaS web platforms, mobile apps, and custom Gemini/OpenAI automation workflows with 100% source code ownership. Check our Projects page for detailed case studies!';
      } else {
        reply = 'We engineer custom Websites (from ₹4,500), Web Apps/SaaS (from ₹8,000), E-Commerce (from ₹9,500), AI Agents (from ₹11,000), and Mobile Apps (from ₹12,000). Use our instant Quote Estimator to configure screens & features and get a live range in seconds!';
      }
    }

    return res.json({ reply, suggestedAction, suggestedLabel });
  } catch (err) {
    console.error('Copilot error:', err);
    return res.status(500).json({ message: 'Failed to respond right now.' });
  }
});

app.get('/api/contacts', auth, admin, async (req, res) => {
  try {
    const contacts = await Contact.find().sort({ date: -1 });
    res.json(contacts);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/admin/leads
// @desc    Get all CRM leads (inquiries, call bookings, quote requests)
// @access  Private (admin)
app.get('/api/admin/leads', auth, admin, async (req, res) => {
  try {
    const leads = await Contact.find().sort({ date: -1 }).lean();
    res.json(leads);
  } catch (err) {
    console.error('Error fetching leads:', err);
    res.status(500).json({ message: 'Failed to fetch leads' });
  }
});

// @route   GET api/admin/overview
// @desc    Aggregated KPIs and chart data for Admin Command Center
// @access  Private (admin)
app.get('/api/admin/overview', auth, admin, async (req, res) => {
  try {
    const [
      totalClients,
      projectsList,
      pendingInternOnboarding,
      totalInterns,
      leadsList,
      billsList,
      tasksList,
    ] = await Promise.all([
      Client.countDocuments(),
      Project.find().select('status milestone totalBudget').lean(),
      User.find({ role: 'intern', internOnboardingStatus: 'pending_review' })
        .select('name email internPackageTitle aiMatchScore internOnboardingSubmittedAt')
        .sort({ internOnboardingSubmittedAt: -1 })
        .limit(5)
        .lean(),
      User.countDocuments({ role: 'intern' }),
      Contact.find().select('name email leadType leadStatus date metadata').sort({ date: -1 }).lean(),
      Bill.find().select('amount paidAmount status dueDate').lean(),
      Task.find().select('status').lean(),
    ]);

    const activeProjects = projectsList.filter((p) => p.status !== 'completed').length;
    const totalRevenue = billsList.reduce((acc, b) => acc + (Number(b.paidAmount) || 0), 0);
    const totalBilled = billsList.reduce((acc, b) => acc + (Number(b.amount) || 0), 0);
    const pendingRevenue = Math.max(totalBilled - totalRevenue, 0);
    const now = new Date();
    const overdueBills = billsList.filter((b) => b.status !== 'Paid' && b.dueDate && new Date(b.dueDate) < now).length;

    const openLeads = leadsList.filter((l) => !['converted', 'closed'].includes(l.leadStatus || 'new'));
    const leadsBreakdown = {
      inquiry: leadsList.filter((l) => (l.leadType || 'inquiry') === 'inquiry').length,
      call_booking: leadsList.filter((l) => l.leadType === 'call_booking').length,
      quote_request: leadsList.filter((l) => l.leadType === 'quote_request').length,
      converted: leadsList.filter((l) => l.leadStatus === 'converted').length,
    };

    const completedTasks = tasksList.filter((t) =>
      ['completed', 'done', 'approved'].includes(String(t.status || '').toLowerCase())
    ).length;
    const inProgressTasks = tasksList.filter((t) =>
      ['in-progress', 'in progress', 'review', 'under review', 'testing'].includes(String(t.status || '').toLowerCase())
    ).length;
    const pendingTasks = Math.max(tasksList.length - completedTasks - inProgressTasks, 0);

    res.json({
      counts: {
        totalClients,
        activeProjects,
        totalProjects: projectsList.length,
        pendingInternOnboardingCount: pendingInternOnboarding.length,
        totalInterns,
        openLeadsCount: openLeads.length,
        totalLeadsCount: leadsList.length,
        totalRevenue,
        pendingRevenue,
        overdueBills,
        completedTasks,
        inProgressTasks,
        pendingTasks,
        totalTasks: tasksList.length,
      },
      leadsBreakdown,
      recentPendingInterns: pendingInternOnboarding,
      recentOpenLeads: openLeads.slice(0, 5),
    });
  } catch (err) {
    console.error('Error fetching admin overview:', err);
    res.status(500).json({ message: 'Failed to load admin overview' });
  }
});

// @route   PATCH api/admin/leads/:id
// @desc    Update lead status or admin notes
// @access  Private (admin)
app.patch('/api/admin/leads/:id', auth, admin, async (req, res) => {
  try {
    const { leadStatus, adminNotes } = req.body || {};
    const lead = await Contact.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    const allowedStatuses = ['new', 'call_booked', 'proposal_sent', 'converted', 'closed'];
    if (leadStatus && !allowedStatuses.includes(leadStatus)) {
      return res.status(400).json({ message: 'Invalid lead status' });
    }
    if (leadStatus) lead.leadStatus = leadStatus;
    if (typeof adminNotes === 'string') lead.adminNotes = adminNotes;

    await lead.save();
    res.json(lead);
  } catch (err) {
    console.error('Error updating lead:', err);
    res.status(500).json({ message: 'Failed to update lead' });
  }
});

// @route   POST api/admin/leads/:id/convert-to-client
// @desc    Convert a lead into a Client + Project with 1 click
// @access  Private (admin)
app.post('/api/admin/leads/:id/convert-to-client', auth, admin, async (req, res) => {
  try {
    const lead = await Contact.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    const normalizedEmail = String(lead.email || '').toLowerCase().trim();
    let clientDoc = await Client.findOne({ email: normalizedEmail });
    let tempPassword = null;

    const projectTitle =
      lead.metadata?.projectType ||
      lead.metadata?.topic ||
      `${lead.name} - NexByte Project`;
    const budgetEstimate = Number(lead.metadata?.estimatedBudgetINR) || 0;
    const deadline = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    if (!clientDoc) {
      tempPassword = crypto.randomBytes(6).toString('base64url').slice(0, 10);
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(tempPassword, salt);

      clientDoc = new Client({
        clientName: lead.name,
        contactPerson: lead.name,
        email: normalizedEmail,
        password: hashedPassword,
        phone: lead.mobile || '',
        projectName: projectTitle,
        projectType: lead.metadata?.projectType || 'Custom Software',
        projectRequirements: lead.message,
        projectDeadline: deadline,
        totalBudget: budgetEstimate,
        milestone: 'Planning',
        milestoneHistory: [{ milestone: 'Planning', date: new Date() }],
      });
      await clientDoc.save();
    }

    const project = await Project.create({
      projectName: projectTitle,
      projectType: lead.metadata?.projectType || 'Custom Software',
      projectDescription: lead.message,
      projectRequirements: lead.message,
      totalBudget: budgetEstimate,
      projectDeadline: deadline,
      clientType: 'client',
      associatedClient: clientDoc._id,
      associatedClients: [clientDoc._id],
      status: 'pending',
      milestone: 'Planning',
      milestoneHistory: [{ milestone: 'Planning', date: new Date() }],
    });

    lead.leadStatus = 'converted';
    lead.convertedClientId = clientDoc._id;
    await lead.save();

    if (tempPassword) {
      sendMailSafe({
        from: getFromAddress('NexByte Client Portal'),
        to: normalizedEmail,
        subject: `Welcome to NexByte Client Portal – ${projectTitle}`,
        html: `
          <p>Hi ${lead.name},</p>
          <p>Your NexByte Client Portal account and project (<strong>${projectTitle}</strong>) are ready!</p>
          <p><strong>Email:</strong> ${normalizedEmail}<br/><strong>Temporary Password:</strong> ${tempPassword}</p>
          <p>Log in at our Client Portal to track milestones, review SRS, and manage billing.</p>
        `,
      }, 'lead-converted-client').catch(() => {});
    }

    res.json({
      message: tempPassword
        ? 'Lead converted to new Client & Project!'
        : 'New Project created for existing Client!',
      lead,
      clientId: clientDoc._id,
      projectId: project._id,
      tempPassword,
    });
  } catch (err) {
    console.error('Error converting lead to client:', err);
    res.status(500).json({ message: 'Failed to convert lead to client' });
  }
});

const { createTransporter, formatEmailSendError, getFromAddress, getPreviewUrl, getSmtpConfig } = require('./utils/emailTransport');

// Helper function to generate offer letter content
const generateOfferLetter = (email, startDate, endDate, acceptanceDate) => {
  const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const startDateFormatted = new Date(startDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const endDateFormatted = new Date(endDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const acceptanceDateFormatted = new Date(acceptanceDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const durationText = startDate && endDate ? `<p>Your internship will be from <strong>${startDateFormatted}</strong> to <strong>${endDateFormatted}</strong>.</p>` : '';
  return `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
      <p><strong>Date:</strong> ${date}</p>
      <p><strong>Subject: Offer of Internship at Nexbyte_Core</strong></p>
      <p>Dear ${email},</p>
      <p>We are pleased to offer you an internship position at Nexbyte_Core. We were very impressed with your qualifications and believe you would be a valuable addition to our team.</p>
      ${durationText}
      <p>This internship will provide you with an excellent opportunity to gain practical experience and contribute to real-world projects. We are excited to have you join us.</p>
      <p>Please confirm your acceptance of this offer by <strong>${acceptanceDateFormatted}</strong>.</p>
      <p>We look forward to welcoming you to Nexbyte_Core!</p>
      <p>Sincerely,</p>
      <p>The Nexbyte_Core Team</p>
    </div>
  `;
};

let transporter = null;
try {
  transporter = createTransporter();
} catch (e) {
  const cfg = getSmtpConfig();
  if (!cfg.allowNoAuth) {
    console.warn('WARNING: Email transport is not configured. Emails will not be sent.');
    console.warn('Set SMTP_USER and SMTP_PASS (recommended) or EMAIL_USER and EMAIL_PASSWORD/EMAIL_PASS.');
    console.warn('Details:', e.message);
  }
}

const sendMailSafe = async (mailOptions, label) => {
  if (!transporter) {
    console.warn(`Skipping email (${label}): SMTP not configured`);
    return { success: false, error: 'SMTP not configured' };
  }
  try {
    const info = await transporter.sendMail(mailOptions);
    const previewUrl = getPreviewUrl(info);
    if (previewUrl) console.log('Email preview URL:', previewUrl);
    return { success: true, messageId: info.messageId, previewUrl };
  } catch (error) {
    const friendly = formatEmailSendError(error);
    console.error(`Error sending email (${label}):`, friendly);
    return { success: false, error: friendly };
  }
};

const getRazorpayConfig = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return null;
  }
  return { keyId, keySecret };
};

const getBillRemainingAmount = (bill) => Math.max(0, Number(bill.amount || 0) - Number(bill.paidAmount || 0));

const resolveBillProjectName = async (bill, clientData) => {
  if (bill?.project?.projectName) return bill.project.projectName;
  if (bill?.project) {
    try {
      const proj = await Project.findById(bill.project).select('projectName').lean();
      if (proj?.projectName) return proj.projectName;
    } catch {
      // Fallback to client projectName
    }
  }
  return clientData?.projectName || 'Nexbyte Core Project';
};

const buildBillEmailHtml = ({ greetingName, introText, bill, projectName, extraHtml = '' }) => {
  const isExplicitUnpaid = String(bill.status || 'Unpaid').trim().toLowerCase() === 'unpaid';
  const totalBill = Number(bill.amount || 0);
  const totalPaid = isExplicitUnpaid ? 0 : Number(bill.paidAmount || 0);
  const currentPaid = isExplicitUnpaid
    ? 0
    : bill.currentPaid !== undefined && bill.currentPaid !== null
      ? Number(bill.currentPaid || 0)
      : totalPaid;
  const remainingAmount = Math.max(totalBill - totalPaid, 0);
  const billLinkBase = process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || '';
  const billLink = billLinkBase ? `${billLinkBase.replace(/\/$/, '')}/client-panel` : '';

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.6; color: #334155; max-width: 620px;">
      <p>Dear ${greetingName || 'Client'},</p>
      <p>${introText}</p>
      <ul style="padding-left: 18px;">
        <li><strong>Invoice No:</strong> ${bill._id}</li>
        <li><strong>Project:</strong> ${projectName}</li>
        <li><strong>Total Bill:</strong> ${formatINR(totalBill)}</li>
        <li><strong>Current Paid:</strong> ${formatINR(currentPaid)}</li>
        <li><strong>Total Paid:</strong> ${formatINR(totalPaid)}</li>
        <li><strong>Remaining Amount:</strong> ${formatINR(remainingAmount)}</li>
        <li><strong>Due Date:</strong> ${bill.dueDate ? new Date(bill.dueDate).toLocaleDateString('en-IN') : 'N/A'}</li>
        <li><strong>Status:</strong> ${bill.status || 'Unpaid'}</li>
        ${bill.description ? `<li><strong>Description:</strong> ${bill.description}</li>` : ''}
      </ul>
      ${extraHtml}
      <p style="color: #475569; font-size: 13px;">Your official invoice PDF is attached with this email.</p>
      ${billLink ? `<p>You can also review and pay from your client dashboard: <a href="${billLink}">${billLink}</a></p>` : ''}
      <p>Regards,<br/>Nexbyte Core Team</p>
    </div>
  `;
};

const buildInvoiceEmailAttachments = async ({ bill, clientData, projectName, uploadedFile }) => {
  if (uploadedFile && uploadedFile.buffer) {
    return [
      {
        filename: uploadedFile.originalname || `invoice_${bill._id}.pdf`,
        content: uploadedFile.buffer,
        contentType: uploadedFile.mimetype || 'application/pdf',
        contentDisposition: 'attachment',
      },
    ];
  }
  let enrichedBill = bill;
  if ((!bill.paymentHistory || !bill.futurePayments) && (bill.project || bill.client)) {
    try {
      const siblingBills = await Bill.find({
        ...(bill.project ? { project: bill.project } : { client: bill.client }),
        _id: { $ne: bill._id },
      })
        .sort({ billDate: 1, createdAt: 1 })
        .lean();

      const paymentHistory = siblingBills
        .filter((b) => String(b.status || '').toLowerCase() === 'paid' || Number(b.paidAmount || 0) > 0)
        .map((b) => ({
          label: b.description || 'Paid Milestone',
          date: b.billDate || b.updatedAt || b.createdAt,
          amount: Number(b.paidAmount || b.amount || 0),
        }));

      const futurePayments = siblingBills
        .filter((b) => String(b.status || '').toLowerCase() !== 'paid' && Number(b.amount || 0) > Number(b.paidAmount || 0))
        .map((b) => ({
          label: b.description || 'Upcoming Milestone',
          dueDate: b.dueDate,
          amount: Math.max(Number(b.amount || 0) - Number(b.paidAmount || 0), 0),
        }));

      const baseObj = typeof bill.toObject === 'function' ? bill.toObject() : { ...bill };
      enrichedBill = {
        ...baseObj,
        paymentHistory: bill.paymentHistory || paymentHistory,
        futurePayments: bill.futurePayments || futurePayments,
      };
    } catch (err) {
      console.warn('Could not load sibling bills for invoice PDF:', err.message);
    }
  }

  const pdfBuffer = await generateInvoicePdfBuffer({
    bill: enrichedBill,
    client: clientData,
    projectName,
    items: enrichedBill.items,
  });
  if (!pdfBuffer || pdfBuffer.length === 0) {
    console.warn(`Invoice PDF buffer empty for bill ${bill._id}`);
    return [];
  }
  return [
    {
      filename: `invoice_${bill._id}.pdf`,
      content: pdfBuffer,
      contentType: 'application/pdf',
      contentDisposition: 'attachment',
    },
  ];
};

const normalizeProjectClientIds = ({ clientType, associatedClient, associatedClients }) => {
  if (clientType !== 'client') {
    return { associatedClient: null, associatedClients: [] };
  }

  const primaryIdRaw =
    associatedClient && typeof associatedClient === 'object'
      ? associatedClient._id
      : associatedClient;
  const primaryId = primaryIdRaw ? String(primaryIdRaw).trim() : '';

  const hasExplicitArray = Array.isArray(associatedClients);
  const rawList = hasExplicitArray
    ? associatedClients
    : typeof associatedClients === 'string' && associatedClients.trim()
      ? associatedClients.split(',').map((s) => s.trim())
      : primaryId
        ? [primaryId]
        : [];

  const uniqueIds = [];
  const seen = new Set();
  for (const item of rawList) {
    const idStr =
      item && typeof item === 'object'
        ? String(item._id || '').trim()
        : String(item || '').trim();
    if (!idStr || seen.has(idStr)) continue;
    seen.add(idStr);
    uniqueIds.push(idStr);
  }

  const resolvedPrimary =
    primaryId && seen.has(primaryId) ? primaryId : uniqueIds[0] || null;

  return {
    associatedClient: resolvedPrimary,
    associatedClients: uniqueIds,
  };
};

const clientProjectFilter = (clientId) => ({
  $or: [{ associatedClient: clientId }, { associatedClients: clientId }],
});

const isClientAssignedToProject = (project, clientId) => {
  if (!project || !clientId) return false;
  const target = String(clientId);
  const primary = project.associatedClient?._id || project.associatedClient;
  if (primary && String(primary) === target) return true;
  if (Array.isArray(project.associatedClients)) {
    return project.associatedClients.some((c) => String(c?._id || c) === target);
  }
  return false;
};

const getClientAccessibleProjectIds = async (clientId) => {
  if (!clientId) return [];
  const docs = await Project.find(clientProjectFilter(clientId)).select('_id').lean();
  return docs.map((d) => d._id);
};

const canClientAccessBill = async (bill, clientId) => {
  if (!bill || !clientId) return false;
  const billClientId = bill.client?._id || bill.client;
  if (billClientId && String(billClientId) === String(clientId)) return true;
  const billProjectId = bill.project?._id || bill.project;
  if (!billProjectId) return false;
  const projectDoc = await Project.findById(billProjectId)
    .select('associatedClient associatedClients')
    .lean();
  return isClientAssignedToProject(projectDoc, clientId);
};

const getProjectCoClientRecipients = async ({ projectId, primaryClientDoc }) => {
  const recipients = [];
  const seenEmails = new Set();
  const pushEmail = (val) => {
    const normalized = String(val || '').trim();
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (seenEmails.has(key)) return;
    seenEmails.add(key);
    recipients.push(normalized);
  };
  pushEmail(primaryClientDoc?.email);
  pushEmail(primaryClientDoc?.alternateEmail);

  if (projectId) {
    try {
      const proj = await Project.findById(projectId)
        .select('associatedClient associatedClients')
        .populate('associatedClient', 'email alternateEmail')
        .populate('associatedClients', 'email alternateEmail')
        .lean();
      if (proj) {
        const linked = [
          proj.associatedClient,
          ...(Array.isArray(proj.associatedClients) ? proj.associatedClients : []),
        ];
        for (const c of linked) {
          if (c && typeof c === 'object') {
            pushEmail(c.email);
            pushEmail(c.alternateEmail);
          }
        }
      }
    } catch {
      // Fall back to primary client email
    }
  }
  return recipients;
};

const callRazorpayApi = async (endpoint, payload) => {
  const config = getRazorpayConfig();
  if (!config) {
    throw new Error('Razorpay is not configured');
  }

  const response = await fetch(`https://api.razorpay.com/v1/${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorMessage =
      data?.error?.description ||
      data?.error?.message ||
      `Razorpay request failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return data;
};

const verifyRazorpaySignature = ({ orderId, paymentId, signature }) => {
  const config = getRazorpayConfig();
  if (!config) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', config.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  return expectedSignature === signature;
};

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  fileFilter: function (req, file, cb) {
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
    fileSize: 10 * 1024 * 1024,
  },
});

const getCloudinaryConfig = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
};

const sha1 = (input) => crypto.createHash('sha1').update(String(input)).digest('hex');

const buildCloudinarySignature = (params, apiSecret) => {
  const toSign = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return sha1(`${toSign}${apiSecret}`);
};

const uploadPdfToCloudinary = async (file, folderPrefix) => {
  const config = getCloudinaryConfig();
  if (!config) {
    throw new Error('Cloudinary is not configured');
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${folderPrefix}_${crypto.randomUUID()}`;
  const signature = buildCloudinarySignature({ public_id: publicId, timestamp }, config.apiSecret);

  const form = new FormData();
  const blob = new Blob([file.buffer], { type: file.mimetype || 'application/pdf' });
  form.append('file', blob, file.originalname || 'document.pdf');
  form.append('api_key', config.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('public_id', publicId);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/raw/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorMessage =
      data?.error?.message || `Cloudinary upload failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return {
    publicId: data.public_id,
    secureUrl: data.secure_url,
  };
};

const formatTaskDueDate = (value) => {
  if (!value) return 'Not specified';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not specified';
  return date.toLocaleString('en-IN', {
    timeZone: process.env.AUTOMATION_TIMEZONE || 'Asia/Kolkata',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const sendTaskAssignmentEmail = async (taskInput, options = {}) => {
  const assignedUserId =
    taskInput?.assignedTo?._id ||
    taskInput?.assignedTo?.id ||
    taskInput?.assignedTo;

  if (!assignedUserId) {
    return { skipped: true, reason: 'No assigned user' };
  }

  const previousAssignedUserId =
    options.previousAssignedTo?._id ||
    options.previousAssignedTo?.id ||
    options.previousAssignedTo;

  if (
    previousAssignedUserId &&
    String(previousAssignedUserId) === String(assignedUserId) &&
    !options.force
  ) {
    return { skipped: true, reason: 'Assignment unchanged' };
  }

  const [assignedUser, project] = await Promise.all([
    User.findById(assignedUserId).select('email role'),
    taskInput.project ? Project.findById(taskInput.project).select('projectName') : Promise.resolve(null)
  ]);

  if (!assignedUser || !assignedUser.email) {
    return { skipped: true, reason: 'Assigned user email not found' };
  }

  const actionText = options.isNewTask ? 'A new task has been assigned to you.' : 'A task has been assigned or updated for you.';
  const mailOptions = {
    from: getFromAddress('NexByte'),
    to: assignedUser.email,
    subject: `Task Assigned - ${taskInput.title || 'NexByte Task'}`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <p>Dear ${assignedUser.email.split('@')[0]},</p>
        <p>${actionText}</p>
        <ul>
          <li><strong>Task:</strong> ${taskInput.title || 'Untitled Task'}</li>
          <li><strong>Description:</strong> ${taskInput.description || 'No description provided'}</li>
          <li><strong>Priority:</strong> ${taskInput.priority || 'Not specified'}</li>
          <li><strong>Status:</strong> ${taskInput.status || 'pending'}</li>
          <li><strong>Due Date:</strong> ${formatTaskDueDate(taskInput.dueDate)}</li>
          <li><strong>Project:</strong> ${project?.projectName || 'General Task'}</li>
        </ul>
        <p>Please check your intern dashboard for full details.</p>
        <p>Regards,<br/>NexByte Team</p>
      </div>
    `
  };

  return sendMailSafe(mailOptions, options.isNewTask ? 'task-assigned-create' : 'task-assigned-update');
};

// =========================
// Portal automations
// =========================
let portalAutomationsStarted = false;

function getZonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const out = {};
  for (const p of parts) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return out;
}

async function expirePendingOffersAndNotify({ now = new Date(), dryRun = false } = {}) {
  const expiredInterns = await User.find({
    role: 'intern',
    offerStatus: 'pending',
    acceptanceDate: { $exists: true, $ne: null, $lt: now },
  }).select('email acceptanceDate');

  if (expiredInterns.length === 0) return { expiredCount: 0 };

  if (!dryRun) {
    await User.updateMany(
      { _id: { $in: expiredInterns.map(i => i._id) } },
      { $set: { offerStatus: 'expired', offerExpiredDate: now, internshipStatus: 'not_started' } }
    );
  }

  const admins = await User.find({ role: 'admin' }).select('email');
  const adminEmails = admins.map(a => a.email).filter(Boolean);

  const rows = expiredInterns
    .map(i => `<li>${i.email} (deadline: ${new Date(i.acceptanceDate).toLocaleDateString()})</li>`)
    .join('');

  if (adminEmails.length > 0) {
    const adminMailOptions = {
      from: getFromAddress('NexByte'),
      to: adminEmails.join(','),
      subject: `Offer Expiry Alert (${expiredInterns.length}) - NexByte`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2>Expired Internship Offers</h2>
          <p>The following intern offers have been marked as <strong>expired</strong> because the acceptance deadline passed:</p>
          <ul>${rows}</ul>
          <p>Time: ${now.toISOString()}</p>
        </div>
      `,
    };
    await sendMailSafe(adminMailOptions, 'offer-expiry-admin');
  }

  // Notify interns (best-effort)
  for (const intern of expiredInterns) {
    const internMailOptions = {
      from: getFromAddress('NexByte'),
      to: intern.email,
      subject: 'Internship Offer Expired - NexByte',
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <p>Dear ${intern.email},</p>
          <p>Your internship offer has expired because we did not receive an acceptance by the deadline (${new Date(intern.acceptanceDate).toLocaleDateString()}).</p>
          <p>If you are still interested, please contact the NexByte team.</p>
          <p>Regards,<br/>NexByte Team</p>
        </div>
      `,
    };
    await sendMailSafe(internMailOptions, 'offer-expiry-intern');
  }

  return { expiredCount: expiredInterns.length, expiredEmails: expiredInterns.map(i => i.email) };
}

async function sendWeeklyProgressSummaries({ now = new Date(), force = false, dryRun = false } = {}) {
  const oneDay = 24 * 60 * 60 * 1000;
  const threshold = new Date(now.getTime() - 6 * oneDay);

  await AutomationState.updateOne({ key: 'weekly_progress' }, { $setOnInsert: { key: 'weekly_progress' } }, { upsert: true });
  if (!force) {
    const state = await AutomationState.findOne({ key: 'weekly_progress' }).select('lastRunAt');
    if (state?.lastRunAt && state.lastRunAt > threshold) {
      return { skipped: true, reason: 'recently_run', lastRunAt: state.lastRunAt };
    }
  }

  if (!process.env.GEMINI_API_KEY) {
    return { skipped: true, reason: 'GEMINI_API_KEY_not_configured' };
  }

  const since = new Date(now.getTime() - 7 * oneDay);
  const interns = await User.find({ role: 'intern', internshipStatus: 'in_progress' }).select('email');
  if (interns.length === 0) return { sent: 0 };

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

  let sent = 0;
  for (const intern of interns) {
    const [completedTasks, recentTasks] = await Promise.all([
      Task.find({ assignedTo: intern._id, completedAt: { $gte: since, $lt: now } })
        .sort({ completedAt: -1 })
        .limit(20)
        .select('title completedAt status'),
      Task.find({ assignedTo: intern._id, createdAt: { $gte: since, $lt: now } })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('title status'),
    ]);

    const payload = {
      internEmail: intern.email,
      range: { since: since.toISOString(), until: now.toISOString() },
      completedTasks: completedTasks.map(t => ({ title: t.title, status: t.status, completedAt: t.completedAt })),
      recentTasks: recentTasks.map(t => ({ title: t.title, status: t.status })),
      metrics: { completedCount: completedTasks.length, createdCount: recentTasks.length },
    };

    const promptText = `
You are an internship mentor. Write a concise weekly progress summary email for the intern.
Keep it friendly, actionable, and short (max 120 words).
Include:
1) 2-4 bullet highlights (completed work)
2) 1-2 next steps for next week
Do not include any JSON or markdown fences.
Data:
${JSON.stringify(payload)}
    `.trim();

    let summaryText = '';
    try {
      const result = await model.generateContent(promptText);
      const response = await result.response;
      summaryText = String(response.text() || '').trim();
    } catch (e) {
      summaryText = `This week you completed ${completedTasks.length} task(s). Next week: pick 1 high-impact task and share a short update daily.`;
      console.error('Weekly summary AI error for', intern.email, e?.message || e);
    }

    const mailOptions = {
      from: getFromAddress('NexByte'),
      to: intern.email,
      subject: 'Weekly Progress Summary - NexByte Internship',
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2>Weekly Progress Summary</h2>
          <p>${summaryText.replace(/\n/g, '<br/>')}</p>
          <p style="color:#6b7280;font-size:12px;">Range: ${since.toLocaleDateString()} - ${now.toLocaleDateString()}</p>
        </div>
      `,
    };

    if (!dryRun) {
      const result = await sendMailSafe(mailOptions, 'weekly-progress');
      if (result.success) sent += 1;
    }
  }

  if (!dryRun) {
    await AutomationState.updateOne({ key: 'weekly_progress' }, { $set: { lastRunAt: now } });
  }

  return { sent };
}

async function notifyOverdueInProgressTasks({ now = new Date(), dryRun = false } = {}) {
  const adminEmail = process.env.ADMIN_EMAIL || 'nexbyte.dev@gmail.com';
  const cooldownMs = 24 * 60 * 60 * 1000;

  const normalizeStatus = (s) => String(s || '').trim().toLowerCase();
  const isInProgress = (s) => {
    const st = normalizeStatus(s);
    return st === 'in-progress' || st === 'in progress';
  };
  const isCompleted = (s) => {
    const st = normalizeStatus(s);
    return st === 'completed' || st === 'done' || st === 'approved';
  };

  const tasks = await Task.find({ assignedTo: { $ne: null } })
    .populate('assignedTo', 'email')
    .select('title status estimated_effort_hours dueDate startedAt lastStatusChangedAt inProgressOverdueNotifiedAt inProgressOverdueNotifyCount assignedTo createdAt')
    .sort({ lastStatusChangedAt: 1, startedAt: 1, createdAt: 1 });

  let scanned = 0;
  let eligible = 0;
  let sent = 0;

  for (const task of tasks) {
    scanned += 1;
    if (!isInProgress(task.status) || isCompleted(task.status)) continue;

    const since = task.lastStatusChangedAt || task.startedAt;
    if (!(since instanceof Date) || Number.isNaN(since.getTime())) continue;

    const inProgressMs = now.getTime() - since.getTime();
    const estimatedHours = Number(task.estimated_effort_hours) || 0;
    const thresholdHours = Math.max(24, estimatedHours > 0 ? estimatedHours * 1.5 : 24);
    const thresholdMs = thresholdHours * 60 * 60 * 1000;

    const duePastMs = task.dueDate instanceof Date ? now.getTime() - task.dueDate.getTime() : null;
    const isOverdueByDuration = inProgressMs >= thresholdMs;
    const isOverdueByDueDate = duePastMs != null && duePastMs >= (60 * 60 * 1000);
    if (!isOverdueByDuration && !isOverdueByDueDate) continue;

    const lastNotifiedAt = task.inProgressOverdueNotifiedAt;
    if (lastNotifiedAt instanceof Date && now.getTime() - lastNotifiedAt.getTime() < cooldownMs) continue;

    const internEmail = task.assignedTo?.email;
    if (!internEmail) continue;

    eligible += 1;

    const inProgressHours = Math.round((inProgressMs / (60 * 60 * 1000)) * 10) / 10;
    const sinceText = since.toLocaleString();
    const dueText = task.dueDate ? new Date(task.dueDate).toLocaleString() : 'N/A';

    const subject = `Task Overdue Alert: ${task.title}`;
    const html = `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin:0 0 10px;">Task taking longer than expected</h2>
        <p>This is an automated reminder that a task has been in progress for a long time.</p>
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin:12px 0;">
          <p style="margin:0 0 6px;"><strong>Task:</strong> ${task.title}</p>
          <p style="margin:0 0 6px;"><strong>Status:</strong> ${task.status}</p>
          <p style="margin:0 0 6px;"><strong>In-progress since:</strong> ${sinceText}</p>
          <p style="margin:0 0 6px;"><strong>Time in progress:</strong> ~${inProgressHours} hours</p>
          <p style="margin:0 0 6px;"><strong>Estimated effort:</strong> ${estimatedHours || 'N/A'} hours</p>
          <p style="margin:0;"><strong>Due date:</strong> ${dueText}</p>
        </div>
        <p>Please update the task status or add a comment with the current blocker.</p>
        <p style="color:#6b7280;font-size:12px;">If you already updated it recently, you can ignore this email.</p>
      </div>
    `;

    const to = [internEmail, adminEmail].filter(Boolean).join(',');
    if (!dryRun) {
      const result = await sendMailSafe({ from: getFromAddress('NexByte'), to, subject, html }, 'task-inprogress-overdue');
      if (result.success) {
        sent += 1;
        await Task.updateOne(
          { _id: task._id },
          { $set: { inProgressOverdueNotifiedAt: now }, $inc: { inProgressOverdueNotifyCount: 1 } }
        );
      }
    }
  }

  return { scanned, eligible, sent };
}

function startPortalAutomationJobs() {
  if (portalAutomationsStarted) return;
  portalAutomationsStarted = true;

  if (process.env.AUTOMATION_ENABLED && String(process.env.AUTOMATION_ENABLED).trim().toLowerCase() === 'false') {
    console.log('Portal automations disabled via AUTOMATION_ENABLED=false');
    return;
  }

  // Vercel serverless functions should not rely on long-running timers.
  // Use the protected /api/automation/cron/* endpoints via an external scheduler / Vercel Cron instead.
  if (process.env.VERCEL) {
    console.log('Portal automations disabled in Vercel serverless runtime. Use /api/automation/cron/* endpoints.');
    return;
  }

  // Offer expiry check (hourly) + run once at startup
  expirePendingOffersAndNotify().catch(e => console.error('Offer expiry job error:', e));
  setInterval(() => {
    expirePendingOffersAndNotify().catch(e => console.error('Offer expiry job error:', e));
  }, 60 * 60 * 1000);

  // Weekly progress summaries: every 15 minutes, run only on Monday 09:00-09:14 (configured TZ)
  const tz = process.env.AUTOMATION_TIMEZONE || 'Asia/Kolkata';
  setInterval(() => {
    try {
      const parts = getZonedParts(new Date(), tz);
      const weekday = parts.weekday;
      const hour = Number(parts.hour);
      const minute = Number(parts.minute);
      if (weekday === 'Mon' && hour === 9 && minute >= 0 && minute < 15) {
        sendWeeklyProgressSummaries().catch(e => console.error('Weekly progress job error:', e));
      }
    } catch (e) {
      console.error('Automation scheduler error:', e);
    }
  }, 15 * 60 * 1000);

  // In-progress overdue task reminders (hourly) + run once at startup
  notifyOverdueInProgressTasks().catch(e => console.error('In-progress overdue task job error:', e));
  setInterval(() => {
    notifyOverdueInProgressTasks().catch(e => console.error('In-progress overdue task job error:', e));
  }, 60 * 60 * 1000);
}

function startPortalAutomationJobsWhenReady() {
  if (portalAutomationsStarted) return;
  if (connection.readyState === 1) return startPortalAutomationJobs();
  connection.once('open', () => startPortalAutomationJobs());
}

startPortalAutomationJobsWhenReady();

const isValidAutomationSecret = (req) => {
  const expected = String(process.env.AUTOMATION_SECRET || '').trim();
  if (!expected) return false;
  const provided = String(req.query?.secret || req.params?.secret || req.header('x-automation-secret') || '').trim();
  return provided && provided === expected;
};

app.get('/api/automation/cron/in-progress-overdue', async (req, res) => {
  try {
    if (!isValidAutomationSecret(req)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    const dryRun = String(req.query?.dryRun || '').trim() === '1';
    const result = await notifyOverdueInProgressTasks({ dryRun });
    res.json({ ok: true, dryRun, ...result });
  } catch (e) {
    console.error('Cron in-progress overdue error:', e);
    res.status(500).json({ ok: false, message: 'Failed to run in-progress overdue job', error: e.message });
  }
});

const uploadImage = multer({
  storage: multer.memoryStorage(),
  fileFilter: function (req, file, cb) {
    const mime = String(file.mimetype || '').toLowerCase();
    const ok = mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/gif';
    if (ok) cb(null, true);
    else cb(new Error('Only image files (png, jpg, webp, gif) are allowed'), false);
  },
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});


const uploadDocument = multer({
  storage: multer.memoryStorage(),
  fileFilter: function (req, file, cb) {
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
    ];
    const fileExt = typeof file.originalname === 'string' ? file.originalname.toLowerCase() : '';
    const isAllowed = allowedTypes.includes(file.mimetype) || 
                     fileExt.endsWith('.pdf') || 
                     fileExt.endsWith('.doc') || 
                     fileExt.endsWith('.docx') || 
                     fileExt.endsWith('.ppt') || 
                     fileExt.endsWith('.pptx') || 
                     fileExt.endsWith('.xls') || 
                     fileExt.endsWith('.xlsx') || 
                     fileExt.endsWith('.txt');
    if (isAllowed) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, and TXT files are allowed'), false);
    }
  },
  limits: {
    fileSize: 4 * 1024 * 1024, // 4MB limit for Vercel
  },
});


app.get('/api/automation/cron/in-progress-overdue/:secret', async (req, res) => {
  try {
    const expected = process.env.AUTOMATION_SECRET;
    if (!expected || req.params.secret !== expected) {
      return res.status(401).json({ ok: false, message: 'Unauthorized' });
    }
    const dryRun = String(req.query?.dryRun || '').trim() === '1';
    const result = await notifyOverdueInProgressTasks({ dryRun });
    res.json({ ok: true, dryRun, ...result });
  } catch (e) {
    console.error('Cron in-progress overdue (secret) error:', e);
    res.status(500).json({ ok: false, message: 'Failed to run in-progress overdue job', error: e.message });
  }
});

// Public: About Us -> Our Team
app.get('/api/public/team-members', async (req, res) => {
  try {
    const team = await TeamMember.find({ isActive: true }).sort({ order: 1, createdAt: 1 });
    res.json(team);
  } catch (e) {
    console.error('Error fetching public team members:', e);
    res.status(500).json({ message: 'Server error' });
  }
});

// Admin: Team CRUD
app.get('/api/admin/team-members', auth, admin, async (req, res) => {
  try {
    const team = await TeamMember.find({}).sort({ order: 1, createdAt: 1 });
    res.json(team);
  } catch (e) {
    console.error('Error fetching admin team members:', e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/admin/team-members', auth, admin, async (req, res) => {
  try {
    const { name, role, imageUrl, bio, github, linkedin, order, isActive } = req.body || {};
    if (!name || !role) {
      return res.status(400).json({ message: 'name and role are required' });
    }

    const created = await TeamMember.create({
      name,
      role,
      imageUrl: imageUrl || '',
      bio: bio || '',
      github: github || '',
      linkedin: linkedin || '',
      order: Number.isFinite(Number(order)) ? Number(order) : 0,
      isActive: typeof isActive === 'boolean' ? isActive : true,
    });
    res.status(201).json(created);
  } catch (e) {
    console.error('Error creating team member:', e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.put('/api/admin/team-members/:id', auth, admin, async (req, res) => {
  try {
    const patch = req.body || {};
    const update = {};
    if (typeof patch.name === 'string') update.name = patch.name;
    if (typeof patch.role === 'string') update.role = patch.role;
    if (typeof patch.imageUrl === 'string') update.imageUrl = patch.imageUrl;
    if (typeof patch.bio === 'string') update.bio = patch.bio;
    if (typeof patch.github === 'string') update.github = patch.github;
    if (typeof patch.linkedin === 'string') update.linkedin = patch.linkedin;
    if (typeof patch.isActive === 'boolean') update.isActive = patch.isActive;
    if (patch.order !== undefined) update.order = Number.isFinite(Number(patch.order)) ? Number(patch.order) : 0;

    const updated = await TeamMember.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!updated) return res.status(404).json({ message: 'Team member not found' });
    res.json(updated);
  } catch (e) {
    console.error('Error updating team member:', e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/admin/team-members/:id', auth, admin, async (req, res) => {
  try {
    const deleted = await TeamMember.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Team member not found' });
    res.json({ ok: true });
  } catch (e) {
    console.error('Error deleting team member:', e);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/admin/team-members/upload-image', auth, admin, uploadImage.single('image'), async (req, res) => {
  try {
    const token = process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_BLOB_READ_WRITE_TOKEN;
    if (!token) {
      return res.status(500).json({ message: 'Vercel Blob token not configured (BLOB_READ_WRITE_TOKEN)' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'image file is required' });
    }

    const { put } = await import('@vercel/blob');
    const safeName = String(req.file.originalname || 'team-image').replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `team/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'application/octet-stream' });

    const result = await put(key, blob, {
      access: 'public',
      contentType: req.file.mimetype || undefined,
      addRandomSuffix: false,
      token,
    });

    res.json({ url: result.url, pathname: result.pathname, contentType: req.file.mimetype || null });
  } catch (e) {
    console.error('Error uploading team image to blob:', e);
    res.status(500).json({ message: 'Failed to upload image', error: e.message });
  }
});

// @route   POST api/register
// @desc    Register a new user (Client, Intern, or Member)
// @access  Public
app.post('/api/register', async (req, res) => {
  const {
    name,
    email,
    password,
    role,
    accountType,
    companyName,
    phone,
    track,
    domain,
    projectName,
    projectType,
    projectRequirements,
    totalBudget,
    projectDeadline
  } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Please enter all required fields' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const selectedRole = (role || accountType || 'member').toLowerCase().trim();

  try {
    // Check if account already exists across User and Client collections
    const existingUser = await User.findOne({ email: normalizedEmail });
    const existingClient = await Client.findOne({ email: normalizedEmail });
    if (existingUser || existingClient) {
      return res.status(400).json({ message: 'An account with this email already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    let tokenPayload = null;
    let registeredRole = 'member';

    if (selectedRole === 'client') {
      const parsedBudget = Number(totalBudget) || 0;
      const resolvedProjectName = projectName ? projectName.trim() : 'Digital Transformation Project';
      const resolvedProjectType = projectType ? projectType.trim() : resolvedProjectName;
      const resolvedReqs = projectRequirements ? projectRequirements.trim() : 'Registered via Client Portal.';
      const resolvedDeadline = projectDeadline ? new Date(projectDeadline) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      // Create Client document so client portal functions immediately
      const client = new Client({
        clientName: (companyName && companyName.trim()) || name.trim(),
        contactPerson: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        phone: phone ? phone.trim() : '',
        projectName: resolvedProjectName,
        projectType: resolvedProjectType,
        projectRequirements: resolvedReqs,
        projectDeadline: resolvedDeadline,
        totalBudget: parsedBudget,
        milestone: 'Planning',
        milestoneHistory: [{ milestone: 'Planning', date: new Date() }]
      });

      await client.save();

      // Auto-create initial Project document so ClientPanel shows their project immediately
      await Project.create({
        projectName: resolvedProjectName,
        projectType: resolvedProjectType,
        projectDescription: resolvedReqs,
        projectRequirements: resolvedReqs,
        totalBudget: parsedBudget,
        projectDeadline: resolvedDeadline,
        clientType: 'client',
        associatedClient: client._id,
        associatedClients: [client._id],
        status: 'pending',
        milestone: 'Planning',
        milestoneHistory: [{ milestone: 'Planning', date: new Date() }],
      });

      tokenPayload = {
        user: {
          id: client._id.toString(),
          role: 'client'
        }
      };
      registeredRole = 'client';
    } else if (selectedRole === 'intern') {
      const names = name.trim().split(' ');
      const firstName = names[0] || name.trim();
      const lastName = names.slice(1).join(' ') || '';
      const chosenTrack = domain || track || 'Full-Stack Web Development';

      const internUser = new User({
        name: name.trim(),
        firstName,
        lastName,
        email: normalizedEmail,
        password: hashedPassword,
        role: 'intern',
        internType: 'free',
        internshipStatus: 'not_started',
        internFeeStatus: 'unpaid',
        offerStatus: 'pending',
        internOnboardingStatus: 'not_submitted',
        phone: phone ? phone.trim() : '',
        skills: [chosenTrack]
      });

      await internUser.save();
      tokenPayload = {
        user: {
          id: internUser._id.toString(),
          role: 'intern'
        }
      };
      registeredRole = 'intern';
    } else {
      // Default member role
      const memberUser = new User({
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: 'member'
      });

      await memberUser.save();
      tokenPayload = {
        user: {
          id: memberUser._id.toString(),
          role: 'member'
        }
      };
      registeredRole = 'member';
    }

    jwt.sign(
      tokenPayload,
      process.env.JWT_SECRET,
      { expiresIn: 3600 * 24 * 7 },
      (err, token) => {
        if (err) {
          console.error('Error signing token:', err);
          return res.status(500).json({ message: 'Error signing token' });
        }
        res.cookie('token', token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax'
        });
        const roleLabel = registeredRole.charAt(0).toUpperCase() + registeredRole.slice(1);
        res.json({
          token,
          role: registeredRole,
          message: roleLabel + ' account created successfully!'
        });
      }
    );
  } catch (err) {
    console.error('Registration error:', err.message);
    res.status(500).json({ message: 'Server error during registration' });
  }
});

// @route   POST api/schedule-call
// @desc    Schedule a 15-minute discovery consultation call
// @access  Public
app.post('/api/schedule-call', async (req, res) => {
  const { name, email, phone, date, timeSlot, topic, notes } = req.body;

  if (!name || !email || !date || !timeSlot) {
    return res.status(400).json({ message: 'Name, email, date, and time slot are required.' });
  }

  try {
    const bookingSummary = `[15-Min Discovery Call Booking]\nDate: ${date}\nTime Slot: ${timeSlot}\nTopic: ${topic || 'General Tech Consultation'}\nClient Notes: ${notes || 'None'}\nPhone/WhatsApp: ${phone || 'Not provided'}`;

    const contactEntry = new Contact({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      mobile: (phone && phone.trim()) || '0000000000',
      message: bookingSummary,
      leadType: 'call_booking',
      leadStatus: 'call_booked',
      metadata: { date, timeSlot, topic: topic || 'General Tech Consultation', notes: notes || '' }
    });
    await contactEntry.save();

    // Send confirmation email to client
    const clientHtml = `
      <div style="font-family: Arial, sans-serif; color: #222; line-height: 1.6; max-width: 600px; margin: auto; border: 1px solid #e1e4e8; border-radius: 12px; padding: 24px;">
        <h2 style="color: #0366d6; margin-top: 0;">Discovery Call Confirmed – Nexbyte</h2>
        <p>Hi <strong>${name}</strong>,</p>
        <p>Thank you for scheduling a 15-minute consultation with Nexbyte! Here are your meeting details:</p>
        <div style="background: #f6f8fa; padding: 16px; border-radius: 8px; margin: 18px 0;">
          <p style="margin: 4px 0;">📅 <strong>Date:</strong> ${date}</p>
          <p style="margin: 4px 0;">⏰ <strong>Time Slot:</strong> ${timeSlot}</p>
          <p style="margin: 4px 0;">🎯 <strong>Focus / Topic:</strong> ${topic || 'General Tech Consultation'}</p>
          <p style="margin: 4px 0;">📞 <strong>Phone / WhatsApp:</strong> ${phone || 'Provided during session'}</p>
        </div>
        <p>Our senior technical consultant will reach out via Google Meet / WhatsApp / Phone at the scheduled time.</p>
        <p style="color: #6a737d; font-size: 13px;">Need to reschedule? Reply directly to this email or message us at nexbyte.dev@gmail.com.</p>
        <br/>
        <p>Best regards,<br/><strong>The Nexbyte Engineering Team</strong><br/>https://nexbyte-dev.vercel.app</p>
      </div>
    `;

    sendMailSafe({
      from: getFromAddress('NexByte Consultations'),
      to: email.toLowerCase().trim(),
      subject: `Call Confirmed: 15-Min Discovery Session with Nexbyte (${date})`,
      html: clientHtml
    }, 'discovery-call-client').catch(err => console.error('Error sending client booking email:', err));

    // Send notification to admin
    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER || 'nexbyte.dev@gmail.com';
    sendMailSafe({
      from: getFromAddress('NexByte Booking Alert'),
      to: adminEmail,
      subject: `New Discovery Call Booked: ${name} (${date} at ${timeSlot})`,
      html: `
        <div style="font-family: Arial, sans-serif;">
          <h3>New 15-Minute Consultation Scheduled</h3>
          <p><strong>Client:</strong> ${name} (${email})</p>
          <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
          <p><strong>Date & Time:</strong> ${date} at ${timeSlot}</p>
          <p><strong>Topic:</strong> ${topic || 'General'}</p>
          <p><strong>Notes:</strong> ${notes || 'None'}</p>
        </div>
      `
    }, 'discovery-call-admin').catch(err => console.error('Error sending admin booking email:', err));

    res.json({
      success: true,
      message: 'Discovery call successfully scheduled! A confirmation email has been sent.'
    });
  } catch (err) {
    console.error('Error scheduling call:', err);
    res.status(500).json({ message: 'Failed to schedule consultation. Please try again.' });
  }
});

// @route   POST api/quote-request
// @desc    Submit an instant project estimator quote request
// @access  Public
app.post('/api/quote-request', async (req, res) => {
  const { name, email, phone, projectType, scope, features, urgency, estimateRangeINR, estimateRangeUSD, estimatedBudgetINR, notes } = req.body;

  if (!name || !email || !projectType) {
    return res.status(400).json({ message: 'Name, email, and project details are required.' });
  }

  try {
    const formattedFeatures = Array.isArray(features) ? features.join(', ') : (features || 'Standard setup');
    const summary = `[Instant Quote Estimate Request]\nClient: ${name}\nEmail: ${email}\nPhone: ${phone || 'Not provided'}\nProject Type: ${projectType}\nScope: ${scope || 'Standard'}\nSelected Features: ${formattedFeatures}\nTimeline/Urgency: ${urgency || 'Standard'}\nEstimated Budget: ${estimateRangeINR || ''} (${estimateRangeUSD || ''})\nClient Notes: ${notes || 'None'}`;

    const contactEntry = new Contact({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      mobile: (phone && phone.trim()) || '0000000000',
      message: summary,
      leadType: 'quote_request',
      leadStatus: 'proposal_sent',
      metadata: {
        projectType,
        scope: scope || 'Standard',
        features: formattedFeatures,
        urgency: urgency || 'Standard',
        estimateRangeINR: estimateRangeINR || '',
        estimateRangeUSD: estimateRangeUSD || '',
        estimatedBudgetINR: Number(estimatedBudgetINR) || 0,
        notes: notes || ''
      }
    });
    await contactEntry.save();

    // Send quotation copy to client
    const quoteHtml = `
      <div style="font-family: Arial, sans-serif; color: #222; line-height: 1.6; max-width: 600px; margin: auto; border: 1px solid #e1e4e8; border-radius: 12px; padding: 24px;">
        <h2 style="color: #0366d6; margin-top: 0;">Nexbyte Project Estimate & Proposal Request</h2>
        <p>Hi <strong>${name}</strong>,</p>
        <p>Thank you for submitting your project specifications! We've received your brief and our technical architects are preparing your custom proposal.</p>
        <div style="background: #f6f8fa; padding: 18px; border-radius: 8px; margin: 18px 0; border-left: 4px solid #0366d6;">
          <p style="margin: 4px 0;">🚀 <strong>Project Type:</strong> ${projectType}</p>
          <p style="margin: 4px 0;">📐 <strong>Scope / Screens:</strong> ${scope || 'Custom'}</p>
          <p style="margin: 4px 0;">⚡ <strong>Features:</strong> ${formattedFeatures}</p>
          <p style="margin: 4px 0;">⏱️ <strong>Target Timeline:</strong> ${urgency || 'Standard'}</p>
          <p style="margin: 8px 0 0; font-size: 16px; color: #1e3a8a;"><strong>Estimated Investment:</strong> ${estimateRangeINR || ''} (${estimateRangeUSD || ''})</p>
        </div>
        <p>A member of our solutions team will connect with you within 24 business hours to refine the architecture and share a detailed milestone roadmap.</p>
        <br/>
        <p>Warm regards,<br/><strong>Nexbyte Engineering Studio</strong><br/>WhatsApp: +91 9175603240</p>
      </div>
    `;

    sendMailSafe({
      from: getFromAddress('NexByte Quotes'),
      to: email.toLowerCase().trim(),
      subject: `Project Estimate Received: ${projectType} – Nexbyte`,
      html: quoteHtml
    }, 'quote-request-client').catch(err => console.error('Error sending quote email:', err));

    res.json({
      success: true,
      message: 'Project brief received! Check your inbox for the estimate confirmation.'
    });
  } catch (err) {
    console.error('Error submitting quote request:', err);
    res.status(500).json({ message: 'Failed to submit quote request. Please try again.' });
  }
});


// @route   POST api/users
// @desc    Add a new user
// @access  Private (admin)
app.post('/api/users', auth, admin, async (req, res) => {
  const { email, password, role, internType, internshipStartDate, internshipEndDate, acceptanceDate } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Please enter all fields' });
  }

  try {
    let user = await User.findOne({ email });
    if (user) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const plainTextPassword = password; // Store plain text password before hashing
    let offerLetterContent = null;

    if (role === 'intern') {
      offerLetterContent = generateOfferLetter(email, internshipStartDate, internshipEndDate, acceptanceDate);
    }

    user = new User({
      email,
      password,
      role: role || 'member', // Changed default role from 'user' to 'member'
      internType: role === 'intern' ? internType : undefined,
      offerLetter: offerLetterContent, // Save offer letter HTML if generated
      offerStatus: role === 'intern' ? 'pending' : undefined,
      internshipStartDate: role === 'intern' ? internshipStartDate : undefined,
      internshipEndDate: role === 'intern' ? internshipEndDate : undefined,
      acceptanceDate: role === 'intern' ? acceptanceDate : undefined,
      internFeeAmountInINR: role === 'intern' ? 600 : undefined,
      internFeeStatus: role === 'intern' ? 'unpaid' : undefined,
    });

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);

    await user.save();

    // Send welcome email using the new mailSender service
    try {
      console.log(`Attempting to send ${role} credentials email to ${email}...`);
      const emailResult = await mailSender.sendUserCredentials(email, {
        role,
        password: plainTextPassword,
        internshipStartDate: role === 'intern' ? internshipStartDate : undefined,
        internshipEndDate: role === 'intern' ? internshipEndDate : undefined,
        acceptanceDate: role === 'intern' ? acceptanceDate : undefined,
        offerLetterContent: offerLetterContent
      });

      if (emailResult.success) {
        console.log(`${role} credentials email sent successfully to ${email}`);
        return res.json({ message: 'User created successfully and welcome email sent.', previewUrl: emailResult.previewUrl || null });
      } else {
        console.error(`Failed to send ${role} welcome email:`, emailResult.error);
        return res.status(201).json({ 
          message: 'User created successfully, but welcome email could not be sent. Please provide credentials manually.',
          warning: emailResult.error,
          previewUrl: emailResult.previewUrl || null
        });
      }
    } catch (emailError) {
      console.error('Error in sendUserCredentials notification:', emailError);
      return res.status(201).json({ 
        message: 'User created successfully, but an error occurred while sending the email.',
        warning: emailError.message
      });
    }
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/users
// @desc    Get all users
// @access  Private (admin)
app.get('/api/users', auth, admin, async (req, res) => {
  try {
    const [users, allTasks, payoutConfig] = await Promise.all([
      User.find().select('-password').lean(),
      Task.find()
        .select('assignedTo status priority dueDate completedAt inProgressOverdueNotifyCount reopenCount estimated_effort_hours totalActiveSeconds lastStatusChangedAt startedAt')
        .lean(),
      getOrCreatePayoutConfig(),
    ]);

    const tasksByUserId = new Map();
    for (const task of allTasks) {
      const uid = task.assignedTo ? String(task.assignedTo) : '';
      if (!uid) continue;
      if (!tasksByUserId.has(uid)) tasksByUserId.set(uid, []);
      tasksByUserId.get(uid).push(task);
    }

    const enrichedUsers = users.map((u) => {
      const userTasks = tasksByUserId.get(String(u._id)) || [];
      return {
        ...u,
        performanceMetrics: calculateMemberPerformance(u, userTasks, payoutConfig),
      };
    });

    res.json(enrichedUsers);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/users/:userId/send-intern-payment-reminder
// @desc    Send internship payment reminder email to an intern
// @access  Private (admin)
app.post('/api/users/:userId/send-intern-payment-reminder', auth, admin, async (req, res) => {
  try {
    const intern = await User.findById(req.params.userId).select('-password');
    if (!intern) return res.status(404).json({ message: 'User not found' });
    if (intern.role !== 'intern') return res.status(400).json({ message: 'Target user is not an intern' });
    if (intern.internPaymentStatus === 'paid') {
      return res.status(400).json({ message: 'Intern is already marked as paid' });
    }

    const paymentLink = process.env.INTERN_PAYMENT_LINK || '';
    const internName = intern.email?.split('@')?.[0] || 'Intern';

    const mailOptions = {
      from: process.env.SMTP_USER || process.env.EMAIL_USER,
      to: intern.email,
      subject: 'Internship Fee Payment Pending - NexByte',
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2>Hello ${internName},</h2>
          <p>Our records show that your internship fee payment is still <strong>pending</strong>.</p>
          <p>Please complete the payment at the earliest so we can continue your onboarding smoothly.</p>
          ${paymentLink ? `<p>Payment link: <a href="${paymentLink}">${paymentLink}</a></p>` : ''}
          <p>If you have already paid, please reply to this email with your payment reference/transaction ID.</p>
          <p>Regards,<br/>NexByte Core Team</p>
        </div>
      `,
    };

    const result = await sendMailSafe(mailOptions, 'intern-payment-reminder');
    if (!result.success) {
      return res.status(500).json({ message: result.error || 'Failed to send reminder email' });
    }

    return res.json({ message: 'Reminder email sent', previewUrl: result.previewUrl || null });
  } catch (err) {
    console.error('Error sending intern payment reminder:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   PATCH api/users/:userId/intern-payment
// @desc    Mark intern payment status (paid/unpaid) and store reference
// @access  Private (admin)
app.patch('/api/users/:userId/intern-payment', auth, admin, async (req, res) => {
  try {
    const { status, reference } = req.body || {};
    if (!status || !['paid', 'unpaid'].includes(status)) {
      return res.status(400).json({ message: "Invalid status. Use 'paid' or 'unpaid'." });
    }

    const intern = await User.findById(req.params.userId);
    if (!intern) return res.status(404).json({ message: 'User not found' });
    if (intern.role !== 'intern') return res.status(400).json({ message: 'Target user is not an intern' });

    intern.internPaymentStatus = status;
    intern.internFeeStatus = status;
    if (status === 'paid') {
      if (intern.internOnboardingStatus && intern.internOnboardingStatus !== 'approved') {
        return res.status(400).json({ message: 'Intern onboarding request and CV must be approved before marking fee as paid.' });
      }
      intern.internPaymentPaidAt = new Date();
      intern.internPaymentReference = reference ? String(reference).trim() : intern.internPaymentReference;
      intern.internFeePaidAt = intern.internFeePaidAt || new Date();
    } else {
      intern.internPaymentPaidAt = null;
      intern.internPaymentReference = reference ? String(reference).trim() : intern.internPaymentReference;
      intern.internFeePaidAt = null;
    }

    await intern.save();
    const safe = intern.toObject();
    delete safe.password;
    return res.json(safe);
  } catch (err) {
    console.error('Error updating intern payment status:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   PATCH api/users/:userId/intern-onboarding
// @desc    Approve or reject an intern's package + CV onboarding request
// @access  Private (admin)
app.patch('/api/users/:userId/intern-onboarding', auth, admin, async (req, res) => {
  try {
    const { status, rejectionReason, feeOverrideINR } = req.body || {};
    if (!status || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: "Invalid status. Use 'approved' or 'rejected'." });
    }

    const intern = await User.findById(req.params.userId);
    if (!intern) return res.status(404).json({ message: 'User not found' });
    if (intern.role !== 'intern') return res.status(400).json({ message: 'Target user is not an intern' });

    if (status === 'approved') {
      if (!intern.internPackage || !intern.internResumeName) {
        return res.status(400).json({ message: 'Intern has not submitted package selection and CV/Resume yet.' });
      }
      const oneDayMs = 24 * 60 * 60 * 1000;
      const durationDays = (Number(intern.internPackageDurationMonths) || 2) * 30;
      const start = intern.internshipStartDate || new Date();
      const end = intern.internshipEndDate || new Date(start.getTime() + durationDays * oneDayMs);
      const acceptBy = intern.acceptanceDate || new Date(Date.now() + 2 * oneDayMs);

      intern.internOnboardingStatus = 'approved';
      intern.internOnboardingRejectionReason = '';
      intern.internshipStartDate = start;
      intern.internshipEndDate = end;
      intern.acceptanceDate = acceptBy;
      if (feeOverrideINR !== undefined && feeOverrideINR !== '' && !Number.isNaN(Number(feeOverrideINR))) {
        const feeVal = Math.max(0, Number(feeOverrideINR));
        intern.internFeeAmountInINR = feeVal;
      }
      if (Number(intern.internFeeAmountInINR) === 0) {
        intern.internFeeStatus = 'paid';
        intern.internPaymentStatus = 'paid';
        intern.internFeePaidAt = intern.internFeePaidAt || new Date();
      }
      if (!intern.offerLetter) {
        intern.offerLetter = generateOfferLetter(intern.email, start, end, acceptBy);
      }
      intern.offerStatus = intern.offerStatus || 'pending';
    } else {
      intern.internOnboardingStatus = 'rejected';
      intern.internOnboardingRejectionReason = String(
        rejectionReason || 'Onboarding request was not approved. Please review your package or CV and resubmit.'
      ).trim();
    }

    await intern.save();

    if (intern.internApplicationId) {
      await InternshipApplication.findByIdAndUpdate(intern.internApplicationId, {
        $set: {
          status: status === 'approved' ? 'approved' : 'rejected',
          ...(status === 'rejected' ? { rejectionReason: intern.internOnboardingRejectionReason } : {}),
        },
      }).catch(() => {});
    }

    const safe = intern.toObject();
    delete safe.password;
    return res.json(safe);
  } catch (err) {
    console.error('Error updating intern onboarding status:', err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/profile
// @desc    Get current user profile
// @access  Private
app.get('/api/profile', auth, async (req, res) => {
  try {
    if (req.user.role === 'client') {
      const client = await Client.findById(req.user.id).select('-password');
      if (!client) {
        return res.status(404).json({ message: 'Client not found' });
      }
      return res.json({ ...client.toObject(), role: 'client' });
    }

    let user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // For backward compatibility, convert 'user' role to 'member'
    if (user.role === 'user') {
      user.role = 'member';
      // Optional: Update the user's role in the database
      await User.findByIdAndUpdate(user._id, { role: 'member' });
    }

    const [userTasks, payoutConfig] = await Promise.all([
      Task.find({ assignedTo: user._id })
        .select('assignedTo status priority dueDate completedAt inProgressOverdueNotifyCount reopenCount estimated_effort_hours totalActiveSeconds lastStatusChangedAt startedAt')
        .lean(),
      getOrCreatePayoutConfig(),
    ]);

    const userObj = user.toObject();
    userObj.performanceMetrics = calculateMemberPerformance(userObj, userTasks, payoutConfig);
    res.json(userObj);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/user/notifications
// @desc    Get role-aware live notifications for Navbar bell
// @access  Private
app.get('/api/user/notifications', auth, async (req, res) => {
  try {
    const items = [];
    const role = req.user?.role;

    if (role === 'admin') {
      const [pendingOnboardingCount, openLeadsCount] = await Promise.all([
        User.countDocuments({ role: 'intern', internOnboardingStatus: 'pending_review' }),
        Contact.countDocuments({ leadStatus: { $in: ['new', 'call_booked', 'proposal_sent'] } }),
      ]);
      if (pendingOnboardingCount > 0) {
        items.push({
          id: 'admin-onboarding',
          title: 'Pending Intern Onboarding',
          message: `${pendingOnboardingCount} intern(s) waiting for package & CV approval.`,
          link: '/admin/members',
          type: 'warning',
        });
      }
      if (openLeadsCount > 0) {
        items.push({
          id: 'admin-leads',
          title: 'Active Leads & Bookings',
          message: `${openLeadsCount} open lead(s) in Leads CRM.`,
          link: '/admin/leads',
          type: 'info',
        });
      }
    } else if (role === 'client') {
      const accessibleProjectIds = await getClientAccessibleProjectIds(req.user.id);
      const billFilter = accessibleProjectIds.length > 0
        ? { $or: [{ client: req.user.id }, { project: { $in: accessibleProjectIds } }], status: { $ne: 'Paid' } }
        : { client: req.user.id, status: { $ne: 'Paid' } };
      const [unpaidBills, latestProject] = await Promise.all([
        Bill.countDocuments(billFilter),
        Project.findOne(clientProjectFilter(req.user.id)).sort({ updatedAt: -1 }).lean(),
      ]);
      if (unpaidBills > 0) {
        items.push({
          id: 'client-bills',
          title: 'Pending Invoice(s)',
          message: `You have ${unpaidBills} unpaid/pending bill(s) in Billing.`,
          link: '/client-panel',
          type: 'warning',
        });
      }
      if (latestProject) {
        items.push({
          id: 'client-milestone',
          title: `Project Stage: ${latestProject.milestone || 'Planning'}`,
          message: `${latestProject.projectName} is currently in ${latestProject.milestone || 'Planning'}.`,
          link: '/client-panel',
          type: 'info',
        });
      }
    } else if (role === 'intern') {
      const internUser = await User.findById(req.user.id).select(
        'internOnboardingStatus internFeeStatus offerStatus internOnboardingRejectionReason'
      );
      if (internUser) {
        if (internUser.internOnboardingStatus === 'not_submitted') {
          items.push({
            id: 'intern-onboard',
            title: 'Onboarding Required',
            message: 'Select a package, upload your CV, and send your request to unlock the Intern Panel.',
            link: '/intern-panel',
            type: 'warning',
          });
        } else if (internUser.internOnboardingStatus === 'pending_review') {
          items.push({
            id: 'intern-review',
            title: 'Request Under Review',
            message: 'Admin is reviewing your package and CV submission.',
            link: '/intern-panel',
            type: 'info',
          });
        } else if (internUser.internOnboardingStatus === 'rejected') {
          items.push({
            id: 'intern-rejected',
            title: 'Onboarding Needs Update',
            message: internUser.internOnboardingRejectionReason || 'Please update your package/CV and resubmit.',
            link: '/intern-panel',
            type: 'warning',
          });
        } else if (!isInternPanelUnlocked(internUser)) {
          items.push({
            id: 'intern-fee',
            title: 'Action Required to Unlock',
            message: 'Your onboarding is approved! Complete fee payment or accept offer to unlock.',
            link: '/intern-panel',
            type: 'info',
          });
        } else {
          const pendingTasks = await Task.countDocuments({
            assignedTo: req.user.id,
            status: { $in: ['pending', 'Pending', 'to do', 'todo', 'in-progress', 'In Progress'] },
          });
          if (pendingTasks > 0) {
            items.push({
              id: 'intern-tasks',
              title: 'Active Tasks',
              message: `You have ${pendingTasks} active/pending task(s) assigned.`,
              link: '/intern-panel',
              type: 'info',
            });
          }
        }
      }
    } else if (role === 'member') {
      const memberTasks = await Task.find({ assignedTo: req.user.id })
        .select('status dueDate title')
        .lean();
      const closedStatuses = new Set(['completed', 'Done', 'approved', 'cancelled']);
      const activeTasks = memberTasks.filter((t) => !closedStatuses.has(t.status));
      const now = new Date();
      const overdueTasks = activeTasks.filter((t) => t.dueDate && new Date(t.dueDate) < now);

      if (overdueTasks.length > 0) {
        items.push({
          id: 'member-overdue',
          title: 'Overdue Task(s)',
          message: `${overdueTasks.length} assigned task(s) are past their due date.`,
          link: '/member',
          type: 'warning',
        });
      }
      if (activeTasks.length > 0) {
        items.push({
          id: 'member-tasks',
          title: 'Active Member Tasks',
          message: `You have ${activeTasks.length} active task(s) in your workspace.`,
          link: '/member',
          type: 'info',
        });
      }
    }

    return res.json({ items, unreadCount: items.length });
  } catch (err) {
    console.error('Error fetching navbar notifications:', err);
    return res.status(500).json({ items: [], unreadCount: 0 });
  }
});

// @route   PUT api/profile
// @desc    Update current user profile
// @access  Private
app.put('/api/profile', auth, async (req, res) => {
  try {
    const { firstName, lastName, phone, bio, skills } = req.body;
    
    // Find user and update profile
    let user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // Update profile fields
    if (firstName !== undefined) user.firstName = firstName;
    if (lastName !== undefined) user.lastName = lastName;
    if (phone !== undefined) user.phone = phone;
    if (bio !== undefined) user.bio = bio;
    if (skills !== undefined) user.skills = Array.isArray(skills) ? skills : [];
    
    await user.save();
    
    // Return updated user without password
    const updatedUser = await User.findById(req.user.id).select('-password');
    
    res.json(updatedUser);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/profile/change-password
// @desc    Change password for authenticated user (member / intern / admin)
// @access  Private
app.put('/api/profile/change-password', auth, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: 'Current password and new password are required' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters' });
  }

  try {
    if (req.user.role === 'client') {
      return res.status(400).json({ message: 'Please use the client password update endpoint' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();

    try {
      await mailSender.sendPasswordChangeNotification(
        user.email,
        user.firstName || user.name || user.email
      );
    } catch (emailErr) {
      console.error('Password change notification email failed:', emailErr);
    }

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('Error changing user password:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/settings
// @desc    Update current user preferences
// @access  Private
app.put('/api/settings', auth, async (req, res) => {
  try {
    const { emailNotifications, pushNotifications, theme, language } = req.body || {};
    const update = {};
    if (typeof emailNotifications === 'boolean') update['settings.emailNotifications'] = emailNotifications;
    if (typeof pushNotifications === 'boolean') update['settings.pushNotifications'] = pushNotifications;
    if (typeof theme === 'string' && ['dark', 'light', 'auto'].includes(theme)) update['settings.theme'] = theme;
    if (typeof language === 'string' && language.trim()) update['settings.language'] = language.trim().slice(0, 10);

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set: update },
      { new: true }
    ).select('settings');

    if (!updated) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.json(updated.settings || {});
  } catch (err) {
    console.error('Error updating settings:', err.message);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   DELETE api/users/:id
// @desc    Delete a user
// @access  Private (admin)
app.delete('/api/users/:id', auth, admin, async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({ message: 'User removed' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// Function to generate a random password
const generatePassword = () => {
  return crypto.randomBytes(6).toString('base64url');
};

// @route   POST api/clients
// @desc    Add a new client
// @access  Private (admin)
app.post('/api/clients', auth, admin, async (req, res) => {
  const {
    clientName,
    contactPerson,
    email,
    alternateEmail,
    phone,
    companyAddress,
    projectName,
    projectType,
    projectRequirements,
    projectDeadline,
    totalBudget,
    billingAddress,
    gstNumber,
    paymentTerms,
    paymentMethod,
    domainRegistrarLogin,
    webHostingLogin,
    logoAndBrandingFiles,
    content,
    monthlyMaintenanceCharge,
  } = req.body;

  try {
    const password = req.body.password || generatePassword();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newClient = new Client({
      clientName,
      contactPerson,
      email,
      alternateEmail,
      phone,
      companyAddress,
      projectName,
      projectType,
      projectRequirements,
      projectDeadline,
      totalBudget,
      billingAddress,
      gstNumber,
      paymentTerms,
      paymentMethod,
      domainRegistrarLogin,
      webHostingLogin,
      logoAndBrandingFiles,
      content,
      monthlyMaintenanceCharge: monthlyMaintenanceCharge || 0,
      password: hashedPassword,
    });

    await newClient.save();

    // Send welcome email using the new mailSender service
    try {
      console.log('Attempting to send client credentials email...');
      const emailResult = await mailSender.sendClientCredentials(email, {
        clientName,
        contactPerson,
        password,
        projectName,
        phone,
        companyAddress,
        projectType,
        projectDeadline,
        totalBudget
      });
      if (emailResult.success) {
        console.log('Client credentials email sent successfully to primary email');
      } else {
        console.error('Failed to send client credentials email to primary email:', emailResult.error);
      }

      // If alternateEmail is provided during creation, send them the credentials too
      if (req.body.alternateEmail) {
        const altEmailResult = await mailSender.sendClientCredentials(req.body.alternateEmail, {
          clientName,
          contactPerson,
          password,
          projectName,
          phone,
          companyAddress,
          projectType,
          projectDeadline,
          totalBudget
        });
        if (altEmailResult.success) {
          console.log('Client credentials email sent successfully to alternate email');
        } else {
          console.error('Failed to send client credentials email to alternate email:', altEmailResult.error);
        }
      }
    } catch (error) {
      console.error('Error in sendClientCredentials:', error);
    }

    res.json({ message: 'Client added successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/clients
// @desc    Get all clients
// @access  Private (admin)
app.get('/api/clients', auth, admin, async (req, res) => {
  try {
    const clients = await Client.find().select('-password').sort({ date: -1 });
    res.json(clients);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/clients/:id/srs
// @desc    Get SRS for a client
// @access  Private (admin)
app.get('/api/clients/:id/srs', auth, admin, async (req, res) => {
  try {
    const client = await Client.findById(req.params.id).select('srsDocument');
    if (!client || !client.srsDocument) {
      return res.status(404).json({ message: 'SRS not found for this client' });
    }
    res.json({ srsDocument: client.srsDocument });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   DELETE api/clients/:id
// @desc    Delete a client
// @access  Private (admin)
app.delete('/api/clients/:id', auth, admin, async (req, res) => {
  try {
    const client = await Client.findByIdAndDelete(req.params.id);
    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }
    res.json({ message: 'Client removed' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/clients/:id
// @desc    Update a client
// @access  Private (admin)
app.put('/api/clients/:id', auth, admin, async (req, res) => {
  try {
    const { email, alternateEmail } = req.body;
    
    // Get existing client to check if alternate email is newly added
    const existingClientById = await Client.findById(req.params.id);
    if (!existingClientById) {
      return res.status(404).json({ message: 'Client not found' });
    }

    if (email) {
      // Check if another client already has this email
      const existingClient = await Client.findOne({ email });
      if (existingClient && existingClient._id.toString() !== req.params.id) {
        return res.status(400).json({ message: 'Email already exists for another client' });
      }
    }
    const allowedClientFields = [
      'clientName', 'contactPerson', 'email', 'alternateEmail', 'phone', 'companyAddress',
      'projectName', 'projectType', 'projectRequirements', 'projectDeadline', 'totalBudget',
      'monthlyMaintenanceCharge', 'billingAddress', 'gstNumber', 'paymentTerms', 'paymentMethod',
      'domainRegistrarLogin', 'webHostingLogin', 'logoAndBrandingFiles', 'content', 'srsDocument'
    ];
    const clientPatch = {};
    for (const field of allowedClientFields) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, field)) {
        clientPatch[field] = req.body[field];
      }
    }
    const client = await Client.findByIdAndUpdate(req.params.id, { $set: clientPatch }, { new: true }).select('-password');
    
    // Check if alternate email was just added
    if (alternateEmail && alternateEmail !== existingClientById.alternateEmail) {
      try {
        console.log('Attempting to send alternate email welcome...');
        await mailSender.sendAlternateEmailWelcome(alternateEmail, {
          clientName: client.clientName,
          contactPerson: client.contactPerson,
          projectName: client.projectName,
          projectType: client.projectType,
          projectDeadline: client.projectDeadline,
          totalBudget: client.totalBudget
        });
      } catch (error) {
        console.error('Error sending alternate email welcome:', error);
      }
    }
    
    res.json(client);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/clients/:id/password
// @desc    Get client password
// @access  Private (admin)
app.post('/api/clients/:id/password', auth, admin, async (req, res) => {
  try {
    const client = await Client.findById(req.params.id).select('email clientName contactPerson password');
    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }

    // Since passwords are hashed, we can't retrieve the original
    // Instead, we'll generate a new temporary password
    const tempPassword = generatePassword();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(tempPassword, salt);
    
    // Update client with new temporary password
    await Client.findByIdAndUpdate(req.params.id, { password: hashedPassword });

    // Send password reset email using the new mailSender service
    try {
      console.log('Attempting to send password reset email...');
      const emailResult = await mailSender.sendPasswordReset(
        client.email, 
        client.contactPerson || client.clientName, 
        tempPassword
      );
      if (emailResult.success) {
        console.log('Password reset email sent successfully');
      } else {
        console.error('Failed to send password reset email:', emailResult.error);
      }
    } catch (emailError) {
      console.error('Error in sendPasswordReset notification:', emailError);
    }
    
    res.json({ password: tempPassword });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/client/data
// @desc    Get client data for client panel
// @access  Private (client)
app.get('/api/client/data', auth, client, async (req, res) => {
  try {
    const client = await Client.findById(req.user.id).select('-password');
    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }

    res.json({
      message: `Welcome, ${client.clientName}`,
      clientData: {
        id: client._id,
        name: client.clientName,
        contactPerson: client.contactPerson,
        email: client.email,
        project: client.projectName,
        projectType: client.projectType || client.projectName,
        projectRequirements: client.projectRequirements || '',
        status: 'In Progress',
        dueDate: client.projectDeadline,
        srsDocument: client.srsDocument,
        totalBudget: Number(client.totalBudget) || 0,
        billingAddress: client.billingAddress,
        gstNumber: client.gstNumber,
        paymentTerms: client.paymentTerms,
        paymentMethod: client.paymentMethod,
      },
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server. Please try again later' });
  }
});

// @route   PUT api/client/project-brief
// @desc    Update or create client's project brief
// @access  Private (client)
app.put('/api/client/project-brief', auth, client, async (req, res) => {
  try {
    const { projectName, projectType, projectRequirements, targetBudget, projectDeadline } = req.body || {};
    const clientDoc = await Client.findById(req.user.id);
    if (!clientDoc) {
      return res.status(404).json({ message: 'Client not found' });
    }

    if (projectName && String(projectName).trim()) {
      clientDoc.projectName = String(projectName).trim();
    }
    if (projectType && String(projectType).trim()) {
      clientDoc.projectType = String(projectType).trim();
    }
    if (typeof projectRequirements === 'string') {
      clientDoc.projectRequirements = projectRequirements.trim();
    }
    if (targetBudget !== undefined && targetBudget !== '' && !Number.isNaN(Number(targetBudget))) {
      clientDoc.totalBudget = Number(targetBudget);
    }
    if (projectDeadline) {
      const parsed = new Date(projectDeadline);
      if (!Number.isNaN(parsed.getTime())) {
        clientDoc.projectDeadline = parsed;
      }
    }
    await clientDoc.save();

    let project = await Project.findOne({ associatedClient: clientDoc._id }).sort({ createdAt: -1 });
    if (project) {
      project.projectName = clientDoc.projectName || project.projectName;
      project.projectType = clientDoc.projectType || project.projectType;
      project.projectDescription = clientDoc.projectRequirements || project.projectDescription;
      project.projectRequirements = clientDoc.projectRequirements || project.projectRequirements;
      if (targetBudget !== undefined && targetBudget !== '' && !Number.isNaN(Number(targetBudget))) {
        project.totalBudget = Number(targetBudget);
      }
      if (clientDoc.projectDeadline) {
        project.projectDeadline = clientDoc.projectDeadline;
      }
      await project.save();
    } else {
      project = await Project.create({
        projectName: clientDoc.projectName || 'Custom Software Project',
        projectType: clientDoc.projectType || 'Web Application',
        projectDescription: clientDoc.projectRequirements || 'Project brief submitted by client.',
        projectRequirements: clientDoc.projectRequirements || '',
        totalBudget: Number(clientDoc.totalBudget) || 0,
        projectDeadline: clientDoc.projectDeadline || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        clientType: 'client',
        associatedClient: clientDoc._id,
        associatedClients: [clientDoc._id],
        status: 'pending',
        milestone: 'Planning',
        milestoneHistory: [{ milestone: 'Planning', date: new Date() }],
      });
    }

    return res.json({
      message: 'Project brief saved successfully!',
      project,
      totalBudget: Number(clientDoc.totalBudget) || 0,
    });
  } catch (err) {
    console.error('Error saving client project brief:', err);
    return res.status(500).json({ message: 'Failed to save project brief.' });
  }
});

// @route   POST api/client/generate-srs-draft
// @desc    Generate an AI SRS draft for the client's project brief
// @access  Private (client)
app.post('/api/client/generate-srs-draft', auth, client, async (req, res) => {
  try {
    const clientDoc = await Client.findById(req.user.id);
    if (!clientDoc) {
      return res.status(404).json({ message: 'Client not found' });
    }

    const { projectName, projectType, requirements, targetUsers, keyFeatures } = req.body || {};
    const title = String(projectName || clientDoc.projectName || 'NexByte Client Project').trim();
    const type = String(projectType || clientDoc.projectType || 'Web Application').trim();
    const reqText = String(requirements || clientDoc.projectRequirements || 'Custom software platform').trim();
    const usersText = String(targetUsers || 'End users and internal administrators').trim();
    const featuresText = String(keyFeatures || 'Authentication, Dashboard, Reporting, Notifications').trim();

    let srsContent = '';
    if (process.env.GEMINI_API_KEY) {
      try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
        const prompt = `Generate a concise, professional Software Requirement Specification (SRS) draft in clean Markdown for the client below.
Project Name: ${title}
Project Type: ${type}
Target Users: ${usersText}
Key Features: ${featuresText}
Requirements & Brief: ${reqText}
Include sections: 1. Overview & Goals, 2. User Roles, 3. Functional Requirements, 4. Non-Functional Requirements, 5. Suggested Milestones. Return only Markdown.`;
        const result = await model.generateContent(prompt);
        srsContent = result?.response?.text()?.trim() || '';
      } catch (aiErr) {
        console.warn('Gemini SRS draft failed, using structured template fallback:', aiErr.message);
      }
    }

    if (!srsContent) {
      srsContent = `# Software Requirement Specification (Draft): ${title}\n\n## 1. Project Overview\n- **Client / Brand:** ${clientDoc.clientName}\n- **Project Type:** ${type}\n- **Target Users:** ${usersText}\n\n## 2. Core Objectives & Brief\n${reqText}\n\n## 3. Proposed Key Features\n${featuresText
        .split(',')
        .map((f) => `- ${f.trim()}`)
        .filter(Boolean)
        .join('\n')}\n\n## 4. Non-Functional Requirements\n- Responsive mobile-first UI\n- Role-based authentication & encrypted data transport\n- Automated backups and monitoring\n\n## 5. Delivery Milestones\n1. Planning & Architecture Sign-off\n2. UI/UX Wireframes & Prototype\n3. Core Development & API Integration\n4. QA Testing & UAT\n5. Production Deployment`;
    }

    return res.json({
      message: 'AI SRS draft generated successfully!',
      srsContent,
    });
  } catch (err) {
    console.error('Error generating client SRS draft:', err);
    return res.status(500).json({ message: 'Failed to generate SRS draft.' });
  }
});

// @route   POST api/client/projects/:projectId/milestone-feedback
// @desc    Client approves current milestone or requests changes
// @access  Private (client)
app.post('/api/client/projects/:projectId/milestone-feedback', auth, client, async (req, res) => {
  try {
    const { status, comment } = req.body || {};
    if (!['approved', 'changes_requested'].includes(status)) {
      return res.status(400).json({ message: "Invalid feedback status. Use 'approved' or 'changes_requested'." });
    }

    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });
    if (!isClientAssignedToProject(project, req.user.id)) {
      return res.status(403).json({ message: 'Access denied for this project' });
    }

    project.clientApproval = {
      status,
      comment: String(comment || '').trim(),
      updatedAt: new Date(),
    };
    await project.save();

    const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER || 'nexbyte.dev@gmail.com';
    sendMailSafe({
      from: getFromAddress('NexByte Client Portal'),
      to: adminEmail,
      subject: `Milestone ${status === 'approved' ? 'Approved' : 'Revision Requested'}: ${project.projectName}`,
      html: `<p>Client submitted milestone feedback for <strong>${project.projectName}</strong> (${project.milestone}).</p><p><strong>Status:</strong> ${status}</p><p><strong>Comment:</strong> ${project.clientApproval.comment || 'None'}</p>`,
    }, 'client-milestone-feedback').catch(() => {});

    return res.json({ message: 'Milestone feedback saved!', project });
  } catch (err) {
    console.error('Error saving milestone feedback:', err);
    return res.status(500).json({ message: 'Failed to save milestone feedback' });
  }
});

// @route   PUT api/projects/:id/deliverables
// @desc    Admin sets staging, figma, and repo deliverable links on a project
// @access  Private (admin)
app.put('/api/projects/:id/deliverables', auth, admin, async (req, res) => {
  try {
    const { stagingUrl, figmaUrl, repoUrl } = req.body || {};
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    project.deliverables = {
      stagingUrl: String(stagingUrl || '').trim(),
      figmaUrl: String(figmaUrl || '').trim(),
      repoUrl: String(repoUrl || '').trim(),
    };
    await project.save();
    return res.json(project);
  } catch (err) {
    console.error('Error updating deliverables:', err);
    return res.status(500).json({ message: 'Failed to update deliverables' });
  }
});

// @route   PUT api/client/change-password
// @desc    Change client password
// @access  Private (client)
app.put('/api/client/change-password', auth, client, async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  try {
    const clientRecord = await Client.findById(req.user.id);
    if (!clientRecord) {
      return res.status(404).json({ message: 'Client not found' });
    }

    // Verify current password
    const isMatch = await bcrypt.compare(currentPassword, clientRecord.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Update password
    await Client.findByIdAndUpdate(req.user.id, { password: hashedPassword });

    // Send password change notification using the new mailSender service
    try {
      console.log('Attempting to send password change notification...');
      const emailResult = await mailSender.sendPasswordChangeNotification(
        clientRecord.email, 
        clientRecord.contactPerson || clientRecord.clientName
      );
      if (emailResult.success) {
        console.log('Password change notification sent successfully');
      } else {
        console.error('Failed to send password change notification:', emailResult.error);
      }
    } catch (emailError) {
      console.error('Error in sendPasswordChangeNotification:', emailError);
    }

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// Project Management Routes

// @route   POST api/projects
// @desc    Add a new project
// @access  Private (admin)
app.post('/api/projects', auth, admin, async (req, res) => {
  const {
    projectName,
    projectType,
    projectDescription,
    totalBudget,
    projectDeadline,
    clientType,
    associatedClient,
    associatedClients,
    monthlyMaintenanceCharge
  } = req.body;

  try {
    const resolvedClientType = clientType || 'non-client';
    const normalizedClients = normalizeProjectClientIds({
      clientType: resolvedClientType,
      associatedClient,
      associatedClients,
    });

    const newProject = new Project({
      projectName,
      projectType,
      projectDescription,
      totalBudget,
      projectDeadline,
      clientType: resolvedClientType,
      associatedClient: normalizedClients.associatedClient,
      associatedClients: normalizedClients.associatedClients,
      monthlyMaintenanceCharge: monthlyMaintenanceCharge || 0
    });

    await newProject.save();
    
    // Populate client data if it's a client project
    const populatedProject = await Project.findById(newProject._id)
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email');

    res.json(populatedProject);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/projects
// @desc    Get all projects
// @access  Private (admin)
app.get('/api/projects', auth, admin, async (req, res) => {
  try {
    const projects = await Project.find()
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email')
      .sort({ createdAt: -1 });
    res.json(projects);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/projects/all
// @desc    Get all projects for task generator (both client and non-client)
// @access  Private (admin)
app.get('/api/projects/all', auth, admin, async (req, res) => {
  try {
    console.log('Fetching projects for task generator...');
    const projects = await Project.find()
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email')
      .sort({ createdAt: -1 });
    
    console.log('Found projects:', projects.length);
    
    // Also include client projects as separate entries for task generator
    const clients = await Client.find().select('_id clientName projectName projectRequirements totalBudget projectDeadline');
    console.log('Found clients:', clients.length);
    
    const clientProjects = clients.map(client => ({
      _id: `client-${client._id}`,
      projectName: client.projectName,
      projectType: 'Client Project',
      projectDescription: client.projectRequirements,
      totalBudget: client.totalBudget,
      projectDeadline: client.projectDeadline,
      clientType: 'client',
      associatedClient: client._id,
      isClientProject: true,
      clientName: client.clientName
    }));
    
    const allProjects = [...projects, ...clientProjects];
    console.log('Total projects for task generator:', allProjects.length);
    res.json(allProjects);
  } catch (err) {
    console.error('Error in /api/projects/all:', err.message);
    console.error('Full error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/projects/:id
// @desc    Get a single project
// @access  Private (admin)
app.get('/api/projects/:id', auth, admin, async (req, res) => {
  try {
    const project = await Project.findById(req.params.id)
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email');
    
    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }
    
    res.json(project);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/projects/:id
// @desc    Update a project
// @access  Private (admin)
app.put('/api/projects/:id', auth, admin, async (req, res) => {
  try {
    const {
      projectName,
      projectType,
      projectDescription,
      totalBudget,
      projectDeadline,
      clientType,
      associatedClient,
      associatedClients,
      monthlyMaintenanceCharge
    } = req.body;

    const resolvedClientType = clientType || 'non-client';
    const normalizedClients = normalizeProjectClientIds({
      clientType: resolvedClientType,
      associatedClient,
      associatedClients,
    });

    const projectFields = {
      projectName,
      projectType,
      projectDescription,
      totalBudget,
      projectDeadline,
      clientType: resolvedClientType,
      associatedClient: normalizedClients.associatedClient,
      associatedClients: normalizedClients.associatedClients,
      monthlyMaintenanceCharge: monthlyMaintenanceCharge || 0
    };

    const project = await Project.findByIdAndUpdate(
      req.params.id,
      { $set: projectFields },
      { new: true }
    )
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email');

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    res.json(project);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   DELETE api/projects/:id
// @desc    Delete a project
// @access  Private (admin)
app.delete('/api/projects/:id', auth, admin, async (req, res) => {
  try {
    const project = await Project.findByIdAndDelete(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }
    res.json({ message: 'Project removed' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/bills
// @desc    Create a new bill
// @access  Private (admin)
app.post('/api/bills', auth, admin, uploadDocument.single('invoiceFile'), async (req, res) => {
  const { client, amount, dueDate, status, description, project, otherDetails } = req.body;

  try {
    const clientData = await Client.findById(client).select('clientName contactPerson email projectName billingAddress');
    if (!clientData) {
      return res.status(404).json({ message: 'Client not found' });
    }

    let invoiceFileUrl = '';
    if (req.file) {
      const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
      if (blobToken) {
        const { put } = require('@vercel/blob');
        const filename = `bill_invoice_${crypto.randomUUID()}_${req.file.originalname}`;
        const blob = await put(filename, req.file.buffer, {
          access: 'public',
          token: blobToken,
        });
        invoiceFileUrl = blob.url;
      } else {
        console.warn('BLOB_READ_WRITE_TOKEN is not configured; skipping blob upload and attaching file to email only.');
      }
    }

    let parsedItems = [];
    if (Array.isArray(req.body.items)) {
      parsedItems = req.body.items;
    } else if (typeof req.body.items === 'string' && req.body.items.trim()) {
      try {
        const decoded = JSON.parse(req.body.items);
        if (Array.isArray(decoded)) parsedItems = decoded;
      } catch {
        parsedItems = [];
      }
    }

    const parsedPaidAmount = req.body.paidAmount !== undefined && req.body.paidAmount !== '' ? Number(req.body.paidAmount) : undefined;
    const resolvedPaidAmount =
      status === 'Paid'
        ? Number(amount || 0)
        : Number.isFinite(parsedPaidAmount) && parsedPaidAmount >= 0
          ? parsedPaidAmount
          : 0;
    const parsedCurrentPaid = req.body.currentPaid !== undefined && req.body.currentPaid !== '' ? Number(req.body.currentPaid) : undefined;
    const resolvedCurrentPaid =
      Number.isFinite(parsedCurrentPaid) && parsedCurrentPaid >= 0
        ? parsedCurrentPaid
        : resolvedPaidAmount;

    const newBill = new Bill({
      client,
      project: project || undefined,
      amount,
      paidAmount: resolvedPaidAmount,
      currentPaid: resolvedCurrentPaid,
      dueDate,
      status,
      description,
      ...(parsedItems.length > 0 && {
        items: parsedItems.map((it) => ({
          description: String(it.description || ''),
          amount: Number(it.amount || 0),
        })),
      }),
      otherDetails,
      ...(invoiceFileUrl && { invoiceFile: invoiceFileUrl }),
    });

    await newBill.save();

    const deferEmail = req.body.deferEmail === true || req.body.deferEmail === 'true';
    const projectName = await resolveBillProjectName(newBill, clientData);
    let attachments = [];
    let mailResult = { success: false, deferred: deferEmail };

    if (!deferEmail) {
      attachments = await buildInvoiceEmailAttachments({
        bill: newBill,
        clientData,
        projectName,
        uploadedFile: req.file,
      });

      const recipients = await getProjectCoClientRecipients({
        projectId: newBill.project,
        primaryClientDoc: clientData,
      });

      mailResult = await sendMailSafe(
        {
          from: getFromAddress('NexByte'),
          to: recipients[0] || clientData.email,
          ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
          subject: `Invoice Generated - ${projectName}`,
          html: buildBillEmailHtml({
            greetingName: clientData.contactPerson || clientData.clientName,
            introText: 'A new invoice has been generated for your project.',
            bill: newBill,
            projectName,
          }),
          attachments,
        },
        'bill-created-client'
      );
    }

    const populatedBill = await Bill.findById(newBill._id)
      .populate('client', 'clientName projectName totalBudget')
      .populate('project', 'projectName');
    res.json({
      ...populatedBill.toObject(),
      emailSent: deferEmail ? null : mailResult.success,
      emailDeferred: deferEmail,
      attachmentCount: attachments.length,
      ...(mailResult.success || deferEmail ? {} : { emailError: mailResult.error }),
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/bills/:billId/send-email
// @desc    Send / resend invoice email with attached PDF (prefers exact browser-rendered PDF if uploaded)
// @access  Private (admin)
app.post('/api/bills/:billId/send-email', auth, admin, uploadDocument.single('invoiceFile'), async (req, res) => {
  try {
    const bill = await Bill.findById(req.params.billId);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const clientData = await Client.findById(bill.client).select(
      'clientName contactPerson email alternateEmail projectName billingAddress'
    );
    if (!clientData || !clientData.email) {
      return res.status(400).json({ message: 'Client email address is missing' });
    }

    const rawBase64 = String(req.body?.invoicePdfBase64 || '').trim();
    let effectiveUploadedFile = req.file;
    if (!effectiveUploadedFile && rawBase64) {
      const cleaned = rawBase64.replace(/^data:application\/pdf[^,]*;base64,/i, '');
      const decodedBuf = Buffer.from(cleaned, 'base64');
      if (decodedBuf.length > 100) {
        effectiveUploadedFile = {
          originalname: `invoice_${bill._id}.pdf`,
          mimetype: 'application/pdf',
          buffer: decodedBuf,
        };
      }
    }

    if (effectiveUploadedFile && effectiveUploadedFile.buffer && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const { put } = require('@vercel/blob');
        const filename = `bill_invoice_${bill._id}_${crypto.randomUUID()}.pdf`;
        const blob = await put(filename, effectiveUploadedFile.buffer, {
          access: 'public',
          token: process.env.BLOB_READ_WRITE_TOKEN,
        });
        bill.invoiceFile = blob.url;
        await bill.save();
      } catch (blobErr) {
        console.warn('Could not persist rendered invoice PDF to Vercel Blob:', blobErr.message);
      }
    }

    const projectName = await resolveBillProjectName(bill, clientData);
    const attachments = await buildInvoiceEmailAttachments({
      bill,
      clientData,
      projectName,
      uploadedFile: effectiveUploadedFile,
    });

    const recipients = await getProjectCoClientRecipients({
      projectId: bill.project,
      primaryClientDoc: clientData,
    });

    const customSubject = String(req.body?.subject || '').trim();
    const customIntro = String(req.body?.introText || '').trim();

    const mailResult = await sendMailSafe(
      {
        from: getFromAddress('NexByte'),
        to: recipients[0],
        ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
        subject: customSubject || `Invoice (${bill.status || 'Unpaid'}) - ${projectName}`,
        html: buildBillEmailHtml({
          greetingName: clientData.contactPerson || clientData.clientName,
          introText: customIntro || 'Please find your official invoice PDF attached below.',
          bill,
          projectName,
        }),
        attachments,
      },
      'bill-manual-resend-client'
    );

    if (!mailResult.success) {
      return res.status(500).json({
        message: mailResult.error || 'Failed to send invoice email',
        attachmentCount: attachments.length,
      });
    }

    res.json({
      message: `Invoice email with PDF sent to ${recipients.join(', ')}`,
      attachmentCount: attachments.length,
      usedClientRenderedPdf: Boolean(effectiveUploadedFile && effectiveUploadedFile.buffer),
      invoiceFile: bill.invoiceFile || undefined,
      messageId: mailResult.messageId,
    });
  } catch (err) {
    console.error('Error resending invoice email:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/generate-bill-description
// @desc    Generate a bill description using AI
// @access  Private (admin)
app.post('/api/generate-bill-description', auth, admin, async (req, res) => {
  const { clientName, projectName, amount, tasks } = req.body;

  if (!clientName || !projectName || !amount) {
    return res.status(400).json({ message: 'Client name, project name, and amount are required' });
  }

  let tasksPrompt = '';
  if (tasks && tasks.length > 0) {
    tasksPrompt = `
      The bill covers the following completed tasks:
      - ${tasks.join('\n- ')}
    `;
  }

  const promptText = `
    Generate a concise, professional bill description for the following:
    - Client: ${clientName}
    - Project: ${projectName}
    - Amount: ${amount}
    ${tasksPrompt}

    The description should be a single sentence, suitable for a bill, and should summarize the work done. For example: "Payment for the development of the ${projectName} project, including the implementation of user authentication and profile management features."
  `;

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash"});

  try {
    const result = await model.generateContent(promptText);
    const response = await result.response;
    const description = response.text();
    res.status(200).json({ description });
  } catch (error) {
    console.error('Error generating bill description with Gemini:', error);
    res.status(500).json({ message: 'Failed to generate bill description with Gemini.', error: error.message });
  }
});

// @route   GET api/bills/client/:clientId
// @desc    Get all bills for a client
// @access  Private (client)
app.get('/api/bills/client/:clientId', auth, client, async (req, res) => {
  try {
    if (req.params.clientId !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const accessibleProjectIds = await getClientAccessibleProjectIds(req.params.clientId);
    const billFilter = accessibleProjectIds.length > 0
      ? { $or: [{ client: req.params.clientId }, { project: { $in: accessibleProjectIds } }] }
      : { client: req.params.clientId };
    const bills = await Bill.find(billFilter)
      .populate('project', 'projectName totalBudget')
      .populate('client', 'clientName projectName email')
      .sort({ billDate: -1 });
    res.json(bills);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/bills
// @desc    Get all bills
// @access  Private (admin)
app.get('/api/bills', auth, admin, async (req, res) => {
  try {
    const bills = await Bill.find()
      .populate('client', 'clientName projectName totalBudget')
      .populate('project', 'projectName')
      .sort({ billDate: -1 });
    res.json(bills);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/bills/:billId
// @desc    Update a bill
// @access  Private (admin)
app.put('/api/bills/:billId', auth, admin, async (req, res) => {
  const { status, paidAmount, currentPaid, deferEmail, paymentHistory, futurePayments } = req.body;

  try {
    const bill = await Bill.findById(req.params.billId);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const previousPaid = Number(bill.paidAmount || 0);

    if (status) {
      bill.status = status;
      if (status === 'Paid' && paidAmount === undefined) {
        bill.paidAmount = bill.amount;
        bill.currentPaid = Math.max(0, Number(bill.amount || 0) - previousPaid);
      } else if (status === 'Unpaid' && paidAmount === undefined) {
        bill.currentPaid = 0;
      }
    }
    if (paidAmount !== undefined) {
      const nextPaid = Number(paidAmount || 0);
      bill.paidAmount = nextPaid;
      bill.currentPaid =
        currentPaid !== undefined
          ? Number(currentPaid || 0)
          : nextPaid > previousPaid
            ? nextPaid - previousPaid
            : 0;
    }

    if (Array.isArray(paymentHistory)) {
      bill.paymentHistory = paymentHistory.map((p) => ({
        label: String(p?.label || p?.description || '').trim(),
        ...(p?.date ? { date: p.date } : {}),
        amount: Number(p?.amount || 0),
      }));
    }
    if (Array.isArray(futurePayments)) {
      bill.futurePayments = futurePayments.map((p) => ({
        label: String(p?.label || p?.description || '').trim(),
        ...(p?.dueDate ? { dueDate: p.dueDate } : {}),
        amount: Number(p?.amount || 0),
      }));
    }

    await bill.save();

    if (
      status === 'Paid' &&
      Array.isArray(bill.futurePayments) &&
      bill.futurePayments.length > 0
    ) {
      const [nextPayment, ...remainingFuture] = bill.futurePayments;
      const nextAmount = Number(nextPayment?.amount || 0);
      if (nextAmount > 0) {
        const nextHistory = [
          ...(Array.isArray(bill.paymentHistory) ? bill.paymentHistory : []),
          {
            label: bill.description || 'Paid Milestone',
            date: new Date(),
            amount: Number(bill.amount || 0),
          },
        ];
        const nextBill = new Bill({
          client: bill.client,
          project: bill.project,
          amount: nextAmount,
          paidAmount: 0,
          currentPaid: 0,
          dueDate: nextPayment?.dueDate || new Date(Date.now() + 7 * 86400000),
          status: 'Unpaid',
          description: nextPayment?.label || 'Upcoming Milestone Payment',
          paymentHistory: nextHistory,
          futurePayments: remainingFuture,
        });
        await nextBill.save();
      }
    }

    const shouldDeferEmail = deferEmail === true || deferEmail === 'true';
    const isScheduleOnlyEdit =
      (paymentHistory !== undefined || futurePayments !== undefined) &&
      status === undefined &&
      paidAmount === undefined &&
      currentPaid === undefined;
    if (!shouldDeferEmail && !isScheduleOnlyEdit && (bill.status === 'Paid' || Number(bill.currentPaid || 0) > 0)) {
      const clientData = await Client.findById(bill.client).select('clientName contactPerson email alternateEmail projectName billingAddress');
      if (clientData?.email) {
        const projectName = await resolveBillProjectName(bill, clientData);
        const attachments = await buildInvoiceEmailAttachments({ bill, clientData, projectName });
        const recipients = await getProjectCoClientRecipients({
          projectId: bill.project,
          primaryClientDoc: clientData,
        });
        await sendMailSafe(
          {
            from: getFromAddress('NexByte'),
            to: recipients[0] || clientData.email,
            ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
            subject: `Updated Invoice (${bill.status}) - ${projectName}`,
            html: buildBillEmailHtml({
              greetingName: clientData.contactPerson || clientData.clientName,
              introText: `Your invoice status has been updated to <strong>${bill.status}</strong>.`,
              bill,
              projectName,
            }),
            attachments,
          },
          'bill-updated-client'
        );
      }
    }

    const populatedBill = await Bill.findById(bill._id)
      .populate('client', 'clientName projectName totalBudget')
      .populate('project', 'projectName');
    res.json(populatedBill);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/bills/:billId/razorpay-order
// @desc    Create a Razorpay order for bill payment
// @access  Private (client)
app.post('/api/bills/:billId/razorpay-order', auth, client, async (req, res) => {
  try {
    const config = getRazorpayConfig();
    if (!config) {
      return res.status(500).json({ message: 'Razorpay is not configured' });
    }

    const bill = await Bill.findById(req.params.billId);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const allowed = await canClientAccessBill(bill, req.user.id);
    if (!allowed) {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const remainingAmount = getBillRemainingAmount(bill);
    if (remainingAmount <= 0) {
      return res.status(400).json({ message: 'This bill is already fully paid' });
    }

    const amountInPaise = Math.round(remainingAmount * 100);
    const order = await callRazorpayApi('orders', {
      amount: amountInPaise,
      currency: 'INR',
      receipt: `bill_${bill._id}_${Date.now()}`.slice(0, 40),
      notes: {
        billId: String(bill._id),
        clientId: String(bill.client),
      },
    });

    bill.razorpayOrders.push({
      orderId: order.id,
      amount: remainingAmount,
      status: 'created',
    });
    await bill.save();

    return res.json({
      key: config.keyId,
      orderId: order.id,
      amount: amountInPaise,
      currency: order.currency || 'INR',
      billId: String(bill._id),
      clientName: req.user.email ? req.user.email.split('@')[0] : 'Client',
    });
  } catch (err) {
    console.error('Error creating Razorpay order:', err.message);
    return res.status(500).json({ message: err.message || 'Failed to create Razorpay order' });
  }
});

// @route   POST api/bills/:billId/verify-razorpay-payment
// @desc    Verify Razorpay payment and mark bill as paid
// @access  Private (client)
app.post('/api/bills/:billId/verify-razorpay-payment', auth, client, async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ message: 'Payment verification details are required' });
  }

  try {
    const bill = await Bill.findById(req.params.billId);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const allowed = await canClientAccessBill(bill, req.user.id);
    if (!allowed) {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const orderEntry = bill.razorpayOrders.find(
      (entry) => entry.orderId === razorpay_order_id
    );

    if (!orderEntry) {
      return res.status(404).json({ message: 'Razorpay order not found for this bill' });
    }

    if (orderEntry.status === 'paid') {
      const populatedBill = await Bill.findById(bill._id)
        .populate('client', 'clientName projectName totalBudget')
        .populate('project', 'projectName totalBudget');
      return res.json(populatedBill);
    }

    const isValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValid) {
      orderEntry.status = 'failed';
      await bill.save();
      return res.status(400).json({ message: 'Invalid Razorpay payment signature' });
    }

    orderEntry.paymentId = razorpay_payment_id;
    orderEntry.signature = razorpay_signature;
    orderEntry.status = 'paid';
    orderEntry.verifiedAt = new Date();

    const paidNow = Number(orderEntry.amount || 0);
    bill.currentPaid = paidNow;
    bill.paidAmount = Number(bill.paidAmount || 0) + paidNow;
    bill.status = bill.paidAmount >= bill.amount ? 'Paid' : 'Partially Paid';
    await bill.save();

    const [populatedBill, clientData] = await Promise.all([
      Bill.findById(bill._id)
        .populate('client', 'clientName projectName totalBudget')
        .populate('project', 'projectName totalBudget'),
      Client.findById(bill.client).select('clientName contactPerson email alternateEmail projectName billingAddress'),
    ]);

    if (clientData?.email) {
      const projectName = await resolveBillProjectName(bill, clientData);
      const attachments = await buildInvoiceEmailAttachments({ bill, clientData, projectName });
      const recipients = await getProjectCoClientRecipients({
        projectId: bill.project,
        primaryClientDoc: clientData,
      });
      await sendMailSafe(
        {
          from: getFromAddress('NexByte'),
          to: recipients[0] || clientData.email,
          ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
          subject: `Payment Successful - ${projectName}`,
          html: buildBillEmailHtml({
            greetingName: clientData.contactPerson || clientData.clientName,
            introText: 'Your Razorpay payment has been received successfully.',
            bill,
            projectName,
            extraHtml: `<p><strong>Payment ID:</strong> ${razorpay_payment_id}</p>`,
          }),
          attachments,
        },
        'razorpay-payment-success'
      );
    }

    return res.json(populatedBill);
  } catch (err) {
    console.error('Error verifying Razorpay payment:', err.message);
    return res.status(500).json({ message: err.message || 'Failed to verify Razorpay payment' });
  }
});

app.put('/api/bills/:billId/confirm', auth, client, async (req, res) => {
  const { transactionId, amount } = req.body;

  if (!transactionId || !amount) {
    return res.status(400).json({ message: 'Transaction ID and amount are required' });
  }

  try {
    const bill = await Bill.findById(req.params.billId);

    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    // Check if the bill belongs to the authenticated client or their assigned project
    const allowed = await canClientAccessBill(bill, req.user.id);
    if (!allowed) {
      return res.status(401).json({ message: 'Not authorized' });
    }

    bill.pendingPayments.push({ amount, transactionId });
    bill.status = 'Verification Pending';
    await bill.save();

    // Find client to get email
    const clientData = await Client.findById(bill.client).select('clientName contactPerson email alternateEmail projectName billingAddress');
    if (clientData && clientData.email) {
      const projectName = await resolveBillProjectName(bill, clientData);
      const attachments = await buildInvoiceEmailAttachments({ bill, clientData, projectName });
      const recipients = await getProjectCoClientRecipients({
        projectId: bill.project,
        primaryClientDoc: clientData,
      });
      const mailOptions = {
        from: getFromAddress('NexByte'),
        to: recipients[0] || clientData.email,
        ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
        subject: `Payment Confirmation Received - ${projectName}`,
        html: buildBillEmailHtml({
          greetingName: clientData.contactPerson || clientData.clientName,
          introText: `We have received your payment confirmation of <strong>${formatINR(amount)}</strong> (Transaction ID: ${transactionId}). We will update your payment status shortly after verification.`,
          bill,
          projectName,
        }),
        attachments,
      };

      try {
        console.log('Attempting to send payment confirmation email...');
        const result = await sendMailSafe(mailOptions, 'payment-confirmation');
        if (result.success) console.log('Payment confirmation email sent:', result.messageId);
      } catch (error) {
        console.error('Error sending payment confirmation email:', error);
        // We don't want to fail the whole request if the email fails
      }
    }

    res.json({ message: 'Payment confirmation submitted successfully. You will be notified once the payment is verified.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/bills/:billId/approve-payment
// @desc    Approve a pending payment
// @access  Private (admin)
app.put('/api/bills/:billId/approve-payment', auth, admin, async (req, res) => {
  const { paymentId, deferEmail } = req.body;

  if (!paymentId) {
    return res.status(400).json({ message: 'Payment ID is required' });
  }

  try {
    const bill = await Bill.findById(req.params.billId);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const payment = bill.pendingPayments.id(paymentId);
    if (!payment) {
      return res.status(404).json({ message: 'Pending payment not found' });
    }

    const paidNow = Number(payment.amount || 0);
    bill.currentPaid = paidNow;
    bill.paidAmount = Number(bill.paidAmount || 0) + paidNow;
    bill.pendingPayments.pull(paymentId);

    if (bill.paidAmount >= bill.amount) {
      bill.status = 'Paid';
    } else {
      bill.status = 'Partially Paid';
    }

    await bill.save();

    if (
      status === 'Paid' &&
      Array.isArray(bill.futurePayments) &&
      bill.futurePayments.length > 0
    ) {
      const [nextPayment, ...remainingFuture] = bill.futurePayments;
      const nextAmount = Number(nextPayment?.amount || 0);
      if (nextAmount > 0) {
        const nextHistory = [
          ...(Array.isArray(bill.paymentHistory) ? bill.paymentHistory : []),
          {
            label: bill.description || 'Paid Milestone',
            date: new Date(),
            amount: Number(bill.amount || 0),
          },
        ];
        const nextBill = new Bill({
          client: bill.client,
          project: bill.project,
          amount: nextAmount,
          paidAmount: 0,
          currentPaid: 0,
          dueDate: nextPayment?.dueDate || new Date(Date.now() + 7 * 86400000),
          status: 'Unpaid',
          description: nextPayment?.label || 'Upcoming Milestone Payment',
          paymentHistory: nextHistory,
          futurePayments: remainingFuture,
        });
        await nextBill.save();
      }
    }

    const shouldDeferEmail = deferEmail === true || deferEmail === 'true';
    const clientData = await Client.findById(bill.client).select('clientName contactPerson email alternateEmail projectName billingAddress');
    if (!shouldDeferEmail && clientData?.email) {
      const projectName = await resolveBillProjectName(bill, clientData);
      const attachments = await buildInvoiceEmailAttachments({ bill, clientData, projectName });
      const recipients = await getProjectCoClientRecipients({
        projectId: bill.project,
        primaryClientDoc: clientData,
      });
      await sendMailSafe(
        {
          from: getFromAddress('NexByte'),
          to: recipients[0] || clientData.email,
          ...(recipients.length > 1 ? { cc: recipients.slice(1).join(', ') } : {}),
          subject: `Payment Approved & Updated Invoice - ${projectName}`,
          html: buildBillEmailHtml({
            greetingName: clientData.contactPerson || clientData.clientName,
            introText: 'Your payment has been verified and approved.',
            bill,
            projectName,
          }),
          attachments,
        },
        'bill-payment-approved'
      );
    }

    const foundBill = await Bill.findById(bill._id)
      .populate('client', 'clientName projectName totalBudget')
      .populate('project', 'projectName');
    res.json(foundBill);
  } catch (err) {
    console.error('Error in approve-payment route:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// @route   PUT api/bills/:billId/reject-payment
// @desc    Reject a pending payment
// @access  Private (admin)
app.put('/api/bills/:billId/reject-payment', auth, admin, async (req, res) => {
    const { paymentId, deferEmail } = req.body;

    if (!paymentId) {
        return res.status(400).json({ message: 'Payment ID is required' });
    }

    try {
        const bill = await Bill.findById(req.params.billId);
        if (!bill) {
            return res.status(404).json({ message: 'Bill not found' });
        }

        const payment = bill.pendingPayments.id(paymentId);
        if (!payment) {
            return res.status(404).json({ message: 'Pending payment not found' });
        }

        bill.pendingPayments.pull(paymentId);
        
        if (bill.pendingPayments.length === 0 && bill.status === 'Verification Pending') {
            bill.status = bill.paidAmount > 0 ? 'Partially Paid' : 'Unpaid';
        }

        await bill.save();

        const foundBill = await Bill.findById(bill._id).populate('client', 'clientName projectName totalBudget');
        res.json(foundBill);
    } catch (err) {
        console.error('Error in reject-payment route:', err);
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});


// @route   POST api/generate-srs
// @desc    Generate SRS document
// @access  Private (admin)
app.post('/api/generate-srs', auth, admin, async (req, res) => {
  // Log to check if the API key is loaded
  console.log('GEMINI_API_KEY exists:', !!process.env.GEMINI_API_KEY);

  const {
    projectName,
    projectDescription,
    targetAudience,
    functionalRequirements,
    nonFunctionalRequirements,
    client,
  } = req.body;

  if (!projectName) {
    return res.status(400).json({ message: 'Project name is required' });
  }

  const promptText = `
    Generate a detailed Software Requirement Specification (SRS) document based on the following details:

    **Project Name:** ${projectName}

    **Client Information:**
    - **Client Name:** ${client?.clientName || 'N/A'}
    - **Contact Person:** ${client?.contactPerson || 'N/A'}
    - **Email:** ${client?.email || 'N/A'}

    **1. Introduction:**
       1.1. **Project Overview:** ${projectDescription || 'Provide a detailed overview of the project.'}
       1.2. **Scope:** Define the scope of the project based on the requirements.
       1.3. **Target Audience:** ${targetAudience || 'Describe the target audience for this project.'}

    **2. Overall Description:**
       2.1. **Product Perspective:** Describe the product's relationship to other products or projects.
       2.2. **User Characteristics:** Describe the intended users.
       2.3. **Assumptions and Dependencies:** List any assumptions or dependencies.

    **3. System Features and Requirements:**
       3.1. **Functional Requirements:**
            ${functionalRequirements || 'Detail the functional requirements. These should be specific and measurable.'}

       3.2. **Non-Functional Requirements:**
            ${nonFunctionalRequirements || 'Detail the non-functional requirements, such as performance, security, reliability, and usability.'}

    **4. External Interface Requirements:**
       4.1. **User Interfaces:** Describe the user interface requirements.
       4.2. **Hardware Interfaces:** Describe any hardware interfaces.
       4.3. **Software Interfaces:** Describe any software interfaces.
       4.4. **Communications Interfaces:** Describe any communications interfaces.

    **5. Other Appendices:**
       - Include any other relevant information, such as a glossary, analysis models, or issues list.

    Please generate a comprehensive and well-structured SRS document based on this information. The output should be in Markdown format. Do not include any conversational pleasantries, preambles, or apologies in your response. Respond only with the raw Markdown document content starting from the main title.
  `;

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash"});

  try {
    const result = await model.generateContent(promptText);
    const response = await result.response;
    const srsContent = response.text();
    res.status(200).json({ srsContent });
  } catch (error) {
    console.error('Error generating SRS with Gemini:', error);
    res.status(500).json({ message: 'Failed to generate SRS with Gemini.', error: error.message });
  }
});

// @route   POST api/save-srs
// @desc    Save SRS document to a client
// @access  Private (admin)
app.post('/api/save-srs', auth, admin, async (req, res) => {
  const { clientId, srsContent } = req.body;

  if (!clientId || !srsContent) {
    return res.status(400).json({ message: 'Client ID and SRS content are required' });
  }

  try {
    const client = await Client.findById(clientId);
    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }

    client.srsDocument = srsContent;
    await client.save();

    res.json({ message: 'SRS document saved successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error while saving SRS' });
  }
});

// @route   POST api/send-srs-to-client
// @desc    Send SRS to client
// @access  Private (admin)
app.post('/api/send-srs-to-client', auth, admin, async (req, res) => {
  const { clientId, srsContent } = req.body;

  if (!clientId || !srsContent) {
    return res.status(400).json({ message: 'Client ID and SRS content are required' });
  }

  try {
    const client = await Client.findById(clientId);
    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }

    client.srsDocument = srsContent;
    await client.save();

    // Send email to client
    const mailOptions = {
      from: getFromAddress('NexByte'),
      to: client.email,
      subject: `SRS for ${client.projectName} is Ready`,
      html: `
        <p>Dear ${client.clientName},</p>
        <p>The Software Requirement Specification (SRS) for your project, <strong>${client.projectName}</strong>, is now ready for your review.</p>
        <p>You can view the SRS by logging into your client panel.</p>
        <p>Thank you,</p>
        <p>The NexByte Team</p>
      `,
    };

    try {
      console.log('Attempting to send SRS email to client...');
      const result = await sendMailSafe(mailOptions, 'srs-to-client');
      if (result.success) console.log('SRS email sent:', result.messageId);
    } catch (error) {
      console.error('Error sending SRS email:', error);
      // We don't want to fail the whole request if the email fails
    }

    res.json({ message: 'SRS saved and email sent successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error while sending SRS to client' });
  }
});

// @route   POST api/edit-srs
// @desc    Edit SRS document with AI
// @access  Private (admin)
app.post('/api/edit-srs', auth, admin, async (req, res) => {
  const { srsContent, aiPrompt } = req.body;

  if (!srsContent || !aiPrompt) {
    return res.status(400).json({ message: 'SRS content and AI prompt are required' });
  }

  const promptText = `
    Based on the following document, please perform the requested edit.

    **Instruction:**
    ${aiPrompt}

    **Document:**
    ---
    ${srsContent}
    ---

    Return only the full, edited document with the changes applied. Do not include any conversational pleasantries, preambles, or apologies.
  `;

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash"});

  try {
    const result = await model.generateContent(promptText);
    const response = await result.response;
    const editedSrs = response.text();
    res.status(200).json({ srsContent: editedSrs });

  } catch (error) {
    console.error('Error making direct fetch call to Gemini for AI edit:', error);
    res.status(500).json({ message: 'Failed to edit SRS with AI.', error: error.message });
  }
});



// @route   POST api/summarize-srs
// @desc    Generate a summary for an SRS document
// @access  Private (admin)
app.post('/api/summarize-srs', auth, admin, async (req, res) => {
  const { srsContent } = req.body;

  if (!srsContent) {
    return res.status(400).json({ message: 'SRS content is required' });
  }

  try {
    const promptText = `
      Please provide a concise, one-paragraph summary of the following Software Requirement Specification (SRS) document.
      This summary will be used as a high-level project description.

      **SRS Document:**
      ---
      ${srsContent}
      ---

      Generate only the summary paragraph. Do not include any conversational text, preambles, or titles.
    `;

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const result = await model.generateContent(promptText);
    const response = await result.response;
    const summary = response.text();

    res.json({ summary });

  } catch (error) {
    console.error('Error summarizing SRS with Gemini:', error);
    res.status(500).json({ message: 'Failed to summarize SRS with AI.', error: error.message });
  }
});

const Message = require('./models/Message');

// @route   POST /api/client/message
// @desc    Client send message
// @access  Private (client)
app.post('/api/client/message', auth, client, async (req, res) => {
  const { message } = req.body;

  if (!message) {
    return res.status(400).json({ message: 'Message is required' });
  }

  try {
    const newMessage = new Message({
      client: req.user.id,
      message,
    });

    await newMessage.save();

    res.json({ message: 'Message sent successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/messages
// @desc    Get all messages
// @access  Private (admin)
app.get('/api/messages', auth, admin, async (req, res) => {
  try {
    const messages = await Message.find()
      .populate('client', 'clientName')
      .sort({ date: -1 });
    res.json(messages);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});








// @route   POST api/generate-project-description
// @desc    Generate a project description using AI
// @access  Private (admin)
app.post('/api/generate-project-description', auth, admin, async (req, res) => {
    const { projectName, projectRequirements } = req.body;

    if (!projectName || !projectRequirements) {
        return res.status(400).json({ message: 'Project name and requirements are required.' });
    }

    const promptText = `
        Based on the following project name and requirements, generate a concise, one-paragraph project description or goal.

        - Project Name: "${projectName}"
        - Project Requirements: "${projectRequirements}"

        Generate only the summary paragraph. Do not include any conversational text, preambles, or titles.
    `;

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    try {
        const result = await model.generateContent(promptText);
        const response = await result.response;
        const description = response.text();
        res.status(200).json({ description });
    } catch (error) {
        console.error('Error generating project description with Gemini:', error);
        res.status(500).json({ message: 'Failed to generate project description.', error: error.message });
    }
});


// @route   POST api/preview-tasks
// @desc    Generate a preview of tasks for a project using AI
// @access  Private (admin)
app.post('/api/preview-tasks', auth, admin, async (req, res) => {
    const {
        clientId,
        projectName,
        projectGoal,
        total_budget_in_INR,
        fixed_costs_in_INR,
        isFreeProject = false,
        selectedProject // ✅ Add selectedProject from request
    } = req.body;

    // Validate required fields
    if (!projectName || !projectGoal) {
        return res.status(400).json({ message: 'Please provide project name and requirements.' });
    }

    let totalBudget = 0;
    let fixedCosts = 0;

    // Only validate budget for non-free projects
    if (!isFreeProject) {
        // Validate budget values
        totalBudget = parseFloat(total_budget_in_INR);
        fixedCosts = parseFloat(fixed_costs_in_INR);

        if (isNaN(totalBudget) || isNaN(fixedCosts)) {
            return res.status(400).json({ message: 'Budget values must be valid numbers.' });
        }

        if (totalBudget <= 0) {
            return res.status(400).json({ message: 'Total Budget must be greater than 0.' });
        }

        if (fixedCosts < 0) {
            return res.status(400).json({ message: 'Fixed Costs must be 0 or greater.' });
        }

        if (fixedCosts >= totalBudget) {
            return res.status(400).json({ message: 'Fixed Costs must be less than Total Budget.' });
        }

        // Check if remaining budget is sufficient
        const remainingBudget = totalBudget - fixedCosts;
        if (remainingBudget < 1000) {
            return res.status(400).json({ message: 'Remaining budget after fixed costs should be at least ₹1000 for proper reward distribution.' });
        }
    }

    try {
        // Fetch client to get SRS document if clientId is provided
        let srsContent = 'No SRS provided.';
        if (clientId) {
            const client = await Client.findById(clientId);
            srsContent = client ? client.srsDocument : 'No SRS provided.';
        }

        const promptText = `
            You are an expert AI project planner specializing in software development. Your goal is to generate a detailed, practical, and budget-aware task list for a given project.

            INPUT:
            - Project Name: "${projectName}"
            - Project Goal & Requirements: "${projectGoal}"
            - Software Requirement Specification (SRS) Document:
            ---
            ${srsContent || 'No SRS provided.'}
            ---

            WHAT TO DO:
            1. Analyze all provided documents to create a comprehensive task list for the entire software development lifecycle.
            2. IMPORTANT: The tasks must be strictly technical development tasks. DO NOT include project management, client communication, meetings, or any other non-technical administrative tasks. Focus only on the work required to build and deploy the software.
            3. This includes planning, UI/UX design, frontend development, backend development, database management, testing, and deployment.
            4. CRITICAL: Plan tasks to be completed 3 weeks BEFORE the project deadline. This buffer time is for testing, revisions, and deployment.
            5. Each task must have:
               - task_title (short, action-oriented, max 8 words, e.g., "Develop User Login API")
               - task_description (2-4 meaningful sentences explaining the task)
               - estimated_effort_hours (a numeric estimate of hours required, considering the 3-week buffer)
            6. The tasks should be broken down into logical, manageable chunks that can realistically be completed within the timeline (deadline minus 3 weeks).
            7. Output the list of tasks in valid JSON only. Do not output markdown or any other text.

            OUTPUT FORMAT:
            [
              {
                "task_title": "string",
                "task_description": "string",
                "estimated_effort_hours": number
              }
            ]
        `;

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

        const result = await model.generateContent(promptText);
        const response = await result.response;
        const tasksJson = response.text().replace(/```json|```/g, '').trim();
        let generatedTasks = JSON.parse(tasksJson);

        const remaining_budget = isFreeProject ? 0 : (totalBudget - fixedCosts);
        const total_effort = generatedTasks.reduce((sum, task) => sum + task.estimated_effort_hours, 0);

        console.log('Budget Calculation:', {
            isFreeProject,
            totalBudget,
            fixedCosts,
            remaining_budget,
            total_effort,
            taskCount: generatedTasks.length
        });

        if (total_effort === 0) {
            return res.status(400).json({ message: 'Total estimated effort is zero, cannot allocate budget.' });
        }

        const tasksWithRewards = generatedTasks.map(task => {
            let reward = 0;
            
            if (!isFreeProject) {
                // Calculate equal reward for all tasks (not based on effort)
                const equalReward = remaining_budget / generatedTasks.length;
                // Use exact amount without rounding
                reward = equalReward;
                
                // No minimum reward - use actual calculated amount
            }

            console.log(`Task "${task.task_title}":`, {
                effort: task.estimated_effort_hours,
                isFreeProject,
                equalShare: isFreeProject ? 0 : remaining_budget / generatedTasks.length,
                finalReward: reward
            });

            return {
                title: task.task_title,
                description: task.task_description,
                estimated_effort_hours: task.estimated_effort_hours,
                reward_amount_in_INR: reward,
                client: clientId || (typeof selectedProject === 'string' && selectedProject.startsWith('client-') ? selectedProject.slice(7) : null),
                project: selectedProject && !String(selectedProject).startsWith('client-') ? selectedProject : null,
                status: 'To Do',
                isFreeProject: isFreeProject
            };
        });
        
        res.status(200).json(tasksWithRewards);

    } catch (error) {
        console.error('Error generating task preview with Gemini:', error);
        res.status(500).json({ message: 'Failed to generate task preview.', error: error.message });
    }
});

// @route   POST api/save-tasks
// @desc    Save generated tasks to the database
// @access  Private (admin)
app.post('/api/save-tasks', auth, admin, async (req, res) => {
    const { tasks } = req.body;

    if (!tasks || !Array.isArray(tasks) || tasks.length === 0) {
        return res.status(400).json({ message: 'A non-empty array of tasks is required.' });
    }

    try {
        console.log('Raw tasks received:', tasks); // Debug log
        
        // Fix field names and add missing required fields
        const fixedTasks = tasks.map(task => {
            console.log('Processing task:', task); // Debug log
            return {
                title: task.title || task.task_title, // Handle both field names
                description: task.description || task.task_description, // Handle both field names
                priority: task.priority || 'medium',
                status: task.status || 'pending',
                estimated_effort_hours: task.estimated_effort_hours || 8, // Default 8 hours
                                reward_amount_in_INR: task.reward_amount_in_INR || 0, // Default  0
                project: (() => {
                    const p = task.project || task.projectId || null;
                    return p && !String(p).startsWith('client-') ? p : null;
                })(),
                client: (() => {
                    if (task.client) return task.client;
                    const p = task.project || task.projectId;
                    return typeof p === 'string' && p.startsWith('client-') ? p.slice(7) : null;
                })(),
                assignedTo: task.assignedTo || null,
                dueDate: task.dueDate || null
            };
        });

        console.log('Fixed tasks to save:', fixedTasks); // Debug log
        const savedTasks = await Task.insertMany(fixedTasks);
        console.log('Tasks saved successfully:', savedTasks.length); // Debug log
        res.status(201).json({ message: 'Tasks saved successfully.' });
    } catch (error) {
        console.error('Error saving tasks:', error);
        res.status(500).json({ message: 'Failed to save tasks.', error: error.message });
    }
});

const normalizeTaskStatus = (s) => String(s || '').trim().toLowerCase();
const isInProgressTaskStatus = (s) => {
    const st = normalizeTaskStatus(s);
    return st === 'in-progress' || st === 'in progress';
};
const isCompletedTaskStatus = (s) => {
    const st = normalizeTaskStatus(s);
    return st === 'completed' || st === 'done' || st === 'approved';
};
const isSubmittedReviewOrDoneStatus = (s) => {
    const st = normalizeTaskStatus(s);
    return st === 'review' || st === 'under review' || st === 'needs review' || st === 'testing' || isCompletedTaskStatus(st);
};
const isRevertTargetStatus = (s) => {
    const st = normalizeTaskStatus(s);
    return st === 'pending' || st === 'todo' || st === 'to do' || st === 'backlog' || st === 'in-progress' || st === 'in progress' || st === 'defect' || st === 'on-hold' || st === 'on hold';
};

async function applyTaskStatusTransition(task, nextStatus, now = new Date(), actorId = null, options = {}) {
    const prevStatus = task.status;

    if (options.trackAdminRevert && isSubmittedReviewOrDoneStatus(prevStatus) && isRevertTargetStatus(nextStatus)) {
        task.reopenCount = Number(task.reopenCount || 0) + 1;
        task.lastReopenedAt = now;
    }

    if (isInProgressTaskStatus(prevStatus) && !isInProgressTaskStatus(nextStatus)) {
        const since = task.lastStatusChangedAt || task.startedAt;
        if (since instanceof Date && !Number.isNaN(since.getTime())) {
            const deltaSeconds = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 1000));
            task.totalActiveSeconds = (Number(task.totalActiveSeconds) || 0) + deltaSeconds;
        }
        task.lastStatusChangedAt = now;
    }

    if (!isInProgressTaskStatus(prevStatus) && isInProgressTaskStatus(nextStatus)) {
        task.startedAt = task.startedAt || now;
        task.lastStatusChangedAt = now;
    }

    const movingToCompleted = isCompletedTaskStatus(nextStatus);
    const wasCompleted = isCompletedTaskStatus(prevStatus);

    if (movingToCompleted && !task.creditsAwarded) {
        const reward = Math.max(0, Number(task.reward_amount_in_INR || 0));
        if (task.assignedTo && reward > 0) {
            await User.findByIdAndUpdate(task.assignedTo, {
                $inc: { credits: reward },
                $push: {
                    creditHistory: {
                        amount: reward,
                        type: 'earned',
                        reason: `Completed task: ${task.title}`,
                        taskId: task._id,
                        ...(actorId ? { createdBy: actorId } : {}),
                        date: now,
                    },
                },
            });
            task.creditsAwarded = true;
            task.creditsAwardedAmount = reward;
        }
        task.completedAt = now;
    } else if (!movingToCompleted && wasCompleted && task.creditsAwarded) {
        const reverseAmount = Math.max(0, Number(task.creditsAwardedAmount || task.reward_amount_in_INR || 0));
        if (task.assignedTo && reverseAmount > 0) {
            const assignee = await User.findById(task.assignedTo).select('credits');
            if (assignee) {
                const currentCredits = Number(assignee.credits || 0);
                const nextCredits = Math.max(0, currentCredits - reverseAmount);
                const actualDeducted = currentCredits - nextCredits;
                assignee.credits = nextCredits;
                assignee.creditHistory = assignee.creditHistory || [];
                assignee.creditHistory.push({
                    amount: -actualDeducted,
                    type: 'reversed',
                    reason: `Task moved from ${prevStatus} to ${nextStatus}: ${task.title}`,
                    taskId: task._id,
                    ...(actorId ? { createdBy: actorId } : {}),
                    date: now,
                });
                await assignee.save();
            }
        }
        task.creditsAwarded = false;
        task.creditsAwardedAmount = 0;
        task.completedAt = null;
    } else if (movingToCompleted && !wasCompleted) {
        task.completedAt = now;
    }

    task.status = nextStatus;
}

// @route   GET api/tasks
// @desc    Get all tasks for a client/intern/admin
// @access  Private
app.get('/api/tasks', auth, async (req, res) => {
    try {
        let query;
        if (req.user.role === 'admin') {
            const { clientId, customOnly } = req.query;
            query = {};
            if (clientId) query.client = clientId;
            if (customOnly === 'true' || customOnly === '1') query.isCustomTask = true;
        } else if (req.user.role === 'intern') {
            const internUser = await User.findById(req.user.id).select('role offerStatus internFeeStatus internOnboardingStatus');
            if (!isInternPanelUnlocked(internUser)) {
                const statusCode = isInternOnboardingApproved(internUser) ? 402 : 403;
                return res.status(statusCode).json({ message: getInternLockMessage(internUser) });
            }
            query = { assignedTo: req.user.id };
        } else if (req.user.role === 'member') {
            query = { assignedTo: req.user.id };
        } else {
            query = { client: req.user.id };
        }

        const tasks = await Task.find(query)
            .populate('assignedTo', 'firstName lastName email role')
            .populate('createdBy', 'firstName lastName email role')
            .populate('client', 'clientName email')
            .populate('project', 'projectName')
            .sort({ createdAt: -1 });
        res.json(tasks);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   PUT api/tasks/bulk-assign
// @desc    Bulk assign tasks to an intern
// @access  Private (admin)
app.put('/api/tasks/bulk-assign', auth, admin, async (req, res) => {
    try {
        const { taskIds, assignedTo } = req.body || {};
        if (!Array.isArray(taskIds) || taskIds.length === 0) {
            return res.status(400).json({ message: 'taskIds array is required' });
        }
        const existingTasks = await Task.find({ _id: { $in: taskIds } }).select('assignedTo');

        await Task.updateMany(
            { _id: { $in: taskIds } },
            { assignedTo: assignedTo || null }
        );

        const populatedTasks = await Task.find({ _id: { $in: taskIds } })
            .populate('assignedTo', 'email');

        const tasksWithNames = populatedTasks.map(task => {
            if (task.assignedTo) {
                task.assignedTo.name = task.assignedTo.email.split('@')[0];
            }
            return task;
        });

        const previousAssignmentsById = new Map(
            existingTasks.map((task) => [String(task._id), task.assignedTo])
        );

        await Promise.allSettled(
            populatedTasks.map((task) =>
                sendTaskAssignmentEmail(task, {
                    previousAssignedTo: previousAssignmentsById.get(String(task._id)),
                })
            )
        );

        res.json(tasksWithNames);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   PUT api/tasks/bulk-status
// @desc    Bulk update task status
// @access  Private (admin)
app.put('/api/tasks/bulk-status', auth, admin, async (req, res) => {
    try {
        const { taskIds, status } = req.body || {};
        if (!Array.isArray(taskIds) || taskIds.length === 0 || !status) {
            return res.status(400).json({ message: 'taskIds array and status are required' });
        }

        const tasks = await Task.find({ _id: { $in: taskIds } });
        for (const task of tasks) {
            await applyTaskStatusTransition(task, status, new Date(), req.user.id, { trackAdminRevert: true });
            await task.save();
        }

        const populatedTasks = await Task.find({ _id: { $in: taskIds } })
            .populate('assignedTo', 'email');

        const tasksWithNames = populatedTasks.map(task => {
            if (task.assignedTo) {
                task.assignedTo.name = task.assignedTo.email.split('@')[0];
            }
            return task;
        });

        res.json(tasksWithNames);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   PUT api/tasks/:id
// @desc    Update a task's status or details
// @access  Private (admin)
app.put('/api/tasks/:id', auth, admin, async (req, res) => {
    const {
        status,
        title,
        task_title,
        description,
        task_description,
        priority,
        estimated_effort_hours,
        reward_amount_in_INR,
        dueDate
    } = req.body || {};

    const nextTitle = title !== undefined ? title : task_title;
    const nextDescription = description !== undefined ? description : task_description;

    const hasUpdates =
        status !== undefined ||
        nextTitle !== undefined ||
        nextDescription !== undefined ||
        priority !== undefined ||
        estimated_effort_hours !== undefined ||
        reward_amount_in_INR !== undefined ||
        dueDate !== undefined;

    if (!hasUpdates) {
        return res.status(400).json({ message: 'Status or task fields are required' });
    }

    try {
        const task = await Task.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ message: 'Task not found' });
        }

        if (nextTitle !== undefined) task.title = nextTitle;
        if (nextDescription !== undefined) task.description = nextDescription;
        if (priority !== undefined) task.priority = priority;
        if (estimated_effort_hours !== undefined) task.estimated_effort_hours = Number(estimated_effort_hours);
        if (reward_amount_in_INR !== undefined) task.reward_amount_in_INR = Number(reward_amount_in_INR);
        if (dueDate !== undefined) task.dueDate = dueDate || null;

        if (status) {
            await applyTaskStatusTransition(task, status, new Date(), req.user.id, { trackAdminRevert: true });
        }

        await task.save();

        const populatedTask = await Task.findById(task._id)
            .populate('assignedTo', 'email')
            .populate('comments.user', 'email');

        res.json(populatedTask);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   GET api/users/intern-report/:internId
// @desc    Get user growth and performance report (supports all user types)
// @access  Private (admin)
app.get('/api/users/intern-report/:internId', auth, admin, async (req, res) => {
    try {
        const user = await User.findById(req.params.internId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Get all tasks assigned to this user
        const tasks = await Task.find({ assignedTo: req.params.internId })
            .populate('comments.user', 'email')
            .sort({ createdAt: -1 });

        const normalizeStatus = (s) => String(s || '').trim().toLowerCase();
        const isCompleted = (s) => {
            const st = normalizeStatus(s);
            return st === 'completed' || st === 'done' || st === 'approved';
        };
        const isInProgress = (s) => {
            const st = normalizeStatus(s);
            return st === 'in-progress' || st === 'in progress' || st === 'review' || st === 'testing' || st === 'under review';
        };
        const isPending = (s) => {
            const st = normalizeStatus(s);
            return st === 'pending' || st === 'to do' || st === 'todo' || st === 'backlog';
        };

        const getActiveSeconds = (task) => {
            const base = Number(task.totalActiveSeconds) || 0;
            const st = normalizeStatus(task.status);
            if (st !== 'in-progress' && st !== 'in progress') return base;
            const since = task.lastStatusChangedAt || task.startedAt;
            if (!(since instanceof Date) || Number.isNaN(since.getTime())) return base;
            const deltaSeconds = Math.max(0, Math.floor((Date.now() - since.getTime()) / 1000));
            return base + deltaSeconds;
        };

        // Calculate statistics
        const totalTasks = tasks.length;
        const completedTaskList = tasks.filter(task => isCompleted(task.status));
        const inProgressTaskList = tasks.filter(task => isInProgress(task.status));
        const pendingTaskList = tasks.filter(task => isPending(task.status));

        const completedTasks = completedTaskList.length;
        const inProgressTasks = inProgressTaskList.length;
        const pendingTasks = pendingTaskList.length;
        
        // Calculate total earnings
        const totalEarnings = completedTaskList.reduce((sum, task) => sum + (task.reward_amount_in_INR || 0), 0);

        // Task completion rate
        const completionRate = totalTasks > 0 ? (completedTasks / totalTasks * 100).toFixed(1) : 0;

        const sum = (arr, pick) => arr.reduce((acc, x) => acc + (Number(pick(x)) || 0), 0);
        const estimatedHoursCompleted = sum(completedTaskList, t => t.estimated_effort_hours);
        const actualHoursCompleted = completedTaskList.length
            ? completedTaskList.reduce((acc, t) => acc + (getActiveSeconds(t) / 3600), 0)
            : 0;

        const efficiencyRatio = actualHoursCompleted > 0 ? (estimatedHoursCompleted / actualHoursCompleted) : null;
        const efficiencyClamped = efficiencyRatio == null ? null : Math.max(0, Math.min(1.5, efficiencyRatio));
        const growthScore = totalTasks > 0 && efficiencyClamped != null
            ? Math.round(Math.min(100, (parseFloat(completionRate) || 0) * efficiencyClamped))
            : Math.round(parseFloat(completionRate) || 0);

        // Tasks by priority
        const highPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'high');
        const mediumPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'medium');
        const lowPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'low');

        const highPriorityCompleted = highPriorityTasks.filter(task => isCompleted(task.status)).length;
        const mediumPriorityCompleted = mediumPriorityTasks.filter(task => isCompleted(task.status)).length;
        const lowPriorityCompleted = lowPriorityTasks.filter(task => isCompleted(task.status)).length;

        // Monthly task completion trend (use explicit completedAt when available)
        const monthlyStats = {};
        completedTaskList.forEach(task => {
            const completedAt = task.completedAt || task.updatedAt || task.createdAt;
            if (!completedAt) return;
            const month = new Date(completedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
            monthlyStats[month] = (monthlyStats[month] || 0) + 1;
        });

        // Recent activity
        const recentTasks = tasks.slice(0, 5);

        const report = {
            user: {
                id: user._id,
                email: user.email,
                role: user.role,
                internshipStartDate: user.internshipStartDate,
                internshipEndDate: user.internshipEndDate,
                acceptanceDate: user.acceptanceDate,
                internType: user.internType,
                createdAt: user.createdAt
            },
            statistics: {
                totalTasks,
                completedTasks,
                inProgressTasks,
                pendingTasks,
                completionRate: parseFloat(completionRate),
                totalEarnings,
                averageTaskValue: completedTasks > 0 ? (totalEarnings / completedTasks).toFixed(2) : 0,
                estimatedHoursCompleted: Math.round(estimatedHoursCompleted * 100) / 100,
                actualHoursCompleted: Math.round(actualHoursCompleted * 100) / 100,
                efficiencyRatio: efficiencyRatio == null ? null : Math.round(efficiencyRatio * 100) / 100,
                growthScore
            },
            priorityBreakdown: {
                high: {
                    total: highPriorityTasks.length,
                    completed: highPriorityCompleted,
                    completionRate: highPriorityTasks.length > 0 ? (highPriorityCompleted / highPriorityTasks.length * 100).toFixed(1) : 0
                },
                medium: {
                    total: mediumPriorityTasks.length,
                    completed: mediumPriorityCompleted,
                    completionRate: mediumPriorityTasks.length > 0 ? (mediumPriorityCompleted / mediumPriorityTasks.length * 100).toFixed(1) : 0
                },
                low: {
                    total: lowPriorityTasks.length,
                    completed: lowPriorityCompleted,
                    completionRate: lowPriorityTasks.length > 0 ? (lowPriorityCompleted / lowPriorityTasks.length * 100).toFixed(1) : 0
                }
            },
            monthlyTrend: monthlyStats,
            recentActivity: recentTasks.map(task => ({
                id: task._id,
                title: task.title,
                status: task.status,
                priority: task.priority,
                reward: task.reward_amount_in_INR || 0,
                completedAt: isCompleted(task.status) ? (task.completedAt || task.updatedAt) : null,
                comments: task.comments.length
            }))
        };

        res.json(report);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   GET api/intern/my-report
// @desc    Get current intern growth and performance report (same as admin report)
// @access  Private (intern)
app.get('/api/intern/my-report', verifyIntern, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const tasks = await Task.find({ assignedTo: req.user.id })
            .populate('comments.user', 'email')
            .sort({ createdAt: -1 });

        const normalizeStatus = (s) => String(s || '').trim().toLowerCase();
        const isCompleted = (s) => {
            const st = normalizeStatus(s);
            return st === 'completed' || st === 'done' || st === 'approved';
        };
        const isInProgress = (s) => {
            const st = normalizeStatus(s);
            return st === 'in-progress' || st === 'in progress' || st === 'review' || st === 'testing' || st === 'under review';
        };
        const isPending = (s) => {
            const st = normalizeStatus(s);
            return st === 'pending' || st === 'to do' || st === 'todo' || st === 'backlog';
        };

        const getActiveSeconds = (task) => {
            const base = Number(task.totalActiveSeconds) || 0;
            const st = normalizeStatus(task.status);
            if (st !== 'in-progress' && st !== 'in progress') return base;
            const since = task.lastStatusChangedAt || task.startedAt;
            if (!(since instanceof Date) || Number.isNaN(since.getTime())) return base;
            const deltaSeconds = Math.max(0, Math.floor((Date.now() - since.getTime()) / 1000));
            return base + deltaSeconds;
        };

        const totalTasks = tasks.length;
        const completedTaskList = tasks.filter(task => isCompleted(task.status));
        const inProgressTaskList = tasks.filter(task => isInProgress(task.status));
        const pendingTaskList = tasks.filter(task => isPending(task.status));

        const completedTasks = completedTaskList.length;
        const inProgressTasks = inProgressTaskList.length;
        const pendingTasks = pendingTaskList.length;

        const totalEarnings = completedTaskList.reduce((sum, task) => sum + (task.reward_amount_in_INR || 0), 0);
        const completionRate = totalTasks > 0 ? (completedTasks / totalTasks * 100).toFixed(1) : 0;

        const sum = (arr, pick) => arr.reduce((acc, x) => acc + (Number(pick(x)) || 0), 0);
        const estimatedHoursCompleted = sum(completedTaskList, t => t.estimated_effort_hours);
        const actualHoursCompleted = completedTaskList.length
            ? completedTaskList.reduce((acc, t) => acc + (getActiveSeconds(t) / 3600), 0)
            : 0;

        const efficiencyRatio = actualHoursCompleted > 0 ? (estimatedHoursCompleted / actualHoursCompleted) : null;
        const efficiencyClamped = efficiencyRatio == null ? null : Math.max(0, Math.min(1.5, efficiencyRatio));
        const growthScore = totalTasks > 0 && efficiencyClamped != null
            ? Math.round(Math.min(100, (parseFloat(completionRate) || 0) * efficiencyClamped))
            : Math.round(parseFloat(completionRate) || 0);

        const highPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'high');
        const mediumPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'medium');
        const lowPriorityTasks = tasks.filter(task => String(task.priority || '').toLowerCase() === 'low');

        const highPriorityCompleted = highPriorityTasks.filter(task => isCompleted(task.status)).length;
        const mediumPriorityCompleted = mediumPriorityTasks.filter(task => isCompleted(task.status)).length;
        const lowPriorityCompleted = lowPriorityTasks.filter(task => isCompleted(task.status)).length;

        const monthlyStats = {};
        completedTaskList.forEach(task => {
            const completedAt = task.completedAt || task.updatedAt || task.createdAt;
            if (!completedAt) return;
            const month = new Date(completedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
            monthlyStats[month] = (monthlyStats[month] || 0) + 1;
        });

        const recentTasks = tasks.slice(0, 5);

        const report = {
            user: {
                id: user._id,
                email: user.email,
                role: user.role,
                internshipStartDate: user.internshipStartDate,
                internshipEndDate: user.internshipEndDate,
                acceptanceDate: user.acceptanceDate,
                internType: user.internType,
                createdAt: user.createdAt
            },
            statistics: {
                totalTasks,
                completedTasks,
                inProgressTasks,
                pendingTasks,
                completionRate: parseFloat(completionRate),
                totalEarnings,
                averageTaskValue: completedTasks > 0 ? (totalEarnings / completedTasks).toFixed(2) : 0,
                estimatedHoursCompleted: Math.round(estimatedHoursCompleted * 100) / 100,
                actualHoursCompleted: Math.round(actualHoursCompleted * 100) / 100,
                efficiencyRatio: efficiencyRatio == null ? null : Math.round(efficiencyRatio * 100) / 100,
                growthScore
            },
            priorityBreakdown: {
                high: {
                    total: highPriorityTasks.length,
                    completed: highPriorityCompleted,
                    completionRate: highPriorityTasks.length > 0 ? (highPriorityCompleted / highPriorityTasks.length * 100).toFixed(1) : 0
                },
                medium: {
                    total: mediumPriorityTasks.length,
                    completed: mediumPriorityCompleted,
                    completionRate: mediumPriorityTasks.length > 0 ? (mediumPriorityCompleted / mediumPriorityTasks.length * 100).toFixed(1) : 0
                },
                low: {
                    total: lowPriorityTasks.length,
                    completed: lowPriorityCompleted,
                    completionRate: lowPriorityTasks.length > 0 ? (lowPriorityCompleted / lowPriorityTasks.length * 100).toFixed(1) : 0
                }
            },
            monthlyTrend: monthlyStats,
            recentActivity: recentTasks.map(task => ({
                id: task._id,
                title: task.title,
                status: task.status,
                priority: task.priority,
                reward: task.reward_amount_in_INR || 0,
                completedAt: isCompleted(task.status) ? (task.completedAt || task.updatedAt) : null,
                comments: task.comments.length
            }))
        };

        res.json(report);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   GET api/tasks/my-tasks
// @desc    Get tasks assigned to current user
// @access  Private
app.get('/api/tasks/my-tasks', auth, async (req, res) => {
    try {
        const tasks = await Task.find({ assignedTo: req.user.id })
            .populate('assignedTo', 'firstName lastName email')
            .populate('client', 'clientName email')
            .populate('project', 'projectName')
            .populate('comments.user', 'firstName lastName email')
            .sort({ createdAt: -1 });

        res.json(tasks);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   GET api/tasks/:id
// @desc    Get a single task by ID
// @access  Private
app.get('/api/tasks/:id', auth, async (req, res) => {
    try {
        const task = await Task.findById(req.params.id)
            .populate('assignedTo', 'email')
            .populate('comments.user', 'email');

        if (!task) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const isAssignedUser = task.assignedTo && String(task.assignedTo._id || task.assignedTo) === req.user.id;
        const isTaskClient = task.client && String(task.client) === req.user.id;
        if (req.user.role !== 'admin' && !isAssignedUser && !isTaskClient) {
            return res.status(403).json({ message: 'Access denied' });
        }

        res.json(task);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   PUT api/tasks/:id/assign
// @desc    Assign a user to a task
// @access  Private (admin)
app.put('/api/tasks/:id/assign', auth, admin, async (req, res) => {
    const { userId } = req.body;

    try {
        const task = await Task.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const previousAssignedTo = task.assignedTo;
        task.assignedTo = userId || null;
        await task.save();
        await sendTaskAssignmentEmail(task, { previousAssignedTo });

        res.json(task);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});

// @route   POST api/tasks/:id/comments
// @desc    Add a comment to a task
// @access  Private
app.post('/api/tasks/:id/comments', auth, async (req, res) => {
    const { body } = req.body;

    if (!body) {
        return res.status(400).json({ message: 'Comment body is required' });
    }

    try {
        const task = await Task.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const isAssignedUser = task.assignedTo && String(task.assignedTo) === req.user.id;
        const isTaskClient = task.client && String(task.client) === req.user.id;
        if (req.user.role !== 'admin' && !isAssignedUser && !isTaskClient) {
            return res.status(403).json({ message: 'Access denied' });
        }

        const newComment = {
            body,
            user: req.user.id,
        };

        task.comments.unshift(newComment);
        await task.save();

        // Populate user info for the new comment before sending back
        const populatedTask = await Task.findById(req.params.id)
            .populate('assignedTo', 'email')
            .populate('comments.user', 'email');

        res.json(populatedTask);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Server error' });
    }
});


// @route   GET api/clients/:clientId/milestone
// @desc    Get and update client project milestone
// @access  Private (admin or client)
app.get('/api/clients/:clientId/milestone', auth, async (req, res) => {
  try {
    const { clientId } = req.params;
    if (req.user.role !== 'admin' && req.user.id !== clientId) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const client = await Client.findById(clientId).select('-password -domainRegistrarLogin -webHostingLogin');

    if (!client) {
      return res.status(404).json({ message: 'Client not found' });
    }

    const relatedProjects = await Project.find(clientProjectFilter(clientId)).select('_id');
    const relatedProjectIds = relatedProjects.map((project) => project._id);
    const taskQuery = relatedProjectIds.length > 0
      ? {
          $or: [
            { client: clientId },
            { project: { $in: relatedProjectIds } }
          ]
        }
      : { client: clientId };

    const tasks = await Task.find(taskQuery);

    const normalizedStatuses = tasks.map((task) => String(task.status || '').trim().toLowerCase());
    const hasSrs = Boolean(client.srsDocument && client.srsDocument.trim());
    const currentMilestone = client.milestone || 'Planning';
    const planningStatuses = ['pending', 'to do', 'on hold', 'on-hold'];
    const developmentStatuses = ['in progress', 'in-progress', 'defect', 'done', 'approved', 'completed'];
    const testingStatuses = ['needs review', 'review', 'under review', 'testing'];
    const completionStatuses = ['done', 'approved', 'completed', 'cancelled'];
    const allTasksCompleted =
      normalizedStatuses.length > 0 &&
      normalizedStatuses.every((status) => completionStatuses.includes(status));
    const hasTestingTasks = normalizedStatuses.some((status) =>
      testingStatuses.includes(status)
    );
    const hasDevelopmentTasks = normalizedStatuses.some((status) =>
      developmentStatuses.includes(status)
    );
    const allTasksPending =
      normalizedStatuses.length > 0 &&
      normalizedStatuses.every((status) => planningStatuses.includes(status));

    let newMilestone = 'Planning';

    if (allTasksCompleted) {
      newMilestone = ['Deployment', 'Completed'].includes(currentMilestone) ? 'Completed' : 'Deployment';
    } else if (hasDevelopmentTasks) {
      newMilestone = 'Development';
    } else if (hasTestingTasks) {
      newMilestone = 'Testing';
    } else if (allTasksPending || hasSrs) {
      newMilestone = hasSrs ? 'Design' : 'Planning';
    }

    if (client.milestone !== newMilestone) {
      client.milestone = newMilestone;
      if (!Array.isArray(client.milestoneHistory)) {
        client.milestoneHistory = [];
      }
      client.milestoneHistory.push({ milestone: newMilestone, date: new Date() });
      await client.save();
    }

    res.json(client);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/intern/accept-offer
// @desc    Accept internship offer
// @access  Private (intern)
app.post('/api/intern/accept-offer', auth, async (req, res) => {
  try {
    const { status } = req.body;
    
    // Find the user and update their offer status
    const user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.role !== 'intern') {
      return res.status(403).json({ message: 'Only interns can accept offers' });
    }
    if (!isInternOnboardingApproved(user)) {
      return res.status(403).json({ message: getInternLockMessage(user) });
    }
    
    // Update the user's offer status
    user.offerStatus = 'accepted';
    user.offerAcceptedDate = new Date();
    user.internshipStatus = 'in_progress';

    // Create/link Internship record (so intern dashboard becomes "working")
    let internship = null;
    if (user.currentInternship) {
      internship = await Internship.findById(user.currentInternship);
    }

    if (!internship) {
      internship = await Internship.findOne({ intern: user._id, status: { $in: ['in_progress', 'completed'] } }).sort({ createdAt: -1 });
    }

    if (!internship) {
      const application = await InternshipApplication.findOne({ internUser: user._id }).sort({ updatedAt: -1 });
      const titleFromApp = application?.role ? `${application.role} Internship` : null;

      internship = await Internship.create({
        intern: user._id,
        application: application?._id,
        internshipTitle: titleFromApp || 'Nexbyte_Core Internship Program',
        status: 'in_progress',
        startDate: user.internshipStartDate || new Date(),
        endDate: user.internshipEndDate || undefined,
      });
    }

    user.currentInternship = internship._id;
    await user.save();

    // AUTO-ASSIGN ONBOARDING TASKS
    try {
      const onboardingTasks = [
        {
          title: 'Complete Intern Profile',
          description: 'Update your first name, last name, phone, bio and skills in the Profile Settings section of your dashboard.',
          priority: 'high',
          status: 'To Do',
          estimated_effort_hours: 1,
          reward_amount_in_INR: 100,
          assignedTo: user._id,
        },
        {
          title: 'Setup Dev Environment',
          description: 'Follow the repository readme to set up your local development environment and ensure the project runs successfully.',
          priority: 'high',
          status: 'To Do',
          estimated_effort_hours: 2,
          reward_amount_in_INR: 200,
          assignedTo: user._id,
        },
        {
          title: 'Review Company Processes',
          description: 'Read the company onboarding documents and understand the sprint cycles and reporting requirements.',
          priority: 'medium',
          status: 'To Do',
          estimated_effort_hours: 1,
          reward_amount_in_INR: 50,
          assignedTo: user._id,
        }
      ];

      // Check if tasks already exist to avoid duplicates
      const existingOnboardingTasks = await Task.find({ 
        assignedTo: user._id, 
        title: { $in: onboardingTasks.map(t => t.title) } 
      });

      if (existingOnboardingTasks.length === 0) {
        await Task.insertMany(onboardingTasks);
        console.log(`Successfully assigned ${onboardingTasks.length} onboarding tasks to ${user.email}`);
      }
    } catch (taskError) {
      console.error('Error creating onboarding tasks:', taskError);
    }
    
    // Send confirmation email
    const mailOptions = {
      from: getFromAddress('NexByte'),
      to: user.email,
      subject: 'Internship Offer Accepted - Confirmation',
      html: `
        <p>Dear ${user.email},</p>
        <p>Thank you for accepting your internship offer at Nexbyte_Core!</p>
        <p>We are excited to have you join our team. Your acceptance has been recorded and we will be in touch with next steps.</p>
        <p>Acceptance Date: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
        <p>Welcome aboard!</p>
        <p>Sincerely,</p>
        <p>The Nexbyte_Core Team</p>
      `,
    };
    
    try {
      const result = await sendMailSafe(mailOptions, 'intern-offer-accepted');
      if (result.success) console.log('Offer acceptance email sent to:', user.email);
    } catch (emailError) {
      console.error('Error sending acceptance email:', emailError);
      // Don't fail the request if email fails
    }
    
    res.json({ 
      message: 'Offer accepted successfully',
      offerStatus: 'accepted',
      internshipStatus: user.internshipStatus,
      currentInternship: user.currentInternship,
    });
    
  } catch (err) {
    console.error('Error accepting offer:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/intern/submit-payment
// @desc    Submit internship fee payment details
// @access  Private (intern)
app.post('/api/intern/submit-payment', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role !== 'intern') return res.status(403).json({ message: 'Only interns can submit payments' });

    return res.status(410).json({
      message: 'Manual payment submission is disabled. Please pay via Razorpay from the Intern Panel.',
      internFeeStatus: user.internFeeStatus,
      internFeeAmountInINR: user.internFeeAmountInINR ?? 600,
    });
  } catch (err) {
    console.error('Error submitting intern payment:', err.message);
    return res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/intern/razorpay-order
// @desc    Create a Razorpay order for internship fee payment
// @access  Private (intern)
app.post('/api/intern/razorpay-order', auth, async (req, res) => {
  try {
    const config = getRazorpayConfig();
    if (!config) {
      return res.status(500).json({ message: 'Razorpay is not configured' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role !== 'intern') return res.status(403).json({ message: 'Only interns can pay internship fee' });
    if (!isInternOnboardingApproved(user)) {
      return res.status(403).json({ message: getInternLockMessage(user) });
    }

    if (user.internFeeStatus === 'paid') {
      return res.status(400).json({ message: 'Internship fee is already paid' });
    }

    const amountInINR = Number(user.internFeeAmountInINR ?? 600);
    const amount = Math.round(amountInINR * 100); // paise

    const order = await callRazorpayApi('orders', {
      amount,
      currency: 'INR',
      receipt: `intern_fee_${user._id}_${Date.now()}`.slice(0, 40),
      notes: { internUserId: String(user._id), purpose: 'intern_fee' },
    });

    user.internFeeRazorpayOrderId = order.id;
    await user.save();

    return res.json({
      key: config.keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency || 'INR',
      internFeeAmountInINR: amountInINR,
    });
  } catch (err) {
    console.error('Error creating intern Razorpay order:', err.message);
    return res.status(500).json({ message: err.message || 'Failed to create payment order' });
  }
});

// @route   POST api/intern/verify-razorpay-payment
// @desc    Verify Razorpay payment and mark intern fee as paid
// @access  Private (intern)
app.post('/api/intern/verify-razorpay-payment', auth, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing Razorpay payment details' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role !== 'intern') return res.status(403).json({ message: 'Only interns can verify payments' });
    if (!isInternOnboardingApproved(user)) {
      return res.status(403).json({ message: getInternLockMessage(user) });
    }

    if (user.internFeeStatus === 'paid') {
      return res.json({
        message: 'Internship fee already paid',
        internFeeStatus: user.internFeeStatus,
        internFeePaidAt: user.internFeePaidAt,
      });
    }

    if (!user.internFeeRazorpayOrderId || user.internFeeRazorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ message: 'Razorpay order mismatch. Please create a new payment order.' });
    }

    const isValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });
    if (!isValid) {
      return res.status(400).json({ message: 'Invalid Razorpay payment signature' });
    }

    user.internFeeStatus = 'paid';
    user.internFeePaidAt = new Date();
    user.internFeeRazorpayPaymentId = razorpay_payment_id;
    user.internFeeRazorpaySignature = razorpay_signature;
    await user.save();

    return res.json({
      message: 'Payment verified successfully',
      internFeeStatus: user.internFeeStatus,
      internFeeAmountInINR: user.internFeeAmountInINR ?? 600,
      internFeePaidAt: user.internFeePaidAt,
    });
  } catch (err) {
    console.error('Error verifying intern Razorpay payment:', err.message);
    return res.status(500).json({ message: err.message || 'Failed to verify payment' });
  }
});

// @route   POST api/intern/reject-offer
// @desc    Reject internship offer
// @access  Private (intern)
app.post('/api/intern/reject-offer', auth, async (req, res) => {
  try {
    const { status, reason } = req.body;
    
    if (!reason || reason.trim() === '') {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }
    
    // Find the user and update their offer status
    const user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    if (user.role !== 'intern') {
      return res.status(403).json({ message: 'Only interns can reject offers' });
    }
    
    // Update the user's offer status
    user.offerStatus = 'rejected';
    user.rejectionReason = reason.trim();
    user.offerRejectedDate = new Date();
    user.internshipStatus = 'not_started';
    user.currentInternship = undefined;
    await user.save();
    
    // Send rejection notification email
    const mailOptions = {
      from: getFromAddress('NexByte'),
      to: user.email,
      subject: 'Internship Offer Rejection Received',
      html: `
        <p>Dear ${user.email},</p>
        <p>We have received your decision to decline the internship offer at Nexbyte_Core.</p>
        <p>Rejection Reason: ${reason.trim()}</p>
        <p>We understand that career decisions are important and we respect your choice. We wish you the best in your future endeavors.</p>
        <p>Rejection Date: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
        <p>Thank you for your time and consideration.</p>
        <p>Sincerely,</p>
        <p>The Nexbyte_Core Team</p>
      `,
    };
    
    // Also notify admin about the rejection
    const adminMailOptions = {
      from: getFromAddress('NexByte System'),
      to: process.env.ADMIN_EMAIL || 'nexbyte.dev@gmail.com',
      subject: 'Internship Offer Rejected - Notification',
      html: `
        <p>Admin Notification:</p>
        <p>The following intern has rejected their offer:</p>
        <ul>
          <li><strong>Email:</strong> ${user.email}</li>
          <li><strong>Rejection Date:</strong> ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</li>
          <li><strong>Reason:</strong> ${reason.trim()}</li>
        </ul>
      `,
    };
    
    try {
      await sendMailSafe(mailOptions, 'intern-offer-rejected');
      await sendMailSafe(adminMailOptions, 'intern-offer-rejected-admin');
      console.log('Rejection emails sent for:', user.email);
    } catch (emailError) {
      console.error('Error sending rejection emails:', emailError);
      // Don't fail the request if email fails
    }
    
    res.json({ 
      message: 'Offer rejection received. Thank you for your response.',
      offerStatus: 'rejected'
    });
    
  } catch (err) {
    console.error('Error rejecting offer:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// =========================
// Automation (admin-only)
// =========================
app.post('/api/automation/offers/expire', auth, admin, async (req, res) => {
  try {
    const dryRun = Boolean(req.body && req.body.dryRun);
    const result = await expirePendingOffersAndNotify({ dryRun });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Error running offer expiry automation:', err);
    return res.status(500).json({ ok: false, message: 'Failed to run offer expiry automation', error: err.message });
  }
});

app.post('/api/automation/weekly-progress', auth, admin, async (req, res) => {
  try {
    const dryRun = Boolean(req.body && req.body.dryRun);
    const force = Boolean(req.body && req.body.force);
    const result = await sendWeeklyProgressSummaries({ dryRun, force });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Error running weekly progress automation:', err);
    return res.status(500).json({ ok: false, message: 'Failed to run weekly progress automation', error: err.message });
  }
});

// Cron-friendly automation endpoints (no JWT; protected by AUTOMATION_SECRET)

app.get('/api/automation/cron/offers-expire', async (req, res) => {
  try {
    if (!isValidAutomationSecret(req)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    const dryRun = String(req.query?.dryRun || '').toLowerCase() === 'true';
    const result = await expirePendingOffersAndNotify({ dryRun });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Cron offers-expire error:', err);
    return res.status(500).json({ ok: false, message: 'Cron run failed', error: err.message });
  }
});

app.get('/api/automation/cron/offers-expire/:secret', async (req, res) => {
  try {
    if (!isValidAutomationSecret(req)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    const dryRun = String(req.query?.dryRun || '').toLowerCase() === 'true';
    const result = await expirePendingOffersAndNotify({ dryRun });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Cron offers-expire error:', err);
    return res.status(500).json({ ok: false, message: 'Cron run failed', error: err.message });
  }
});

app.get('/api/automation/cron/weekly-progress', async (req, res) => {
  try {
    if (!isValidAutomationSecret(req)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    const dryRun = String(req.query?.dryRun || '').toLowerCase() === 'true';
    const result = await sendWeeklyProgressSummaries({ dryRun, force: true });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Cron weekly-progress error:', err);
    return res.status(500).json({ ok: false, message: 'Cron run failed', error: err.message });
  }
});

app.get('/api/automation/cron/weekly-progress/:secret', async (req, res) => {
  try {
    if (!isValidAutomationSecret(req)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    const dryRun = String(req.query?.dryRun || '').toLowerCase() === 'true';
    const result = await sendWeeklyProgressSummaries({ dryRun, force: true });
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Cron weekly-progress error:', err);
    return res.status(500).json({ ok: false, message: 'Cron run failed', error: err.message });
  }
});

// Intern Panel API Endpoints

// Middleware to verify token and check if user is intern
function verifyIntern(req, res, next) {
  const token = req.cookies?.token || req.header('x-auth-token');
  
  if (!token) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }
  
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded.user;
    
    // Check if user is intern
    User.findById(req.user.id).then(user => {
      if (!user || user.role !== 'intern') {
        return res.status(403).json({ message: 'Access denied. Intern role required.' });
      }
      // Gate access unless onboarding is approved AND (offer is accepted OR fee is paid)
      if (!isInternPanelUnlocked(user)) {
        const statusCode = isInternOnboardingApproved(user) ? 402 : 403;
        return res.status(statusCode).json({ message: getInternLockMessage(user) });
      }
      req.userObj = user;
      next();
    }).catch(err => {
      res.status(401).json({ message: 'Token is not valid' });
    });
  } catch (err) {
    res.status(401).json({ message: 'Token is not valid' });
  }
}



// Get intern diary entries
app.get('/api/diary', verifyIntern, async (req, res) => {
  try {
    const diaryEntries = await Diary.find({ intern: req.user.id })
      .sort({ date: -1 });
    
    res.json(diaryEntries);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// Create diary entry
app.post('/api/diary', verifyIntern, async (req, res) => {
  try {
    const { content, mood } = req.body;
    
    const newDiaryEntry = new Diary({
      intern: req.user.id,
      content,
      mood: mood || 'neutral'
    });
    
    const diaryEntry = await newDiaryEntry.save();
    res.json(diaryEntry);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// Get intern reports
app.get('/api/reports', verifyIntern, async (req, res) => {
  try {
    const reports = await Report.find({ intern: req.user.id })
      .sort({ date: -1 });
    
    res.json(reports);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// Create intern report (drives growth score in intern panel)
app.post('/api/reports', verifyIntern, async (req, res) => {
  try {
    const skillsLearned = Array.isArray(req.body?.skillsLearned)
      ? req.body.skillsLearned.map((s) => String(s).trim()).filter(Boolean).slice(0, 30)
      : [];

    const performanceScoreRaw = Number(req.body?.performanceScore);
    const performanceScore = Number.isFinite(performanceScoreRaw)
      ? Math.max(0, Math.min(100, Math.round(performanceScoreRaw)))
      : undefined;

    const tasksCompletedRaw = Number(req.body?.tasksCompleted);
    const tasksCompleted = Number.isFinite(tasksCompletedRaw) ? Math.max(0, Math.floor(tasksCompletedRaw)) : 0;

    const hoursWorkedRaw = Number(req.body?.hoursWorked);
    const hoursWorked = Number.isFinite(hoursWorkedRaw) ? Math.max(0, Math.round(hoursWorkedRaw * 100) / 100) : 0;

    const feedback = req.body?.feedback != null ? String(req.body.feedback).trim().slice(0, 1000) : '';

    const report = await new Report({
      intern: req.user.id,
      date: new Date(),
      skillsLearned,
      performanceScore,
      feedback,
      tasksCompleted,
      hoursWorked,
    }).save();

    res.status(201).json(report);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

const tryParseJsonObject = (text) => {
  if (!text) return null;
  const trimmed = String(text).trim();

  // Fast path: exact JSON
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    // continue
  }

  // Fallback: extract first {...} block
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) return null;

  const slice = trimmed.slice(firstBrace, lastBrace + 1);
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

// AI Growth analysis for intern dashboard
app.post('/api/intern/growth-analysis', verifyIntern, async (req, res) => {
  try {
    // Enforce 2-week cooldown per intern
    const cooldownMs = 14 * 24 * 60 * 60 * 1000;
    const internUser = await User.findById(req.user.id).select('internGrowthAnalysisLastAt');
    const lastAt = internUser?.internGrowthAnalysisLastAt ? new Date(internUser.internGrowthAnalysisLastAt) : null;
    if (lastAt && Number.isFinite(lastAt.getTime())) {
      const nextAllowedAt = new Date(lastAt.getTime() + cooldownMs);
      const now = new Date();
      if (now < nextAllowedAt) {
        const remainingMs = nextAllowedAt.getTime() - now.getTime();
        const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
        return res.status(429).json({
          message: `AI growth analysis can be generated once every 2 weeks. Try again in ~${remainingDays} day(s).`,
          cooldown: { lastAt, nextAllowedAt, remainingDays },
        });
      }
    }

    const windowDaysRaw = Number(req.body?.windowDays);
    const windowDays = Number.isFinite(windowDaysRaw) ? windowDaysRaw : 30;
    const safeWindowDays = Math.max(7, Math.min(180, Math.floor(windowDays)));

    const since = new Date(Date.now() - safeWindowDays * 24 * 60 * 60 * 1000);

    let [tasks, reports, diary] = await Promise.all([
      Task.find({ assignedTo: req.user.id, createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(50),
      Report.find({ intern: req.user.id, date: { $gte: since } }).sort({ date: -1 }).limit(20),
      Diary.find({ intern: req.user.id, date: { $gte: since } }).sort({ date: -1 }).limit(20),
    ]);

    // Fallback: if the time-window is too strict (no recent activity), use latest data so the report still works.
    if (!tasks.length) {
      tasks = await Task.find({ assignedTo: req.user.id }).sort({ createdAt: -1 }).limit(50);
    }
    if (!reports.length) {
      reports = await Report.find({ intern: req.user.id }).sort({ date: -1 }).limit(20);
    }
    if (!diary.length) {
      diary = await Diary.find({ intern: req.user.id }).sort({ date: -1 }).limit(20);
    }

    const normalizeStatus = (s) => String(s || '').trim().toLowerCase();
    const isCompleted = (status) => {
      const st = normalizeStatus(status);
      return st === 'completed' || st === 'done' || st === 'approved';
    };

    const completedTasks = tasks.filter(t => isCompleted(t.status));
    const inProgressTasks = tasks.filter(t => {
      const st = normalizeStatus(t.status);
      return st === 'in-progress' || st === 'in progress' || st === 'review' || st === 'testing';
    });

    const sum = (arr, pick) => arr.reduce((acc, x) => acc + (Number(pick(x)) || 0), 0);

    const metrics = {
      windowDays: safeWindowDays,
      tasks: {
        total: tasks.length,
        completed: completedTasks.length,
        inProgress: inProgressTasks.length,
        estimatedHoursTotal: sum(tasks, t => t.estimated_effort_hours),
        rewardInrCompleted: sum(completedTasks, t => t.reward_amount_in_INR),
      },
      time: {
        actualHoursCompleted: Math.round(
          completedTasks.reduce((acc, t) => acc + (((Number(t.totalActiveSeconds) || 0) / 3600)), 0) * 100
        ) / 100,
        efficiencyRatio: (() => {
          const actual = completedTasks.reduce((acc, t) => acc + (((Number(t.totalActiveSeconds) || 0) / 3600)), 0);
          const estimated = sum(completedTasks, t => t.estimated_effort_hours);
          if (!actual) return null;
          return Math.round((estimated / actual) * 100) / 100;
        })(),
      },
      reports: {
        count: reports.length,
        avgPerformanceScore:
          reports.length ? Math.round(sum(reports, r => r.performanceScore) / reports.length) : null,
        totalHoursWorked: sum(reports, r => r.hoursWorked),
      },
      diary: {
        count: diary.length,
        moods: diary.reduce((acc, d) => {
          const mood = String(d.mood || 'neutral');
          acc[mood] = (acc[mood] || 0) + 1;
          return acc;
        }, {}),
      },
    };

    // If Gemini isn't configured, still return a useful metrics-only report
    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        metrics,
        analysis: {
          summary: 'AI analysis is unavailable because GEMINI_API_KEY is not configured. Metrics are shown based on your latest tasks, diary entries, and reports.',
        },
      });
    }

    const payload = {
      metrics,
      tasks: tasks.slice(0, 25).map(t => ({
        title: t.title,
        status: t.status,
        estimated_effort_hours: t.estimated_effort_hours,
        reward_amount_in_INR: t.reward_amount_in_INR,
        createdAt: t.createdAt,
        completedAt: t.completedAt,
      })),
      reports: reports.slice(0, 12).map(r => ({
        date: r.date,
        performanceScore: r.performanceScore,
        tasksCompleted: r.tasksCompleted,
        hoursWorked: r.hoursWorked,
        skillsLearned: r.skillsLearned,
        feedback: r.feedback,
      })),
      diary: diary.slice(0, 10).map(d => ({
        date: d.date,
        mood: d.mood,
        content: String(d.content || '').slice(0, 500),
      })),
    };

    const promptText = `
You are an internship performance coach. Analyze the intern's activity for the last ${safeWindowDays} days.
Return ONLY valid JSON (no markdown, no extra text).
Schema:
{
  "overall_score": number (0-100 integer),
  "summary": string,
  "strengths": string[],
  "improvement_areas": string[],
  "next_7_days_plan": string[],
  "suggested_skills": string[],
  "risk_flags": string[]
}
If data is insufficient, be honest and keep arrays short.
Data:
${JSON.stringify(payload)}
    `.trim();

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

    const result = await model.generateContent(promptText);
    const response = await result.response;
    const text = response.text();
    const parsed = tryParseJsonObject(text);

    await User.findByIdAndUpdate(req.user.id, { $set: { internGrowthAnalysisLastAt: new Date() } });

    return res.json({
      metrics,
      analysis: parsed || { summary: text },
    });
  } catch (err) {
    console.error('Error generating intern growth analysis:', err);
    return res.status(500).json({ message: 'Failed to generate growth analysis', error: err.message });
  }
});

// Get intern notifications
app.get('/api/notifications', verifyIntern, async (req, res) => {
  try {
    const notifications = await Notification.find({ user: req.user.id })
      .sort({ date: -1 })
      .limit(20);
    
    res.json(notifications);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// Get group meetings for admin
app.get('/api/group-meetings', auth, admin, async (req, res) => {
  try {
    const meetings = await GroupMeeting.find()
      .populate('invitedInterns', 'email')
      .populate('createdBy', 'email')
      .sort({ scheduledAt: 1, createdAt: -1 });

    res.json(meetings);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Create a group meeting for interns
app.post('/api/group-meetings', auth, admin, async (req, res) => {
  try {
    const {
      title,
      description,
      meetLink,
      scheduledAt,
      durationMinutes,
      audience = 'all',
      invitedInterns = [],
    } = req.body;

    if (!title || !description || !meetLink || !scheduledAt) {
      return res.status(400).json({ message: 'Title, description, meet link and scheduled date/time are required' });
    }

    const scheduledAtValue = String(scheduledAt).trim();
    const parsedScheduledAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduledAtValue)
      ? new Date(`${scheduledAtValue}:00+05:30`)
      : new Date(scheduledAtValue);

    if (Number.isNaN(parsedScheduledAt.getTime())) {
      return res.status(400).json({ message: 'Invalid scheduled date/time' });
    }

    const normalizedAudience = audience === 'selected' ? 'selected' : 'all';
    const normalizedInvitedInterns = Array.isArray(invitedInterns)
      ? invitedInterns.filter(Boolean)
      : [];

    let targetInterns = [];
    if (normalizedAudience === 'selected') {
      if (normalizedInvitedInterns.length === 0) {
        return res.status(400).json({ message: 'Select at least one intern for a selected group meet' });
      }

      targetInterns = await User.find({
        _id: { $in: normalizedInvitedInterns },
        role: 'intern',
      }).select('email');

      if (targetInterns.length !== normalizedInvitedInterns.length) {
        return res.status(400).json({ message: 'One or more selected interns are invalid' });
      }
    } else {
      targetInterns = await User.find({ role: 'intern' }).select('email');
    }

    const meeting = new GroupMeeting({
      title: String(title).trim(),
      description: String(description).trim(),
      meetLink: String(meetLink).trim(),
      scheduledAt: parsedScheduledAt,
      durationMinutes: Number(durationMinutes) || 60,
      audience: normalizedAudience,
      invitedInterns: normalizedAudience === 'selected' ? normalizedInvitedInterns : [],
      createdBy: req.user.id,
    });

    await meeting.save();

    const meetingDate = parsedScheduledAt;
    const formattedDate = meetingDate.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const formattedTime = meetingDate.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    });

    if (targetInterns.length > 0) {
      await Notification.insertMany(
        targetInterns.map((intern) => ({
          user: intern._id,
          title: `Group Meet: ${meeting.title}`,
          message: `A group meet is scheduled on ${formattedDate} at ${formattedTime}. Join via the shared meeting link.`,
          type: 'general',
          date: meetingDate,
        }))
      );

      await Promise.all(
        targetInterns.map((intern) =>
          sendMailSafe(
            {
              from: getFromAddress('NexByte'),
              to: intern.email,
              subject: `Group Meet Scheduled: ${meeting.title}`,
              html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                  <p>Dear ${intern.email.split('@')[0]},</p>
                  <p>A group meet has been scheduled for interns.</p>
                  <ul>
                    <li><strong>Title:</strong> ${meeting.title}</li>
                    <li><strong>Date:</strong> ${formattedDate}</li>
                    <li><strong>Time:</strong> ${formattedTime}</li>
                    <li><strong>Duration:</strong> ${meeting.durationMinutes} minutes</li>
                  </ul>
                  <p><strong>Agenda:</strong> ${meeting.description}</p>
                  <p><a href="${meeting.meetLink}" target="_blank" rel="noreferrer">Join Group Meet</a></p>
                  <p>Regards,<br/>NexByte Team</p>
                </div>
              `,
            },
            'group-meeting-scheduled'
          )
        )
      );
    }

    const populatedMeeting = await GroupMeeting.findById(meeting._id)
      .populate('invitedInterns', 'email')
      .populate('createdBy', 'email');

    res.status(201).json(populatedMeeting);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Get group meetings for current intern
app.get('/api/intern/group-meetings', verifyIntern, async (req, res) => {
  try {
    const meetings = await GroupMeeting.find({
      $or: [
        { audience: 'all' },
        { audience: 'selected', invitedInterns: req.user.id },
      ],
    })
      .populate('createdBy', 'email')
      .sort({ scheduledAt: 1, createdAt: -1 });

    res.json(meetings);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Helper: send Google Meet invitation or reminder email with full meeting details to a client
async function sendClientMeetingEmail({ meeting, clientDoc, projectDoc, isReminder = false, customNote = '' }) {
  const recipientEmails = await getProjectCoClientRecipients({
    projectId: projectDoc?._id || meeting?.project,
    primaryClientDoc: clientDoc,
  });

  if (recipientEmails.length === 0) {
    return { success: false, error: 'Client has no email address' };
  }

  const meetingDate = new Date(meeting.scheduledAt);
  const formattedDate = meetingDate.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = meetingDate.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });

  const projectName = projectDoc?.projectName || clientDoc?.projectName || 'General Discussion';
  const greeting = clientDoc?.contactPerson || clientDoc?.clientName || 'Client';
  const safeCustomNote = String(customNote || '').trim();

  return sendMailSafe(
    {
      from: getFromAddress('NexByte'),
      to: recipientEmails[0],
      ...(recipientEmails.length > 1 ? { cc: recipientEmails.slice(1).join(', ') } : {}),
      subject: isReminder
        ? `Reminder: Google Meet - ${meeting.title} (${formattedDate}, ${formattedTime} IST)`
        : `Google Meet Scheduled: ${meeting.title} (${formattedDate})`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2023; max-width: 620px; margin: 0 auto; border: 1px solid #e2e5ea; border-radius: 10px; overflow: hidden; background: #ffffff;">
          <div style="background: #1f2023; color: #ffffff; padding: 20px 24px;">
            <div style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #d1d5db;">
              ${isReminder ? 'NexByte Core • Meeting Reminder' : 'NexByte Core • Client Meeting Invite'}
            </div>
            <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 700;">${meeting.title}</h2>
          </div>
          <div style="padding: 24px; line-height: 1.6;">
            <p style="margin-top: 0;">Hi <strong>${greeting}</strong>,</p>
            <p>${
              isReminder
                ? 'This is a friendly reminder for your upcoming Google Meet session with the NexByte Core team. Here are the complete meeting details:'
                : 'Your Google Meet session with the NexByte Core team has been scheduled. Here are the complete meeting details:'
            }</p>
            ${
              safeCustomNote
                ? `<div style="margin: 12px 0; padding: 12px 14px; background: #fffbeb; border-left: 4px solid #d97706; border-radius: 4px; color: #78350f;"><strong>Note:</strong> ${safeCustomNote}</div>`
                : ''
            }
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; color: #64748b; width: 34%;"><strong>Client</strong></td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">${clientDoc.clientName || greeting}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; color: #64748b;"><strong>Project</strong></td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">${projectName}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; color: #64748b;"><strong>Date</strong></td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">${formattedDate}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0; color: #64748b;"><strong>Time (IST)</strong></td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #e2e8f0;">${formattedTime} IST</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; color: #64748b;"><strong>Duration</strong></td>
                <td style="padding: 10px 14px;">${meeting.durationMinutes} minutes</td>
              </tr>
            </table>
            <div style="margin: 16px 0; padding: 14px; background: #f4f5f7; border-left: 4px solid #1f2023; border-radius: 4px;">
              <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #5e6065; margin-bottom: 4px;">Meeting Agenda / Details</div>
              <div style="white-space: pre-line; color: #1f2023;">${meeting.description}</div>
            </div>
            <div style="margin: 22px 0; text-align: center;">
              <a href="${meeting.meetLink}" target="_blank" rel="noreferrer" style="display: inline-block; background: #1f2023; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 24px; border-radius: 6px;">
                Join Google Meet
              </a>
            </div>
            <p style="font-size: 13px; color: #5e6065; word-break: break-all;">
              <strong>Direct Meet Link:</strong> <a href="${meeting.meetLink}" target="_blank" rel="noreferrer">${meeting.meetLink}</a>
            </p>
            <p style="margin-bottom: 0; font-size: 13px; color: #5e6065;">
              Regards,<br/>NexByte Core Team
            </p>
          </div>
        </div>
      `,
    },
    isReminder ? 'client-meeting-reminder' : 'client-meeting-scheduled'
  );
}

async function dispatchClientMeetingEmail(meetingId, { isReminder = false, customNote = '' } = {}) {
  const meeting = await ClientMeeting.findById(meetingId);
  if (!meeting) {
    return { status: 404, body: { message: 'Client meeting not found' } };
  }

  const [clientDoc, projectDoc] = await Promise.all([
    Client.findById(meeting.client).select('clientName contactPerson email alternateEmail projectName'),
    meeting.project ? Project.findById(meeting.project).select('projectName') : Promise.resolve(null),
  ]);

  if (!clientDoc) {
    return { status: 404, body: { message: 'Client not found' } };
  }

  const mailResult = await sendClientMeetingEmail({
    meeting,
    clientDoc,
    projectDoc,
    isReminder,
    customNote,
  });

  if (!mailResult.success) {
    return {
      status: 500,
      body: { message: mailResult.error || 'Failed to send meeting email' },
    };
  }

  meeting.emailSent = true;
  if (isReminder) {
    meeting.reminderCount = Number(meeting.reminderCount || 0) + 1;
    meeting.lastReminderSentAt = new Date();
  }
  await meeting.save();

  return {
    status: 200,
    body: {
      message: isReminder
        ? `Meeting reminder email sent to ${clientDoc.email}`
        : `Google Meet invite resent to ${clientDoc.email}`,
      emailSent: true,
      reminderCount: meeting.reminderCount || 0,
      lastReminderSentAt: meeting.lastReminderSentAt || null,
    },
  };
}

// Get all client meetings (admin)
app.get('/api/client-meetings', auth, admin, async (req, res) => {
  try {
    const meetings = await ClientMeeting.find()
      .populate('client', 'clientName contactPerson email alternateEmail projectName')
      .populate('project', 'projectName')
      .populate('createdBy', 'email')
      .sort({ scheduledAt: -1, createdAt: -1 });
    res.json(meetings);
  } catch (err) {
    console.error('Error fetching client meetings:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Create & email a Google Meet invite to a client (admin)
app.post('/api/client-meetings', auth, admin, async (req, res) => {
  try {
    const {
      client: clientId,
      project: projectId,
      title,
      description,
      meetLink,
      scheduledAt,
      durationMinutes,
    } = req.body || {};

    if (!clientId || !title || !description || !meetLink || !scheduledAt) {
      return res.status(400).json({
        message: 'Client, title, agenda details, Google Meet link, and date/time are required',
      });
    }

    const clientDoc = await Client.findById(clientId).select(
      'clientName contactPerson email alternateEmail projectName'
    );
    if (!clientDoc) {
      return res.status(404).json({ message: 'Selected client not found' });
    }

    const scheduledAtValue = String(scheduledAt).trim();
    const parsedScheduledAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduledAtValue)
      ? new Date(`${scheduledAtValue}:00+05:30`)
      : new Date(scheduledAtValue);

    if (Number.isNaN(parsedScheduledAt.getTime())) {
      return res.status(400).json({ message: 'Invalid scheduled date/time' });
    }

    let projectDoc = null;
    if (projectId) {
      projectDoc = await Project.findById(projectId).select('projectName');
    }

    const meeting = new ClientMeeting({
      client: clientDoc._id,
      ...(projectDoc ? { project: projectDoc._id } : {}),
      title: String(title).trim(),
      description: String(description).trim(),
      meetLink: String(meetLink).trim(),
      scheduledAt: parsedScheduledAt,
      durationMinutes: Number(durationMinutes) || 45,
      createdBy: req.user.id,
    });

    await meeting.save();

    const mailResult = await sendClientMeetingEmail({ meeting, clientDoc, projectDoc });
    if (mailResult.success) {
      meeting.emailSent = true;
      await meeting.save();
    }

    const populated = await ClientMeeting.findById(meeting._id)
      .populate('client', 'clientName contactPerson email alternateEmail projectName')
      .populate('project', 'projectName')
      .populate('createdBy', 'email')
      .lean();

    res.status(201).json({
      ...populated,
      emailResult: mailResult,
    });
  } catch (err) {
    console.error('Error creating client meeting:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Resend client meeting Google Meet email (admin)
app.post('/api/client-meetings/:id/resend', auth, admin, async (req, res) => {
  try {
    const result = await dispatchClientMeetingEmail(req.params.id, { isReminder: false });
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Error resending client meeting email:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Send reminder email with Google Meet link & details to client (admin)
app.post('/api/client-meetings/:id/send-reminder', auth, admin, async (req, res) => {
  try {
    const customNote = String(req.body?.note || '').trim();
    const result = await dispatchClientMeetingEmail(req.params.id, {
      isReminder: true,
      customNote,
    });
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Error sending client meeting reminder email:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Delete client meeting (admin)
app.delete('/api/client-meetings/:id', auth, admin, async (req, res) => {
  try {
    const deleted = await ClientMeeting.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Client meeting not found' });
    }
    res.json({ message: 'Client meeting deleted' });
  } catch (err) {
    console.error('Error deleting client meeting:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Get meetings for the authenticated client
app.get('/api/client/meetings', auth, client, async (req, res) => {
  try {
    const accessibleProjectIds = await getClientAccessibleProjectIds(req.user.id);
    const meetingFilter = accessibleProjectIds.length > 0
      ? { $or: [{ client: req.user.id }, { project: { $in: accessibleProjectIds } }] }
      : { client: req.user.id };
    const meetings = await ClientMeeting.find(meetingFilter)
      .populate('project', 'projectName')
      .sort({ scheduledAt: -1, createdAt: -1 });
    res.json(meetings);
  } catch (err) {
    console.error('Error fetching client portal meetings:', err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// @route   PUT api/intern/tasks/:id
// @desc    Update task status (intern only)
// @access  Private (intern)
app.put('/api/intern/tasks/:id', verifyIntern, async (req, res) => {
  try {
    const { status, prUrl, demoUrl } = req.body;
    
    console.log('DEBUG: Intern task update request:', {
      taskId: req.params.id,
      userId: req.user.id,
      status: status
    });
    
    if (!status) {
      return res.status(400).json({ message: 'Status is required' });
    }

    // Find the task and ensure it's assigned to this intern
    const task = await Task.findById(req.params.id);
    
    if (!task) {
      console.log('DEBUG: Task not found:', req.params.id);
      return res.status(404).json({ message: 'Task not found' });
    }

    console.log('DEBUG: Found task:', {
      taskId: task._id,
      assignedTo: task.assignedTo,
      userId: req.user.id,
      currentStatus: task.status
    });

    // Check if task is assigned to this intern
    if (!task.assignedTo || task.assignedTo.toString() !== req.user.id) {
      console.log('DEBUG: Access denied - task not assigned to user');
      return res.status(403).json({ message: 'Access denied. Task not assigned to you.' });
    }

    if (req.user.role !== 'admin' && isCompletedTaskStatus(status)) {
      return res.status(403).json({
        message: 'Only an admin can mark a task as completed or approved to award credits. Please submit it for review instead.',
      });
    }

    // Update the task status with timing/credit tracking
    await applyTaskStatusTransition(task, status, new Date(), req.user.id);
    if (typeof prUrl === 'string') {
      task.prUrl = prUrl.trim();
    }
    if (typeof demoUrl === 'string') {
      task.demoUrl = demoUrl.trim();
    }
    const updatedTask = await task.save();
    
    console.log('DEBUG: Task updated successfully:', updatedTask.status);

    // Populate user info for response
    await updatedTask.populate('assignedTo', 'firstName lastName email');
    await updatedTask.populate('client', 'companyName email');

    res.json(updatedTask);
  } catch (err) {
    console.error('ERROR in intern task update:', err);
    console.error('Stack trace:', err.stack);
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
});

// @route   GET api/intern/leaderboard
// @desc    Get top interns leaderboard by completed tasks and diary activity
// @access  Private (intern)
app.get('/api/intern/leaderboard', verifyIntern, async (req, res) => {
  try {
    const interns = await User.find({
      role: 'intern',
      $or: [{ internOnboardingStatus: 'approved' }, { internOnboardingStatus: { $exists: false } }],
    })
      .select('name firstName lastName email skills')
      .lean();

    const internIds = interns.map((i) => i._id);
    const [completedCounts, diaryCounts] = await Promise.all([
      Task.aggregate([
        { $match: { assignedTo: { $in: internIds }, status: { $in: ['completed', 'Done', 'approved'] } } },
        { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
      ]),
      Diary.aggregate([
        { $match: { intern: { $in: internIds } } },
        { $group: { _id: '$intern', count: { $sum: 1 } } },
      ]),
    ]);

    const taskMap = Object.fromEntries(completedCounts.map((c) => [String(c._id), c.count]));
    const diaryMap = Object.fromEntries(diaryCounts.map((c) => [String(c._id), c.count]));

    const ranked = interns
      .map((i) => {
        const idStr = String(i._id);
        const completedTasks = taskMap[idStr] || 0;
        const diaryCount = diaryMap[idStr] || 0;
        const points = completedTasks * 20 + diaryCount * 5;
        const displayName =
          i.name || [i.firstName, i.lastName].filter(Boolean).join(' ').trim() || (i.email ? i.email.split('@')[0] : 'Intern');
        return {
          _id: i._id,
          displayName,
          track: Array.isArray(i.skills) && i.skills.length > 0 ? i.skills[0] : 'Engineering',
          completedTasks,
          diaryCount,
          points,
          isMe: idStr === String(req.user.id),
        };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 8);

    return res.json(ranked);
  } catch (err) {
    console.error('Error building intern leaderboard:', err);
    return res.status(500).json({ message: 'Failed to load leaderboard' });
  }
});

// @route   POST api/intern/check-in
// @desc    Record daily intern attendance check-in and update streak
// @access  Private (intern)
app.post('/api/intern/check-in', verifyIntern, async (req, res) => {
  try {
    const intern = await User.findById(req.user.id);
    if (!intern) return res.status(404).json({ message: 'Intern not found' });

    // IST date YYYY-MM-DD
    const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const todayKey = istNow.toISOString().split('T')[0];
    const istYesterday = new Date(istNow.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayKey = istYesterday.toISOString().split('T')[0];

    const dates = Array.isArray(intern.internCheckInDates) ? intern.internCheckInDates : [];
    const alreadyCheckedIn = intern.internLastCheckInDate === todayKey || dates.includes(todayKey);

    if (alreadyCheckedIn) {
      return res.json({
        alreadyCheckedIn: true,
        message: 'Already checked in today!',
        currentStreak: intern.internCurrentStreak || 1,
        longestStreak: intern.internLongestStreak || 1,
        totalCheckIns: dates.length,
        lastCheckInDate: todayKey,
      });
    }

    const nextStreak = intern.internLastCheckInDate === yesterdayKey ? (intern.internCurrentStreak || 0) + 1 : 1;
    const nextLongest = Math.max(intern.internLongestStreak || 0, nextStreak);
    dates.push(todayKey);

    intern.internCheckInDates = dates;
    intern.internLastCheckInDate = todayKey;
    intern.internCurrentStreak = nextStreak;
    intern.internLongestStreak = nextLongest;
    await intern.save();

    return res.json({
      alreadyCheckedIn: false,
      message: `Checked in! ${nextStreak}-day streak active.`,
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      totalCheckIns: dates.length,
      lastCheckInDate: todayKey,
    });
  } catch (err) {
    console.error('Error recording intern check-in:', err);
    return res.status(500).json({ message: 'Failed to record daily check-in' });
  }
});

// --- Client Support Tickets ---
app.get('/api/client/tickets', auth, client, async (req, res) => {
  try {
    const tickets = await SupportTicket.find({ client: req.user.id }).sort({ updatedAt: -1 }).lean();
    res.json(tickets);
  } catch (err) {
    console.error('Error fetching client tickets:', err);
    res.status(500).json({ message: 'Failed to load tickets' });
  }
});

app.post('/api/client/tickets', auth, client, async (req, res) => {
  try {
    const { subject, category, priority, message } = req.body || {};
    if (!subject || !message) {
      return res.status(400).json({ message: 'Subject and initial message are required.' });
    }
    const clientDoc = await Client.findById(req.user.id).select('clientName contactPerson email');
    if (!clientDoc) return res.status(404).json({ message: 'Client not found' });

    const ticket = await SupportTicket.create({
      client: req.user.id,
      subject: String(subject).trim(),
      category: category || 'General',
      priority: priority || 'medium',
      status: 'open',
      messages: [
        {
          senderRole: 'client',
          senderName: clientDoc.contactPerson || clientDoc.clientName,
          text: String(message).trim(),
        },
      ],
    });

    res.status(201).json(ticket);
  } catch (err) {
    console.error('Error creating support ticket:', err);
    res.status(500).json({ message: 'Failed to create ticket' });
  }
});

app.post('/api/client/tickets/:id/reply', auth, async (req, res) => {
  try {
    const { text } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ message: 'Reply text is required.' });
    }

    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    const isAdminUser = req.user.role === 'admin';
    const isOwnerClient = req.user.role === 'client' && String(ticket.client) === String(req.user.id);
    if (!isAdminUser && !isOwnerClient) {
      return res.status(403).json({ message: 'Access denied' });
    }

    ticket.messages.push({
      senderRole: isAdminUser ? 'admin' : 'client',
      senderName: isAdminUser ? 'NexByte Support' : 'Client',
      text: String(text).trim(),
    });
    if (isAdminUser && ticket.status === 'open') {
      ticket.status = 'in_progress';
    }
    await ticket.save();

    const populated = await SupportTicket.findById(ticket._id).populate('client', 'clientName contactPerson email');
    res.json(populated);
  } catch (err) {
    console.error('Error replying to ticket:', err);
    res.status(500).json({ message: 'Failed to send reply' });
  }
});

app.get('/api/admin/tickets', auth, admin, async (req, res) => {
  try {
    const tickets = await SupportTicket.find()
      .populate('client', 'clientName contactPerson email projectName')
      .sort({ updatedAt: -1 })
      .lean();
    res.json(tickets);
  } catch (err) {
    console.error('Error fetching admin tickets:', err);
    res.status(500).json({ message: 'Failed to load tickets' });
  }
});

app.patch('/api/admin/tickets/:id/status', auth, admin, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['open', 'in_progress', 'resolved'].includes(status)) {
      return res.status(400).json({ message: 'Invalid ticket status' });
    }
    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true }
    ).populate('client', 'clientName contactPerson email projectName');
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    res.json(ticket);
  } catch (err) {
    console.error('Error updating ticket status:', err);
    res.status(500).json({ message: 'Failed to update ticket status' });
  }
});

// --- Engineering Blog / Insights ---
const DEFAULT_BLOG_POSTS = [
  {
    title: 'Shipping Production SaaS MVPs in 14 Days with React & Node.js',
    slug: 'shipping-production-saas-mvps-in-14-days',
    category: 'Architecture',
    excerpt: 'How NexByte structures authentication, milestone tracking, and modular REST APIs to get startups live quickly without sacrificing security.',
    content: 'Launching an MVP quickly does not mean cutting architectural corners. At NexByte Core, we pair modular Express APIs with strict role-based JWT auth, clean React component boundaries, and automated CI checks on Vercel.\n\nKey pillars of our 14-day build cycle:\n1. Day 1–2: Scope lock and AI-assisted SRS sign-off.\n2. Day 3–7: Core data models, auth, and primary user flows.\n3. Day 8–11: Payments (Razorpay/Stripe), automated emails, and Admin visibility.\n4. Day 12–14: Performance audit, staging verification, and full source code handover.',
    author: 'NexByte Architecture Team',
    tags: ['React', 'Node.js', 'MVP', 'SaaS'],
    readTime: '4 min read',
  },
  {
    title: 'Integrating Gemini AI Workflows Safely Into Business Portals',
    slug: 'integrating-gemini-ai-workflows-safely',
    category: 'AI Engineering',
    excerpt: 'Practical patterns for structured JSON outputs, deterministic fallbacks, and resume/SRS automation using Google Gemini.',
    content: 'Production AI features fail when teams treat LLM responses as guaranteed. Whenever we integrate Gemini into client or internal tools—such as automated SRS drafting or resume screening—we enforce strict output parsing and always provide a deterministic fallback.\n\nThis guarantees zero downtime even if rate limits trigger or API keys rotate, while still giving teams instant AI leverage.',
    author: 'NexByte AI Lab',
    tags: ['Gemini', 'LLM', 'Automation'],
    readTime: '5 min read',
  },
  {
    title: 'Why 100% Source Code Ownership Matters for Founders',
    slug: 'why-source-code-ownership-matters',
    category: 'Product Strategy',
    excerpt: 'Avoid agency lock-in by ensuring clean Git repositories, environment documentation, and transferable cloud infrastructure from day one.',
    content: 'Too many founders discover late that their software vendor controls the repository, hosting credentials, and deployment pipeline. Every NexByte engagement delivers clean Git history, documented .env templates, and direct repository ownership so your internal team can scale effortlessly.',
    author: 'NexByte Leadership',
    tags: ['Founders', 'Clean Code', 'Ownership'],
    readTime: '3 min read',
  },
];

app.get('/api/blogs', async (req, res) => {
  try {
    let posts = await BlogPost.find({ published: true }).sort({ createdAt: -1 }).lean();
    if (posts.length === 0) {
      await BlogPost.insertMany(DEFAULT_BLOG_POSTS);
      posts = await BlogPost.find({ published: true }).sort({ createdAt: -1 }).lean();
    }
    res.json(posts);
  } catch (err) {
    console.error('Error fetching blogs:', err);
    res.status(500).json({ message: 'Failed to load blog posts' });
  }
});

app.get('/api/admin/blogs', auth, admin, async (req, res) => {
  try {
    const posts = await BlogPost.find().sort({ createdAt: -1 }).lean();
    res.json(posts);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load blogs' });
  }
});

app.post('/api/admin/blogs', auth, admin, async (req, res) => {
  try {
    const { title, category, excerpt, content, author, tags, readTime } = req.body || {};
    if (!title || !excerpt || !content) {
      return res.status(400).json({ message: 'Title, excerpt, and content are required.' });
    }
    const baseSlug = String(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${baseSlug}-${Date.now().toString(36)}`;
    const normalizedTags = Array.isArray(tags)
      ? tags
      : String(tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    const post = await BlogPost.create({
      title: String(title).trim(),
      slug,
      category: String(category || 'Engineering').trim(),
      excerpt: String(excerpt).trim(),
      content: String(content).trim(),
      author: String(author || 'NexByte Engineering Team').trim(),
      tags: normalizedTags,
      readTime: String(readTime || '4 min read').trim(),
      published: true,
    });
    res.status(201).json(post);
  } catch (err) {
    console.error('Error creating blog post:', err);
    res.status(500).json({ message: 'Failed to publish blog post' });
  }
});

app.delete('/api/admin/blogs/:id', auth, admin, async (req, res) => {
  try {
    const deleted = await BlogPost.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Blog post not found' });
    res.json({ message: 'Blog post deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete blog post' });
  }
});

// @route   POST api/member/tasks
// @desc    Allow a member/intern/admin to create a custom task with requested credits
// @access  Private
app.post('/api/member/tasks', auth, async (req, res) => {
  try {
    const {
      title,
      description,
      credits,
      reward_amount_in_INR,
      estimated_effort_hours,
      priority,
      dueDate,
      project,
    } = req.body || {};

    if (!title || !String(title).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ message: 'Task title and description are required' });
    }

    const rawReward = reward_amount_in_INR !== undefined ? reward_amount_in_INR : credits;
    const rewardAmount = Number(rawReward || 0);
    if (!Number.isFinite(rewardAmount) || rewardAmount < 0) {
      return res.status(400).json({ message: 'Credits / reward must be a valid non-negative number' });
    }

    const effortHours = Number(estimated_effort_hours || 1);
    if (!Number.isFinite(effortHours) || effortHours <= 0) {
      return res.status(400).json({ message: 'Estimated effort hours must be greater than 0' });
    }

    const allowedPriorities = ['low', 'medium', 'high', 'Low', 'Medium', 'High'];
    const resolvedPriority = allowedPriorities.includes(priority) ? priority : 'medium';

    const newTask = new Task({
      title: String(title).trim(),
      description: String(description).trim(),
      estimated_effort_hours: effortHours,
      reward_amount_in_INR: rewardAmount,
      priority: resolvedPriority,
      status: 'pending',
      dueDate: dueDate || undefined,
      ...(project ? { project } : {}),
      assignedTo: req.user.id,
      createdBy: req.user.id,
      isCustomTask: true,
      creditsAwarded: false,
      creditsAwardedAmount: 0,
    });

    const saved = await newTask.save();
    await saved.populate('assignedTo', 'firstName lastName email');
    await saved.populate('client', 'clientName email');
    await saved.populate('project', 'projectName');
    await saved.populate('comments.user', 'firstName lastName email');

    res.status(201).json(saved);
  } catch (err) {
    console.error('Error creating custom member task:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/member/tasks/:id
// @desc    Update task status (member only)
// @access  Private (member)
app.put('/api/member/tasks/:id', auth, async (req, res) => {
  try {
    const { status, prUrl, demoUrl } = req.body || {};

    if (!status && typeof prUrl !== 'string' && typeof demoUrl !== 'string') {
      return res.status(400).json({ message: 'Status or deliverable link is required' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const isAssignedUser = task.assignedTo && task.assignedTo.toString() === req.user.id;
    if (req.user.role !== 'admin' && !isAssignedUser) {
      return res.status(403).json({ message: 'Access denied. Task not assigned to you.' });
    }

    if (status && req.user.role !== 'admin' && isCompletedTaskStatus(status)) {
      return res.status(403).json({
        message: 'Only an admin can mark a task as completed or approved to award credits. Please submit it for review instead.',
      });
    }

    if (status) {
      await applyTaskStatusTransition(task, status, new Date(), req.user.id);
    }
    if (typeof prUrl === 'string') {
      task.prUrl = prUrl.trim();
    }
    if (typeof demoUrl === 'string') {
      task.demoUrl = demoUrl.trim();
    }
    const updatedTask = await task.save();

    await updatedTask.populate('assignedTo', 'firstName lastName email');
    await updatedTask.populate('client', 'clientName email');
    await updatedTask.populate('project', 'projectName');
    await updatedTask.populate('comments.user', 'firstName lastName email');

    res.json(updatedTask);
  } catch (err) {
    console.error('ERROR in member task update:', err);
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
});

// Get resources
app.get('/api/resources', auth, async (req, res) => {
  try {
    let query = {};

    if (req.user.role === 'intern') {
      const internUser = await User.findById(req.user.id).select('role offerStatus internFeeStatus internOnboardingStatus');
      if (!isInternPanelUnlocked(internUser)) {
        const statusCode = isInternOnboardingApproved(internUser) ? 402 : 403;
        return res.status(statusCode).json({ message: getInternLockMessage(internUser) });
      }
      query = {
        $or: [
          { assignmentMode: 'all' },
          { assignmentMode: 'selected', assignedInterns: req.user.id }
        ]
      };
    }

    const resources = await Resource.find(query)
      .populate('assignedInterns', 'email')
      .sort({ createdAt: -1 })
      .limit(100);
    
    res.json(resources);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Create resource
app.post('/api/resources', auth, admin, async (req, res) => {
  try {
    const { title, description, type, url, category, difficulty, tags, assignmentMode, assignedInterns, document } = req.body;

    if (!title || !description || (!url && !document)) {
      return res.status(400).json({ message: 'Title, description and either URL or document are required' });
    }

    const normalizedTags = Array.isArray(tags)
      ? tags
      : String(tags || '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean);

    const normalizedAssignedInterns = Array.isArray(assignedInterns)
      ? assignedInterns
      : String(assignedInterns || '')
          .split(',')
          .map((internId) => internId.trim())
          .filter(Boolean);

    if (assignmentMode === 'selected') {
      if (normalizedAssignedInterns.length === 0) {
        return res.status(400).json({ message: 'Select at least one intern for targeted resources' });
      }

      const validInternCount = await User.countDocuments({
        _id: { $in: normalizedAssignedInterns },
        role: 'intern'
      });

      if (validInternCount !== normalizedAssignedInterns.length) {
        return res.status(400).json({ message: 'One or more selected interns are invalid' });
      }
    }

    const resource = new Resource({
      title: String(title).trim(),
      description: String(description).trim(),
      type,
      url: String(url || '').trim(),
      category,
      difficulty,
      tags: normalizedTags,
      assignmentMode: assignmentMode === 'selected' ? 'selected' : 'all',
      assignedInterns: assignmentMode === 'selected' ? normalizedAssignedInterns : [],
      document: document || '',
    });

    await resource.save();
    const populatedResource = await Resource.findById(resource._id).populate('assignedInterns', 'email');
    res.status(201).json(populatedResource);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Delete resource
app.delete('/api/resources/:id', auth, admin, async (req, res) => {
  try {
    const deletedResource = await Resource.findByIdAndDelete(req.params.id);
    if (!deletedResource) {
      return res.status(404).json({ message: 'Resource not found' });
    }

    res.json({ message: 'Resource deleted successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});


// Upload document for resource
app.post('/api/resources/upload-document', auth, admin, uploadDocument.single('document'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
    if (!blobToken) {
      return res.status(500).json({ message: 'BLOB_READ_WRITE_TOKEN is not configured' });
    }

    const filename = `resource_document_${crypto.randomUUID()}_${req.file.originalname}`;
    
    const blob = await put(filename, req.file.buffer, {
      access: 'public',
      token: blobToken,
    });

    res.json({ url: blob.url });
  } catch (err) {
    console.error('Document upload error:', err);
    res.status(500).json({ message: 'Failed to upload document', error: err.message });
  }
});


// Get presentation topics (admin)
app.get('/api/presentation-topics', auth, admin, async (req, res) => {
  try {
    const topics = await PresentationTopic.find()
      .populate('intern', 'email')
      .populate('assignedBy', 'email')
      .sort({ createdAt: -1 });

    res.json(topics);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Assign presentation topic to intern
app.post('/api/presentation-topics', auth, admin, async (req, res) => {
  try {
    const { internId, title, description, dueDate } = req.body;

    if (!internId || !title || !description) {
      return res.status(400).json({ message: 'Intern, title and description are required' });
    }

    const intern = await User.findOne({ _id: internId, role: 'intern' }).select('email');
    if (!intern) {
      return res.status(404).json({ message: 'Intern not found' });
    }

    const topic = new PresentationTopic({
      intern: internId,
      assignedBy: req.user.id,
      title: String(title).trim(),
      description: String(description).trim(),
      dueDate: dueDate || undefined,
    });

    await topic.save();

    await sendMailSafe(
      {
        from: getFromAddress('NexByte'),
        to: intern.email,
        subject: `Presentation Topic Assigned - ${topic.title}`,
        html: `
          <p>Dear ${intern.email.split('@')[0]},</p>
          <p>A new presentation topic has been assigned to you.</p>
          <ul>
            <li><strong>Topic:</strong> ${topic.title}</li>
            <li><strong>Description:</strong> ${topic.description}</li>
            <li><strong>Due Date:</strong> ${topic.dueDate ? new Date(topic.dueDate).toLocaleDateString('en-IN') : 'Not specified'}</li>
          </ul>
          <p>Please open your intern panel to review the topic and submit your research paper in PDF format.</p>
          <p>Regards,<br/>NexByte Team</p>
        `,
      },
      'presentation-topic-assigned'
    );

    const populatedTopic = await PresentationTopic.findById(topic._id)
      .populate('intern', 'email')
      .populate('assignedBy', 'email');

    res.status(201).json(populatedTopic);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Get presentation topics for current intern
app.get('/api/intern/presentation-topics', verifyIntern, async (req, res) => {
  try {
    const topics = await PresentationTopic.find({ intern: req.user.id })
      .populate('assignedBy', 'email')
      .sort({ createdAt: -1 });

    res.json(topics);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Submit research paper for a presentation topic
app.post('/api/intern/presentation-topics/:id/submit', verifyIntern, uploadPdf.single('researchPaper'), async (req, res) => {
  try {
    const topic = await PresentationTopic.findOne({ _id: req.params.id, intern: req.user.id })
      .populate('assignedBy', 'email')
      .populate('intern', 'email');

    if (!topic) {
      return res.status(404).json({ message: 'Presentation topic not found' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Research paper PDF is required' });
    }

    const uploadedPaper = await uploadPdfToCloudinary(req.file, 'nexbyte_presentation_paper');
    topic.researchPaperUrl = uploadedPaper.secureUrl;
    topic.researchPaperPublicId = uploadedPaper.publicId;
    topic.researchPaperOriginalName = req.file.originalname || 'research-paper.pdf';
    topic.submissionNotes = req.body.submissionNotes ? String(req.body.submissionNotes).trim() : '';
    topic.status = 'submitted';
    topic.submittedAt = new Date();
    await topic.save();

    if (topic.assignedBy?.email) {
      await sendMailSafe(
        {
          from: getFromAddress('NexByte'),
          to: topic.assignedBy.email,
          subject: `Research Paper Submitted - ${topic.title}`,
          html: `
            <p>The assigned intern has submitted a research paper.</p>
            <ul>
              <li><strong>Intern:</strong> ${topic.intern?.email || 'Intern'}</li>
              <li><strong>Topic:</strong> ${topic.title}</li>
              <li><strong>Submitted At:</strong> ${topic.submittedAt ? new Date(topic.submittedAt).toLocaleString('en-IN') : 'Now'}</li>
              <li><strong>Paper:</strong> <a href="${topic.researchPaperUrl}">Open Research Paper</a></li>
            </ul>
            ${topic.submissionNotes ? `<p><strong>Notes:</strong> ${topic.submissionNotes}</p>` : ''}
          `,
        },
        'presentation-topic-submitted'
      );
    }

    res.json(topic);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server Error' });
  }
});

// Get team members (all users except current user)
app.get('/api/team', verifyIntern, async (req, res) => {
  try {
    const teamMembers = await User.find({ 
      _id: { $ne: req.user.id },
      role: { $in: ['admin', 'client', 'member'] }
    })
      .select('firstName lastName email role')
      .sort({ lastName: 1, firstName: 1 });
    
    res.json(teamMembers);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/intern-payment/:internId
// @desc    Calculate intern payment based on type and growth
// @access  Private
app.get('/api/intern-payment/:internId', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user.id !== req.params.internId) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const intern = await User.findById(req.params.internId);
    
    if (!intern || intern.role !== 'intern') {
      return res.status(404).json({ message: 'Intern not found' });
    }

    if (intern.internType === 'free') {
      // Free intern - company gets money
      res.json({
        internType: 'free',
        paymentToIntern: 0,
        paymentToCompany: 5000, // Example amount
        description: 'Free intern - Company receives payment'
      });
    } else if (intern.internType === 'stipend') {
      // Stipend intern - intern gets money based on growth
      // Fetch intern's growth reports to calculate stipend
      const reports = await Report.find({ intern: req.params.internId });
      const avgPerformance = reports.length > 0 
        ? reports.reduce((sum, report) => sum + (report.performanceScore || 0), 0) / reports.length 
        : 0;
      
      const baseStipend = 3000;
      const performanceBonus = avgPerformance > 80 ? 2000 : avgPerformance > 60 ? 1000 : 0;
      const totalStipend = baseStipend + performanceBonus;
      
      res.json({
        internType: 'stipend',
        paymentToIntern: totalStipend,
        paymentToCompany: 0,
        avgPerformance,
        description: `Stipend intern - Intern receives ₹${totalStipend} based on performance`
      });
    } else {
      res.json({
        internType: 'unknown',
        paymentToIntern: 0,
        paymentToCompany: 0,
        description: 'Intern type not specified'
      });
    }
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   GET api/interns
// @desc    Get all interns (users with role 'intern')
// @access  Private (admin)
app.get('/api/interns', auth, admin, async (req, res) => {
  try {
    // Get all users (admins, members, and interns) for task assignment
    const users = await User.find({ 
      role: { $in: ['admin', 'intern', 'user', 'member'] } // Include all roles that can be assigned tasks
    })
      .select('-password')
      .sort({ createdAt: -1 });
    
    // Add name field for frontend compatibility
    const usersWithName = users.map(user => ({
      ...user.toObject(),
      name: user.email.split('@')[0] // Use email prefix as name
    }));
    
    console.log('Found users for assignment:', usersWithName.length); // Debug log
    res.json(usersWithName);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});




// @route   PUT api/tasks/:id/status
// @desc    Update task status
// @access  Private (admin)
app.put('/api/tasks/:id/status', auth, admin, async (req, res) => {
  try {
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ message: 'Status is required' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    await applyTaskStatusTransition(task, status, new Date(), req.user.id, { trackAdminRevert: true });
    const updatedTask = await task.save();
    await updatedTask.populate('assignedTo', 'email');
    
    if (!updatedTask) {
      return res.status(404).json({ message: 'Task not found' });
    }
    
    // Add name field for frontend compatibility
    if (updatedTask.assignedTo) {
      updatedTask.assignedTo.name = updatedTask.assignedTo.email.split('@')[0];
    }
    
    res.json(updatedTask);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/credit-payout-config
// @desc    Get active performance-based credit payout formula configuration
// @access  Private (authenticated users)
app.get('/api/credit-payout-config', auth, async (req, res) => {
  try {
    const config = await getOrCreatePayoutConfig();
    res.json(config);
  } catch (err) {
    console.error('Error loading credit payout config:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   PUT api/admin/credit-payout-config
// @desc    Update performance-based credit payout calculation formula (admin only)
// @access  Private (admin)
app.put('/api/admin/credit-payout-config', auth, admin, async (req, res) => {
  try {
    const {
      mode = 'percentage',
      creditRateInINR = 1,
      minMultiplierPercent = 0,
      maxMultiplierPercent = 100,
      tiers,
    } = req.body || {};

    if (!['percentage', 'tiers'].includes(mode)) {
      return res.status(400).json({ message: 'Invalid calculation mode. Use percentage or tiers.' });
    }

    const parsedRate = Number(creditRateInINR);
    const parsedMin = Number(minMultiplierPercent);
    const parsedMax = Number(maxMultiplierPercent);

    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      return res.status(400).json({ message: 'Credit rate in INR must be a non-negative number' });
    }
    if (!Number.isFinite(parsedMin) || parsedMin < 0 || parsedMin > 300) {
      return res.status(400).json({ message: 'Minimum payout multiplier % must be between 0 and 300' });
    }
    if (!Number.isFinite(parsedMax) || parsedMax < parsedMin || parsedMax > 300) {
      return res.status(400).json({ message: 'Maximum payout multiplier % must be >= minimum and <= 300' });
    }

    const currentConfig = await getOrCreatePayoutConfig();
    let sanitizedTiers = currentConfig.tiers;
    if (Array.isArray(tiers)) {
      if (tiers.length === 0) {
        return res.status(400).json({ message: 'At least one performance tier is required' });
      }
      sanitizedTiers = tiers
        .map((t) => ({
          minScore: Math.max(0, Math.min(150, Number(t?.minScore) || 0)),
          multiplierPercent: Math.max(0, Math.min(300, Number(t?.multiplierPercent) || 0)),
          label: String(t?.label || '').trim() || 'Tier',
        }))
        .sort((a, b) => b.minScore - a.minScore);
    }

    const updated = await CreditPayoutConfig.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          mode,
          creditRateInINR: parsedRate,
          minMultiplierPercent: parsedMin,
          maxMultiplierPercent: parsedMax,
          tiers: sanitizedTiers,
          updatedBy: req.user.id,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    res.json({
      mode: updated.mode,
      creditRateInINR: updated.creditRateInINR,
      minMultiplierPercent: updated.minMultiplierPercent,
      maxMultiplierPercent: updated.maxMultiplierPercent,
      tiers: updated.tiers,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error('Error saving credit payout config:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/admin/users/:userId/credits
// @desc    Adjust or redeem credits for a member/intern (admin only)
// @access  Private (admin)
app.post('/api/admin/users/:userId/credits', auth, admin, async (req, res) => {
  try {
    const { amount, type = 'adjustment', reason } = req.body || {};
    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount === 0) {
      return res.status(400).json({ message: 'A non-zero credit amount is required' });
    }
    if (!['adjustment', 'redeemed'].includes(type)) {
      return res.status(400).json({ message: 'Invalid credit type. Use adjustment or redeemed.' });
    }

    const user = await User.findById(req.params.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [userTasks, payoutConfig] = await Promise.all([
      Task.find({ assignedTo: user._id })
        .select('assignedTo status priority dueDate completedAt inProgressOverdueNotifyCount reopenCount estimated_effort_hours totalActiveSeconds lastStatusChangedAt startedAt')
        .lean(),
      getOrCreatePayoutConfig(),
    ]);

    const perfMetricsBefore = calculateMemberPerformance(user, userTasks, payoutConfig);

    const delta = type === 'redeemed' ? -Math.abs(numericAmount) : numericAmount;
    const currentCredits = Number(user.credits || 0);
    const nextCredits = Math.max(0, currentCredits + delta);
    const appliedDelta = nextCredits - currentCredits;

    if (appliedDelta === 0 && type === 'redeemed') {
      return res.status(400).json({ message: 'User has no unpaid credits to mark as paid' });
    }

    user.credits = nextCredits;
    let payoutAmountInINR;
    let performanceScoreAtPayout;

    if (type === 'redeemed') {
      if (!perfMetricsBefore.isEligibleForPayout) {
        return res.status(400).json({
          message: `Credits are not payable: member performance (${perfMetricsBefore.performanceScore}%) must be >= ${perfMetricsBefore.minThresholdPercent}%.`,
        });
      }
      const settledCredits = Math.abs(appliedDelta);
      const rate = Math.max(0, Number(payoutConfig.creditRateInINR ?? 1));
      const multiplier = Math.max(0, Number(perfMetricsBefore.multiplierPercent || 0));
      payoutAmountInINR = Math.round(settledCredits * rate * (multiplier / 100));
      performanceScoreAtPayout = perfMetricsBefore.performanceScore;

      user.paidCredits = Number(user.paidCredits || 0) + settledCredits;
      user.paidAmountInINR = Number(user.paidAmountInINR || 0) + payoutAmountInINR;
    }

    const defaultReason =
      type === 'redeemed'
        ? `Credits marked as Paid (${perfMetricsBefore.performanceScore}% perf -> ${perfMetricsBefore.multiplierPercent}% payout = ₹${payoutAmountInINR})`
        : 'Manual adjustment by admin';

    user.creditHistory = user.creditHistory || [];
    user.creditHistory.push({
      amount: appliedDelta,
      type,
      reason: String(reason || defaultReason).trim(),
      payoutAmountInINR,
      performanceScore: performanceScoreAtPayout,
      createdBy: req.user.id,
      date: new Date(),
    });

    await user.save();
    const savedUser = await User.findById(user._id).select('-password').lean();
    savedUser.performanceMetrics = calculateMemberPerformance(savedUser, userTasks, payoutConfig);
    res.json(savedUser);
  } catch (err) {
    console.error('Error adjusting user credits:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});



// @route   DELETE api/tasks/bulk-delete
// @desc    Bulk delete tasks
// @access  Private (admin)
app.delete('/api/tasks/bulk-delete', auth, admin, async (req, res) => {
  try {
    const { taskIds } = req.body;
    
    await Task.deleteMany({ _id: { $in: taskIds } });
    
    res.json({ message: 'Tasks deleted successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/projects/:projectId/tasks
// @desc    Get all tasks for a specific project
// @access  Private (admin)
app.get('/api/projects/:projectId/tasks', auth, admin, async (req, res) => {
  try {
    const { projectId } = req.params;
    console.log('Fetching tasks for projectId:', projectId); // Debug log
    
    // First check if any tasks exist at all
    const allTasks = await Task.find({});
    console.log('Total tasks in database:', allTasks.length); // Debug log
    
    const tasks = await Task.find({ project: projectId })
      .populate('assignedTo', 'email')
      .sort({ createdAt: -1 });
    
    console.log('Found tasks for project:', tasks.length); // Debug log
    
    // Add name field for frontend compatibility
    const tasksWithNames = tasks.map(task => {
      if (task.assignedTo) {
        task.assignedTo.name = task.assignedTo.email.split('@')[0];
      }
      return task;
    });
    
    console.log('Sending tasks:', tasksWithNames); // Debug log
    res.json(tasksWithNames);
  } catch (err) {
    console.error('Error fetching tasks:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/projects/:projectId/tasks
// @desc    Create a new task for a project
// @access  Private (admin)
app.post('/api/projects/:projectId/tasks', auth, admin, async (req, res) => {
  try {
    const { projectId } = req.params;
    const { title, description, priority, dueDate, assignedTo, status, estimated_effort_hours, reward_amount_in_INR } = req.body;
    
    console.log('Creating task with data:', { title, description, projectId }); // Debug log
    
    const newTask = new Task({
      title, // Fixed: use 'title' instead of 'task_title'
      description, // Fixed: use 'description' instead of 'task_description'
      priority,
      dueDate,
      assignedTo,
      status,
      estimated_effort_hours: estimated_effort_hours || 8, // Default 8 hours
      reward_amount_in_INR: reward_amount_in_INR ?? 500, // Default 500 INR only if undefined
      project: projectId
    });
    
    await newTask.save();
    await sendTaskAssignmentEmail(newTask, { isNewTask: true });
    console.log('Task saved successfully:', newTask._id); // Debug log
    
    const populatedTask = await Task.findById(newTask._id)
      .populate('assignedTo', 'email');
    
    // Add name field for frontend compatibility
    if (populatedTask.assignedTo) {
      populatedTask.assignedTo.name = populatedTask.assignedTo.email.split('@')[0];
    }
    
    res.json(populatedTask);
  } catch (err) {
    console.error('Error creating task:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   DELETE api/tasks/:id
// @desc    Delete a single task
// @access  Private (admin)
app.delete('/api/tasks/:id', auth, admin, async (req, res) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// Use internship routes
app.use('/api/internship', internshipRoutes);

// =========================
// Internship & Certificate APIs (secured)
// =========================

// Helper to generate human-friendly certificate IDs
const generateCertificateId = () => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NBINT-${ts}-${rand}`;
};

// @route   POST api/internships
// @desc    Create a new internship for an intern (admin only)
// @access  Private (admin)
app.post('/api/internships', auth, admin, async (req, res) => {
  try {
    const { internId, internshipTitle, startDate, endDate, applicationId } = req.body;

    if (!internId || !internshipTitle || !startDate) {
      return res.status(400).json({ message: 'internId, internshipTitle and startDate are required' });
    }

    const intern = await User.findById(internId);
    if (!intern || intern.role !== 'intern') {
      return res.status(404).json({ message: 'Intern not found' });
    }

    const internship = await Internship.create({
      intern: internId,
      internshipTitle,
      startDate,
      endDate,
      application: applicationId || null,
      status: 'in_progress',
    });

    intern.internshipStatus = 'in_progress';
    intern.currentInternship = internship._id;
    if (!intern.internshipStartDate) {
      intern.internshipStartDate = startDate;
    }
    if (endDate && !intern.internshipEndDate) {
      intern.internshipEndDate = endDate;
    }
    await intern.save();

    res.status(201).json(internship);
  } catch (err) {
    console.error('Error creating internship:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST api/internships/:id/complete
// @desc    Mark internship as completed and generate certificate
// @access  Private (admin)
app.post('/api/internships/:id/complete', auth, admin, async (req, res) => {
  try {
    const { id } = req.params;
    const { endDate } = req.body;

    const internship = await Internship.findById(id).populate('intern');
    if (!internship) {
      return res.status(404).json({ message: 'Internship not found' });
    }

    if (internship.status === 'completed' && internship.certificate) {
      const existingCert = await Certificate.findById(internship.certificate);
      return res.json(existingCert);
    }

    internship.status = 'completed';
    if (endDate) {
      internship.endDate = endDate;
    } else if (!internship.endDate) {
      internship.endDate = new Date();
    }

    const intern = internship.intern;
    const internName = `${intern.firstName || ''} ${intern.lastName || ''}`.trim() || intern.email;

    const certificateId = generateCertificateId();
    const certificateUrl = `/certificate/${certificateId}`;
    const payload = {
      internName,
      internshipTitle: internship.internshipTitle,
      startDate: internship.startDate,
      endDate: internship.endDate,
      certificateId,
    };

    const encryptedData = encryptCertificateData(payload);

    const certificate = await Certificate.create({
      intern: intern._id,
      internship: internship._id,
      certificateId,
      certificateUrl,
      encryptedData,
    });

    internship.certificate = certificate._id;
    await internship.save();

    intern.internshipStatus = 'completed';
    intern.currentInternship = internship._id;
    intern.internshipEndDate = internship.endDate;
    await intern.save();

    // AUTO-NOTIFY INTERN ABOUT COMPLETION
    try {
      const publicBaseUrl = String(process.env.PUBLIC_APP_URL || '').replace(/\/$/, '');
      const certificateLink = publicBaseUrl ? `${publicBaseUrl}${certificateUrl}` : certificateUrl;

      const mailOptions = {
        from: getFromAddress('NexByte'),
        to: intern.email,
        subject: '🎉 Congratulations on Completing Your Internship! - NexByte',
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <h2>Congratulations, ${internName}!</h2>
            <p>We are thrilled to inform you that you have successfully completed your internship as <strong>${internship.internshipTitle}</strong> at NexByte Core.</p>
            <p>Your hard work and contributions have been greatly appreciated.</p>
            <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0; border: 1px solid #dee2e6;">
              <p style="margin: 0;"><strong>Certificate ID:</strong> ${certificateId}</p>
              <p style="margin: 5px 0 0 0;">Certificate Link: <a href="${certificateLink}">${certificateLink}</a></p>
              <p style="margin: 5px 0 0 0;">You can also view and download your digital certificate from your intern dashboard.</p>
            </div>
            <p>We wish you all the best for your future career. Feel free to stay in touch!</p>
            <p>Regards,<br/>The NexByte Core Team</p>
          </div>
        `,
      };
      
      const result = await sendMailSafe(mailOptions, 'internship-completion');
      if (result.success) console.log('Completion email sent to:', intern.email);
    } catch (emailError) {
      console.error('Error sending completion email:', emailError);
    }

    res.status(201).json(certificate);
  } catch (err) {
    console.error('Error completing internship / generating certificate:', err);
    res.status(500).json({ message: 'Server error' });
  }
});



// @route   GET api/internships/me
// @desc    Get current intern's internship & certificate
// @access  Private (intern)
app.get('/api/internships/me', verifyIntern, async (req, res) => {
  try {
    const internUser = await User.findById(req.user.id).select('currentInternship');

    let internship = null;
    if (internUser?.currentInternship) {
      internship = await Internship.findById(internUser.currentInternship).populate('certificate');
      if (internship && internship.intern.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Access denied' });
      }
    }

    if (!internship) {
      internship = await Internship.findOne({ intern: req.user.id })
        .sort({ createdAt: -1 })
        .populate('certificate');
    }

    if (!internship) {
      return res.status(404).json({ message: 'Internship not found' });
    }

    let certificate = null;
    let certificateData = null;
    if (internship.certificate && internship.certificate.encryptedData) {
      certificate = internship.certificate;
      try {
        certificateData = decryptCertificateData(certificate.encryptedData);
      } catch (e) {
        console.error('Failed to decrypt certificate data:', e);
      }
    }

    res.json({
      internship,
      certificate,
      certificateData,
    });
  } catch (err) {
    console.error('Error fetching intern internship:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/certificates/me
// @desc    Get all certificates for logged-in intern
// @access  Private (intern)
app.get('/api/certificates/me', verifyIntern, async (req, res) => {
  try {
    const certificates = await Certificate.find({ intern: req.user.id }).sort({ issuedAt: -1 });
    const result = certificates.map(c => {
      let data = null;
      try {
        data = decryptCertificateData(c.encryptedData);
      } catch (e) {
        console.error('Failed to decrypt certificate data for', c._id, e);
      }
      return { certificate: c, data };
    });
    res.json(result);
  } catch (err) {
    console.error('Error fetching certificates:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET api/certificates/:certificateId
// @desc    Get a single certificate by public certificateId
// @access  Private (admin or owning intern)
app.get('/api/certificates/:certificateId', auth, async (req, res) => {
  try {
    const cert = await Certificate.findOne({ certificateId: req.params.certificateId }).populate('intern');
    if (!cert) {
      return res.status(404).json({ message: 'Certificate not found' });
    }

    if (req.user.role !== 'admin' && cert.intern._id.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' });
    }

    let data = null;
    try {
      data = decryptCertificateData(cert.encryptedData);
    } catch (e) {
      console.error('Failed to decrypt certificate data:', e);
    }

    res.json({ certificate: cert, data });
  } catch (err) {
    console.error('Error fetching certificate:', err);
    res.status(500).json({ message: 'Server error' });
  }
});
// --- New Projects & Bills Endpoints for Multiple Projects Feature ---
app.get('/api/clients/:clientId/projects', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user.id !== req.params.clientId) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const projects = await Project.find(clientProjectFilter(req.params.clientId))
      .populate('associatedClient', 'clientName projectName email')
      .populate('associatedClients', 'clientName projectName email')
      .sort({ createdAt: -1 });
    res.json(projects);
  } catch (err) {
    console.error('Error fetching client projects:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

app.put('/api/projects/:id/milestone', auth, admin, async (req, res) => {
  try {
    const { milestone } = req.body;
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found' });
    
    project.milestone = milestone;
    project.milestoneHistory.push({ milestone });
    await project.save();
    res.json(project);
  } catch (err) {
    console.error('Error updating milestone:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

const uploadVercel = multer({ storage: multer.memoryStorage() });

app.post('/api/projects/:id/srs', auth, admin, uploadVercel.single('srsFile'), async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found' });
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const blob = await put(req.file.originalname, req.file.buffer, {
      access: 'public',
    });

    project.srsDocument = blob.url;
    await project.save();
    res.json(project);
  } catch (err) {
    console.error('Error uploading SRS:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/bills/:id/upload', auth, admin, uploadVercel.single('invoiceFile'), async (req, res) => {
  try {
    const bill = await Bill.findById(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Bill not found' });
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const blob = await put(req.file.originalname, req.file.buffer, {
      access: 'public',
    });

    bill.invoiceFile = blob.url;
    await bill.save();
    res.json(bill);
  } catch (err) {
    console.error('Error uploading invoice:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = app;
// Fallback error handler (keeps responses JSON for the frontend)
app.use((err, req, res, next) => {
  console.error('Unhandled express error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ message: 'Server error', error: err?.message || String(err) });
});

if (process.env.NODE_ENV !== 'production') {
  const port = process.env.PORT || 3001;
  app.listen(port, () => console.log(`Server listening on port ${port}`));
}









