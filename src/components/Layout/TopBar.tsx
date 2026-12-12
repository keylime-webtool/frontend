import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { authApi } from '@/api/auth';
import { buildLoginRedirectUrl } from '@/auth/session';
import { TIME_RANGES } from '@/types';
import type { User } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useIsDirectMode } from '@/hooks/useConnectionMode';
import { useVisualizationStore } from '@/store/visualizationStore';
import { DirectModeIndicator } from '@/components/direct/DirectModeIndicator';
import { NotificationBell } from '@/components/notifications/NotificationBell';

const PERSON_GLYPH = '\u{1F464}';
const OPAQUE_SUBJECT_PATTERN = /^[0-9a-f][0-9a-f-]*$/i;
const MIN_OPAQUE_SUBJECT_LENGTH = 20;

/**
 * Backend session tokens carry only sub/role claims (SR-010); an opaque
 * subject identifier (UUID-like or long hex, e.g. a Keycloak sub) must
 * not be rendered as the profile name. Human names contain spaces,
 * usernames are short, and emails contain '@' — none match.
 */
function isOpaqueSubject(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < MIN_OPAQUE_SUBJECT_LENGTH || trimmed.includes('@')) return false;
  return OPAQUE_SUBJECT_PATTERN.test(trimmed);
}

function displayProfileName(user: User): string {
  if (!isOpaqueSubject(user.name)) return user.name;
  return user.email ?? 'Signed in';
}

function avatarInitials(name: string): string {
  if (isOpaqueSubject(name)) return PERSON_GLYPH;
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

interface TopBarProps {
  selectedTimeRange: string;
  onTimeRangeChange: (value: string) => void;
  onToggleSidebar: () => void;
}

export function TopBar({ selectedTimeRange, onTimeRangeChange, onToggleSidebar }: TopBarProps) {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { theme, setTheme } = useVisualizationStore();
  const isDirectMode = useIsDirectMode();

  const handleSignOut = async () => {
    try {
      // SR-011: revoke the session server-side; tolerate backend failure.
      await authApi.logout();
    } catch {
      // The local session is cleared regardless.
    }
    logout();
    navigate('/');
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (q) {
      navigate(`/agents?q=${encodeURIComponent(q)}`);
      setSearch('');
    }
  };

  const initials = user ? avatarInitials(user.name) : '';

  return (
    <header className="layout__topbar">
      <div className="topbar">
        <button
          className="topbar__hamburger"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
        >
          &#x2630;
        </button>
        <form className="topbar__search" onSubmit={handleSearch}>
          <span className="topbar__search-icon" aria-hidden="true">
            &#x1F50D;
          </span>
          <input
            type="search"
            placeholder="Search agents by UUID, IP, or hostname..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search agents"
          />
        </form>

        <div className="topbar__spacer" />

        <div className="topbar__time-ranges" role="group" aria-label="Time range selector">
          {TIME_RANGES.map((range) => (
            <button
              key={range.value}
              className={`topbar__time-btn${
                selectedTimeRange === range.value ? ' topbar__time-btn--active' : ''
              }`}
              onClick={() => onTimeRangeChange(range.value)}
            >
              {range.label}
            </button>
          ))}
        </div>

        <div className="topbar__actions">
          {isDirectMode && <DirectModeIndicator />}

          <button
            className="topbar__theme-toggle"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? '\u263E' : '\u2600'}
          </button>

          {!isDirectMode && <NotificationBell />}

          <button
            className="topbar__settings"
            aria-label="Settings"
            onClick={() => navigate('/settings')}
            title="Settings"
          >
            &#x2699;
          </button>

          {/* SR-032: dashboard auth/RBAC UI must not render in Direct Mode. */}
          {!isDirectMode && (user ? (
            <>
              <button
                className="topbar__user"
                aria-label="User account"
                title={`${user.name} (${user.role})`}
              >
                <span className="topbar__user-avatar">{initials}</span>
                <span className="topbar__user-name">{displayProfileName(user)}</span>
                <span className={`topbar__user-role topbar__user-role--${user.role}`}>
                  {user.role}
                </span>
              </button>
              <button
                className="topbar__signout"
                aria-label="Sign out"
                title="Sign out"
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              className="topbar__signin"
              to={buildLoginRedirectUrl(`${location.pathname}${location.search}`)}
              aria-label="Sign in"
              title="Sign in"
            >
              Sign in
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}
