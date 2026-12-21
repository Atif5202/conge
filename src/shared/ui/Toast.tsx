import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContextValue {
  toasts: Toast[];
  toast: (options: Omit<Toast, 'id'>) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const iconByType: Record<ToastType, React.ElementType> = {
  success: CheckCircle,
  error: AlertCircle,
  info: Info,
  warning: AlertTriangle,
};

const bgByType: Record<ToastType, string> = {
  success: 'bg-[#ecfdf5] border-[#86efac] text-[#065f46]',
  error: 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]',
  info: 'bg-[#eff6ff] border-[#bfdbfe] text-[#1e3a8a]',
  warning: 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]',
};

/**
 * Fournit un état global de toasts et rend le conteneur flottant
 * positionné en haut à droite de l’écran.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback(
    (options: Omit<Toast, 'id'>) => {
      const id = Math.random().toString(36).slice(2, 10);
      const newToast: Toast = { id, duration: 5000, ...options };
      setToasts((prev) => [...prev, newToast]);
      return id;
    },
    []
  );

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    toasts.forEach((t) => {
      if (t.duration && t.duration > 0) {
        timers.push(setTimeout(() => dismiss(t.id), t.duration));
      }
    });
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [toasts, dismiss]);

  return (
    <ToastContext.Provider value={{ toasts, toast, dismiss }}>
      {children}
      {/* Conteneur de toasts : fixé en haut à droite, au-dessus de tout le reste. */}
      <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast doit être utilisé à l’intérieur d’un ToastProvider');
  }
  return ctx;
}

interface ToastItemProps {
  toast: Toast;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const Icon = iconByType[toast.type];
  return (
    <div
      className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg min-w-[300px] max-w-[420px] animate-in slide-in-from-right duration-300 ${bgByType[toast.type]}`}
    >
      <Icon className="flex-shrink-0 mt-[3px] h-5 w-5" />
      <div className="flex-1 min-w-0 leading-snug">
        {toast.title && (
          <div className="font-semibold text-[var(--text-primary)]">{toast.title}</div>
        )}
        <div className="text-xs text-[var(--text-secondary)]">{toast.message}</div>
      </div>
      <button
        onClick={() => onDismiss(toast.id)}
        className="flex-shrink-0 mt-0.5 p-1 rounded hover:bg-[var(--bg-surface)]/30 transition-colors"
        aria-label="Fermer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
