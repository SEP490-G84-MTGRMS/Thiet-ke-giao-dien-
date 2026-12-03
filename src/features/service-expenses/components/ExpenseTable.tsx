import { useState, useRef, useEffect } from 'react';
import type { FC } from 'react';
import { createPortal } from 'react-dom';
import {
  EyeIcon,
  CloseIcon,
  AuditIcon,
  CheckCircleIcon,
} from '../../admin/components';
import { TablePagination } from '../../../components/common';
import {
  EXPENSE_CATEGORY_LABELS,
  type ServiceExpenseDto,
} from '../types/expense.types';
import { ExpenseStatusBadge } from './ExpenseStatusBadge';
import { formatMoney } from '../../finance/utils/formatters';
import { MoreHorizontal, ExternalLink, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export interface ExpenseTableProps {
  data?: ServiceExpenseDto[];
  isLoading?: boolean;
  totalItems?: number;
  page?: number;
  pageSize?: number;
  canManageExpenses?: boolean;
  onPageChange: (newPage: number) => void;
  onPageSizeChange?: (newPageSize: number) => void;
  onViewBill: (url: string, title: string) => void;
  onPay: (item: ServiceExpenseDto) => void;
  onApprove?: (item: ServiceExpenseDto) => void;
  onReject?: (item: ServiceExpenseDto) => void;
  onToggleTaxDeductible?: (item: ServiceExpenseDto) => void;
  onCancel: (item: ServiceExpenseDto) => void;
}

function cleanExpenseNote(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .split('|')
    .map((part) => part.replace(/^\[(ĐÃ HỦY|TỪ CHỐI DUYỆT)\]:\s*/i, '').trim())
    .filter(
      (part) =>
        part &&
        !/^(Đã duyệt chi|Đã chi thanh toán|Đã giải ngân|Xuất quỹ chi tiền)/i.test(part)
    )
    .join(' · ');
}

export const ExpenseTable: FC<ExpenseTableProps> = ({
  data = [],
  isLoading = false,
  totalItems = 0,
  page = 1,
  pageSize = 10,
  canManageExpenses = true,
  onPageChange,
  onPageSizeChange,
  onViewBill,
  onPay,
  onApprove,
  onReject,
  onToggleTaxDeductible,
  onCancel,
}) => {
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState<{ id: string; anchor: HTMLButtonElement } | null>(null);
  const menuAnchor = openMenu?.anchor.getBoundingClientRect();

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    const handleOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Element && !event.target.closest('.expense-row-menu')) close();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        openMenu.anchor.focus();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [openMenu]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [hasScrollY, setHasScrollY] = useState(false);

  useEffect(() => {
    const updateScrollState = () => {
      if (bodyRef.current) {
        setHasScrollY(bodyRef.current.scrollHeight > bodyRef.current.clientHeight);
      }
    };
    updateScrollState();
    let observer: ResizeObserver | null = null;
    if (bodyRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(bodyRef.current);
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
    };
  }, [data, pageSize]);

  const handleBodyScroll = () => {
    if (headerRef.current && bodyRef.current) {
      headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
    }
  };

  const tableColGroup = (
    <colgroup>
      <col style={{ width: '14%' }} />
      <col style={{ width: '14.5%' }} />
      <col style={{ width: '13%' }} />
      <col style={{ width: '19.5%' }} />
      <col style={{ width: '9%' }} />
      <col style={{ width: '10%' }} />
      <col style={{ width: '9%' }} />
      <col style={{ width: '11%' }} />
    </colgroup>
  );

  const thPlainStyle: React.CSSProperties = {
    textTransform: 'none',
    letterSpacing: '0',
    fontSize: '11.5px',
    color: '#475569',
  };

  return (
    <div className="so-list-table-card">
      {/* ── Fixed Table Header ── */}
      <div
        ref={headerRef}
        className="so-list-table-head"
        style={{ paddingRight: hasScrollY ? 6 : 0 }}
      >
        <table className="so-list-table so-list-table--readable expense-responsive-table">
          {tableColGroup}
          <thead>
            <tr>
              <th className="so-list-th" style={thPlainStyle}>Mã phiếu</th>
              <th className="so-list-th" style={thPlainStyle}>Danh mục</th>
              <th className="so-list-th" style={thPlainStyle}>Chi nhánh</th>
              <th className="so-list-th" style={thPlainStyle}>Nhà cung cấp / Nội dung</th>
              <th className="so-list-th" style={thPlainStyle}>Hạn trả</th>
              <th className="so-list-th" style={{ ...thPlainStyle, textAlign: 'right' }}>Số tiền</th>
              <th className="so-list-th" style={{ ...thPlainStyle, textAlign: 'left' }}>Trạng thái</th>
              <th className="so-list-th" style={{ ...thPlainStyle, textAlign: 'right', paddingRight: '14px' }}>Thao tác</th>
            </tr>
          </thead>
        </table>
      </div>

      {/* ── Scrollable Table Body ── */}
      <div
        ref={bodyRef}
        className="so-list-table-body"
        onScroll={handleBodyScroll}
      >
        {isLoading ? (
          <div style={{ padding: '60px 24px', textAlign: 'center', color: '#64748b' }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 10px', color: '#0f766e' }} />
            <p style={{ margin: 0, fontWeight: 600, fontSize: '13px' }}>Đang tải danh sách chi phí vận hành...</p>
          </div>
        ) : data.length === 0 ? (
          <div style={{ padding: '64px 24px', textAlign: 'center' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                background: '#f0fdfa',
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
                color: '#0f766e',
              }}
            >
              <AuditIcon size={24} color="#0f766e" />
            </div>
            <h4
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                color: '#0f172a',
                margin: '0 0 6px',
              }}
            >
              Không có khoản phải trả nào
            </h4>
            <p style={{ fontSize: '0.82rem', color: '#64748b', margin: 0 }}>
              Chưa có khoản chi nào phù hợp với bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <table className="so-list-table so-list-table--readable expense-responsive-table">
            {tableColGroup}
            <tbody>
              {data.map((item) => {
                const isCancelled = item.status === 'Cancelled';
                const cleanedNote = cleanExpenseNote(item.note);

                return (
                <tr
                  key={item.expenseId}
                  className="so-list-row"
                  style={{ opacity: isCancelled ? 0.58 : 1 }}
                >
                  {/* Mã phiếu */}
                  <td className="so-list-td">
                    <span
                      style={{
                        fontFamily: 'var(--font-mono, monospace)',
                        fontWeight: 600,
                        fontSize: 12,
                        color: '#0f172a',
                        wordBreak: 'break-all',
                        textDecoration: isCancelled ? 'line-through' : 'none',
                      }}
                    >
                      {item.voucherCode || item.expenseId}
                    </span>
                  </td>

                  {/* Danh mục chi phí */}
                  <td className="so-list-td">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 500, color: '#1e293b', fontSize: '12.5px' }}>
                          {EXPENSE_CATEGORY_LABELS[item.category] || item.category}
                        </span>
                        {!isCancelled && item.isFlaggedAsSuspiciousSplit && (
                          <button
                            type="button"
                            onClick={() => {
                              if (item.status === 'Pending' && item.approvalStatus !== 'Approved' && onApprove) {
                                onApprove(item);
                              }
                            }}
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 600,
                              color: '#b91c1c',
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              borderRadius: '4px',
                              padding: '0 5px',
                              lineHeight: '16px',
                              cursor: item.status === 'Pending' && item.approvalStatus !== 'Approved' && onApprove ? 'pointer' : 'default',
                            }}
                            title={
                              item.status === 'Pending' && item.approvalStatus !== 'Approved'
                                ? `${item.suspiciousReason || 'Nghi vấn xé nhỏ hạn mức chi'} — Bấm để giải trình & phê duyệt`
                                : item.suspiciousReason || 'Đã gắn cờ nghi vấn xé nhỏ hạn mức chi'
                            }
                          >
                            Nghi vấn
                          </button>
                        )}
                      </div>

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canManageExpenses && onToggleTaxDeductible) {
                              onToggleTaxDeductible(item);
                            }
                          }}
                          style={{
                            padding: 0,
                            border: 'none',
                            background: 'transparent',
                            fontSize: '11px',
                            fontWeight: 500,
                            color: item.isTaxDeductible === false ? '#b45309' : '#64748b',
                            cursor: canManageExpenses && onToggleTaxDeductible ? 'pointer' : 'default',
                            textDecoration: canManageExpenses && onToggleTaxDeductible ? 'underline dotted' : 'none',
                            textUnderlineOffset: '2px',
                          }}
                          title={
                            item.isTaxDeductible === false
                              ? item.status === 'Paid' && item.amount >= 5_000_000 && item.paymentSourceType !== 'Bank'
                                ? 'Loại trừ thuế: Chi từ 5.000.000đ trở lên bằng tiền mặt (Điều 6 NĐ 68/2026 yêu cầu chuyển khoản).'
                                : 'Loại trừ thuế: Đang không tính vào chi phí trừ thuế TNCN. Bấm để chuyển sang Được trừ thuế.'
                              : 'Được trừ thuế — Bấm để chuyển sang Loại trừ thuế nếu là khoản chi nội bộ/cá nhân.'
                          }
                        >
                          {item.isTaxDeductible === false ? 'Loại trừ thuế' : 'Được trừ thuế'}
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Chi nhánh */}
                  <td className="so-list-td" style={{ color: '#475569', fontSize: '12px', lineHeight: 1.35 }}>
                    {item.branchName || 'Không xác định'}
                  </td>

                  {/* NCC / Diễn giải */}
                  <td className="so-list-td">
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '12.5px',
                        color: '#0f172a',
                        textDecoration: isCancelled ? 'line-through' : 'none',
                      }}
                    >
                      {item.vendorName?.trim() || 'Chưa ghi đơn vị'}
                    </div>
                    {cleanedNote && (
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: '#64748b',
                          marginTop: 1,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.note || undefined}
                      >
                        {cleanedNote}
                      </div>
                    )}
                  </td>

                  {/* Hạn thanh toán */}
                  <td className="so-list-td" style={{ color: '#475569', fontSize: '12px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {item.dueDate
                      ? (/^\d{4}-\d{2}-\d{2}/.test(item.dueDate)
                          ? item.dueDate.slice(0, 10).split('-').reverse().join('/')
                          : item.dueDate)
                      : '—'}
                  </td>

                  {/* Số tiền */}
                  <td
                    className="so-list-td"
                    style={{
                      fontWeight: 600,
                      textAlign: 'right',
                      color: '#0f172a',
                      fontVariantNumeric: 'tabular-nums',
                      textDecoration: isCancelled ? 'line-through' : 'none',
                    }}
                  >
                    {formatMoney(item.amount)}
                  </td>

                  {/* Trạng thái */}
                  <td className="so-list-td" style={{ textAlign: 'left' }}>
                    <ExpenseStatusBadge status={item.status} dueDate={item.dueDate} approvalStatus={item.approvalStatus} />
                  </td>

                  {/* Thao tác */}
                  <td className="so-list-td" style={{ textAlign: 'right', paddingRight: '14px', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', flexWrap: 'nowrap', position: 'relative' }}>
                      {item.attachedBillUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onViewBill(
                              item.attachedBillUrl!,
                              `Chứng từ ${item.voucherCode || item.expenseId}`
                            )
                          }
                          title="Xem hóa đơn đính kèm"
                          className="so-list-action-btn so-list-action-btn--icon"
                        >
                          <EyeIcon size={13} color="currentColor" />
                        </button>
                      )}

                      {item.status === 'Pending' && item.approvalStatus !== 'Approved' && canManageExpenses && onApprove && (
                        <button
                          type="button"
                          onClick={() => onApprove(item)}
                          title={item.isFlaggedAsSuspiciousSplit ? 'Giải trình & phê duyệt phiếu chi nghi vấn' : 'Phê duyệt phiếu chi'}
                          className="so-list-action-btn"
                        >
                          <span>Duyệt</span>
                        </button>
                      )}

                      {item.status === 'Pending' && canManageExpenses && (
                        <button
                          type="button"
                          onClick={() => onPay(item)}
                          title="Chi tiền thanh toán khoản này"
                          className="po-btn po-btn-primary"
                          style={{
                            height: 28,
                            padding: '0 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            backgroundColor: '#0f766e',
                          }}
                        >
                          <span>Chi tiền</span>
                        </button>
                      )}

                      {item.status === 'Paid' && (
                        <button
                          type="button"
                          onClick={() => {
                            const isLinkedByRef =
                              Boolean(item.referenceCode) &&
                              (item.category === 'Salary' || item.voucherCode?.startsWith('TAX-'));
                            const targetSearch = isLinkedByRef
                              ? item.referenceCode!
                              : (item.voucherCode || item.referenceCode || item.invoiceNumber || item.expenseId);
                            const targetBranch = item.branchId || 'ALL';
                            navigate(
                              `/store-owner/cashbook?branchId=${encodeURIComponent(targetBranch)}&search=${encodeURIComponent(targetSearch)}`
                            );
                          }}
                          title="Xem phiếu chi dòng tiền trong Sổ quỹ Cashbook"
                          className="so-list-action-btn"
                        >
                          <ExternalLink size={12} />
                          <span>Sổ quỹ</span>
                        </button>
                      )}

                      {/* Danger / lifecycle actions (Approve, Reject, Cancel/Reverse) in ⋯ menu */}
                      {(item.status === 'Pending' || item.status === 'Paid') && canManageExpenses && (
                        <div className="expense-row-menu" style={{ position: 'relative' }}>
                          <button
                            type="button"
                            aria-expanded={openMenu?.id === item.expenseId}
                            onClick={(event) => setOpenMenu(openMenu?.id === item.expenseId
                              ? null : { id: item.expenseId, anchor: event.currentTarget })}
                            style={{
                              background: '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              padding: '5px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              color: '#64748b',
                            }}
                            title={item.status === 'Paid' ? 'Thao tác phiếu đã chi' : 'Tùy chọn khác'}
                          >
                            <MoreHorizontal size={14} />
                          </button>

                          {openMenu?.id === item.expenseId && menuAnchor && createPortal(
                            <div className="expense-row-menu"
                              style={{
                                position: 'fixed',
                                right: Math.max(8, window.innerWidth - menuAnchor.right),
                                ...(window.innerHeight - menuAnchor.bottom >= 140
                                  ? { top: menuAnchor.bottom + 4 }
                                  : { bottom: window.innerHeight - menuAnchor.top + 4 }),
                                background: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '8px',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                                zIndex: 30,
                                minWidth: '170px',
                                padding: '4px',
                              }}
                            >
                              {item.status === 'Pending' && item.approvalStatus !== 'Approved' && onApprove && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenu(null);
                                    onApprove(item);
                                  }}
                                  style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    padding: '8px 12px',
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#0f766e',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    borderRadius: '4px',
                                  }}
                                  onMouseEnter={(e) => (e.currentTarget.style.background = '#f0fdfa')}
                                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                >
                                  <CheckCircleIcon size={12} color="#0f766e" />
                                  <span>Phê duyệt</span>
                                </button>
                              )}

                              {item.status === 'Pending' && item.approvalStatus !== 'Approved' && onReject && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenu(null);
                                    onReject(item);
                                  }}
                                  style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    padding: '8px 12px',
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#c2410c',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    borderRadius: '4px',
                                  }}
                                  onMouseEnter={(e) => (e.currentTarget.style.background = '#fff7ed')}
                                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                >
                                  <CloseIcon size={12} color="#c2410c" />
                                  <span>Từ chối duyệt</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  onCancel(item);
                                }}
                                style={{
                                  width: '100%',
                                  textAlign: 'left',
                                  padding: '8px 12px',
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#b91c1c',
                                  fontSize: '0.82rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  borderRadius: '4px',
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.background = '#fef2f2')}
                                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                              >
                                <CloseIcon size={12} color="#b91c1c" />
                                <span>{item.status === 'Paid' ? 'Đảo bút toán / Hủy' : 'Hủy khoản chi'}</span>
                              </button>
                            </div>, document.body
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Pinned Pagination Footer ── */}
      {totalItems > 0 && (
        <TablePagination
          currentPage={page}
          pageSize={pageSize}
          totalItems={totalItems}
          itemLabel="khoản chi"
          pageSizeOptions={[10, 20, 50]}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </div>
  );
};

export default ExpenseTable;

