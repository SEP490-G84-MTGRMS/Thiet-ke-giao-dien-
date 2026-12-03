import { useState, useEffect, useCallback, useMemo } from 'react';
import type { FC, FormEvent } from 'react';
import type {
  SupplierSummary,
  APLedgerEntry,
  SupplierApSummary,
  SupplierApAging,
  APDocType,
  RecordAPTransactionCommand,
} from '../../types/supplier.types';
import { supplierApi } from '../../api/supplierApi';
import { exportSupplierApStatementExcel } from '../../lib/apStatementExcel';
import { SupplierPayablePaymentModal } from './SupplierPayablePaymentModal';
import { TablePagination } from '../../../../components/common/TablePagination';
import { MoneyInput } from '../../../../components/common/MoneyInput';
import {
  FileSpreadsheet,
  CircleDollarSign,
  Pencil,
  Loader2,
  AlertCircle,
  X,
  ArrowUpDown,
  Calendar,
  Clock,
} from 'lucide-react';

interface Props {
  supplier: SupplierSummary;
  /** Optional static fixture (used in unit tests). Omit in app to load live data from API. */
  apLedgers?: APLedgerEntry[];
  actorName?: string;
  onDebtChanged?: (summary: SupplierApSummary) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const DOC_TYPE_OPTIONS: Array<{ value: APDocType | ''; label: string }> = [
  { value: '', label: 'Tất cả giao dịch' },
  { value: 'PurchaseInvoice', label: 'Nhập hàng' },
  { value: 'PaymentVoucher', label: 'Thanh toán' },
  { value: 'ReturnAdjustment', label: 'Trả hàng / Điều chỉnh' },
  { value: 'ServiceInvoice', label: 'Dịch vụ' },
];

function resolveEntryTypeLabel(entry: APLedgerEntry): string {
  const desc = (entry.description || '').toLowerCase();
  if (desc.startsWith('chiết khấu thanh toán')) return 'Chiết khấu thanh toán';
  if (desc.startsWith('điều chỉnh')) return 'Điều chỉnh';
  switch (entry.docType) {
    case 'PurchaseInvoice':
      return 'Nhập hàng';
    case 'PaymentVoucher':
      return 'Thanh toán';
    case 'ReturnAdjustment':
      return 'Trả hàng';
    case 'ServiceInvoice':
      return 'Dịch vụ';
    default:
      return entry.docTypeName || entry.docType;
  }
}

function formatDateTimeVi(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatNum(val: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(val));
}

type ApSortField = 'docNo' | 'transactionDate' | 'type' | 'amount' | 'balanceAfter';
type SortDir = 'asc' | 'desc';

function buildFallbackAging(currentDebt: number, overdueDebt: number): SupplierApAging {
  const safeCurrent = Math.max(0, currentDebt - overdueDebt);
  return {
    current: safeCurrent,
    days1To30: overdueDebt,
    days31To60: 0,
    days61To90: 0,
    over90Days: 0,
    totalOverdue: overdueDebt,
    totalDebt: currentDebt,
  };
}

export const SupplierPayablesTab: FC<Props> = ({
  supplier,
  apLedgers: staticLedgers,
  actorName = 'Chủ cửa hàng',
  onDebtChanged,
  onNotify,
}) => {
  const isStaticMode = staticLedgers !== undefined;

  const [summary, setSummary] = useState<SupplierApSummary | null>(null);
  const [ledgers, setLedgers] = useState<APLedgerEntry[]>(staticLedgers ?? []);
  const [totalItems, setTotalItems] = useState<number>(staticLedgers?.length ?? 0);

  // Filter, sort & pagination
  const [docType, setDocType] = useState<APDocType | ''>('');
  const [sortField, setSortField] = useState<ApSortField | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [pageIndex, setPageIndex] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Async states
  const [isLoading, setIsLoading] = useState<boolean>(!isStaticMode);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Modals
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState<boolean>(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);

  const [quickModalMode, setQuickModalMode] = useState<'adjust' | 'discount' | null>(null);
  const [quickAmount, setQuickAmount] = useState<number>(0);
  const [quickDateTime, setQuickDateTime] = useState<string>(() => toLocalDateTimeInputValue(new Date()));
  const [quickNote, setQuickNote] = useState<string>('');
  const [quickError, setQuickError] = useState<string>('');
  const [isSubmittingQuick, setIsSubmittingQuick] = useState<boolean>(false);

  const handleSort = (field: ApSortField) => {
    if (sortField === field) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortField(null);
        setSortDir('asc');
      }
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedLedgers = useMemo(() => {
    if (!sortField) return ledgers;
    return [...ledgers].sort((a, b) => {
      let valA: string | number = '';
      let valB: string | number = '';
      switch (sortField) {
        case 'docNo':
          valA = (a.docNo || '').toLowerCase();
          valB = (b.docNo || '').toLowerCase();
          break;
        case 'transactionDate':
          valA = new Date(a.transactionDate).getTime() || 0;
          valB = new Date(b.transactionDate).getTime() || 0;
          break;
        case 'type':
          valA = resolveEntryTypeLabel(a).toLowerCase();
          valB = resolveEntryTypeLabel(b).toLowerCase();
          break;
        case 'amount':
          valA = a.direction === -1 ? -Math.abs(a.amount) : Math.abs(a.amount);
          valB = b.direction === -1 ? -Math.abs(b.amount) : Math.abs(b.amount);
          break;
        case 'balanceAfter':
          valA = a.balanceAfter;
          valB = b.balanceAfter;
          break;
      }
      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [ledgers, sortField, sortDir]);

  const sortIcon = (field: ApSortField) => (
    <ArrowUpDown
      size={12}
      style={{ color: sortField === field ? '#0f766e' : '#94a3b8', flexShrink: 0 }}
    />
  );

  const currentDebt = summary ? summary.currentDebt : supplier.currentDebt;
  const overdueDebt = summary ? summary.overdueDebt : supplier.overdueDebt;
  const aging: SupplierApAging = summary?.aging ?? buildFallbackAging(currentDebt, overdueDebt);

  useEffect(() => {
    if (staticLedgers !== undefined) {
      setLedgers(staticLedgers);
      setTotalItems(staticLedgers.length);
    }
  }, [staticLedgers]);

  const loadData = useCallback(
    async (opts?: { page?: number; size?: number; type?: APDocType | '' }) => {
      if (isStaticMode) return;
      const nextPage = opts?.page ?? pageIndex;
      const nextSize = opts?.size ?? pageSize;
      const nextType = opts?.type !== undefined ? opts.type : docType;

      setIsLoading(true);
      setErrorMessage(null);
      try {
        const [summaryRes, ledgerRes] = await Promise.all([
          supplierApi.getAPSummary(supplier.id),
          supplierApi.getAPLedger(supplier.id, {
            docType: nextType || undefined,
            pageIndex: nextPage,
            pageSize: nextSize,
          }),
        ]);
        setSummary(summaryRes);
        setLedgers(ledgerRes.items || []);
        setTotalItems(ledgerRes.totalItems ?? ledgerRes.items?.length ?? 0);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Không thể tải dữ liệu công nợ nhà cung cấp.');
      } finally {
        setIsLoading(false);
      }
    },
    [isStaticMode, supplier.id, pageIndex, pageSize, docType]
  );

  useEffect(() => {
    if (isStaticMode) return;
    void loadData();
  }, [isStaticMode, loadData]);

  const refreshAfterMutation = async () => {
    const [freshSummary, freshLedger] = await Promise.all([
      supplierApi.getAPSummary(supplier.id),
      supplierApi.getAPLedger(supplier.id, {
        docType: docType || undefined,
        pageIndex: 1,
        pageSize,
      }),
    ]);
    setPageIndex(1);
    setSummary(freshSummary);
    setLedgers(freshLedger.items || []);
    setTotalItems(freshLedger.totalItems ?? freshLedger.items?.length ?? 0);
    onDebtChanged?.(freshSummary);
  };

  const handleConfirmPayment = async (
    command: RecordAPTransactionCommand,
    options?: { print?: boolean }
  ) => {
    setIsSubmittingPayment(true);
    try {
      const created = await supplierApi.recordAPTransaction(supplier.id, command);
      setIsPaymentModalOpen(false);
      onNotify?.(
        options?.print
          ? `Đã tạo và gửi in phiếu chi ${created.docNo} (${formatNum(created.amount)} đ) cho ${supplier.name}.`
          : `Đã tạo phiếu chi ${created.docNo} (${formatNum(created.amount)} đ) cho ${supplier.name}.`,
        'success'
      );
      await refreshAfterMutation();
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const openQuickModal = (mode: 'adjust' | 'discount') => {
    setQuickModalMode(mode);
    setQuickAmount(mode === 'adjust' ? Math.round(currentDebt) : 0);
    setQuickDateTime(toLocalDateTimeInputValue(new Date()));
    setQuickNote('');
    setQuickError('');
  };

  const handleSubmitQuickModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickModalMode || isSubmittingQuick) return;

    const parsedDate = quickDateTime ? new Date(quickDateTime) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    if (quickModalMode === 'adjust') {
      const targetDebt = Math.max(0, Math.round(quickAmount));
      const diff = targetDebt - Math.round(currentDebt);
      if (diff === 0) {
        setQuickError('Giá trị nợ điều chỉnh trùng với nợ hiện tại.');
        return;
      }
      setIsSubmittingQuick(true);
      setQuickError('');
      try {
        await supplierApi.recordAPTransaction(supplier.id, {
          supplierId: supplier.id,
          transactionDate: isoDate,
          docType: diff > 0 ? 'PurchaseInvoice' : 'ReturnAdjustment',
          docNo: `CB-${Date.now().toString().slice(-6)}`,
          amount: Math.abs(diff),
          direction: diff > 0 ? 1 : -1,
          description: quickNote.trim()
            ? `Điều chỉnh công nợ: ${quickNote.trim()}`
            : `Điều chỉnh công nợ về ${formatNum(targetDebt)} đ`,
          createdByName: actorName,
          idempotencyKey: `ap-adj-${Date.now()}`,
        });
        setQuickModalMode(null);
        onNotify?.(`Đã điều chỉnh công nợ ${supplier.name} về ${formatNum(targetDebt)} đ.`, 'success');
        await refreshAfterMutation();
      } catch (err: any) {
        setQuickError(err?.message || 'Không thể điều chỉnh công nợ.');
      } finally {
        setIsSubmittingQuick(false);
      }
      return;
    }

    // Discount mode
    const discountVal = Math.round(quickAmount);
    if (discountVal <= 0) {
      setQuickError('Vui lòng nhập số tiền chiết khấu lớn hơn 0.');
      return;
    }
    if (discountVal > currentDebt) {
      setQuickError(`Số tiền chiết khấu không được vượt quá nợ hiện tại (${formatNum(currentDebt)} đ).`);
      return;
    }
    setIsSubmittingQuick(true);
    setQuickError('');
    try {
      await supplierApi.recordAPTransaction(supplier.id, {
        supplierId: supplier.id,
        transactionDate: isoDate,
        docType: 'ReturnAdjustment',
        docNo: `CK-${Date.now().toString().slice(-6)}`,
        amount: discountVal,
        direction: -1,
        description: quickNote.trim()
          ? `Chiết khấu thanh toán: ${quickNote.trim()}`
          : `Chiết khấu thanh toán NCC ${supplier.name}`,
        createdByName: actorName,
        idempotencyKey: `ap-ck-${Date.now()}`,
      });
      setQuickModalMode(null);
      onNotify?.(`Đã ghi nhận chiết khấu thanh toán ${formatNum(discountVal)} đ.`, 'success');
      await refreshAfterMutation();
    } catch (err: any) {
      setQuickError(err?.message || 'Không thể ghi nhận chiết khấu thanh toán.');
    } finally {
      setIsSubmittingQuick(false);
    }
  };

  const handleExportExcel = async (mode: 'debt' | 'ledger') => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      let rowsToExport = ledgers;
      if (!isStaticMode && totalItems > ledgers.length) {
        const allRes = await supplierApi.getAPLedger(supplier.id, {
          docType: docType || undefined,
          pageIndex: 1,
          pageSize: Math.min(Math.max(totalItems, 100), 1000),
        });
        rowsToExport = allRes.items || ledgers;
      }

      await exportSupplierApStatementExcel({
        supplier,
        aging,
        currentDebt,
        ledgers: rowsToExport,
      });
      onNotify?.(
        mode === 'debt'
          ? `Đã xuất file công nợ NCC ${supplier.name}.`
          : `Đã xuất file danh sách giao dịch NCC ${supplier.name}.`,
        'success'
      );
    } catch (err: any) {
      onNotify?.(err?.message || 'Không thể xuất file công nợ.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="supplier-detail-card sup-ap-flat-card">
        {/* Top bar: Nợ cần trả hiện tại + dropdown lọc như ảnh tham chiếu 1 */}
        <div className="sup-ap-toolbar-row">
          <div className="sup-ap-inline-debt">
            <span className="sup-ap-inline-debt-label">Nợ cần trả hiện tại:</span>
            <strong data-testid="ap-total-debt" className="sup-ap-inline-debt-value">
              {formatNum(currentDebt)} đ
            </strong>
          </div>

          {!isStaticMode && (
            <select
              data-testid="ap-filter-doc-type"
              aria-label="Lọc loại giao dịch"
              value={docType}
              onChange={(e) => {
                setDocType(e.target.value as APDocType | '');
                setPageIndex(1);
              }}
              className="sup-ap-filter-select"
            >
              {DOC_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value || 'ALL'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Error banner */}
        {errorMessage && (
          <div
            role="alert"
            style={{
              marginBottom: 12,
              padding: '10px 14px',
              borderRadius: 6,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: 12.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={15} />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              style={{
                padding: '4px 10px',
                borderRadius: 5,
                border: '1px solid #f87171',
                background: '#fff',
                color: '#b91c1c',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Bảng 5 cột chuẩn theo ảnh tham chiếu 1 (có lọc sắp xếp lên/xuống từng cột) */}
        <div className="sup-ap-ledger-table-wrap">
          <table className="sup-ap-ledger-table">
            <thead>
              <tr>
                <th
                  style={{ width: '18%', minWidth: 165, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('docNo')}
                  title="Sắp xếp theo mã phiếu"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Mã phiếu</span>
                    {sortIcon('docNo')}
                  </div>
                </th>
                <th
                  style={{ width: '18%', minWidth: 145, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('transactionDate')}
                  title="Sắp xếp theo thời gian"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Thời gian</span>
                    {sortIcon('transactionDate')}
                  </div>
                </th>
                <th
                  style={{ width: '28%', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('type')}
                  title="Sắp xếp theo loại giao dịch"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Loại</span>
                    {sortIcon('type')}
                  </div>
                </th>
                <th
                  style={{ width: '16%', textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('amount')}
                  title="Sắp xếp theo giá trị"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, width: '100%' }}>
                    <span>Giá trị</span>
                    {sortIcon('amount')}
                  </div>
                </th>
                <th
                  style={{ width: '20%', textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('balanceAfter')}
                  title="Sắp xếp theo nợ cần trả nhà cung cấp"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, width: '100%' }}>
                    <span>Nợ cần trả nhà cung cấp</span>
                    {sortIcon('balanceAfter')}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Đang tải dữ liệu công nợ...</span>
                    </div>
                  </td>
                </tr>
              ) : sortedLedgers.length > 0 ? (
                sortedLedgers.map((entry) => {
                  const signedVal = entry.direction === -1 ? -Math.abs(entry.amount) : Math.abs(entry.amount);
                  return (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="sup-ap-doc-code">{entry.docNo}</span>
                      </td>
                      <td className="sup-ap-time-cell">
                        {formatDateTimeVi(entry.transactionDate)}
                      </td>
                      <td style={{ color: '#1e293b' }}>
                        {resolveEntryTypeLabel(entry)}
                      </td>
                      <td className="sup-ap-num-cell">
                        {signedVal < 0 ? `-${formatNum(Math.abs(signedVal))}` : formatNum(signedVal)}
                      </td>
                      <td className="sup-ap-num-cell sup-ap-num-cell--balance">
                        {formatNum(entry.balanceAfter)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '32px 20px', color: '#64748b' }}>
                    <div style={{ fontWeight: 500, color: '#475569', fontSize: 13 }}>
                      {docType
                        ? 'Không có giao dịch phù hợp với bộ lọc đã chọn.'
                        : 'Chưa có giao dịch công nợ nào được ghi nhận.'}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {!isStaticMode && totalItems > 0 && (
            <TablePagination
              currentPage={pageIndex}
              pageSize={pageSize}
              totalItems={totalItems}
              pageSizeOptions={[10, 15, 25, 50]}
              onPageChange={setPageIndex}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPageIndex(1);
              }}
              itemLabel="giao dịch"
              isLoading={isLoading}
            />
          )}
        </div>

        {/* Footer hành động theo ảnh tham chiếu 1 */}
        <div className="sup-ap-bottom-bar">
          <div className="sup-ap-bottom-left">
            <button
              type="button"
              data-testid="btn-export-ap-excel"
              className="sup-ap-ghost-btn"
              disabled={isLoading || isExporting}
              onClick={() => void handleExportExcel('debt')}
            >
              {isExporting ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={15} />}
              <span>Xuất file công nợ</span>
            </button>
          </div>

          <div className="sup-ap-bottom-right">
            <button
              type="button"
              data-testid="btn-open-ap-payment"
              className="sup-pay-btn-primary"
              disabled={currentDebt <= 0}
              title={currentDebt <= 0 ? 'Nhà cung cấp không còn dư nợ' : 'Tạo phiếu chi thanh toán công nợ'}
              onClick={() => setIsPaymentModalOpen(true)}
              style={{ opacity: currentDebt <= 0 ? 0.55 : 1, cursor: currentDebt <= 0 ? 'not-allowed' : 'pointer' }}
            >
              <CircleDollarSign size={15} />
              <span>Thanh toán</span>
            </button>

            <button
              type="button"
              className="sup-pay-btn-secondary"
              onClick={() => openQuickModal('adjust')}
            >
              <Pencil size={14} />
              <span>Điều chỉnh</span>
            </button>

            <button
              type="button"
              className="sup-pay-btn-secondary"
              disabled={currentDebt <= 0}
              onClick={() => openQuickModal('discount')}
              style={{ opacity: currentDebt <= 0 ? 0.55 : 1, cursor: currentDebt <= 0 ? 'not-allowed' : 'pointer' }}
            >
              <CircleDollarSign size={14} />
              <span>Chiết khấu thanh toán</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Thanh toán công nợ (base theo ảnh 2, giữ Nguồn chi) */}
      <SupplierPayablePaymentModal
        isOpen={isPaymentModalOpen}
        supplier={supplier}
        currentDebt={currentDebt}
        actorName={actorName}
        isSubmitting={isSubmittingPayment}
        ledgers={ledgers}
        onClose={() => setIsPaymentModalOpen(false)}
        onConfirm={handleConfirmPayment}
      />

      {/* Modal gọn cho Điều chỉnh / Chiết khấu thanh toán */}
      {quickModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9990,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 10,
              width: '100%',
              maxWidth: 440,
              boxShadow: '0 20px 44px rgba(15, 23, 42, 0.24)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                  {quickModalMode === 'adjust' ? 'Điều chỉnh công nợ' : 'Chiết khấu thanh toán'}
                </h3>
                <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                  {supplier.name} · Nợ hiện tại: {formatNum(currentDebt)} đ
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickModalMode(null)}
                aria-label="Đóng"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: 4,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitQuickModal} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {quickError && (
                <div
                  role="alert"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  {quickError}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  {quickModalMode === 'adjust' ? 'Giá trị nợ điều chỉnh' : 'Số tiền chiết khấu'}
                </label>
                <MoneyInput
                  value={quickAmount}
                  showWords={false}
                  onChange={(val) => {
                    setQuickAmount(val);
                    setQuickError('');
                  }}
                  placeholder="0"
                />
              </div>

              <div>
                <label htmlFor="ap-quick-datetime" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Thời gian
                </label>
                <div className="sup-pay-datetime-wrap" title="Chọn ngày giờ">
                  <span className="sup-pay-datetime-text">
                    {formatDateTimeVi(quickDateTime)}
                  </span>
                  <span className="sup-pay-datetime-icons">
                    <Calendar size={14} />
                    <Clock size={14} />
                  </span>
                  <input
                    id="ap-quick-datetime"
                    data-testid="ap-quick-datetime"
                    type="datetime-local"
                    value={quickDateTime}
                    onChange={(e) => setQuickDateTime(e.target.value)}
                    onClick={(e) => {
                      try {
                        (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                      } catch {}
                    }}
                    className="sup-date-native-overlay"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  placeholder="Nhập lý do..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: 13,
                    borderRadius: 7,
                    border: '1px solid #cbd5e1',
                    outline: 'none',
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => setQuickModalMode(null)}
                  className="sup-pay-btn-secondary"
                >
                  Bỏ qua
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingQuick}
                  className="sup-pay-btn-primary"
                >
                  {isSubmittingQuick ? 'Đang lưu...' : 'Xác nhận'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
