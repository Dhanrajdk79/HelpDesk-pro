import {
  AlarmClock,
  BarChart3,
  Bell,
  ClipboardList,
  FileClock,
  FolderTree,
  Gauge,
  Headset,
  Inbox,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  ShieldCheck,
  Ticket,
  TrendingUp,
  User as UserIcon,
  UserCheck,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useUser } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { ROLE_LABEL, initials } from '../../lib/format';
import type { Role } from '../../lib/types';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
}

const NAV: Record<Role, NavItem[]> = {
  CUSTOMER: [
    { to: '/customer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/customer/tickets', label: 'My Tickets', icon: Ticket, end: true },
    { to: '/customer/tickets/new', label: 'Create Ticket', icon: PlusCircle },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: 'Profile', icon: UserIcon },
  ],
  SUPPORT_STAFF: [
    { to: '/staff', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/staff/queue', label: 'Ticket Queue', icon: ListTodo },
    { to: '/staff/mine', label: 'Assigned to Me', icon: UserCheck },
    { to: '/staff/unassigned', label: 'Unassigned Tickets', icon: Inbox },
    { to: '/staff/overdue', label: 'Overdue Tickets', icon: AlarmClock },
    { to: '/staff/performance', label: 'My Performance', icon: TrendingUp },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: 'Profile', icon: UserIcon },
  ],
  ADMIN: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/tickets', label: 'All Tickets', icon: ClipboardList },
    { to: '/admin/categories', label: 'Categories', icon: FolderTree },
    { to: '/admin/teams', label: 'Teams', icon: UsersRound },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/sla', label: 'SLA Settings', icon: Gauge },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileClock },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: 'Profile', icon: UserIcon },
  ],
};

function useUnreadCount() {
  const [count, setCount] = useState(0);
  const location = useLocation();
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .get<{ count: number }>('/notifications/unread-count')
        .then((r) => alive && setCount(r.data.count))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 60_000); // in-app notifications: refresh every minute and on navigation
    const onChange = () => void load();
    window.addEventListener('notifications:changed', onChange);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('notifications:changed', onChange);
    };
  }, [location.pathname]);
  return count;
}

export function AppLayout() {
  const user = useUser();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();

  useEffect(() => setOpen(false), [location.pathname]);

  const doLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      <Link to="/" className="flex items-center gap-2.5 px-5 py-5 text-white">
        <span className="rounded-lg bg-blue-600 p-1.5">
          <Headset className="h-5 w-5" />
        </span>
        <span className="text-lg font-semibold tracking-tight">HelpDesk Pro</span>
      </Link>
      <div className="px-5 pb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{ROLE_LABEL[user.role]} workspace</div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4" aria-label="Main navigation">
        {NAV[user.role].map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60 hover:text-white'}`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="flex-1">{label}</span>
            {to === '/notifications' && unread > 0 && <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">{unread}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-800 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-700 text-sm font-semibold text-white">{initials(user.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">{user.email}</p>
          </div>
          <button onClick={doLogout} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Log out" title="Log out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw]">{sidebar}</aside>
          <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-lg bg-white/10 p-2 text-white" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 text-sm text-slate-500 lg:hidden">
            <Headset className="h-4 w-4 text-blue-600" /> <span className="font-semibold text-slate-800">HelpDesk Pro</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {user.role === 'CUSTOMER' && (
              <Link to="/customer/tickets/new" className="hidden items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 sm:inline-flex">
                <PlusCircle className="h-4 w-4" /> New ticket
              </Link>
            )}
            <Link to="/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications, ${unread} unread`}>
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
            </Link>
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" /> {ROLE_LABEL[user.role]}
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
