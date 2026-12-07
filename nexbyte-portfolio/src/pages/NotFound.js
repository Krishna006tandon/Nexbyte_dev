import React from 'react';
import { Link } from 'react-router-dom';

const NotFound = () => {
  return (
    <div
      style={{
        minHeight: '72vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
        color: '#e2e8f0',
      }}
    >
      <span
        style={{
          fontSize: '0.85rem',
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          padding: '6px 14px',
          borderRadius: '999px',
          background: 'rgba(56, 189, 248, 0.14)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          color: '#38bdf8',
          marginBottom: '1rem',
        }}
      >
        Error 404
      </span>
      <h1 style={{ fontSize: '2.5rem', marginBottom: '0.6rem' }}>Page Not Found</h1>
      <p style={{ maxWidth: '480px', color: '#94a3b8', marginBottom: '1.75rem' }}>
        The page you are looking for does not exist or may have been moved. Return to the main site or reach out to our team.
      </p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link
          to="/"
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            background: '#38bdf8',
            color: '#0f172a',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Go to Home
        </Link>
        <Link
          to="/contact"
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            color: '#e2e8f0',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Contact Us
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
