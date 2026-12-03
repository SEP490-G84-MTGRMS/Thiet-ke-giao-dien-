import { type FC, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { CloseIcon, ExportIcon } from '../../admin/components';
import { escapePrintHtml, printHtmlMarkup } from '../../../utils/printHtmlDocument';

interface BillPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string | null;
  title: string;
}

function isSafeAttachmentUrl(url: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\s\u0000-\u001f]/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const BillPreviewModal: FC<BillPreviewModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  title,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [imageUrl, isOpen]);

  if (!isOpen || !imageUrl) return null;

  const trimmedUrl = imageUrl.trim();
  const isSafeUrl = isSafeAttachmentUrl(trimmedUrl);

  const handlePrintBill = () => {
    if (!isSafeUrl || hasError) return;
    printHtmlMarkup(
      `<div class="a4-print-sheet" style="text-align:center;">
        <h2 style="margin:0 0 12px;font-size:13pt;font-weight:700;">${escapePrintHtml(title)}</h2>
        <img src="${escapePrintHtml(trimmedUrl)}" alt="${escapePrintHtml(title)}" style="max-width:100%;max-height:245mm;object-fit:contain;border:1px solid #cbd5e1;" />
      </div>`,
      { title }
    );
  };

  return (
    <div className="expense-modal-backdrop" onClick={onClose}>
      <div
        className="expense-modal-dialog"
        style={{ maxWidth: '640px' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="expense-modal-header">
          <div className="expense-modal-title">
            <h3 style={{ maxWidth: '420px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {title}
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isSafeUrl && !hasError && (
              <button
                type="button"
                onClick={handlePrintBill}
                className="action-icon-btn"
                title="In / Lưu PDF chứng từ"
              >
                <Printer size={14} />
              </button>
            )}
            {isSafeUrl && (
              <a
                href={trimmedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="action-icon-btn"
                title="Mở ảnh trong tab mới"
              >
                <ExportIcon size={14} color="currentColor" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="modal-close-btn"
              title="Đóng cửa sổ"
            >
              <CloseIcon size={16} color="currentColor" />
            </button>
          </div>
        </div>

        {/* Image Content */}
        <div
          style={{
            padding: '24px',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '320px',
            maxHeight: '65vh',
            overflow: 'auto',
          }}
        >
          {!isSafeUrl || hasError ? (
            <div style={{ textAlign: 'center', padding: '32px 16px' }}>
              <div
                style={{
                  width: '54px',
                  height: '54px',
                  background: '#fef2f2',
                  color: '#ef4444',
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '12px',
                }}
              >
                <CloseIcon size={24} color="#ef4444" />
              </div>
              <p style={{ fontWeight: 700, color: '#1e293b', margin: '0 0 6px 0' }}>
                {!isSafeUrl ? 'Đường dẫn hóa đơn chứng từ không hợp lệ hoặc không an toàn' : 'Không thể tải ảnh hóa đơn chứng từ'}
              </p>
              <p style={{ fontSize: '0.78rem', color: '#94a3b8', margin: 0, maxWidth: '360px' }}>
                {!isSafeUrl
                  ? 'Hệ thống chỉ hỗ trợ hiển thị ảnh chứng từ qua giao thức HTTPS hoặc ảnh tải lên hợp lệ.'
                  : 'Đường dẫn liên kết không tồn tại hoặc đã hết hạn truy cập. Bạn có thể mở liên kết ngoài bằng nút mở rộng phía trên.'}
              </p>
            </div>
          ) : (
            <img
              src={trimmedUrl}
              alt="Hóa đơn chứng từ chi phí"
              onError={() => setHasError(true)}
              style={{
                maxHeight: '58vh',
                maxWidth: '100%',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                objectFit: 'contain',
                border: '1px solid #e2e8f0',
              }}
            />
          )}
        </div>

        {/* Footer */}
        <div className="expense-modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary-pill"
          >
            Đóng xem
          </button>
        </div>
      </div>
    </div>
  );
};
