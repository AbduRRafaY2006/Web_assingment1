import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AuthProvider, homeFor, useAuth } from './context/AuthContext.jsx';
import { LiveProvider } from './context/LiveContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AppShell } from './components/AppShell.jsx';
import { SignIn, Register } from './pages/Auth.jsx';
import { PatientHome } from './pages/PatientHome.jsx';
import { StaffDesk } from './pages/StaffDesk.jsx';
import { Insights } from './pages/Insights.jsx';
import { MyVisits } from './pages/MyVisits.jsx';
import { Appointments } from './pages/Appointments.jsx';
import { Schedule } from './pages/Schedule.jsx';
import { Board } from './pages/Board.jsx';
import { NotFound } from './pages/NotFound.jsx';

function Splash() {
  return (
    <div className="splash" role="status">
      <span className="brand-mark">A</span>
      <span className="label">Loading the queue…</span>
    </div>
  );
}

function RequireUser() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}

function RequireRole({ role }) {
  const { user } = useAuth();
  return user.role === role ? <Outlet /> : <Navigate to={homeFor(user)} replace />;
}

function Home() {
  const { user, ready } = useAuth();
  if (!ready) return <Splash />;
  return <Navigate to={homeFor(user)} replace />;
}

function GuestOnly({ children }) {
  const { ready } = useAuth();
  return ready ? children : <Splash />;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <LiveProvider>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/board" element={<Board />} />
              <Route path="/signin" element={<GuestOnly><SignIn /></GuestOnly>} />
              <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
              <Route element={<RequireUser />}>
                <Route element={<RequireRole role="patient" />}>
                  <Route path="/visit" element={<PatientHome />} />
                  <Route path="/history" element={<MyVisits />} />
                  <Route path="/appointments" element={<Appointments />} />
                </Route>
                <Route element={<RequireRole role="staff" />}>
                  <Route path="/desk" element={<StaffDesk />} />
                  <Route path="/schedule" element={<Schedule />} />
                  <Route path="/insights" element={<Insights />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </LiveProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
