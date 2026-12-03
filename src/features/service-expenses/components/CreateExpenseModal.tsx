import { type FC, useState, useEffect } from 'react';
import {
  Zap,
  Droplets,
  Home,
  Wifi,
  Package,
  FileText,
  CheckCircle,
  Wrench,
  MoreHorizontal,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { PlusIcon, CloseIcon, UploadIcon } from '../../admin/components';
import { employeeApi } from '../../employee/api/employeeApi';
import { formatLocalDateIso, getVietnamToday } from '../../employee/lib/vietnamTime';
import {
  EXPENSE_CATEGORY_LABELS,
  type CreateExpenseRequest,
  type ExpenseCategory,
  createExpenseSchema,
} from '../types/expense.types';
import { MoneyInput } from '../../../components/common/MoneyInput';
import { formatMoney } from '../../finance/utils/formatters';
import { readFileAsDataUrl } from '../../../utils/imageFile';
import { isExpenseOwnerOrFamilySalary, isExpenseTaxBlacklisted } from '../api/expenseApi';

interface CreateExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateExpenseRequest) => Promise<void>;
  isSubmitting?: boolean;
  branches?: { id: string; name: string }[];
  defaultBranchId?: string;
}

interface QuickOption {
  id: string;
  category: ExpenseCategory;
  vendorName: string;
  label: string;
  icon: typeof Zap;
  color: string;
  bg: string;
  isCustom?: boolean;
}

const QUICK_OPTIONS: QuickOption[] = [
  {
    id: 'electricity',
    category: 'Electricity',
    vendorName: 'Điện lực EVN',
    label: 'Tiền điện',
    icon: Zap,
    color: '#D97706',
    bg: '#FEF3C7',
  },
  {
    id: 'water',
    category: 'Water',
    vendorName: 'Công ty Cấp nước',
    label: 'Tiền nước',
    icon: Droplets,
    color: '#0284C7',
    bg: '#E0F2FE',
  },
  {
    id: 'rent',
    category: 'Rent',
    vendorName: 'Chủ nhà cho thuê mặt bằng',
    label: 'Thuê mặt bằng',
    icon: Home,
    color: '#7C3AED',
    bg: '#EDE9FE',
  },
  {
    id: 'internet',
    category: 'Internet',
    vendorName: 'Nhà mạng Viettel / VNPT',
    label: 'Internet & Phần mềm',
    icon: Wifi,
    color: '#15803D',
    bg: '#DCFCE7',
  },
  {
    id: 'maintenance',
    category: 'Maintenance',
    vendorName: 'Đơn vị cơ điện lạnh',
    label: 'Bảo trì & Sửa chữa',
    icon: Wrench,
    color: '#0F766E',
    bg: '#CCFBF1',
  },
  {
    id: 'packaging',
    category: 'Other',
    vendorName: 'Nhà cung cấp bao bì & in bill',
    label: 'Bao bì & Cuộn in',
    icon: Package,
    color: '#475569',
    bg: '#F1F5F9',
  },
  {
    id: 'sanitation',
    category: 'Sanitation',
    vendorName: 'Đơn vị thu gom vệ sinh',
    label: 'Vệ sinh môi trường',
    icon: Trash2,
    color: '#0D9488',
    bg: '#CCFBF1',
  },
  {
    id: 'custom',
    category: 'Other',
    vendorName: '',
    label: 'Khoản chi khác...',
    icon: MoreHorizontal,
    color: '#0F766E',
    bg: '#F0FDFA',
    isCustom: true,
  },
];

export const CreateExpenseModal: FC<CreateExpenseModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
  branches,
  defaultBranchId,
}) => {
  const [activeTab, setActiveTab] = useState<'quick' | 'detail'>('quick');
  const [selectedQuickId, setSelectedQuickId] = useState<string>('');
  const [internalBranches, setInternalBranches] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!branches || branches.length === 0) {
      let isMounted = true;
      employeeApi.getBranches().then((list) => {
        if (isMounted && list && list.length > 0) {
          setInternalBranches(list);
        }
      });
      return () => {
        isMounted = false;
      };
    }
  }, [branches]);

  const activeBranches = branches && branches.length > 0 ? branches : internalBranches;

  const [formData, setFormData] = useState(() => {
    const today = getVietnamToday();
    const dueDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
    return {
      branchId: defaultBranchId && defaultBranchId !== 'ALL' ? defaultBranchId : '',
      category: '' as unknown as ExpenseCategory,
      amount: '',
      expenseDate: formatLocalDateIso(today),
      dueDate: formatLocalDateIso(dueDate),
      vendorName: '',
      isRecurring: false,
      recurringDayOfMonth: 1,
      isTaxDeductible: true,
      invoiceNumber: '',
      sellerTaxCode: '',
      attachedBillUrl: '',
      note: '',
    };
  });

  useEffect(() => {
    const validDefault = defaultBranchId && defaultBranchId !== 'ALL' ? defaultBranchId : '';
    const fallbackId = validDefault || activeBranches[0]?.id || '';
    if ((!formData.branchId || formData.branchId === 'ALL') && fallbackId) {
      setFormData((prev) => ({
        ...prev,
        branchId: fallbackId,
      }));
    }
  }, [defaultBranchId, activeBranches, formData.branchId]);

  const [attachMode, setAttachMode] = useState<'upload' | 'url'>('upload');
  const [uploadedFile, setUploadedFile] = useState<{ name: string; size: string } | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!isOpen) return null;

  const isCustomQuickSelected = selectedQuickId === 'custom';

  const handleSelectQuick = (opt: QuickOption) => {
    setSelectedQuickId(opt.id);
    setFormData((prev) => ({
      ...prev,
      category: opt.category,
      vendorName: opt.isCustom ? prev.vendorName : opt.vendorName,
      note: opt.isCustom ? prev.note : `Thanh toán ${opt.label}`,
    }));
    if (errors.category) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.category;
        return next;
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({
        ...prev,
        attachedBillUrl: 'Kích thước tệp không được vượt quá 5MB',
      }));
      return;
    }

    const fileSizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;

    setIsUploadingImage(true);
    setErrors((prev) => {
      const updated = { ...prev };
      delete updated.attachedBillUrl;
      return updated;
    });

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setFormData((prev) => ({ ...prev, attachedBillUrl: dataUrl }));
      setUploadedFile({ name: file.name, size: fileSizeStr });
    } catch (uploadErr: unknown) {
      const err = uploadErr as { message?: string };
      setErrors((prev) => ({
        ...prev,
        attachedBillUrl: err?.message || 'Không thể đọc tệp ảnh chứng từ',
      }));
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleRemoveFile = () => {
    setFormData((prev) => ({ ...prev, attachedBillUrl: '' }));
    setUploadedFile(null);
  };

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated[field];
        return updated;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!formData.category) {
      setErrors((prev) => ({ ...prev, category: 'Vui lòng chọn danh mục chi phí' }));
      return;
    }
    if (!formData.vendorName.trim()) {
      setErrors((prev) => ({ ...prev, vendorName: 'Vui lòng nhập nhà cung cấp hoặc đơn vị nhận' }));
      return;
    }

    const targetBranchId =
      formData.branchId && formData.branchId !== 'ALL'
        ? formData.branchId
        : (defaultBranchId && defaultBranchId !== 'ALL' ? defaultBranchId : activeBranches[0]?.id) || '';

    const parsedAmount = Number(formData.amount);
    const result = createExpenseSchema.safeParse({
      ...formData,
      branchId: targetBranchId,
      amount: parsedAmount,
    });

    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        const path = issue.path[0] as string;
        fieldErrors[path] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    try {
      await onSubmit({
        branchId: targetBranchId,
        category: formData.category,
        amount: parsedAmount,
        expenseDate: formData.expenseDate,
        dueDate: formData.dueDate,
        vendorName: formData.vendorName.trim(),
        isTaxDeductible: formData.isTaxDeductible,
        invoiceNumber: formData.invoiceNumber.trim() || undefined,
        sellerTaxCode: formData.sellerTaxCode.trim() || undefined,
        attachedBillUrl: formData.attachedBillUrl.trim() || undefined,
        note: formData.note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      console.error('Submit expense failed:', err);
    }
  };

  const parsedAmount = Number(formData.amount) || 0;
  const categoryLabelForCheck = EXPENSE_CATEGORY_LABELS[formData.category] || formData.category;
  const isOwnerSalaryWarn = isExpenseOwnerOrFamilySalary(categoryLabelForCheck, formData.vendorName, formData.note);
  const isBlacklistWarn = isExpenseTaxBlacklisted(categoryLabelForCheck, formData.vendorName, formData.note);
  const isCashlessRequiredNotice = parsedAmount >= 5_000_000 && formData.isTaxDeductible;
  const isFormValid = Boolean(formData.category && parsedAmount > 0 && formData.vendorName.trim());

  return (
    <div className="expense-modal-backdrop" onClick={onClose}>
      <div
        className="expense-modal-dialog"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '700px' }}
      >
        <div className="expense-modal-header">
          <div className="expense-modal-title">
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: '#F0FDFA',
                border: '1px solid #CCFBF1',
                color: '#0F766E',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <PlusIcon size={17} color="currentColor" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                Ghi nhận chi phí vận hành
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            title="Đóng cửa sổ"
          >
            <CloseIcon size={16} color="currentColor" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid #E2E8F0',
            background: '#FFFFFF',
            padding: '0 22px',
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('quick')}
            style={{
              padding: '10px 14px',
              border: 'none',
              borderBottom: activeTab === 'quick' ? '2px solid #0F766E' : '2px solid transparent',
              background: 'none',
              fontWeight: activeTab === 'quick' ? 700 : 600,
              color: activeTab === 'quick' ? '#0F766E' : '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.84rem',
            }}
          >
            <Zap size={15} />
            <span>Ghi nhanh</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('detail')}
            style={{
              padding: '10px 14px',
              border: 'none',
              borderBottom: activeTab === 'detail' ? '2px solid #0F766E' : '2px solid transparent',
              background: 'none',
              fontWeight: activeTab === 'detail' ? 700 : 600,
              color: activeTab === 'detail' ? '#0F766E' : '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.84rem',
            }}
          >
            <FileText size={15} />
            <span>Kê khai hóa đơn chi tiết</span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="expense-modal-body">
            {activeTab === 'quick' ? (
              <>
                {errors.category && (
                  <div
                    style={{
                      background: '#FEF2F2',
                      border: '1px solid #FECACA',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      color: '#B91C1C',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <AlertCircle size={14} />
                    <span>{errors.category}</span>
                  </div>
                )}

                {/* Balanced 4x2 Quick-Select Chips */}
                <div className="form-group">
                  <label className="form-label">
                    Danh mục chi phí <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <div className="expense-quick-grid">
                    {QUICK_OPTIONS.map((opt) => {
                      const isSelected = selectedQuickId === opt.id;
                      const IconComp = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectQuick(opt)}
                          style={{
                            minHeight: '46px',
                            borderRadius: '8px',
                            border: isSelected ? '1.5px solid #0F766E' : '1px solid #CBD5E1',
                            background: isSelected ? '#F0FDFA' : '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '8px 10px',
                            gap: 8,
                            cursor: 'pointer',
                            textAlign: 'left',
                            transition: 'all 0.15s ease',
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: '7px',
                              background: opt.bg,
                              color: opt.color,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <IconComp size={15} />
                          </div>
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: '0.78rem',
                              color: isSelected ? '#0F766E' : '#1E293B',
                              lineHeight: 1.25,
                            }}
                          >
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Inline Custom Category + Vendor selector when "Khoản chi khác..." is chosen */}
                {isCustomQuickSelected ? (
                  <div className="expense-form-row-2">
                    <div className="form-group">
                      <label className="form-label">
                        Nhóm chi phí <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <select
                        value={formData.category}
                        onChange={(e) => handleChange('category', e.target.value)}
                        className="form-select"
                      >
                        {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {EXPENSE_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label className="form-label">
                        Đơn vị nhận / Nhà cung cấp <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Nhập tên đơn vị thụ hưởng..."
                        value={formData.vendorName}
                        onChange={(e) => handleChange('vendorName', e.target.value)}
                        className={`form-input ${errors.vendorName ? 'error' : ''}`}
                      />
                    </div>
                  </div>
                ) : formData.category ? (
                  <div className="form-group">
                    <label className="form-label">
                      Đơn vị thụ hưởng <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.vendorName}
                      onChange={(e) => handleChange('vendorName', e.target.value)}
                      placeholder="Nhập tên nhà cung cấp / đơn vị nhận..."
                      className="form-input"
                    />
                  </div>
                ) : null}

                <div className="expense-form-row-2">
                  <div className="form-group">
                    <label className="form-label">
                      Chi nhánh hạch toán <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <select
                      value={formData.branchId}
                      onChange={(e) => handleChange('branchId', e.target.value)}
                      className={`form-select ${errors.branchId ? 'error' : ''}`}
                    >
                      {activeBranches.length === 0 && (
                        <option value="">Đang tải chi nhánh...</option>
                      )}
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {errors.branchId && <p className="form-error">{errors.branchId}</p>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Số tiền chi (VNĐ) <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <MoneyInput
                      value={parsedAmount}
                      onChange={(val) => handleChange('amount', String(val))}
                      placeholder="Nhập số tiền..."
                    />
                    {errors.amount && <p className="form-error">{errors.amount}</p>}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Ghi chú diễn giải</label>
                  <input
                    type="text"
                    value={formData.note}
                    onChange={(e) => handleChange('note', e.target.value)}
                    placeholder="VD: Tiền điện tháng 11 cửa hàng..."
                    className="form-input"
                  />
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 8,
                    border: formData.isTaxDeductible ? '1px solid #CCFBF1' : '1px solid #FDE68A',
                    background: formData.isTaxDeductible ? '#F0FDFA' : '#FFFBEB',
                    cursor: 'pointer',
                  }}
                  title="Chủ cửa hàng chủ động xác nhận khoản chi này có tính vào chi phí được trừ thuế hay không"
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      color: formData.isTaxDeductible ? '#115E59' : '#92400E',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.isTaxDeductible}
                      onChange={(e) => handleChange('isTaxDeductible', e.target.checked)}
                      style={{ accentColor: '#0F766E', margin: 0 }}
                    />
                    <span>Tính vào chi phí được trừ thuế</span>
                  </span>
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      color: formData.isTaxDeductible ? '#0F766E' : '#B45309',
                    }}
                  >
                    {formData.isTaxDeductible ? 'Hợp lệ thuế' : 'Loại trừ thuế'}
                  </span>
                </label>
              </>
            ) : (
              <>
                <div className="expense-form-row-2">
                  <div className="form-group">
                    <label className="form-label">
                      Chi nhánh <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <select
                      value={formData.branchId}
                      onChange={(e) => handleChange('branchId', e.target.value)}
                      className={`form-select ${errors.branchId ? 'error' : ''}`}
                    >
                      {activeBranches.length === 0 && (
                        <option value="">Đang tải chi nhánh...</option>
                      )}
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {errors.branchId && <p className="form-error">{errors.branchId}</p>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Danh mục chi phí <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) => handleChange('category', e.target.value)}
                      className={`form-select ${errors.category ? 'error' : ''}`}
                    >
                      <option value="">Chọn danh mục</option>
                      {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {EXPENSE_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                    {errors.category && <p className="form-error">{errors.category}</p>}
                  </div>
                </div>

                <div className="expense-form-row-2">
                  <div className="form-group">
                    <label className="form-label">
                      Số tiền chi phí (VNĐ) <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <MoneyInput
                      value={parsedAmount}
                      onChange={(val) => handleChange('amount', String(val))}
                      placeholder="VD: 1.500.000"
                    />
                    {errors.amount && <p className="form-error">{errors.amount}</p>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Nhà cung cấp / Đơn vị thụ hưởng <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="VD: Điện lực EVN, SAWACO, VNPT..."
                      value={formData.vendorName}
                      onChange={(e) => handleChange('vendorName', e.target.value)}
                      className={`form-input ${errors.vendorName ? 'error' : ''}`}
                    />
                    {errors.vendorName && <p className="form-error">{errors.vendorName}</p>}
                  </div>
                </div>

                <div className="expense-form-row-2">
                  <div className="form-group">
                    <label className="form-label">
                      Ngày hóa đơn <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="date"
                      value={formData.expenseDate}
                      onChange={(e) => handleChange('expenseDate', e.target.value)}
                      className={`form-input ${errors.expenseDate ? 'error' : ''}`}
                    />
                    {errors.expenseDate && <p className="form-error">{errors.expenseDate}</p>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">
                      Hạn thanh toán <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="date"
                      value={formData.dueDate}
                      onChange={(e) => handleChange('dueDate', e.target.value)}
                      className={`form-input ${errors.dueDate ? 'error' : ''}`}
                    />
                    {errors.dueDate && <p className="form-error">{errors.dueDate}</p>}
                  </div>
                </div>

                {/* Owner-controlled Tax Deductibility & Invoice Fields */}
                <div
                  style={{
                    background: formData.isTaxDeductible ? '#F0FDFA' : '#FFFBEB',
                    border: formData.isTaxDeductible ? '1px solid #CCFBF1' : '1px solid #FDE68A',
                    borderRadius: '10px',
                    padding: '10px 14px',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      color: formData.isTaxDeductible ? '#115E59' : '#92400E',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.isTaxDeductible}
                      onChange={(e) => handleChange('isTaxDeductible', e.target.checked)}
                      style={{ accentColor: '#0F766E' }}
                    />
                    <span>
                      {formData.isTaxDeductible
                        ? 'Chi phí SXKD hợp lệ được trừ thuế'
                        : 'Khoản chi nội bộ / Không đưa vào chi phí trừ thuế'}
                    </span>
                  </label>

                  {(isOwnerSalaryWarn || isBlacklistWarn) && formData.isTaxDeductible && (
                    <div
                      style={{
                        marginTop: '6px',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        background: '#FFFBEB',
                        border: '1px solid #FDE68A',
                        color: '#92400E',
                        fontSize: '0.76rem',
                      }}
                    >
                      Gợi ý kiểm tra: nội dung chứa từ khóa thường không được trừ thuế (tiền phạt, cá nhân, lương chủ hộ). Vui lòng bỏ tích nếu không có hóa đơn SXKD hợp lệ.
                    </div>
                  )}

                  {isCashlessRequiredNotice && (
                    <div
                      role="alert"
                      style={{
                        marginTop: '6px',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        background: '#FEF2F2',
                        border: '1px solid #FCA5A5',
                        color: '#991B1B',
                        fontSize: '0.76rem',
                      }}
                    >
                      Khoản chi ≥ 5.000.000 đ cần thanh toán qua Chuyển khoản Ngân hàng khi xuất quỹ để được trừ thuế (Điều 6 NĐ 68/2026).
                    </div>
                  )}

                  {formData.isTaxDeductible && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '10px',
                        marginTop: '8px',
                      }}
                    >
                      <input
                        type="text"
                        placeholder="Số hóa đơn (VD: HD00123)"
                        value={formData.invoiceNumber}
                        onChange={(e) => handleChange('invoiceNumber', e.target.value)}
                        className="form-input"
                        style={{ minHeight: '34px', fontSize: '0.8rem' }}
                      />
                      <input
                        type="text"
                        placeholder="MST người bán (VD: 0301234567)"
                        value={formData.sellerTaxCode}
                        onChange={(e) => handleChange('sellerTaxCode', e.target.value)}
                        className="form-input"
                        style={{ minHeight: '34px', fontSize: '0.8rem' }}
                      />
                    </div>
                  )}
                </div>

                <div className="expense-form-row-2">
                  <div className="form-group">
                    <label className="form-label">Ghi chú diễn giải</label>
                    <input
                      type="text"
                      placeholder="Ghi chú nội dung hóa đơn..."
                      value={formData.note}
                      onChange={(e) => handleChange('note', e.target.value)}
                      className="form-input"
                    />
                  </div>

                  <div className="form-group">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <label className="form-label">Chứng từ đính kèm</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => setAttachMode('upload')}
                          style={{
                            border: 'none',
                            background: 'none',
                            padding: 0,
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            color: attachMode === 'upload' ? '#0F766E' : '#64748B',
                            cursor: 'pointer',
                          }}
                        >
                          Tải tệp
                        </button>
                        <span style={{ color: '#CBD5E1', fontSize: '0.74rem' }}>|</span>
                        <button
                          type="button"
                          onClick={() => setAttachMode('url')}
                          style={{
                            border: 'none',
                            background: 'none',
                            padding: 0,
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            color: attachMode === 'url' ? '#0F766E' : '#64748B',
                            cursor: 'pointer',
                          }}
                        >
                          Nhập link
                        </button>
                      </div>
                    </div>

                    {attachMode === 'upload' ? (
                      formData.attachedBillUrl ? (
                        <div className="expense-upload-preview-box" style={{ padding: '6px 10px' }}>
                          <span className="expense-upload-file-name">
                            {uploadedFile?.name || 'chung_tu_hoa_don.png'}
                          </span>
                          <button
                            type="button"
                            className="expense-upload-remove-btn"
                            onClick={handleRemoveFile}
                          >
                            Xóa
                          </button>
                        </div>
                      ) : isUploadingImage ? (
                        <div className="form-input" style={{ display: 'flex', alignItems: 'center', color: '#0F766E', fontWeight: 600 }}>
                          Đang đọc ảnh...
                        </div>
                      ) : (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            height: 38,
                            padding: '0 12px',
                            border: '1px dashed #94A3B8',
                            borderRadius: 8,
                            background: '#F8FAFC',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            color: '#334155',
                          }}
                        >
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleFileChange}
                            style={{ display: 'none' }}
                          />
                          <UploadIcon size={16} color="#0F766E" />
                          <span>Chọn ảnh hóa đơn (PNG, JPG, WEBP ≤ 5MB)</span>
                        </label>
                      )
                    ) : (
                      <input
                        type="url"
                        placeholder="https://example.com/hoa-don.jpg"
                        value={formData.attachedBillUrl}
                        onChange={(e) => handleChange('attachedBillUrl', e.target.value)}
                        className="form-input"
                      />
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="expense-modal-footer">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="po-btn po-btn-secondary"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploadingImage || !isFormValid}
              className="po-btn po-btn-primary"
            >
              <CheckCircle size={15} />
              <span>
                {isUploadingImage
                  ? 'Đang tải ảnh...'
                  : isSubmitting
                  ? 'Đang lưu...'
                  : parsedAmount > 0
                  ? `Lưu phiếu chi (${formatMoney(parsedAmount)})`
                  : 'Ghi nhận chi phí'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
