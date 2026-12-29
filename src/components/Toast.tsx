import { CheckCircle2, XCircle, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
            ? XCircle
            : AlertCircle;

        const styles =
          toast.type === 'success'
            ? 'bg-gradient-to-r from-[#065F46] to-[#047857] text-white border-emerald-400/50'
            : toast.type === 'error'
            ? 'bg-gradient-to-r from-[#881337] to-[#BE123C] text-white border-rose-300/50'
            : 'bg-gradient-to-r from-[#2A0C02] via-[#7A2B06] to-[#C9480B] text-white border-amber-300/50';

        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-200'
            : toast.type === 'error'
            ? 'text-rose-200'
            : 'text-[#FDE68A]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`${styles} soft-enter pointer-events-auto border rounded-xl px-4 py-3 shadow-xl flex items-start gap-3 text-[13.5px] font-medium`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <span className="flex-1 leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-white/70 hover:text-white shrink-0 transition-colors"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
