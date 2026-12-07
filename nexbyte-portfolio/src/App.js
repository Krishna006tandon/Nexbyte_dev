import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import About from './pages/About';
import Services from './pages/Services';
import Contact from './pages/Contact';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Internship from './pages/Internship';
import NotFound from './pages/NotFound';
import ProtectedRoute from './components/ProtectedRoute';

import { SrsProvider } from './context/SrsContext';
import { AuthProvider } from './context/AuthContext';

import './App.css';

import MainLayout from './components/MainLayout';

const Projects = lazy(() => import('./pages/Projects'));
const Blog = lazy(() => import('./pages/Blog'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Profile = lazy(() => import('./pages/Profile'));
const Settings = lazy(() => import('./pages/Settings'));
const Admin = lazy(() => import('./pages/Admin'));
const ClientPanel = lazy(() => import('./pages/ClientPanel'));
const TaskDetailPage = lazy(() => import('./pages/TaskDetailPage'));
const Member = lazy(() => import('./pages/Member'));
const InternPanel = lazy(() => import('./pages/InternPanel'));
const SrsGenerator = lazy(() => import('./pages/SrsGenerator'));
const CertificatePage = lazy(() => import('./pages/CertificatePage'));
const VerifyPortal = lazy(() => import('./pages/VerifyPortal'));

function App() {
  return (
    <HelmetProvider>
      <AuthProvider>
        <Router>
          <div className="app-container">
            <Navbar />
            <main className="main-content">
              <SrsProvider>
                <Suspense
                  fallback={
                    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                      Loading...
                    </div>
                  }
                >
                  <Routes>
                    <Route element={<MainLayout />}>
                      <Route path="/" element={<Home />} />
                      <Route path="/about" element={<About />} />
                      <Route path="/services" element={<Services />} />
                      <Route path="/projects" element={<Projects />} />
                      <Route path="/blog" element={<Blog />} />
                      <Route path="/contact" element={<Contact />} />
                      <Route path="/login" element={<Login />} />
                      <Route path="/internship" element={<Internship />} />
                    </Route>
                    <Route path="/signup" element={<Signup />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    <Route path="/reset-password/:token" element={<ResetPassword />} />
                    <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                    <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                    <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                    <Route path="/admin/*" element={<ProtectedRoute allowedRoles={['admin']}><Admin /></ProtectedRoute>} />
                    <Route path="/client-panel" element={<ProtectedRoute allowedRoles={['client']}><ClientPanel /></ProtectedRoute>} />
                    <Route path="/intern-panel" element={<ProtectedRoute allowedRoles={['intern']}><InternPanel /></ProtectedRoute>} />
                    <Route path="/admin/task/:taskId" element={<ProtectedRoute allowedRoles={['admin', 'intern', 'member']}><TaskDetailPage /></ProtectedRoute>} />
                    <Route path="/srs-generator" element={<ProtectedRoute><SrsGenerator /></ProtectedRoute>} />
                    <Route path="/member" element={<ProtectedRoute allowedRoles={['member', 'admin']}><Member /></ProtectedRoute>} />
                    <Route path="/verify" element={<VerifyPortal />} />
                    <Route path="/certificate/:certificateId" element={<CertificatePage />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </SrsProvider>
            </main>
            <Footer />
          </div>
        </Router>
      </AuthProvider>
    </HelmetProvider>
  );
}

export default App;

