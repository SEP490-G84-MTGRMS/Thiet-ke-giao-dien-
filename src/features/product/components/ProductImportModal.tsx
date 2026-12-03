import { useRef, useState } from 'react';
import type { FC, DragEvent, ChangeEvent } from 'react';
import {
  X,
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Loader2,
  PlusCircle,
  Edit3,
  MinusCircle,
} from 'lucide-react';
import { productApi, type ProductExcelImportResult } from '../api/productApi';

interface ProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: ProductExcelImportResult) => void;
}

type RowFilter = 'ALL' | 'APPLICABLE' | 'ERROR';

export const ProductImportModal: FC<ProductImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [result, setResult] = useState<ProductExcelImportResult | null>(null);
  const [rowFilter, setRowFilter] = useState<RowFilter>('ALL');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const resetState = () => {
    setSelectedFile(null);
    setResult(null);
    setRowFilter('ALL');
    setErrorMsg('');
    setIsDragging(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (isBusy) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setIsLoadingTemplate(true);
    setErrorMsg('');
    try {
      await productApi.downloadImportTemplate();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể tải file mẫu Excel.');
    } finally {
      setIsLoadingTemplate(false);
    }
  };

  const runPreview = async (file: File) => {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.xlsx') && !ext.endsWith('.xlsm')) {
      setErrorMsg('Chỉ hỗ trợ file Excel định dạng .xlsx. Vui lòng tải file mẫu từ hệ thống.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File Excel vượt quá giới hạn 10MB.');
      return;
    }

    setSelectedFile(file);
    setIsBusy(true);
    setErrorMsg('');
    setRowFilter('ALL');
    try {
      const preview = await productApi.importProductsExcel(file, true);
      setResult(preview);
      if (preview.summary.errorCount > 0 && preview.summary.applicableCount === 0) {
        setRowFilter('ERROR');
      }
    } catch (err: any) {
      setResult(null);
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể đọc file Excel.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void runPreview(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void runPreview(file);
  };

  const handleConfirmImport = async () => {
    if (!selectedFile || isBusy) return;
    setIsBusy(true);
    setErrorMsg('');
    try {
      const committed = await productApi.importProductsExcel(selectedFile, false);
      setResult(committed);
      setRowFilter('ALL');
      onImported(committed);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Import Excel thất bại.');
    } finally {
      setIsBusy(false);
    }
  };

  const filteredRows = (result?.rows || []).filter((r) => {
    if (rowFilter === 'ERROR') return r.action === 'ERROR';
    if (rowFilter === 'APPLICABLE') return r.action === 'CREATE' || r.action === 'UPDATE';
    return true;
  });

  const actionMeta: Record<
    string,
    { label: string; bg: string; color: string; border: string }
  > = {
    CREATE: { label: 'Tạo mới', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
    UPDATE: { label: 'Cập nhật', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
    UNCHANGED: { label: 'Không đổi', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
    ERROR: { label: 'Lỗi', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  };

  const canConfirm = Boolean(
    result && result.isPreview && result.summary.applicableCount > 0 && !isBusy
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1090,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={handleClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: 12,
          width: '100%',
          maxWidth: result ? 1120 : 620,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 20px',
            background: '#0f766e',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileSpreadsheet size={20} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>
                {!result
                  ? 'Nhập danh mục hàng hóa từ Excel'
                  : result.isPreview
                    ? 'Xem trước & kiểm tra dữ liệu nhập Excel'
                    : 'Kết quả nhập danh mục hàng hóa'}
              </div>
              <div style={{ fontSize: 12, opacity: 0.9 }}>
                {!result
                  ? 'Hỗ trợ tạo mới (để trống Mã hàng), cập nhật (điền Mã hàng có sẵn) và ĐVT quy đổi'
                  : `${result.fileName} — Tổng ${result.summary.totalRows} dòng`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            style={{
              background: 'rgba(255,255,255,0.16)',
              border: 'none',
              color: '#ffffff',
              borderRadius: 6,
              padding: 5,
              cursor: isBusy ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
            }}
            title="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            padding: 20,
            overflowY: 'auto',
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {errorMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 8,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {!result && (
            <>
              {/* Download Template Card */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                }}
              >
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f766e' }}>
                    Bước 1: Tải file mẫu chuẩn (.xlsx)
                  </div>
                  <div style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>
                    Đã tích hợp sẵn dropdown <strong>Nhóm hàng thật của cửa hàng</strong>, định dạng Text cho Mã vạch và sheet hướng dẫn.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={isLoadingTemplate || isBusy}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 14px',
                    borderRadius: 8,
                    border: '1px solid #0f766e',
                    background: '#ffffff',
                    color: '#0f766e',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: isLoadingTemplate ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isLoadingTemplate ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  <span>Tải file mẫu</span>
                </button>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isBusy) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => !isBusy && fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${isDragging ? '#0f766e' : '#cbd5e1'}`,
                  background: isDragging ? '#f0fdfa' : '#f8fafc',
                  borderRadius: 12,
                  padding: '32px 20px',
                  textAlign: 'center',
                  cursor: isBusy ? 'wait' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {isBusy ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <Loader2 size={32} color="#0f766e" className="animate-spin" />
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                      Đang kiểm tra dữ liệu file Excel...
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        background: '#ccfbf1',
                        color: '#0f766e',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Upload size={20} />
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                      Bước 2: Kéo thả file Excel vào đây hoặc bấm để chọn file
                    </div>
                    <div style={{ fontSize: 12.5, color: '#64748b' }}>
                      Chấp nhận <code>.xlsx</code> (tối đa 10MB). Hệ thống sẽ kiểm tra trước từng dòng, chưa ghi vào CSDL ngay.
                    </div>
                  </div>
                )}
              </div>

              <div
                style={{
                  fontSize: 12,
                  color: '#475569',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '10px 12px',
                  lineHeight: 1.55,
                }}
              >
                <div>• Bạn cũng có thể dùng trực tiếp file xuất từ nút <strong>Xuất Excel</strong> để sửa hàng loạt rồi nhập lại.</div>
                <div>• Cột <strong>Đơn vị quy đổi</strong> theo cú pháp: <code>Lốc:6:58000; Thùng:24:225000:893...</code></div>
              </div>
            </>
          )}

          {result && (
            <>
              {/* KPI summary + Quick filter */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12.5, fontWeight: 700 }}>
                  <span style={{ padding: '4px 10px', borderRadius: 6, background: '#ecfdf5', color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <PlusCircle size={13} /> Tạo mới: {result.summary.createCount}
                  </span>
                  <span style={{ padding: '4px 10px', borderRadius: 6, background: '#eff6ff', color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Edit3 size={13} /> Cập nhật: {result.summary.updateCount}
                  </span>
                  <span style={{ padding: '4px 10px', borderRadius: 6, background: '#f1f5f9', color: '#475569', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <MinusCircle size={13} /> Không đổi: {result.summary.unchangedCount}
                  </span>
                  <span style={{ padding: '4px 10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <XCircle size={13} /> Lỗi: {result.summary.errorCount}
                  </span>
                </div>

                <div style={{ display: 'inline-flex', gap: 4, background: '#f1f5f9', padding: 3, borderRadius: 8 }}>
                  {(
                    [
                      { key: 'ALL', label: `Tất cả (${result.rows.length})` },
                      { key: 'APPLICABLE', label: `Sẽ ghi (${result.summary.applicableCount})` },
                      { key: 'ERROR', label: `Lỗi (${result.summary.errorCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setRowFilter(tab.key)}
                      style={{
                        border: 'none',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: rowFilter === tab.key ? '#ffffff' : 'transparent',
                        color: rowFilter === tab.key ? '#0f172a' : '#64748b',
                        boxShadow: rowFilter === tab.key ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {result.isPreview && result.summary.errorCount > 0 && result.summary.applicableCount > 0 && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 8,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#92400e',
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  Có <strong>{result.summary.errorCount}</strong> dòng lỗi sẽ bị bỏ qua. Bấm <strong>Xác nhận Import</strong> để chỉ áp dụng <strong>{result.summary.applicableCount}</strong> dòng hợp lệ, hoặc sửa file rồi chọn lại.
                </div>
              )}

              {!result.isPreview && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <CheckCircle2 size={18} />
                  <span>
                    Đã hoàn tất import: tạo mới {result.summary.createCount} SP, cập nhật {result.summary.updateCount} SP
                    {result.summary.unchangedCount > 0 ? `, giữ nguyên ${result.summary.unchangedCount} SP` : ''}
                    {result.summary.errorCount > 0 ? `, bỏ qua ${result.summary.errorCount} dòng lỗi` : ''}.
                  </span>
                </div>
              )}

              {/* Preview / Result Table */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  overflow: 'auto',
                  flex: 1,
                  minHeight: 180,
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'left' }}>
                      <th style={{ padding: '9px 10px', width: 54, whiteSpace: 'nowrap' }}>Dòng</th>
                      <th style={{ padding: '9px 10px', width: 120, whiteSpace: 'nowrap' }}>Mã hàng</th>
                      <th style={{ padding: '9px 10px', minWidth: 180 }}>Tên hàng</th>
                      <th style={{ padding: '9px 10px', minWidth: 140 }}>Nhóm hàng</th>
                      <th style={{ padding: '9px 10px', minWidth: 140 }}>ĐVT &amp; Quy đổi</th>
                      <th style={{ padding: '9px 10px', width: 110, textAlign: 'right', whiteSpace: 'nowrap' }}>Giá bán</th>
                      <th style={{ padding: '9px 10px', width: 100, textAlign: 'center', whiteSpace: 'nowrap' }}>Trạng thái</th>
                      <th style={{ padding: '9px 10px', minWidth: 200 }}>Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
                          Không có dòng nào thuộc bộ lọc này.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row) => {
                        const meta = actionMeta[row.action] || actionMeta.UNCHANGED;
                        return (
                          <tr
                            key={`${row.rowNumber}-${row.productCode}`}
                            style={{
                              borderTop: '1px solid #f1f5f9',
                              background: row.action === 'ERROR' ? '#fffafa' : '#ffffff',
                            }}
                          >
                            <td style={{ padding: '8px 10px', color: '#64748b', fontWeight: 600 }}>
                              {row.rowNumber}
                            </td>
                            <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}>
                              {row.productCode}
                            </td>
                            <td style={{ padding: '8px 10px', fontWeight: 600, color: '#0f172a' }}>
                              {row.productName}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#334155' }}>
                              {row.categoryDisplay}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#334155' }}>
                              {row.unitsSummary}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                              {Math.round(row.sellingPrice || 0).toLocaleString('vi-VN')}đ
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: 6,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  background: meta.bg,
                                  color: meta.color,
                                  border: `1px solid ${meta.border}`,
                                }}
                              >
                                {meta.label}
                              </span>
                            </td>
                            <td
                              style={{
                                padding: '8px 10px',
                                fontSize: 12,
                                color: row.action === 'ERROR' ? '#b91c1c' : '#475569',
                              }}
                            >
                              {row.message}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xlsm"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div>
            {result && (
              <button
                type="button"
                onClick={() => {
                  resetState();
                  fileInputRef.current?.click();
                }}
                disabled={isBusy}
                className="po-btn po-btn-secondary"
                style={{ height: 36, fontSize: 13 }}
              >
                <RefreshCw size={14} />
                <span>Chọn file khác</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={handleClose}
              disabled={isBusy}
              className="po-btn po-btn-secondary"
              style={{ height: 36, fontSize: 13 }}
            >
              {result && !result.isPreview ? 'Đóng' : 'Hủy'}
            </button>

            {result && result.isPreview && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={!canConfirm}
                style={{
                  height: 36,
                  padding: '0 18px',
                  borderRadius: 8,
                  border: 'none',
                  background: canConfirm ? '#0f766e' : '#94a3b8',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: canConfirm ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                <span>
                  {isBusy
                    ? 'Đang import...'
                    : `Xác nhận Import (${result.summary.applicableCount} SP)`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

