import { useState, useEffect, useRef } from 'react';
import type { FC } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../../stores/useAuthStore';
import type {
  SupplierSummary,
  SupplierApSummary,
  PurchaseOrderItem,
  UpdateBasicSupplierInput,
} from '../types/supplier.types';
import { SupplierDetailHeader } from '../components/detail/SupplierDetailHeader';
import { SupplierGeneralProfileTab } from '../components/detail/SupplierGeneralProfileTab';
import { SupplierPayablesTab } from '../components/detail/SupplierPayablesTab';
import { SupplierHistoryTab } from '../components/detail/SupplierHistoryTab';
import { EditSupplierModal } from '../components/EditSupplierModal';
import { AdminToast, type ToastState } from '../../admin/components';
import { supplierApi } from '../api/supplierApi';
import { Loader2, AlertCircle } from 'lucide-react';
import '../supplier.css';

interface Props {
  supplier?: SupplierSummary;
  onBack?: () => void;
  onEdit?: (supplier: SupplierSummary, initialTab?: 'basic' | 'terms' | 'bank') => void;
  onToggleStatus?: (supplier: SupplierSummary) => void;
  onDelete?: (supplier: SupplierSummary) => void;
  onLinkCustomer?: (supplierId: string, customerId: string) => void;
  onSupplierUpdated?: (supplier: SupplierSummary) => void;
}

type TabKey = 'profile' | 'history' | 'payables';

const ALL_TABS: { key: TabKey; label: string }[] = [
  { key: 'profile', label: 'Hồ sơ' },
  { key: 'history', label: 'Lịch sử nhập/trả hàng' },
  { key: 'payables', label: 'Công nợ và thanh toán' },
];

export const SupplierDetailPage: FC<Props> = ({
  supplier: propSupplier,
  onBack: propOnBack,
  onEdit: propOnEdit,
  onToggleStatus: _propOnToggleStatus,
  onDelete: _propOnDelete,
  onLinkCustomer: propOnLinkCustomer,
  onSupplierUpdated,
}) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const actorName = user?.fullName || user?.email || 'Chủ cửa hàng';
  const isStoreOwner = role === 'STORE_OWNER' || role === 'ADMIN' || !role;
  const tabs = isStoreOwner ? ALL_TABS : ALL_TABS.filter((t) => t.key !== 'payables');

  // Active Tab
  const [activeTab, setActiveTab] = useState<TabKey>('profile');

  // Modals state
  const [isEditGeneralModalOpen, setIsEditGeneralModalOpen] = useState(false);

  // Supplier state from API
  const [currentSupplier, setCurrentSupplier] = useState<SupplierSummary | null>(propSupplier || null);
  const [isLoading, setIsLoading] = useState<boolean>(!propSupplier);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now().toString(), message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderItem[]>([]);

  // Load real supplier from API if not provided in props
  useEffect(() => {
    let isMounted = true;
    const targetId = propSupplier?.id || id;

    if (!targetId) {
      setErrorMessage('Không tìm thấy thông tin định danh nhà cung cấp.');
      setIsLoading(false);
      return;
    }

    if (propSupplier) {
      setCurrentSupplier(propSupplier);
    } else {
      setIsLoading(true);
    }
    setErrorMessage(null);

    supplierApi
      .getSupplierById(targetId)
      .then((data) => {
        if (!isMounted) return;
        if (data) {
          setCurrentSupplier(data);
        } else if (!propSupplier) {
          setErrorMessage(`Không tìm thấy nhà cung cấp với mã: ${targetId}`);
        }
      })
      .catch((err: any) => {
        if (!isMounted) return;
        if (!propSupplier) {
          setErrorMessage(err.message || 'Không thể tải thông tin nhà cung cấp.');
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    if (targetId) {
      // Also load transactions (SUP-03: map BE SupplierTransactionDto -> SupplierHistoryTab shape)
      supplierApi
        .getSupplierTransactions(targetId)
        .then((res: any) => {
          if (!isMounted) return;
          if (Array.isArray(res?.items)) {
            setPurchaseOrders(
              res.items.map((tx: any) => ({
                id: tx.id,
                code: tx.code || tx.transactionCode || '',
                transactionType: tx.transactionType || (String(tx.code || '').startsWith('THN') ? 'RETURN' : 'IMPORT'),
                orderDate: tx.orderDate || (tx.transactionDate ? String(tx.transactionDate).slice(0, 10) : ''),
                deliveryDate: tx.deliveryDate ? String(tx.deliveryDate).slice(0, 10) : '',
                branchName: tx.branchName || '—',
                totalAmount: Number(tx.totalAmount ?? tx.amount ?? 0),
                status: tx.status || 'PENDING_APPROVAL',
              }))
            );
          }
        })
        .catch(() => {
          // empty history
        });
    }

    return () => {
      isMounted = false;
    };
  }, [id, propSupplier]);

  const handleBack = () => {
    if (propOnBack) {
      propOnBack();
    } else {
      navigate('/store-owner/suppliers');
    }
  };

  const handleSaveGeneralInfo = async (input: UpdateBasicSupplierInput) => {
    const updated = await supplierApi.updateBasicSupplier(input.id, input);
    setCurrentSupplier((prev) => (prev ? { ...prev, ...updated } : updated));
    onSupplierUpdated?.(updated);
    showToast(`Đã cập nhật thông tin chung nhà cung cấp ${updated.name} thành công!`, 'success');
    setIsEditGeneralModalOpen(false);
  };

  const handleApDebtChanged = async (summary: SupplierApSummary) => {
    setCurrentSupplier((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        currentDebt: summary.currentDebt,
        overdueDebt: summary.overdueDebt,
      };
      onSupplierUpdated?.(next);
      return next;
    });
    if (currentSupplier?.id) {
      try {
        const refreshed = await supplierApi.getSupplierById(currentSupplier.id);
        if (refreshed) {
          setCurrentSupplier(refreshed);
          onSupplierUpdated?.(refreshed);
        }
      } catch {
        // Keep optimistic summary values already synced above
      }
    }
  };

  const handleLinkCustomer = (_supplierId: string, customerId: string) => {
    if (currentSupplier) {
      showToast(`Đã liên kết thành công Hồ sơ Khách hàng ${customerId} cho NCC ${currentSupplier.name}!`, 'success');
    }
  };

  if (isLoading) {
    return (
      <div className="supplier-detail-page" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, color: '#0066FF' }}>
          <Loader2 size={32} className="animate-spin" />
          <span style={{ fontSize: 13, fontWeight: 500, color: '#64748b' }}>Đang tải thông tin nhà cung cấp...</span>
        </div>
      </div>
    );
  }

  if (errorMessage || !currentSupplier) {
    return (
      <div className="supplier-detail-page" style={{ padding: 24 }}>
        <div
          style={{
            padding: '16px 20px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            color: '#b91c1c',
          }}
        >
          <AlertCircle size={22} />
          <div>
            <div style={{ fontWeight: 600 }}>Thông báo lỗi</div>
            <div style={{ fontSize: 13 }}>{errorMessage || 'Không tìm thấy hồ sơ nhà cung cấp.'}</div>
          </div>
          <button
            type="button"
            onClick={handleBack}
            style={{
              marginLeft: 'auto',
              padding: '6px 14px',
              borderRadius: 6,
              border: '1px solid #f87171',
              backgroundColor: '#ffffff',
              color: '#b91c1c',
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            Quay lại danh sách
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="supplier-detail-page">
      {/* Toast Notification */}
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      <div className="supplier-detail-container">
        {/* Header with back button, avatar, name (R2 & R3: Status badge & Edit button removed from shared header) */}
        <SupplierDetailHeader
          supplier={currentSupplier}
          onBack={handleBack}
        />

        {/* Section Header */}
        <div className="supplier-detail-section-label">
          THÔNG TIN NHÀ CUNG CẤP
        </div>

        {/* Tab Navigation Pill Bar */}
        <div className="supplier-detail-tabs-bar">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              data-testid={`tab-btn-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              className={`supplier-detail-tab-pill ${activeTab === tab.key ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        <div className="supplier-detail-tab-content">
          {activeTab === 'profile' && (
            <SupplierGeneralProfileTab
              supplier={currentSupplier}
              canEdit={isStoreOwner}
              onLinkCustomer={propOnLinkCustomer || handleLinkCustomer}
              onEditGeneral={() => {
                if (propOnEdit) {
                  propOnEdit(currentSupplier, 'basic');
                } else {
                  setIsEditGeneralModalOpen(true);
                }
              }}
            />
          )}

          {activeTab === 'history' && (
            <SupplierHistoryTab
              supplier={currentSupplier}
              purchaseOrders={purchaseOrders}
            />
          )}

          {activeTab === 'payables' && isStoreOwner && (
            <SupplierPayablesTab
              supplier={currentSupplier}
              actorName={actorName}
              onDebtChanged={handleApDebtChanged}
              onNotify={showToast}
            />
          )}
        </div>
      </div>

      {/* Modal cập nhật thông tin chung */}
      {isStoreOwner && currentSupplier && (
        <EditSupplierModal
          isOpen={isEditGeneralModalOpen}
          supplier={currentSupplier}
          onClose={() => setIsEditGeneralModalOpen(false)}
          onSubmit={handleSaveGeneralInfo}
        />
      )}
    </div>
  );
};

export default SupplierDetailPage;
