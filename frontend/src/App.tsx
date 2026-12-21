import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { HomeRedirect, RequireAuth } from './components/layout/RequireAuth';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AuditLogsPage } from './pages/admin/AuditLogsPage';
import { CategoriesPage } from './pages/admin/CategoriesPage';
import { ReportsPage } from './pages/admin/ReportsPage';
import { SettingsPage } from './pages/admin/SettingsPage';
import { SlaSettingsPage } from './pages/admin/SlaSettingsPage';
import { TeamsPage } from './pages/admin/TeamsPage';
import { UsersPage } from './pages/admin/UsersPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { NotFoundPage } from './pages/common/NotFoundPage';
import { NotificationsPage } from './pages/common/NotificationsPage';
import { ProfilePage } from './pages/common/ProfilePage';
import { CustomerDashboard } from './pages/customer/CustomerDashboard';
import { MyPerformancePage } from './pages/staff/MyPerformancePage';
import { StaffDashboard } from './pages/staff/StaffDashboard';
import { CreateTicketPage } from './pages/tickets/CreateTicketPage';
import { TicketDetailsPage } from './pages/tickets/TicketDetailsPage';
import { TicketListPage } from './pages/tickets/TicketListPage';

/**
 * Routes per role. These guards only decide what each user SEES;
 * the backend checks the role and ticket ownership on every request.
 */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/" element={<HomeRedirect />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route element={<RequireAuth roles={['CUSTOMER']} />}>
            <Route path="/customer" element={<CustomerDashboard />} />
            <Route path="/customer/tickets" element={<TicketListPage key="customer" mode="customer" />} />
            <Route path="/customer/tickets/new" element={<CreateTicketPage />} />
            <Route path="/customer/tickets/:id" element={<TicketDetailsPage />} />
          </Route>

          <Route element={<RequireAuth roles={['SUPPORT_STAFF']} />}>
            <Route path="/staff" element={<StaffDashboard />} />
            <Route path="/staff/queue" element={<TicketListPage key="queue" mode="queue" />} />
            <Route path="/staff/mine" element={<TicketListPage key="mine" mode="mine" />} />
            <Route path="/staff/unassigned" element={<TicketListPage key="unassigned" mode="unassigned" />} />
            <Route path="/staff/overdue" element={<TicketListPage key="overdue" mode="overdue" />} />
            <Route path="/staff/performance" element={<MyPerformancePage />} />
            <Route path="/staff/tickets" element={<Navigate to="/staff/queue" replace />} />
            <Route path="/staff/tickets/:id" element={<TicketDetailsPage />} />
          </Route>

          <Route element={<RequireAuth roles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/tickets" element={<TicketListPage key="admin" mode="admin" />} />
            <Route path="/admin/tickets/new" element={<CreateTicketPage />} />
            <Route path="/admin/tickets/:id" element={<TicketDetailsPage />} />
            <Route path="/admin/categories" element={<CategoriesPage />} />
            <Route path="/admin/teams" element={<TeamsPage />} />
            <Route path="/admin/users" element={<UsersPage />} />
            <Route path="/admin/sla" element={<SlaSettingsPage />} />
            <Route path="/admin/reports" element={<ReportsPage />} />
            <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
            <Route path="/admin/settings" element={<SettingsPage />} />
          </Route>

          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
