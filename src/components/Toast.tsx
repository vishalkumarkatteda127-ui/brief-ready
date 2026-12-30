import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastState {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, toast.kind === 'error' ? 5000 : 3200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isError = toast.kind === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 max-w-sm px-4 py-3 rounded-lg border shadow-md text-sm transition-opacity ${
        isError
          ? 'bg-[#FBF1F2] border-[#E7C3C7] text-[#6E232B]'
          : 'bg-[#172026] border-[#172026] text-[#FAF9F5]'
      }`}
    >
      {isError ? (
        <AlertCircle className="w-4 h-4 shrink-0 text-[#8C2F39]" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0 text-[#68D3C8]" />
      )}
      <span className="leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className={`ml-auto p-1 rounded hover:opacity-80 shrink-0 ${
          isError ? 'text-[#8C2F39]' : 'text-[#FAF9F5]/80'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
