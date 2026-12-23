import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { homeFor, useAuth } from '../context/AuthContext.jsx';
import { Icon } from './Icon.jsx';

const LINKS = {
  staff: [
    ['/desk', 'Front desk'],
    ['/schedule', 'Appointments'],
    ['/insights', 'Today'],
  ],
  patient: [
    ['/visit', 'My visit'],
    ['/appointments', 'Appointments'],
    ['/history', 'My visits'],
  ],
};

export function Brand({ to = '/' }) {
  return (
    <Link to={to} className="brand">
      <span className="brand-mark" aria-hidden="true">
        A
      </span>
      <span className="brand-name">
        Clinic Queue
        <span className="label">Demonstrator</span>
      </span>
    </Link>
  );
}

export function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/signin');
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand to={homeFor(user)} />
          <nav className="nav" aria-label="Main">
            {LINKS[user.role].map(([to, text]) => (
              <NavLink key={to} to={to}>
                {text}
              </NavLink>
            ))}
            <a href="/board" target="_blank" rel="noreferrer">
              Display board <Icon name="external" size={14} />
            </a>
          </nav>
          <div className="session">
            <span className="avatar" aria-hidden="true">
              {user.initials}
            </span>
            <span className="session-meta">
              <strong>{user.username}</strong>
              <span className="label">{user.role}</span>
            </span>
            <button type="button" className="btn btn-sm" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="page" id="main">
        <Outlet />
      </main>
    </div>
  );
}
