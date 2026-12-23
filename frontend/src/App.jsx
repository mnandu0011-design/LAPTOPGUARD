import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import { Loader } from './components/ui.jsx';

const page = (loader) => lazy(loader);
const Landing = page(() => import('./pages/Landing.jsx'));
const { Login, Register, Forgot } = {
  Login: page(() => import('./pages/Auth.jsx').then((m) => ({ default: m.Login }))),
  Register: page(() => import('./pages/Auth.jsx').then((m) => ({ default: m.Register }))),
  Forgot: page(() => import('./pages/Auth.jsx').then((m) => ({ default: m.Forgot }))),
};
const Dashboard = page(() => import('./pages/Dashboard.jsx'));
const Devices = page(() => import('./pages/Devices.jsx'));
const DeviceForm = page(() => import('./pages/DeviceForm.jsx'));
const DeviceDetails = page(() => import('./pages/DeviceDetails.jsx'));
const Tracking = page(() => import('./pages/Tracking.jsx'));
const History = page(() => import('./pages/History.jsx'));
const Bluetooth = page(() => import('./pages/Bluetooth.jsx'));
const SleepResearch = page(() => import('./pages/SleepResearch.jsx'));
const Voice = page(() => import('./pages/Voice.jsx'));
const Sound = page(() => import('./pages/Sound.jsx'));
const Recovery = page(() => import('./pages/Recovery.jsx'));
const Notifications = page(() => import('./pages/Notifications.jsx'));
const Profile = page(() => import('./pages/Profile.jsx'));
const Security = page(() => import('./pages/Security.jsx'));
const Admin = page(() => import('./pages/Admin.jsx'));
const Help = page(() => import('./pages/Help.jsx'));

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="fullscreen-loader"><Loader label="Checking your session…" /></div>;
  return user ? children : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}
function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="fullscreen-loader"><Loader /></div>;
  return user ? <Navigate to="/dashboard" replace /> : children;
}
const NotFound = () => <div className="fullscreen-loader"><div className="center"><h1>Page not found</h1><p className="muted">That page does not exist.</p><a className="btn btn-primary" href="/">Go home</a></div></div>;

export default function App() {
  return (
    <Suspense fallback={<div className="fullscreen-loader"><Loader label="Loading LaptopGuard…" /></div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/forgot-password" element={<GuestOnly><Forgot /></GuestOnly>} />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/verify" element={<DeviceForm />} />
          <Route path="/devices/new" element={<DeviceForm />} />
          <Route path="/devices/:id" element={<DeviceDetails />} />
          <Route path="/devices/:id/edit" element={<DeviceForm />} />
          <Route path="/tracking" element={<Tracking />} />
          <Route path="/history" element={<History />} />
          <Route path="/bluetooth" element={<Bluetooth />} />
          <Route path="/sleep-research" element={<SleepResearch />} />
          <Route path="/voice" element={<Voice />} />
          <Route path="/sound" element={<Sound />} />
          <Route path="/lost" element={<Recovery mode="lost" />} />
          <Route path="/recovered" element={<Recovery mode="recovered" />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/security" element={<Security />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/help" element={<Help />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
