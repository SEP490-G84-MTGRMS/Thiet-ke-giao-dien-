import { useEffect, useRef, type FC } from 'react';
import { X } from 'lucide-react';

export interface ToastState {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error';
}

interface AdminToastProps {
  toast: ToastState | null;
  onClose: () => void;
  durationMs?: number;
}

/**
 * Global toast notification with 10s progressive theme fill animation
 */
export const AdminToast: FC<AdminToastProps> = ({
  toast,
  onClose,
  durationMs = 10000,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      onCloseRef.current();
    }, durationMs);
    return () => clearTimeout(timer);
  }, [toast?.id, durationMs]);

  if (!toast) return null;

  const renderIcon = () => {
    switch (toast.type) {
      case 'info':
        return (
          <div className="admin-toast-icon info">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </div>
        );
      case 'warning':
        return (
          <div className="admin-toast-icon warning">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
        );
      case 'error':
        return (
          <div className="admin-toast-icon error">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          </div>
        );
      case 'success':
      default:
        return (
          <div className="admin-toast-icon success">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
        );
    }
  };

  return (
    <div className="admin-toast-container">
      <div key={toast.id} className="admin-toast" role="status" aria-live="polite">
        <div
          className="admin-toast-progress-fill"
          style={{ animationDuration: `${durationMs}ms` }}
          aria-hidden="true"
        />
        {renderIcon()}
        <span className="admin-toast-message">{toast.message}</span>
        <button
          type="button"
          className="admin-toast-close"
          onClick={onClose}
          aria-label="Đóng thông báo"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
