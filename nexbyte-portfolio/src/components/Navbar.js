import React, { useState, useContext, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { FaBell } from 'react-icons/fa';
import { AuthContext } from '../context/AuthContext';
import './Navbar.css';

const Navbar = () => {
  const {
    isAdmin,
    isClient,
    isIntern,
    user,
    setIsAdmin,
    setIsClient,
    setIsIntern,
    setUser,
    logout,
  } = useContext(AuthContext);
  const [isNavCollapsed, setIsNavCollapsed] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const navigate = useNavigate();
  const handleNavCollapse = () => setIsNavCollapsed(!isNavCollapsed);
  const closeNav = () => {
    setIsNavCollapsed(true);
    setNotifOpen(false);
  };

  const loggedIn = Boolean(user || isAdmin || isClient || isIntern);

  useEffect(() => {
    if (!loggedIn) {
      setNotifications([]);
      return;
    }
    let active = true;
    const fetchNotifs = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        const res = await fetch('/api/user/notifications', {
          headers: { 'x-auth-token': token },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.items)) {
          setNotifications(data.items);
        }
      } catch (e) {
        // Silent fallback
      }
    };
    fetchNotifs();
    return () => {
      active = false;
    };
  }, [loggedIn, user?.role]);

  const handleLogout = () => {
    if (typeof logout === 'function') {
      logout();
    } else {
      localStorage.removeItem('token');
      setIsAdmin?.(false);
      setIsClient?.(false);
      setIsIntern?.(false);
      setUser?.(null);
    }
    setIsNavCollapsed(true);
    setNotifOpen(false);
    navigate('/');
  };

  return (
    <header className="header">
      <nav className="navbar">
        <NavLink className="nav-logo" to="/" onClick={closeNav} aria-label="Nexbyte Core Home">
          <img src="/nexbyte-logo.png" alt="Nexbyte Core" className="nav-logo-img" />
        </NavLink>
        <div className={`nav-menu ${!isNavCollapsed ? 'show' : ''}`}>
          <NavLink className="nav-link" to="/" end onClick={closeNav}>Home</NavLink>
          <NavLink className="nav-link" to="/about" onClick={closeNav}>About</NavLink>
          <NavLink className="nav-link" to="/services" onClick={closeNav}>Services</NavLink>
          <NavLink className="nav-link" to="/blog" onClick={closeNav}>Blog</NavLink>
          <NavLink className="nav-link" to="/contact" onClick={closeNav}>Contact</NavLink>
          {isAdmin && <NavLink className="nav-link" to="/admin" onClick={closeNav}>Admin</NavLink>}
          {isClient && <NavLink className="nav-link" to="/client-panel" onClick={closeNav}>Client Panel</NavLink>}
          {isIntern && <NavLink className="nav-link" to="/intern-panel" onClick={closeNav}>Intern Panel</NavLink>}
          {user?.role === 'member' && <NavLink className="nav-link" to="/member" onClick={closeNav}>Member</NavLink>}

          <div style={{ flexGrow: 1 }}></div>

          {loggedIn ? (
            <>
              <div className="nav-notif-wrapper">
                <button
                  type="button"
                  className="nav-notif-btn"
                  aria-label="Notifications"
                  onClick={() => setNotifOpen((prev) => !prev)}
                >
                  <FaBell />
                  {notifications.length > 0 && (
                    <span className="nav-notif-badge">{notifications.length}</span>
                  )}
                </button>
                {notifOpen && (
                  <div className="nav-notif-dropdown">
                    <div className="nav-notif-header">Notifications</div>
                    {notifications.length > 0 ? (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="nav-notif-item"
                          onClick={() => {
                            setNotifOpen(false);
                            setIsNavCollapsed(true);
                            if (n.link) navigate(n.link);
                          }}
                        >
                          <strong>{n.title}</strong>
                          <span>{n.message}</span>
                        </button>
                      ))
                    ) : (
                      <div className="nav-notif-empty">You are all caught up!</div>
                    )}
                  </div>
                )}
              </div>
              <NavLink className="nav-link" to="/profile" onClick={closeNav}>Profile</NavLink>
              <button className="nav-link nav-link-button" onClick={handleLogout}>Logout</button>
            </>
          ) : (
            <>
              <NavLink className="nav-link nav-link-button" to="/login" onClick={closeNav}>Login</NavLink>
              <NavLink className="nav-link nav-link-button btn-primary" to="/signup" onClick={closeNav}>Sign Up</NavLink>
            </>
          )}
        </div>
        <button className={`nav-toggler ${!isNavCollapsed ? 'active' : ''}`} type="button" onClick={handleNavCollapse}>
          <span className="toggler-icon"></span>
          <span className="toggler-icon"></span>
          <span className="toggler-icon"></span>
        </button>
      </nav>
    </header>
  );
};

export default Navbar;
