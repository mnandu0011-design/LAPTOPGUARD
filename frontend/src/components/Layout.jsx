import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell, CheckCircle2, HelpCircle, History, LayoutDashboard, Laptop, LogOut, Menu, MapPin, Mic, Moon, Plus, Settings, ShieldAlert, ShieldCheck, Bluetooth, User, Volume2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../services/hooks.js';

const NAV = [
  ['Overview', [['/dashboard', 'Dashboard', LayoutDashboard], ['/devices', 'My Devices', Laptop], ['/devices/new', 'Add Laptop', Plus], ['/verify', 'Verify Laptop', ShieldCheck]]],
  ['Find my laptop', [['/tracking', 'Live Tracking', MapPin], ['/history', 'Location History', History], ['/sound', 'Sound Finder', Volume2], ['/voice', 'Voice Finder', Mic]]],
  ['Research (experimental)', [['/bluetooth', 'Bluetooth Discovery', Bluetooth], ['/sleep-research', 'Sleep-Mode Research', Moon]]],
  ['Recovery', [['/lost', 'Lost Laptop', ShieldAlert], ['/recovered', 'Recovered Devices', CheckCircle2]]],
  ['Account', [['/notifications', 'Notifications', Bell], ['/profile', 'User Profile', User], ['/security', 'Security Settings', ShieldCheck], ['/help', 'Help and Support', HelpCircle]]],
];

export function Logo({ size = 34 }) {
  return <span className="logo" style={{ width: size, height: size }}><ShieldCheck size={size * 0.6} /></span>;
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const { data: notif } = useApi('/notifications', { interval: 30000 });
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const unread = notif?.unread || 0;

  return (
    <div className="app">
      <div className={`scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="row between"><Link to="/dashboard" className="brand"><Logo />LaptopGuard</Link><button className="icon-btn menu-btn" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button></div>
        {[...NAV, ...(user?.is_admin ? [['Administration', [['/admin', 'Verification Review', ShieldCheck]]]] : [])].map(([group, items]) => (
          <div key={group}>
            <div className="nav-group">{group}</div>
            {items.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/devices'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18} />{label}</NavLink>
            ))}
          </div>
        ))}
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <div className="grow" />
          <button className="icon-btn" onClick={() => nav('/notifications')} aria-label={`Notifications, ${unread} unread`}><Bell size={20} />{unread > 0 && <span className="count-dot">{unread > 9 ? '9+' : unread}</span>}</button>
          <div className="who"><div className="avatar" aria-hidden="true">{(user?.display_name || '?')[0].toUpperCase()}</div><div className="name"><strong>{user?.display_name}</strong></div></div>
          <button className="btn btn-sm" onClick={async () => { await logout(); nav('/login'); }}><LogOut size={16} />Log out</button>
        </header>
        <motion.main key={loc.pathname} className="content" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          <Outlet />
        </motion.main>
      </div>
    </div>
  );
}
