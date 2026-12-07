import React, { useState, useContext } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import '../components/Form.css';
import './Auth.css';
// import HomeSidebar from '../components/HomeSidebar'; // Import the sidebar
import '../components/HomeSidebar.css';

const Login = () => {
  const { setIsAdmin, setIsClient, setIsIntern, fetchUser } = useContext(AuthContext);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const contentType = res.headers?.get?.('content-type') || '';
      const rawText = typeof res.text === 'function' ? await res.text() : null;
      const data =
        rawText != null
          ? (contentType.includes('application/json')
              ? JSON.parse(rawText || '{}')
              : { message: rawText || 'Server returned a non-JSON response.' })
          : (typeof res.json === 'function'
              ? await res.json()
              : { message: 'Server returned an unreadable response.' });

      if (res.ok) {
        localStorage.setItem('token', data.token);

        setIsAdmin(false);
        setIsClient(false);
        setIsIntern(false);

        await fetchUser();

        // Route based on role
        if (data.role === 'admin') {
          setIsAdmin(true);
          navigate('/admin');
        } else if (data.role === 'client') {
          setIsClient(true);
          navigate('/client-panel');
        } else if (data.role === 'intern') {
          setIsIntern(true);
          navigate('/intern-panel');
        } else if (data.role === 'member') {
          navigate('/member');
        } else {
          navigate('/');
        }
      } else {
        setError(data.message || 'Login failed. Please check your credentials.');
      }
    } catch (err) {
      console.error(err);
      setError('An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <h1>Login</h1>
        <form onSubmit={handleLogin}>
          <div className="form-group">
            <label htmlFor="email" className="form-label">Email</label>
            <input
              type="email"
              id="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="password" className="form-label">Password</label>
            <input
              type="password"
              id="password"
              className="form-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="error-message">{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            <Link to="/forgot-password" style={{ fontSize: '0.88rem', color: '#38bdf8' }}>
              Forgot Password?
            </Link>
          </div>
          <button type="submit" className="btn btn-primary" style={{width: '100%'}} disabled={loading}>
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>
        <p className="switch-auth" style={{ marginTop: '16px', textAlign: 'center' }}>
          Don't have an account? <Link to="/signup">Create Account</Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
