'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number | null;
}

export function getDefaultToastDuration(variant: ToastVariant): number | null {
  switch (variant) {
    case 'error':
      return null; // Errors persist until dismissed by user per ui-spec.md
    case 'warning':
      return 6000;
    case 'success':
    case 'info':
      return 4000;
  }
}

interface ToastContextValue {
  toasts: ToastItem[];
  pushToast: (input: {
    variant: ToastVariant;
    title: string;
    description?: string;
    durationMs?: number | null;
  }) => string;
  dismissToast: (id: string) => void;
  toast: {
    info: (title: string, description?: string) => string;
    success: (title: string, description?: string) => string;
    warning: (title: string, description?: string) => string;
    error: (title: string, description?: string) => string;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<ToastVariant, string> = {
  info: 'border-accent-cyan/40 bg-studio-panel text-studio-text',
  success: 'border-semantic-success/40 bg-studio-panel text-studio-text',
  warning: 'border-semantic-warning/40 bg-studio-panel text-studio-text',
  error: 'border-semantic-danger/50 bg-studio-panel text-studio-text',
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  switch (variant) {
    case 'success':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-semantic-success" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-semantic-warning" />;
    case 'error':
      return <AlertCircle className="h-4 w-4 shrink-0 text-semantic-danger" />;
    case 'info':
    default:
      return <Info className="h-4 w-4 shrink-0 text-accent-cyan" />;
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const counterRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (input: {
      variant: ToastVariant;
      title: string;
      description?: string;
      durationMs?: number | null;
    }) => {
      counterRef.current += 1;
      const id = `toast-${Date.now()}-${counterRef.current}`;
      const durationMs =
        input.durationMs === undefined ? getDefaultToastDuration(input.variant) : input.durationMs;

      const next: ToastItem = {
        id,
        variant: input.variant,
        title: input.title,
        description: input.description,
        durationMs,
      };

      setToasts((prev) => [...prev.slice(-4), next]);

      if (durationMs !== null && durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      pushToast,
      dismissToast,
      toast: {
        info: (title, description) => pushToast({ variant: 'info', title, description }),
        success: (title, description) => pushToast({ variant: 'success', title, description }),
        warning: (title, description) => pushToast({ variant: 'warning', title, description }),
        error: (title, description) => pushToast({ variant: 'error', title, description }),
      },
    }),
    [toasts, pushToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed left-1/2 top-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:bottom-4 sm:left-auto sm:right-4 sm:top-auto sm:translate-x-0"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role={item.variant === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-3 shadow-xl ${VARIANT_STYLES[item.variant]}`}
          >
            <div className="mt-0.5">
              <ToastIcon variant={item.variant} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-snug text-studio-text">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-xs leading-snug text-studio-muted">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-studio-muted transition hover:bg-studio-elevated hover:text-studio-text"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
