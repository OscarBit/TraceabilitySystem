import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '../store/useToastStore';

const TOAST_STYLES = {
  error: {
    container: 'bg-red-950/95 border-red-500/60 text-red-100',
    icon: AlertCircle,
    iconColor: 'text-red-400',
  },
  warning: {
    container: 'bg-amber-950/95 border-amber-500/60 text-amber-100',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  success: {
    container: 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  info: {
    container: 'bg-blue-950/95 border-blue-500/60 text-blue-100',
    icon: Info,
    iconColor: 'text-blue-400',
  },
};

export default function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);
  const removeToast = useToastStore((state) => state.removeToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="fixed top-20 right-4 z-[60] flex flex-col gap-3 max-w-sm w-full pointer-events-none print:hidden">
      {toasts.map((toast) => {
        const style = TOAST_STYLES[toast.type] || TOAST_STYLES.info;
        const Icon = style.icon;

        return (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`pointer-events-auto flex items-start gap-3 p-4 rounded-xl border shadow-2xl backdrop-blur-md transition-all ${style.container}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${style.iconColor}`} />
            <div className="flex-1 min-w-0">
              {toast.title && (
                <p className="font-bold text-sm leading-tight mb-0.5">{toast.title}</p>
              )}
              {toast.message && (
                <p className="text-sm opacity-90 break-words">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Cerrar notificación"
              className="shrink-0 p-1 rounded-lg hover:bg-white/10 transition cursor-pointer opacity-75 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
