import { AppRoutes } from './app/routes';
import { AuthProvider } from './features/auth/AuthContext';
import { AppErrorBoundary } from './shared/ui/AppErrorBoundary';
import { ToastProvider } from './shared/ui/Toast';

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
