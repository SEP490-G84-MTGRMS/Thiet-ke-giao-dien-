import { useEffect, useMemo, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Search, RotateCcw, Tag, Maximize2 } from 'lucide-react';
import type { InventoryItem } from '../types/inventory.types';
import { inventoryApi, type InventoryBatchRow } from '../api/inventoryApi';
import { PosSelectDropdown } from '../../pos/components/PosSelectDropdown';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
}

type BatchStatusFilter = 'all' | 'expired' | 'critical' | 'warning' | 'safe';

const BATCH_STATUS_OPTIONS: Array<{ value: BatchStatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'expired', label: 'Đã hết hạn' },
  { value: 'critical', label: 'Khẩn cấp (≤ 7 ngày)' },
  { value: 'warning', label: 'Cận hạn (8 - 30 ngày)' },
  { value: 'safe', label: 'An toàn (> 30 ngày)' },
];

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
const fmtDate = (v: string | null) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1 || d.getFullYear() >= 9999) return '—';
  return d.toLocaleDateString('vi-VN');
};

export const InventoryBatchDrawer: FC<Props> = ({ isOpen, onClose, item }) => {
  const navigate = useNavigate();
  const [batches, setBatches] = useState<InventoryBatchRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<BatchStatusFilter>('all');

  useEffect(() => {
    if (!isOpen || !item?.branchId) {
      setBatches([]);
      setError('');
      setSearchTerm('');
      setStatusFilter('all');
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const productId = item.productId || (/^[0-9a-f-]{36}$/i.test(item.id) ? item.id : null);
        if (!productId) {
          setBatches([]);
          setError('Thiếu productId — mở trang Lô & HSD để xem chi tiết.');
          return;
        }
        const rows = await inventoryApi.getProductBatches(productId, item.branchId);
        if (!cancelled) setBatches(rows);
      } catch (e: any) {
        if (!cancelled) {
          setBatches([]);
          setError(e?.message || 'Không tải được danh sách lô.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, item]);

  const filteredBatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return batches.filter((b) => {
      if (q && !b.batchCode.toLowerCase().includes(q)) return false;
      if (statusFilter === 'expired') return b.daysLeft <= 0;
      if (statusFilter === 'critical') return b.daysLeft > 0 && b.daysLeft <= 7;
      if (statusFilter === 'warning') return b.daysLeft > 7 && b.daysLeft <= 30;
      if (statusFilter === 'safe') return b.daysLeft > 30;
      return true;
    });
  }, [batches, searchTerm, statusFilter]);

  if (!isOpen || !item) return null;

  const getRiskMeta = (daysLeft: number) => {
    if (daysLeft <= 0) return { label: 'Đã hết hạn', color: '#b91c1c' };
    if (daysLeft <= 7) return { label: 'Khẩn cấp', color: '#dc2626' };
    if (daysLeft <= 14) return { label: 'Cận hạn', color: '#c2410c' };
    if (daysLeft <= 30) return { label: 'Cảnh báo', color: '#b45309' };
    return { label: 'An toàn', color: '#15803d' };
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(2px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '96%',
          maxWidth: 1220,
          maxHeight: '88vh',
          background: '#ffffff',
          borderRadius: 12,
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: chỉ hiển thị Mã hàng & Tên sản phẩm */}
        <div
          style={{
            padding: '12px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                fontFamily: 'monospace',
                fontSize: 12.5,
                fontWeight: 700,
                color: '#0f766e',
                background: '#f0fdfa',
                border: '1px solid #ccfbf1',
                padding: '3px 8px',
                borderRadius: 6,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {item.sku}
            </span>
            <h2
              style={{
                fontSize: 15.5,
                fontWeight: 700,
                color: '#0f172a',
                margin: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.productName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#64748b',
              padding: 4,
              borderRadius: 6,
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Product Stock Summary — chia 4 phần cách đều nhau */}
        <div
          style={{
            padding: '8px 20px',
            background: '#f0fdfa',
            borderBottom: '1px solid #ccfbf1',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            alignItems: 'center',
            gap: 12,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', gap: 6 }}>
            <span style={{ color: '#0f766e' }}>Tồn vật lý:</span>
            <strong style={{ fontSize: 13, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
              {fmt(item.onHand)} {item.unit}
            </strong>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', gap: 6 }}>
            <span style={{ color: '#0f766e' }}>Đã giữ / Chờ trả:</span>
            <strong style={{ fontSize: 13, color: '#c2410c', fontVariantNumeric: 'tabular-nums' }}>
              {fmt(item.committed)}
            </strong>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', gap: 6 }}>
            <span style={{ color: '#0f766e' }}>Khả dụng bán:</span>
            <strong style={{ fontSize: 13, color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>
              {fmt(item.available)}
            </strong>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', gap: 6 }}>
            <span style={{ color: '#0f766e' }}>Đang nhập (PO):</span>
            <strong style={{ fontSize: 13, color: '#2563eb', fontVariantNumeric: 'tabular-nums' }}>
              {fmt(item.onOrder)}
            </strong>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div
          style={{
            padding: '12px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              flex: '1 1 220px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 34,
              padding: '0 10px',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              background: '#ffffff',
            }}
          >
            <Search size={14} color="#64748b" style={{ flexShrink: 0 }} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo mã lô..."
              style={{
                width: '100%',
                border: 'none',
                outline: 'none',
                fontSize: 13,
                color: '#0f172a',
                background: 'transparent',
              }}
            />
          </div>

          <PosSelectDropdown
            value={statusFilter}
            options={BATCH_STATUS_OPTIONS}
            onChange={(val) => setStatusFilter(val as BatchStatusFilter)}
            variant="box"
            minWidth={190}
            active={statusFilter !== 'all'}
            ariaLabel="Lọc trạng thái hạn sử dụng"
          />

          <span style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto', whiteSpace: 'nowrap' }}>
            Hiển thị <strong>{filteredBatches.length}</strong> / {batches.length} lô
          </span>
        </div>

        {/* Batch Table Body — chiều cao cố định, nhiều dòng sẽ cuộn */}
        <div style={{ padding: '14px 20px', height: 360, overflowY: 'auto', flexShrink: 0 }}>
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Đang tải lô hàng…</div>
          ) : error ? (
            <div
              style={{
                padding: 24,
                textAlign: 'center',
                color: '#b91c1c',
                background: '#fef2f2',
                borderRadius: 8,
                border: '1px solid #fecaca',
                fontSize: 13,
              }}
            >
              {error}
            </div>
          ) : filteredBatches.length === 0 ? (
            <div
              style={{
                padding: 36,
                textAlign: 'center',
                color: '#64748b',
                background: '#f8fafc',
                borderRadius: 8,
                border: '1px dashed #cbd5e1',
                fontSize: 13,
              }}
            >
              {batches.length === 0
                ? 'Không tìm thấy thông tin lô hàng chi tiết cho sản phẩm này tại chi nhánh.'
                : 'Không có lô hàng nào khớp với bộ lọc hiện tại.'}
            </div>
          ) : (
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 0, borderCollapse: 'collapse', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 1, borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ width: 44, textAlign: 'center', padding: '10px 8px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>#</th>
                    <th style={{ textAlign: 'left', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Mã lô</th>
                    <th style={{ textAlign: 'center', padding: '10px 10px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>ĐVT</th>
                    <th style={{ textAlign: 'center', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Hạn sử dụng</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Đã giữ</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Khả dụng</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Đang đặt</th>
                    <th style={{ textAlign: 'left', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Trạng thái</th>
                    <th style={{ textAlign: 'right', padding: '10px 12px', fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.map((batch, idx) => {
                    const risk = getRiskMeta(batch.daysLeft);
                    const batchReserved = idx === 0 ? item.committed : 0;
                    const batchOnOrder = idx === 0 ? item.onOrder : 0;
                    return (
                      <tr key={batch.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ textAlign: 'center', padding: '10px 8px', color: '#64748b', fontSize: 12.5 }}>
                          {idx + 1}
                        </td>
                        <td style={{ padding: '10px 10px', fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5, color: '#0f766e', whiteSpace: 'nowrap' }}>
                          {batch.batchCode}
                        </td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', fontSize: 12.5, color: '#475569' }}>
                          {item.unit}
                        </td>
                        <td
                          style={{
                            textAlign: 'center',
                            padding: '10px 8px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            color: batch.daysLeft <= 14 ? '#dc2626' : '#0f172a',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {fmtDate(batch.expiryDate)}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 10px', fontSize: 12.5, fontWeight: 600, color: batchReserved > 0 ? '#c2410c' : '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                          {fmt(batchReserved)}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 10px', fontSize: 12.5, fontWeight: 700, color: '#0f766e', fontVariantNumeric: 'tabular-nums' }}>
                          {fmt(batch.availableQty)}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 10px', fontSize: 12.5, fontWeight: 600, color: batchOnOrder > 0 ? '#2563eb' : '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                          {fmt(batchOnOrder)}
                        </td>
                        <td style={{ padding: '10px 10px', fontSize: 12, fontWeight: 600, color: risk.color, whiteSpace: 'nowrap' }}>
                          {risk.label}
                        </td>
                        <td style={{ textAlign: 'right', padding: '10px 10px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {batch.daysLeft <= 30 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  navigate('/store-owner/supplier-returns/create');
                                }}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  height: 26,
                                  padding: '0 8px',
                                  borderRadius: 4,
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  background: '#fff7ed',
                                  border: '1px solid #fed7aa',
                                  color: '#c2410c',
                                  cursor: 'pointer',
                                }}
                              >
                                <RotateCcw size={11} />
                                <span>Trả NCC</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                navigate(`/store-owner/batches?sku=${item.sku}`);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                height: 26,
                                padding: '0 8px',
                                borderRadius: 4,
                                fontSize: 11.5,
                                fontWeight: 600,
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                color: '#334155',
                                cursor: 'pointer',
                              }}
                            >
                              <Tag size={11} />
                              <span>Xử lý</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => {
              onClose();
              navigate(`/store-owner/batches?sku=${item.sku}`);
            }}
            style={{ height: 32, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Maximize2 size={13} />
            <span>Phóng to</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-primary"
            onClick={onClose}
            style={{ height: 32, padding: '0 16px', backgroundColor: '#0f766e', fontSize: 12 }}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
