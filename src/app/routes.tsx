import { lazy, Suspense } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import type { RoleCode } from '../shared/types';
import { getDefaultPathForRole } from './navigation';
import { LoginPage } from '../features/auth/LoginPage';
import { TrialPage } from '../features/auth/TrialPage';
import { PasswordResetForm } from '../features/auth/components/PasswordResetForm';
import { LegalNoticePage, PrivacyPolicyPage } from '../features/legal/LegalPages';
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
const ManagerDashboardPage = lazy(() =>
  import('../features/manager/ManagerDashboardPage').then((m) => ({
    default: m.ManagerDashboardPage,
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
const AdminCalendarPage = lazy(() =>
  import('../features/admin/AdminCalendarPage').then((m) => ({
    default: m.AdminCalendarPage,
  })),
);
const CompanySettingsPage = lazy(() =>
  import('../features/admin/CompanySettingsPage').then((m) => ({
    default: m.CompanySettingsPage,
  })),
);
const AuditLogPage = lazy(() =>
  import('../features/admin/AuditLogPage').then((m) => ({
    default: m.AuditLogPage,
  })),
);

const ProfilePage = lazy(() =>
  import('../features/auth/ProfilePage').then((m) => ({
    default: m.ProfilePage,
  })),
);
const NotificationsPage = lazy(() =>
  import('../features/auth/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);

function TabFallback() {
  return (
    <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-sm text-[var(--text-secondary)]">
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
    localStorage.setItem('redirectUrl', window.location.pathname + window.location.search);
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
  if (!user) {
    return <Navigate to="/connexion" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getDefaultPathForRole(user.role)} replace />;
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
      <Suspense fallback={<TabFallback />}>
        <Routes>
          {/* Pages publiques : accessibles connecté ou non */}
          <Route path="/confidentialite" element={<PrivacyPolicyPage />} />
          <Route path="/mentions-legales" element={<LegalNoticePage />} />
          <Route path="/essai" element={<TrialPage />} />
          {!user ? (
            <>
              <Route path="/connexion" element={<LoginPage />} />
              <Route
                path="/mot-de-passe-oublie"
                element={<PasswordResetRoute />}
              />
              <Route path="/" element={<Navigate to="/connexion" replace />} />
              <Route path="*" element={<Navigate to="/connexion" replace />} />
            </>
          ) : (
            <Route path="*" element={<AppShellWithRoutes />} />
          )}
        </Routes>
      </Suspense>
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

function RoleDefaultRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/connexion" replace />;
  
  // Check for saved redirect URL in localStorage
  const storedUrl = typeof window !== 'undefined' ? localStorage.getItem('redirectUrl') : null;
  if (user.role === 'manager') {
    if (storedUrl) {
      try {
        localStorage.removeItem('redirectUrl');
      } catch {
        // The dashboard remains the manager landing page if storage is unavailable.
      }
    }
    return <Navigate to={getDefaultPathForRole(user.role)} replace />;
  }
  if (storedUrl) {
    try {
      localStorage.removeItem('redirectUrl');
      return <Navigate to={storedUrl} replace />;
    } catch {
      // If something goes wrong, fall back to default
    }
  }
  
  const defaultPath = getDefaultPathForRole(user.role);
  return <Navigate to={defaultPath} replace />;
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
            element={<RequireRole allowedRoles={['agent','manager','hr']}><MyLeaveRequestsPage /></RequireRole>}
          />
          <Route
            path="/mes-demandes"
            element={<RequireRole allowedRoles={['agent','manager','hr']}><AllLeaveRequestsPage /></RequireRole>}
          />
          <Route
            path="/calendrier"
            element={<RequireRole allowedRoles={['agent','manager','hr']}><LeaveCalendarPage /></RequireRole>}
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
            path="/manager"
            element={
              <RequireRole allowedRoles={['manager']}>
                <ManagerDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/rh"
            element={
              <RequireRole allowedRoles={['hr']}>
                <HrOverviewPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireRole allowedRoles={['admin']}>
                <AdminDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireRole allowedRoles={['admin']}>
                <UserManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/leave-types"
            element={
              <RequireRole allowedRoles={['admin']}>
                <LeaveTypeManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/teams"
            element={
              <RequireRole allowedRoles={['admin']}>
                <TeamManagementPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/calendrier"
            element={
              <RequireRole allowedRoles={['admin']}>
                <AdminCalendarPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/entreprise"
            element={
              <RequireRole allowedRoles={['admin']}>
                <CompanySettingsPage />
              </RequireRole>
            }
          />
          <Route
            path="/admin/audit"
            element={
              <RequireRole allowedRoles={['admin']}>
                <AuditLogPage />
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
          <Route
            path="/profil"
            element={<RequireAuth><ProfilePage /></RequireAuth>}
          />
          <Route
            path="/notifications"
            element={<RequireAuth><NotificationsPage /></RequireAuth>}
          />
          <Route path="/" element={<RoleDefaultRedirect />} />
          <Route path="*" element={<RoleDefaultRedirect />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
