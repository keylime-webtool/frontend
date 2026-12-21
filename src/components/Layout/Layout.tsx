import { useState, useCallback, useRef, useEffect } from 'react';
import { Outlet } from 'react-router';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { ToastProvider } from '@/components/notifications/ToastProvider';
import { NotificationProvider } from '@/components/notifications/NotificationProvider';
import { DirectConnectivityBanner } from '@/components/direct/DirectConnectivityBanner';
import { BackendConnectivityBanner } from './BackendConnectivityBanner';
import { useVisualizationStore } from '@/store/visualizationStore';
import './Layout.css';

const MIN_SIDEBAR = 180;
const MAX_SIDEBAR = 400;
const DEFAULT_SIDEBAR = 240;

export function Layout() {
  const timeRange = useVisualizationStore((s) => s.defaultTimeRange);
  const setTimeRange = useVisualizationStore((s) => s.setDefaultTimeRange);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const dragging = useRef(false);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const newWidth = Math.min(MAX_SIDEBAR, Math.max(MIN_SIDEBAR, e.clientX));
      setSidebarWidth(newWidth);
    };
    const onMouseUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const style = { '--sidebar-width': `${sidebarCollapsed ? 0 : sidebarWidth}px` } as React.CSSProperties;

  return (
    <ToastProvider>
      <NotificationProvider>
        <div className={`layout${sidebarCollapsed ? ' layout--sidebar-collapsed' : ''}`} style={style}>
          <Sidebar />
          {!sidebarCollapsed && <div className="layout__resize-handle" onMouseDown={onMouseDown} />}
          <div className="layout__main">
            <TopBar
              selectedTimeRange={timeRange}
              onTimeRangeChange={setTimeRange}
              onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
            />
            <main className="layout__content">
              <DirectConnectivityBanner />
              <BackendConnectivityBanner />
              <Outlet context={{ timeRange }} />
            </main>
          </div>
        </div>
      </NotificationProvider>
    </ToastProvider>
  );
}
