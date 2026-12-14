import { AppRoutes } from './app/routes';
import { AuthProvider } from './features/auth/AuthContext';
import { AppErrorBoundary } from './shared/ui/AppErrorBoundary';

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
