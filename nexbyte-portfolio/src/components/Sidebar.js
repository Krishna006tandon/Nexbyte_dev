import React, { useContext } from 'react';
import { NavLink } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import './Sidebar.css';

const Sidebar = () => {
  const { user } = useContext(AuthContext);

  const links = [
    { to: "/admin", text: "Dashboard" },
    { to: "/admin/billing", text: "Billing" },
    { to: "/admin/clients", text: "Clients" },
    { to: "/admin/projects", text: "Projects" },
    { to: "/admin/invoice-generator", text: "Invoice Generator" },
    { to: "/admin/client-meetings", text: "Client Meetings" },
    { to: "/admin/group-meetings", text: "Group Meetings" },
    { to: "/admin/presentation-topics", text: "Presentation Topics" },
    { to: "/admin/resources", text: "Resources" },
    { to: "/admin/messages", text: "Client Messages" },
    { to: "/admin/contacts", text: "Contact Messages" },
    { to: "/admin/leads", text: "Leads CRM" },
    { to: "/admin/tickets", text: "Support Tickets" },
    { to: "/admin/blogs", text: "Blog Posts" },
    { to: "/admin/members", text: "Members" },
    { to: "/admin/microprojects", text: "Microprojects" },
    { to: "/admin/reports", text: "User Reports" },
    { to: "/admin/srs-generator", text: "SRS Generator" },
    { to: "/admin/tasks", text: "Task Generator" },
    { to: "/admin/task-management", text: "Task Management" },
    { to: "/admin/task-monitoring", text: "Task Monitoring" },
    { to: "/admin/internship-dashboard", text: "Internship Dashboard" },
    { to: "/admin/application-list", text: "Application List" },
    { to: "/admin/email-automation", text: "Email Automation" },
    { to: "/admin/about-us", text: "About Us" },
    { to: "/admin/role-management", text: "Role Management" },
    { to: "/admin/certificates", text: "Certificates" },
    ];

  

  links.sort((a, b) => a.text.localeCompare(b.text));

  return (
    <div className="sidebar">
      {user && (
        <div className="sidebar-profile">
          
          <div className="sidebar-profile-info">
            <span>{user.email}</span>
            <span>Credits: {user.credits}</span>
          </div>
        </div>
      )}
      <ul>
        {links.map(link => (
          <li key={link.to}><NavLink to={link.to}>{link.text}</NavLink></li>
        ))}
      </ul>
    </div>
  );
};

export default Sidebar;


