import React from 'react';
import { Outlet } from 'react-router-dom';
import HomeSidebar from './HomeSidebar';
import AiCopilot from './AiCopilot';
import './MainLayout.css';

const MainLayout = () => {
  return (
    <div className="layout-container">
      <HomeSidebar />
      <div className="layout-content">
        <Outlet />
      </div>
      <AiCopilot />
    </div>
  );
};

export default MainLayout;
