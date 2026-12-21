import { NavLink } from 'react-router';
import { useDirectServiceProbe } from '@/api/direct/hooks';
import { useBackendHealth } from '@/hooks/useBackendHealth';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { DirectModeIndicator } from '@/components/direct/DirectModeIndicator';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: '\u2302' },
  { path: '/agents', label: 'Agents', icon: '\u2630' },
  { path: '/policies', label: 'Policies', icon: '\u2637' },
  { path: '/alerts', label: 'Alerts', icon: '\u26A0' },
  { path: '/attestations', label: 'Attestations', icon: '\u2713' },
  { path: '/certificates', label: 'Certificates', icon: '\u229A' },
  { path: '/performance', label: 'Performance', icon: '\u2261' },
  { path: '/audit', label: 'Audit Log', icon: '\u2338' },
  { path: '/integrations', label: 'Integrations', icon: '\u2B82' },
  { path: '/settings', label: 'Settings', icon: '\u2699' },
];

/** FR-106: backend-dependent views are hidden from navigation in Direct Mode. */
const DIRECT_MODE_HIDDEN_PATHS = new Set([
  '/policies', '/alerts', '/attestations', '/certificates',
  '/performance', '/audit',
]);

function useHasServiceDown(): boolean {
  const isDirectMode = useIsDirectMode();
  const { backendDown, downServices } = useBackendHealth();
  const verifierProbe = useDirectServiceProbe('verifier');
  const registrarProbe = useDirectServiceProbe('registrar');

  if (isDirectMode) {
    return verifierProbe.data?.status === 'down' || registrarProbe.data?.status === 'down';
  }
  return backendDown || downServices.length > 0;
}

export function Sidebar() {
  const hasServiceDown = useHasServiceDown();
  const isDirectMode = useIsDirectMode();
  const navItems = isDirectMode
    ? NAV_ITEMS.filter((item) => !DIRECT_MODE_HIDDEN_PATHS.has(item.path))
    : NAV_ITEMS;

  return (
    <aside className="layout__sidebar">
      <NavLink to="/" className="sidebar__logo" style={{ textDecoration: 'none' }}>
        <img className="sidebar__logo-icon" src="/keylime-logo-transparent-background.svg" alt="Keylime logo" />
        Keylime Dashboard
      </NavLink>
      {isDirectMode && (
        <div style={{ padding: '10px 16px 0' }}>
          <DirectModeIndicator />
        </div>
      )}
      <nav className="sidebar__nav" aria-label="Main navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              `sidebar__link${isActive ? ' sidebar__link--active' : ''}`
            }
          >
            <span className="sidebar__link-icon" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
            {item.path === '/integrations' && hasServiceDown && (
              <span
                className="sidebar__alert-indicator"
                title="One or more services are down"
                aria-label="Service down"
              >
                !
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
