import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import '../components/Form.css';
import './Auth.css';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [mode, setMode] = useState('link'); // 'link' or 'temp'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const endpoint = mode === 'link' ? '/api/request-password-reset' : '/api/forgot-password';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSuccess(data.message || 'Check your email for password reset instructions.');
      } else {
        setError(data.message || 'Could not process reset request.');
      }
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-header">
          <span className="auth-badge">Account Recovery</span>
          <h1>Forgot Password</h1>
          <p className="auth-subtitle">Enter your registered email to reset your password</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="reset-email" className="form-label">Email Address</label>
            <input
              type="email"
              id="reset-email"
              className="form-control"
              placeholder="you@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
            <button
              type="button"
              className={`btn ${mode === 'link' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, fontSize: '0.84rem' }}
              onClick={() => setMode('link')}
            >
              Send Reset Link
            </button>
            <button
              type="button"
              className={`btn ${mode === 'temp' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, fontSize: '0.84rem' }}
              onClick={() => setMode('temp')}
            >
              Send Temp Password
            </button>
          </div>

          {error && <div className="alert-box error"><p>{error}</p></div>}
          {success && <div className="alert-box success"><p>{success}</p></div>}

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'Sending...' : mode === 'link' ? 'Email Reset Link' : 'Email Temporary Password'}
          </button>
        </form>

        <p className="switch-auth" style={{ marginTop: '16px' }}>
          Remember your password? <Link to="/login">Back to Login</Link>
        </p>
      </div>
    </div>
  );
};

export default ForgotPassword;
