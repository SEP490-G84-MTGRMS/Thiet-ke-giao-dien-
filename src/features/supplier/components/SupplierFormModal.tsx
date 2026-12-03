import { useState } from 'react';
import type { FC } from 'react';
import type { SupplierSummary, CreateSupplierInput, SupplierType } from '../types/supplier.types';
import { X, Save, Building, FileText, CreditCard, Info, Plus, QrCode } from 'lucide-react';
import { getVietQrUrl, VIETNAM_BANKS } from '../lib/vietQrHelper';
import '../supplier.css';

interface Props {
  isOpen: boolean;
  editingSupplier: SupplierSummary | null;
  initialTab?: 'basic' | 'terms' | 'bank';
  onClose: () => void;
  onSubmit: (input: CreateSupplierInput & { id?: string }) => void;
}

export const SupplierFormModal: FC<Props> = ({
  isOpen,
  editingSupplier,
  initialTab = 'basic',
  onClose,
  onSubmit,
}) => {
  const isCreate = !editingSupplier;
  const [activeTab, setActiveTab] = useState<'basic' | 'terms' | 'bank'>(initialTab);

  const getInitialFormData = (supp: SupplierSummary | null): CreateSupplierInput => {
    if (!supp) {
      return {
        code: '',
        name: '',
        tradeName: '',
        supplierType: 'Goods',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        paymentTermDays: 7,
        creditLimit: 50000000,
        taxCode: '',
        companyName: '',
        invoiceAddress: '',
        bankName: 'Vietcombank',
        bankAccount: '',
        accountHolder: '',
        note: '',
      };
    }
    return {
      code: supp.code,
      name: supp.name,
      tradeName: supp.tradeName || '',
      supplierType: supp.supplierType,
      contactPerson: supp.contactPerson || '',
      phone: supp.phone,
      email: supp.email || '',
      address: supp.address || '',
      paymentTermDays: supp.paymentTermDays,
      creditLimit: supp.creditLimit,
      taxCode: supp.taxCode || '',
      companyName: supp.companyName || '',
      invoiceAddress: supp.invoiceAddress || '',
      bankName: supp.bankName || 'Vietcombank',
      bankAccount: supp.bankAccount || '',
      accountHolder: supp.accountHolder || '',
      note: supp.note || '',
    };
  };

  const [formData, setFormData] = useState<CreateSupplierInput>(() => getInitialFormData(editingSupplier));
  const [prevEditing, setPrevEditing] = useState<SupplierSummary | null>(editingSupplier);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);

  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  if (editingSupplier !== prevEditing) {
    setPrevEditing(editingSupplier);
    setFormData(getInitialFormData(editingSupplier));
  }

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      alert('Vui lòng nhập Tên Nhà Cung Cấp và Số điện thoại!');
      return;
    }
    onSubmit({ ...formData, id: editingSupplier?.id });
  };

  const set = (patch: Partial<CreateSupplierInput>) => setFormData(prev => ({ ...prev, ...patch }));

  return (
    <div className="modal-overlay">
      <div className="modal-box">
        {/* Header */}
        <div className="modal-header" style={{ background: '#f8fafc', padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="stat-card-icon stat-card-icon--blue" style={{ width: 36, height: 36, borderRadius: 8 }}>
              {isCreate ? <Plus size={18} /> : <Building size={18} />}
            </div>
            <div>
              <h2 className="modal-title" style={{ fontSize: '0.98rem', fontWeight: 700 }}>
                {isCreate ? 'Thêm Mới Nhà Cung Cấp' : `Hiệu chỉnh NCC (${editingSupplier.code})`}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                {isCreate
                  ? 'Nhập các thông tin cơ bản để tạo nhanh nhà cung cấp'
                  : 'Cập nhật thông tin chi tiết nhà cung cấp'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="modal-close" title="Đóng">
            <X size={18} />
          </button>
        </div>

        {/* Tabs: CHỈ hiển thị khi Chỉnh sửa NCC chi tiết, ẨN khi Thêm mới nhanh để không bị ngợp */}
        {!isCreate && (
          <div className="modal-tabs">
            {([
              { key: 'basic', icon: <Building size={14} />, label: '1. Cơ Bản & Liên Hệ' },
              { key: 'terms', icon: <FileText size={14} />, label: '2. Hạn Nợ & Hóa Đơn' },
              { key: 'bank',  icon: <CreditCard size={14} />, label: '3. Ngân Hàng & Ghi Chú' },
            ] as const).map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`modal-tab${activeTab === t.key ? ' modal-tab--active' : ''}`}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="modal-body" style={{ padding: '20px' }}>
            {/* THÊM MỚI NHANH: Form tinh gọn, không chia tab, không rườm rà */}
            {isCreate ? (
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Tên Nhà Cung Cấp <span className="required">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Nông Sản Tươi Sạch Khải Anh"
                    value={formData.name}
                    onChange={e => set({ name: e.target.value })}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Số Điện Thoại <span className="required">*</span></label>
                  <input
                    type="tel"
                    required
                    placeholder="VD: 0901111222"
                    value={formData.phone}
                    onChange={e => set({ phone: e.target.value })}
                    className="form-input"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Người Liên Hệ</label>
                  <input
                    type="text"
                    placeholder="VD: Anh Nam (Kinh doanh)"
                    value={formData.contactPerson}
                    onChange={e => set({ contactPerson: e.target.value })}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Email Liên Hệ</label>
                  <input
                    type="email"
                    placeholder="VD: contact@khaianhfarm.vn"
                    value={formData.email}
                    onChange={e => set({ email: e.target.value })}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Địa Chỉ Kho / Cửa Hàng</label>
                  <input
                    type="text"
                    placeholder="VD: 124 Đường 3/2, Phường 12, Quận 10, TP.HCM"
                    value={formData.address}
                    onChange={e => set({ address: e.target.value })}
                    className="form-input"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Ghi Chú Nhanh</label>
                  <input
                    type="text"
                    placeholder="Ghi chú nhanh về NCC (tùy chọn)..."
                    value={formData.note}
                    onChange={e => set({ note: e.target.value })}
                    className="form-input"
                  />
                </div>

                {/* Hướng dẫn thân thiện */}
                <div style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 14px',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  fontSize: '0.8rem',
                  color: '#475569',
                  lineHeight: 1.5,
                  marginTop: 4,
                }}>
                  <Info size={16} color="#0f766e" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>💡 Lưu ý:</strong> Thông tin chi tiết (tài khoản ngân hàng, xuất hóa đơn VAT, hạn mức công nợ, lịch giao hàng) có thể bổ sung tại trang <strong>Chi tiết nhà cung cấp</strong> sau khi tạo.
                  </div>
                </div>
              </div>
            ) : (
              /* CHẾ ĐỘ HIỆU CHỈNH: Hiển thị đầy đủ các Tab để cấu hình chi tiết */
              <>
                {/* TAB 1: Cơ bản */}
                {activeTab === 'basic' && (
                  <div className="form-grid">
                    <div className="form-group">
                      <label className="form-label">Mã Nhà Cung Cấp</label>
                      <input
                        type="text"
                        disabled
                        value={formData.code}
                        className="form-input"
                        style={{ background: '#f3f4f6' }}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Tên Nhà Cung Cấp <span className="required">*</span></label>
                      <input
                        type="text"
                        required
                        placeholder="VD: Nông Sản Tươi Sạch Khải Anh"
                        value={formData.name}
                        onChange={e => set({ name: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Tên Thương Mại</label>
                      <input
                        type="text"
                        placeholder="VD: Khải Anh Farm"
                        value={formData.tradeName}
                        onChange={e => set({ tradeName: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Loại Nhà Cung Cấp</label>
                      <select
                        value={formData.supplierType}
                        onChange={e => set({ supplierType: e.target.value as SupplierType })}
                        className="form-select"
                      >
                        <option value="Goods">Goods (Hàng hóa)</option>
                        <option value="Service">Service (Dịch vụ)</option>
                        <option value="Both">Both (Cả hai)</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Người Liên Hệ</label>
                      <input
                        type="text"
                        placeholder="VD: Anh Nam (Kinh doanh)"
                        value={formData.contactPerson}
                        onChange={e => set({ contactPerson: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Số Điện Thoại <span className="required">*</span></label>
                      <input
                        type="text"
                        required
                        placeholder="VD: 0901111222"
                        value={formData.phone}
                        onChange={e => set({ phone: e.target.value })}
                        className="form-input"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Email</label>
                      <input
                        type="email"
                        placeholder="VD: contact@khaianhfarm.vn"
                        value={formData.email}
                        onChange={e => set({ email: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Địa Chỉ Chi Tiết</label>
                      <input
                        type="text"
                        placeholder="VD: 124 Đường 3/2, Phường 12, Quận 10, TP.HCM"
                        value={formData.address}
                        onChange={e => set({ address: e.target.value })}
                        className="form-input"
                      />
                    </div>
                  </div>
                )}

                {/* TAB 2: Hạn Nợ & Hóa Đơn */}
                {activeTab === 'terms' && (
                  <div className="form-grid">
                    <div className="form-group">
                      <label className="form-label">Thời Hạn Nợ (Số ngày)</label>
                      <select
                        value={formData.paymentTermDays}
                        onChange={e => set({ paymentTermDays: Number(e.target.value) })}
                        className="form-select"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        <option value={0}>0 ngày (Thanh toán ngay)</option>
                        <option value={3}>3 ngày (Gối đầu ngắn)</option>
                        <option value={7}>7 ngày (Theo tuần)</option>
                        <option value={15}>15 ngày (Nửa tháng)</option>
                        <option value={30}>30 ngày (1 tháng)</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Mã Số Thuế (Tax Code)</label>
                      <input
                        type="text"
                        placeholder="VD: 0312345678"
                        value={formData.taxCode}
                        onChange={e => set({ taxCode: e.target.value })}
                        className="form-input"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Tên Công Ty Xuất HĐ VAT</label>
                      <input
                        type="text"
                        placeholder="VD: Công ty TNHH Nông Sản Tươi Sạch Khải Anh"
                        value={formData.companyName}
                        onChange={e => set({ companyName: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Địa Chỉ Xuất HĐ GTGT</label>
                      <input
                        type="text"
                        placeholder="VD: 124 Đường 3/2, Phường 12, Quận 10, TP.HCM"
                        value={formData.invoiceAddress}
                        onChange={e => set({ invoiceAddress: e.target.value })}
                        className="form-input"
                      />
                    </div>
                  </div>
                )}

                {/* TAB 3: Ngân Hàng & Ghi Chú */}
                {activeTab === 'bank' && (
                  <div className="form-grid">
                    <div className="form-group">
                      <label className="form-label">Ngân Hàng Thụ Hưởng</label>
                      <select
                        value={formData.bankName}
                        onChange={e => set({ bankName: e.target.value })}
                        className="form-select"
                      >
                        {VIETNAM_BANKS.map((b) => (
                          <option key={b.code} value={b.shortName}>
                            {b.shortName} — {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Số Tài Khoản</label>
                      <input
                        type="text"
                        placeholder="VD: 990111122288"
                        value={formData.bankAccount}
                        onChange={e => set({ bankAccount: e.target.value })}
                        className="form-input"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">Tên Chủ Tài Khoản</label>
                      <input
                        type="text"
                        placeholder="VD: CTY TNHH NONG SAN TUOI SACH KHAI ANH"
                        value={formData.accountHolder}
                        onChange={e => set({ accountHolder: e.target.value })}
                        className="form-input"
                        style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                      />
                    </div>

                    {/* Preview mã VietQR tự động tạo ngay khi nhập thông tin tài khoản */}
                    <div style={{
                      marginTop: 4,
                      marginBottom: 10,
                      padding: 14,
                      background: '#f8fafc',
                      border: '1px dashed #cbd5e1',
                      borderRadius: 14,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.82rem', color: '#0f766e' }}>
                          <QrCode size={15} />
                          <span>Mã QR VietQR Tự Động Sinh (Napas 247)</span>
                        </div>
                        {formData.bankAccount && formData.bankAccount.trim().length >= 3 && (
                          <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600, background: '#dcfce7', padding: '2px 8px', borderRadius: 6 }}>
                            ✓ Đã tạo mã QR
                          </span>
                        )}
                      </div>

                      {formData.bankAccount && formData.bankAccount.trim().length >= 3 ? (() => {
                        const previewQrUrl = getVietQrUrl({
                          bankName: formData.bankName,
                          accountNo: formData.bankAccount,
                          accountHolder: formData.accountHolder || formData.name,
                          template: 'compact2',
                        });
                        return previewQrUrl ? (
                          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                            <div style={{
                              width: 120,
                              height: 140,
                              background: '#ffffff',
                              borderRadius: 10,
                              border: '1px solid #e2e8f0',
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: 4,
                              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                            }}>
                              <img
                                src={previewQrUrl}
                                alt="VietQR Preview"
                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                              />
                            </div>
                            <div style={{ flex: 1, minWidth: 200, fontSize: '0.8rem', color: '#475569', lineHeight: 1.6 }}>
                              <div><strong>Ngân hàng:</strong> {formData.bankName}</div>
                              <div><strong>Số tài khoản:</strong> <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#0066FF' }}>{formData.bankAccount}</span></div>
                              <div><strong>Chủ tài khoản:</strong> {(formData.accountHolder || formData.name || '—').toUpperCase()}</div>
                              <p style={{ margin: '6px 0 0', fontSize: '0.72rem', color: '#059669', fontWeight: 500 }}>
                                ⚡ Mã QR được tạo tự động tức thì khi bạn nhập hoặc thay đổi số tài khoản/ngân hàng.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div style={{ textAlign: 'center', padding: '8px', fontSize: '0.78rem', color: '#9a3412' }}>
                            Chưa nhận diện được ngân hàng để tạo mã VietQR. Vui lòng chọn ngân hàng hợp lệ từ danh sách.
                          </div>
                        );
                      })() : (
                        <div style={{ textAlign: 'center', padding: '8px', fontSize: '0.78rem', color: '#94a3b8' }}>
                          Nhập số tài khoản ngân hàng để hệ thống tự động tạo mã QR VietQR chuyển khoản.
                        </div>
                      )}
                    </div>

                    <div className="form-group">
                      <label className="form-label">Ghi Chú Nghiệp Vụ</label>
                      <textarea
                        rows={3}
                        placeholder="Ghi chú về thời gian giao hàng, điều khoản chiết khấu..."
                        value={formData.note}
                        onChange={e => set({ note: e.target.value })}
                        className="form-textarea"
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="modal-footer" style={{ padding: '14px 20px' }}>
            <button type="button" onClick={onClose} className="btn-ghost">Hủy bỏ</button>
            <button type="submit" className="btn-primary">
              {isCreate ? <Plus size={15} /> : <Save size={15} />}
              <span>{isCreate ? 'Tạo Nhà Cung Cấp' : 'Lưu Thay Đổi'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
