import { createBrowserRouter } from 'react-router';
import { Layout } from '@/components/Layout/Layout';
import { DirectModeGate } from '@/components/direct/ModeGate';
import { Dashboard } from '@/pages/Dashboard/Dashboard';
import { AgentList } from '@/pages/Agents/AgentList';
import { AgentDetailPage } from '@/pages/Agents/AgentDetail';
import { Attestations } from '@/pages/Attestations/Attestations';
import { Policies } from '@/pages/Policies/Policies';
import { Certificates } from '@/pages/Certificates/Certificates';
import { CertificateDetail } from '@/pages/Certificates/CertificateDetail';
import { Alerts } from '@/pages/Alerts/Alerts';
import { Performance } from '@/pages/Performance/Performance';
import { AuditLog } from '@/pages/AuditLog/AuditLog';
import { Integrations } from '@/pages/Integrations/Integrations';
import { Settings } from '@/pages/Settings/Settings';
import { Login } from '@/pages/Login/Login';
import { AuthCallback } from '@/pages/AuthCallback/AuthCallback';

export const router = createBrowserRouter([
  {
    // SR-032: the dashboard login flow must not render in Direct Mode;
    // deep links to /login are redirected to the dashboard.
    path: '/login',
    element: (
      <DirectModeGate redirectTo="/">
        <Login />
      </DirectModeGate>
    ),
  },
  {
    path: '/auth/callback',
    element: (
      <DirectModeGate redirectTo="/">
        <AuthCallback />
      </DirectModeGate>
    ),
  },
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'agents', element: <AgentList /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'attestations', element: <DirectModeGate><Attestations /></DirectModeGate> },
      { path: 'policies', element: <DirectModeGate><Policies /></DirectModeGate> },
      { path: 'certificates', element: <DirectModeGate><Certificates /></DirectModeGate> },
      { path: 'certificates/:id', element: <DirectModeGate><CertificateDetail /></DirectModeGate> },
      { path: 'alerts', element: <DirectModeGate><Alerts /></DirectModeGate> },
      { path: 'performance', element: <DirectModeGate><Performance /></DirectModeGate> },
      { path: 'audit', element: <DirectModeGate><AuditLog /></DirectModeGate> },
      { path: 'integrations', element: <Integrations /> },
      { path: 'settings', element: <Settings /> },
    ],
  },
]);
