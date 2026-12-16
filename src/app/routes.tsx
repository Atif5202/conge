import { lazy, Suspense } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { LoginPage } from '../features/auth/LoginPage';
import { PasswordResetForm } from '../features/auth/components/PasswordResetForm';
import { AppShell } from './AppShell';

const MyLeaveRequestsPage = lazy(() =>
  import('../features/leave-requests/MyLeaveRequestsPage').then((m) => ({
    default: m.MyLeaveRequestsPage,
  })),
);
const AllLeaveRequestsPage = lazy(() =>
  import('../features/leave-requests/AllLeaveRequestsPage').then((m) => ({
    default: m.AllLeaveRequestsPage,
  })),
);
const LeaveCalendarPage = lazy(() =>
  import('../features/calendar/LeaveCalendarPage').then((m) => ({
    default: m.LeaveCalendarPage,
  })),
);
const TeamApprovalsPage = lazy(() =>
  import('../features/approvals/TeamApprovalsPage').then((m) => ({
    default: m.TeamApprovalsPage,
  })),
);
const HrOverviewPage = lazy(() =>
  import('../features/hr/HrOverviewPage').then((m) => ({
    default: m.HrOverviewPage,
  })),
);
const AdminConsolePage = lazy(() =>
  import('../features/admin/AdminConsolePage').then((m) => ({
    default: m.AdminConsolePage,
  })),
);
const SuperAdminPage = lazy(() =>
  import('../features/super-admin/SuperAdminPage').then((m) => ({
    default: m.SuperAdminPage,
  })),
);
const AdminDashboardPage = lazy(() =>
  import('../features/admin/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  })),
);
const UserManagementPage = lazy(() =>
  import('../features/admin/UserManagementPage').then((m) => ({
    default: m.UserManagementPage,
  })),
);
const LeaveTypeManagementPage = lazy(() =>
  import('../features/admin/LeaveTypeManagementPage').then((m) => ({
    default: m.LeaveTypeManagementPage,
  })),
);
const TeamManagementPage = lazy(() =>
  import('../features/admin/TeamManagementPage').then((m) => ({
    default: m.TeamManagementPage,
  })),
);
const HolidayManagementPage = lazy(() =>
  import('../features/admin/HolidayManagementPage').then((m) => ({
    default: m.HolidayManagementPage,
  })),
);
const ManualBalanceAdjustmentPage = lazy(() =>
  import('../features/admin/ManualBalanceAdjustmentPage').then((m) => ({
    default: m.ManualBalanceAdjustmentPage,
  })),
);
const WorkflowConfigPage = lazy(() =>
  import('../features/admin/WorkflowConfigPage').then((m) => ({
    default: m.WorkflowConfigPage,
  })),
);

function TabFallback() {
  return (
    <div className="rounded-[24px] border border-[var(--border-hairline)] bg-white p-8 text-sm text-[var(--text-secondary)]">
      Chargement de la vue…
    </div>
  );
}

/**
 * Protège une route : redirige vers /connexion si l'utilisateur n'est pas authentifié.
 */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/connexion" replace />;
  }
  return <>{children}</>;
}

/**
 * Vérifie que l'utilisateur a le rôle requis, sinon redirige vers l'espace personnel.
 */
function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: ('agent' | 'manager' | 'hr' | 'admin' | 'superadmin')[];
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (!user || !allowedRoles.includes(user.role)) {
    return <Navigate to="/espace-personnel" replace />;
  }
  return <>{children}</>;
}

/**
 * Point d'entrée du routage. Détecte l'état d'authentification et affiche
 * soit la page de connexion, soit l'application avec ses routes internes.
 */
export function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return null;
  }

  return (
    <BrowserRouter>
      {!user ? (
        // Routes publiques (connexion, mot de passe oublié)
        <Routes>
          <Route path="/connexion" element={<LoginPage />} />
          <Route
            path="/mot-de-passe-oublie"
            element={<PasswordResetRoute />}
          />
          <Route path="/" element={<Navigate to="/connexion" replace />} />
          <Route path="*" element={<Navigate to="/connexion" replace />} />
        </Routes>
      ) : (
        // Routes de l'application (authentifié)
        <AppShellWithRoutes />
      )}
    </BrowserRouter>
  );
}

/**
 * Page de réinitialisation de mot de passe avec navigation fonctionnelle.
 */
function PasswordResetRoute() {
  const navigate = useNavigate();
  return (
    <PasswordResetForm
      onBackToLogin={() => navigate('/connexion')}
      onResetComplete={() => {
        navigate('/connexion');
      }}
    />
  );
}

/**
 * Layout principal de l'application avec ses routes internes.
 */
function AppShellWithRoutes() {
  return (
    <AppShell>
      <Suspense fallback={<TabFallback />}>
        <Routes>
          <Route
            path="/espace-personnel"
            element={<RequireAuth><MyLeaveRequestsPage /></RequireAuth>}
          />
          <Route
            path="/mes-demandes"
            element={<RequireAuth><AllLeaveRequestsPage /></RequireAuth>}
          />
          <Route
            path="/calendrier"
            element={<RequireAuth><LeaveCalendarPage /></RequireAuth>}
          />
          <Route
            path="/approbations"
            element={
              <RequireRole allowedRoles={['manager']}>
                <TeamApprovalsPage />
              </RequireRole>
            }
          />
          <Route
            path="/rh"
            element={
              <RequireRole allowedRoles={['hr', 'admin']}>
                <HrOverviewPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <AdminDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <UserManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/leave-types"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <LeaveTypeManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/teams"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <TeamManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/holidays"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <HolidayManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/balances/adjust"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <ManualBalanceAdjustmentPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/workflow-config"
            element={
              <RequireRole allowedRoles={['admin', 'superadmin']}>
                <WorkflowConfigPage />
              </RequireRole>
            }
          />
          <Route
            path="/super-admin"
            element={
              <RequireRole allowedRoles={['superadmin']}>
                <SuperAdminPage />
              </RequireRole>
            }
          />
          <Route path="/" element={<Navigate to="/espace-personnel" replace />} />
          <Route path="*" element={<Navigate to="/espace-personnel" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
