import { useRef, useState, useEffect } from 'react';
import type { FC } from 'react';
import { Ban, Eye, Printer, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { LedgerTransaction } from '../types/cashbook.types';
import { TablePagination } from '../../../components/common/TablePagination/TablePagination';
import { CashbookTransactionDetailModal } from './CashbookTransactionDetailModal';

interface CashbookLedgerTableProps {
  transactions: LedgerTransaction[];
  totalItems: number;
  currentPage: number;
  pageSize: number;
  isLoading?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onVoidTransaction?: (transaction: LedgerTransaction) => void;
  onPrintTransaction?: (transaction: LedgerTransaction) => void;
}

const isDeepLinkable = (tx: LedgerTransaction): boolean => {
  return (
    tx.sourceModuleName === 'SERVICE_OPEX' ||
    tx.referenceDocType === 'SERVICE_EXPENSE' ||
    Boolean(tx.referenceDocId?.startsWith('EXP-')) ||
    Boolean(tx.description?.startsWith('Chi phí:')) ||
    tx.sourceModuleName === 'POS_RETAIL' ||
    tx.referenceDocType === 'POS_ORDER' ||
    Boolean(tx.referenceDocId?.startsWith('ORD-')) ||
    tx.sourceModuleName === 'CRM_DEBT' ||
    tx.referenceDocType === 'DEBT_PAYMENT' ||
    tx.counterpartyType === 'CUSTOMER' ||
    Boolean(tx.category?.includes('Thu nợ')) ||
    Boolean(tx.description?.includes('Thu nợ')) ||
    tx.sourceModuleName === 'TAX_SNAPSHOT' ||
    Boolean(tx.category?.includes('Nộp thuế')) ||
    Boolean(tx.description?.includes('Nộp thuế'))
  );
};

const getDeepLinkLabel = (tx: LedgerTransaction): string => {
  if (
    tx.sourceModuleName === 'SERVICE_OPEX' ||
    tx.referenceDocType === 'SERVICE_EXPENSE' ||
    tx.referenceDocId?.startsWith('EXP-') ||
    tx.description?.startsWith('Chi phí:') ||
    tx.category?.includes('Chi phí')
  ) {
    return 'Xem phiếu chi';
  }
  if (
    tx.sourceModuleName === 'POS_RETAIL' ||
    tx.referenceDocType === 'POS_ORDER' ||
    tx.referenceDocId?.startsWith('ORD-')
  ) {
    return 'Xem hóa đơn bán hàng';
  }
  if (
    tx.sourceModuleName === 'CRM_DEBT' ||
    tx.counterpartyType === 'CUSTOMER' ||
    tx.category?.includes('Thu nợ') ||
    tx.description?.includes('Thu nợ')
  ) {
    return 'Xem sổ công nợ';
  }
  if (
    tx.sourceModuleName === 'TAX_SNAPSHOT' ||
    tx.category?.includes('Nộp thuế') ||
    tx.description?.includes('Nộp thuế')
  ) {
    return 'Xem sổ thuế';
  }
  return 'Chứng từ đối soát';
};

const SOURCE_LABELS: Record<string, string> = {
  SERVICE_OPEX: 'Chi phí',
  CRM_DEBT: 'Thu nợ',
  TAX_SNAPSHOT: 'Nộp thuế',
  INTERNAL_TRANSFER: 'Chuyển quỹ',
  POS_RETAIL: 'Bán hàng POS',
};

const SYSTEM_CODE_RE = /^(PT|PC|GB|EXP|ORD|HD|CB|PL|TU|TAX)-|\d{7,}$/i;

function resolveDisplaySubject(tx: LedgerTransaction): string {
  const rawCp = (tx.counterpartyName || '').trim();
  if (/^(HANDOVER|DROP|SHIFT-IN|SHIFT-EXP|SHIFT-REF)(-OUT)?-[0-9a-f]{16,}$/i.test(rawCp) || /^(OPEN|OPEN-ADJ|ADJ)-CA-/i.test(rawCp)) {
    const shiftCode = tx.description?.match(/CA-\d{8}-\d+/i)?.[0];
    if (shiftCode) return `Ca ${shiftCode}`;
    const upper = rawCp.toUpperCase();
    if (upper.startsWith('HANDOVER-')) return 'Bàn giao cuối ca POS';
    if (upper.startsWith('DROP-')) return 'Rút tiền két quầy POS';
    if (upper.startsWith('SHIFT-EXP-')) return 'Chi trong ca POS';
    if (upper.startsWith('SHIFT-IN-')) return 'Nạp tiền két quầy POS';
    if (upper.startsWith('SHIFT-REF-')) return 'Hoàn tiền đổi/trả ca POS';
    return 'Két quầy POS';
  }
  if (tx.isCompensating) {
    return 'Bút toán đảo hủy';
  }
  if (tx.sourceModuleName === 'TAX_SNAPSHOT') {
    return 'Cơ quan Thuế / KBNN';
  }
  if (tx.sourceModuleName === 'INTERNAL_TRANSFER') {
    return 'Chuyển quỹ nội bộ';
  }
  if (rawCp && !SYSTEM_CODE_RE.test(rawCp) && rawCp !== tx.sourceType) {
    return rawCp;
  }
  if (tx.sourceModuleName === 'SERVICE_OPEX') return 'Chi phí vận hành';
  if (tx.sourceModuleName === 'POS_RETAIL') return 'Khách mua lẻ';
  if (tx.sourceModuleName === 'CRM_DEBT') return 'Khách thanh toán nợ';
  return tx.category || 'Giao dịch sổ quỹ';
}

export const CashbookLedgerTable: FC<CashbookLedgerTableProps> = ({
  transactions,
  totalItems,
  currentPage,
  pageSize,
  isLoading = false,
  onPageChange,
  onPageSizeChange,
  onVoidTransaction,
  onPrintTransaction,
}) => {
  const navigate = useNavigate();
  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hasScrollY, setHasScrollY] = useState(false);
  const [detailTx, setDetailTx] = useState<LedgerTransaction | null>(null);

  useEffect(() => {
    const updateScrollState = () => {
      if (bodyRef.current) {
        setHasScrollY(bodyRef.current.scrollHeight > bodyRef.current.clientHeight);
      }
    };

    updateScrollState();

    let observer: ResizeObserver | null = null;
    if (bodyRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateScrollState();
      });
      observer.observe(bodyRef.current);
    }

    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      if (observer) observer.disconnect();
    };
  }, [transactions, pageSize]);

  const handleBodyScroll = () => {
    if (headerRef.current && bodyRef.current) {
      headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
    }
  };

  const handleNavigateToDoc = (tx: LedgerTransaction) => {
    if (
      tx.sourceModuleName === 'SERVICE_OPEX' ||
      tx.referenceDocType === 'SERVICE_EXPENSE' ||
      tx.referenceDocId?.startsWith('EXP-') ||
      tx.description?.startsWith('Chi phí:') ||
      tx.category?.includes('Chi phí') ||
      tx.category?.includes('Tiền điện') ||
      tx.category?.includes('Tiền nước') ||
      tx.category?.includes('Mặt bằng')
    ) {
      const searchTarget = tx.referenceDocId || tx.counterpartyName || '';
      navigate('/store-owner/expenses?search=' + encodeURIComponent(searchTarget));
      return;
    }

    if (
      tx.sourceModuleName === 'POS_RETAIL' ||
      tx.referenceDocType === 'POS_ORDER' ||
      tx.referenceDocId?.startsWith('ORD-') ||
      tx.category?.includes('bán hàng') ||
      tx.description?.includes('Hóa đơn')
    ) {
      const searchTarget = tx.referenceDocId || '';
      navigate('/store-owner/invoices?search=' + encodeURIComponent(searchTarget));
      return;
    }

    if (
      tx.sourceModuleName === 'CRM_DEBT' ||
      tx.referenceDocType === 'DEBT_PAYMENT' ||
      tx.counterpartyType === 'CUSTOMER' ||
      tx.category?.includes('Thu nợ') ||
      tx.description?.includes('Thu nợ')
    ) {
      let searchTarget = '';
      if (tx.description?.includes('Thu nợ khách hàng')) {
        const cleaned = tx.description.replace(/^.*Thu nợ khách hàng\s*/i, '').trim();
        if (cleaned && cleaned.toLowerCase() !== 'thủ công') {
          searchTarget = cleaned;
        }
      }
      if (!searchTarget) {
        searchTarget = tx.referenceDocId || tx.counterpartyName || '';
      }
      navigate('/store-owner/customers?search=' + encodeURIComponent(searchTarget));
      return;
    }

    if (
      tx.sourceModuleName === 'TAX_SNAPSHOT' ||
      tx.category?.includes('Nộp thuế') ||
      tx.description?.includes('Nộp thuế')
    ) {
      navigate('/store-owner/tax-snapshots');
      return;
    }
  };

  // Clean 7-column layout summing to 100%
  const tableColGroup = (
    <colgroup>
      <col style={{ width: '17%' }} />
      <col style={{ width: '11%' }} />
      <col style={{ width: '17%' }} />
      <col style={{ width: '21%' }} />
      <col style={{ width: '12%' }} />
      <col style={{ width: '12%' }} />
      <col style={{ width: '10%' }} />
    </colgroup>
  );

  const thStyle: React.CSSProperties = {
    backgroundColor: '#f8fafc',
    padding: '8px 12px',
    fontSize: 11.5,
    fontWeight: 700,
    color: '#475569',
    textTransform: 'none',
    letterSpacing: '0',
    boxSizing: 'border-box',
    borderBottom: '1px solid #e2e8f0',
    userSelect: 'none',
  };

  return (
    <div className="so-list-table-card">
      {/* ── Fixed Table Head ── */}
      <div
        ref={headerRef}
        className="so-list-table-head"
        style={{ paddingRight: hasScrollY ? 6 : 0 }}
      >
        <table className="so-list-table so-list-table--readable cb-ledger-table">
          {tableColGroup}
          <thead>
            <tr>
              <th style={thStyle}>Mã chứng từ</th>
              <th style={thStyle}>Thời gian</th>
              <th style={thStyle}>Tài khoản quỹ</th>
              <th style={thStyle}>Nội dung</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Số tiền</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Tồn quỹ</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Thao tác</th>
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
        {isLoading && transactions.length === 0 ? (
          <div style={{ padding: '60px 24px', textAlign: 'center', color: '#0F766E' }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', display: 'inline-block' }} />
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>
              Đang tải danh sách bút toán sổ quỹ...
            </div>
          </div>
        ) : transactions.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 700, color: '#334155' }}>
              Chưa có giao dịch sổ quỹ nào
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
              Không tìm thấy bút toán phát sinh trong khoảng thời gian hoặc bộ lọc đã chọn.
            </p>
          </div>
        ) : (
          <table className="so-list-table so-list-table--readable cb-ledger-table">
            {tableColGroup}
            <tbody>
              {transactions.map((tx) => {
                const isReceipt = tx.transactionType === 'RECEIPT';
                const isAdj = tx.transactionType === 'ADJUSTMENT';
                const isInflow = isReceipt || (isAdj && tx.amount >= 0);
                const isVoided = Boolean(tx.isVoided);
                const isComp = Boolean(tx.isCompensating);
                const canVoid =
                  !isVoided &&
                  !isComp &&
                  Boolean(onVoidTransaction) &&
                  !tx.isAutomated &&
                  (!tx.sourceType || tx.sourceType === 'MANUAL');

                const sourceLabel = isVoided
                  ? 'Đã hủy'
                  : isComp
                  ? 'Bù trừ'
                  : (tx.sourceModuleName && SOURCE_LABELS[tx.sourceModuleName]) ||
                    (tx.isAutomated ? 'Tự động' : 'Phiếu tay');

                const subjectText = resolveDisplaySubject(tx);

                return (
                  <tr
                    key={tx.id}
                    className="so-list-row cb-ledger-row-clickable"
                    style={{ opacity: isVoided ? 0.58 : 1 }}
                    onClick={() => setDetailTx(tx)}
                  >
                    {/* 1. Mã chứng từ */}
                    <td className="so-list-td">
                      <button
                        type="button"
                        className="cb-voucher-link cb-ledger-cell-ellipsis"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailTx(tx);
                        }}
                        title={`Xem chi tiết ${tx.transactionCode}`}
                      >
                        <span style={{ textDecoration: isVoided ? 'line-through' : 'none' }}>
                          {tx.transactionCode}
                        </span>
                      </button>
                    </td>

                    {/* 2. Thời gian */}
                    <td className="so-list-td" style={{ fontSize: '12px', color: '#475569', lineHeight: 1.35, whiteSpace: 'nowrap' }}>
                      <div style={{ color: '#1e293b', fontWeight: 500 }}>
                        {new Date(tx.createdAt).toLocaleDateString('vi-VN')}
                      </div>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        {new Date(tx.createdAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>

                    {/* 3. Tài khoản quỹ */}
                    <td className="so-list-td">
                      <div
                        className="cb-ledger-cell-ellipsis"
                        style={{ fontWeight: 500, color: '#334155', fontSize: '12.5px' }}
                        title={tx.accountName}
                      >
                        {tx.accountName}
                      </div>
                    </td>

                    {/* 4. Nội dung (clean single-line subject + subtle source label) */}
                    <td className="so-list-td">
                      <div
                        className="cb-ledger-cell-ellipsis"
                        style={{
                          fontWeight: 600,
                          fontSize: '12.5px',
                          color: '#0f172a',
                          textDecoration: isVoided ? 'line-through' : 'none',
                        }}
                        title={subjectText}
                      >
                        {subjectText}
                      </div>
                      <div style={{ fontSize: '11px', color: isVoided ? '#b91c1c' : '#94a3b8', marginTop: 1 }}>
                        {sourceLabel}
                      </div>
                    </td>

                    {/* 5. Số tiền */}
                    <td className="so-list-td" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          color: isInflow ? '#0f766e' : '#b91c1c',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          textDecoration: isVoided ? 'line-through' : 'none',
                        }}
                      >
                        {isInflow ? '+' : '-'}
                        {Math.abs(tx.amount).toLocaleString('vi-VN')} đ
                      </span>
                    </td>

                    {/* 6. Tồn quỹ */}
                    <td className="so-list-td" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          fontWeight: 600,
                          color: '#0f172a',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {tx.balanceAfter.toLocaleString('vi-VN')} đ
                      </span>
                    </td>

                    {/* 7. Thao tác */}
                    <td
                      className="so-list-td so-list-td--actions"
                      style={{ textAlign: 'right' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="so-list-actions" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="so-list-action-btn cb-detail-icon-btn"
                          onClick={() => setDetailTx(tx)}
                          title="Xem chi tiết giao dịch"
                          aria-label="Xem chi tiết giao dịch"
                        >
                          <Eye size={16} />
                        </button>

                        {onPrintTransaction && (
                          <button
                            type="button"
                            className="so-list-action-btn so-list-action-btn--icon"
                            onClick={() => onPrintTransaction(tx)}
                            title="In phiếu thu/chi"
                            aria-label="In phiếu thu/chi"
                          >
                            <Printer size={15} />
                          </button>
                        )}

                        {canVoid && onVoidTransaction && (
                          <button
                            type="button"
                            className="so-list-action-btn so-list-action-btn--icon so-list-action-btn--danger"
                            onClick={() => onVoidTransaction(tx)}
                            title="Hủy / Đảo bút toán"
                            aria-label="Hủy / Đảo bút toán"
                          >
                            <Ban size={15} />
                          </button>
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

      {/* ── TablePagination Cleanly Pinned at the Bottom ── */}
      <TablePagination
        currentPage={currentPage}
        pageSize={pageSize}
        totalItems={totalItems}
        pageSizeOptions={[10, 15, 20, 50]}
        itemLabel="giao dịch"
        isLoading={isLoading}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />

      {/* ── Full Transaction Detail Modal ── */}
      <CashbookTransactionDetailModal
        isOpen={Boolean(detailTx)}
        transaction={detailTx}
        onClose={() => setDetailTx(null)}
        onPrint={onPrintTransaction}
        onVoid={onVoidTransaction}
        onNavigateSource={handleNavigateToDoc}
        canNavigateSource={Boolean(detailTx && isDeepLinkable(detailTx))}
        sourceLinkLabel={detailTx ? getDeepLinkLabel(detailTx) : undefined}
      />
    </div>
  );
};
