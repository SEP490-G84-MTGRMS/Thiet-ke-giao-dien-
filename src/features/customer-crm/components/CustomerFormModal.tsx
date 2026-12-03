import { useState, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import { X, User, Phone, Mail, MapPin } from 'lucide-react';
import type { CustomerDto, MembershipTier } from '../types/customer.types';
import {
  sanitizeCustomerText,
  validateSafeCustomerText,
  validateVietnamesePhone,
} from '../utils/customerValidation';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    fullName: string;
    phoneNumber: string;
    email?: string;
    address?: string;
    membershipTier: MembershipTier;
  }) => Promise<void>;
  initialData?: CustomerDto | null;
  isSubmitting: boolean;
  canAssignTier?: boolean;
}

export const CustomerFormModal: FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isSubmitting,
  canAssignTier = true,
}) => {
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [membershipTier, setMembershipTier] = useState<MembershipTier>('Standard');
  const [errorMsg, setErrorMsg] = useState('');

  const isEdit = Boolean(initialData);

  useEffect(() => {
    if (initialData) {
      setFullName(sanitizeCustomerText(initialData.fullName));
      setPhoneNumber(initialData.phoneNumber || '');
      setEmail(initialData.email || '');
      setAddress(sanitizeCustomerText(initialData.address));
      setMembershipTier(initialData.membershipTier || 'Standard');
    } else {
      setFullName('');
      setPhoneNumber('');
      setEmail('');
      setAddress('');
      setMembershipTier('Standard');
    }
    setErrorMsg('');
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    // Validation
    const cleanPhone = phoneNumber.trim();
    if (!fullName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên khách hàng.');
      return;
    }
    if (!validateSafeCustomerText(fullName)) {
      setErrorMsg('Họ và tên khách hàng không được chứa thẻ HTML hoặc ký tự đặc biệt < >.');
      return;
    }
    if (address.trim() && !validateSafeCustomerText(address)) {
      setErrorMsg('Địa chỉ không được chứa thẻ HTML hoặc ký tự đặc biệt < >.');
      return;
    }
    if (!cleanPhone) {
      setErrorMsg('Vui lòng nhập số điện thoại.');
      return;
    }

    if (!validateVietnamesePhone(cleanPhone)) {
      setErrorMsg('Số điện thoại không đúng định dạng Việt Nam (10 số, bắt đầu bằng 03, 05, 07, 08, 09).');
      return;
    }

    try {
      await onSubmit({
        fullName: sanitizeCustomerText(fullName),
        phoneNumber: cleanPhone,
        email: email.trim() || undefined,
        address: sanitizeCustomerText(address) || undefined,
        membershipTier: canAssignTier ? membershipTier : 'Standard',
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Có lỗi xảy ra khi lưu khách hàng.');
    }
  };

  return (
    <div className="customer-modal-backdrop" onClick={onClose}>
      <div className="customer-modal-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="customer-modal-header">
          <div className="customer-modal-title">
            <User className="w-5 h-5" style={{ color: 'var(--blue-primary, #0F766E)' }} />
            <h3>
              {isEdit ? 'Chỉnh sửa hồ sơ khách hàng' : 'Thêm mới khách hàng & Đối tác'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="action-icon-btn"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit}>
          <div className="customer-modal-body">
            {errorMsg && (
              <div
                style={{
                  padding: '10px 14px',
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: '12px',
                  color: '#DC2626',
                  fontSize: '0.8rem',
                  marginBottom: '16px',
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Họ tên */}
            <div className="form-group">
              <label className="form-label">
                Họ và tên khách hàng <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <User className="w-4 h-4 customer-search-icon" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A hoặc Tạp hóa Hoàng Mai"
                  className="form-input"
                  style={{ paddingLeft: '40px' }}
                />
              </div>
            </div>

            {/* SĐT */}
            <div className="form-group">
              <label className="form-label">
                Số điện thoại <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <Phone className="w-4 h-4 customer-search-icon" />
                <input
                  type="tel"
                  required
                  disabled={isEdit} // Không cho đổi SĐT sau khi tạo để giữ định danh
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="VD: 0912345678"
                  className="form-input"
                  style={{
                    paddingLeft: '40px',
                    backgroundColor: isEdit ? '#F1F5F9' : undefined,
                    color: isEdit ? '#64748B' : undefined,
                  }}
                />
              </div>
              {isEdit && (
                <p style={{ margin: '4px 0 0', fontSize: '0.72rem', color: '#94A3B8' }}>
                  Số điện thoại là mã định danh, không thể thay đổi.
                </p>
              )}
            </div>

            {/* Email */}
            <div className="form-group">
              <label className="form-label">Email</label>
              <div style={{ position: 'relative' }}>
                <Mail className="w-4 h-4 customer-search-icon" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@gmail.com"
                  className="form-input"
                  style={{ paddingLeft: '40px' }}
                />
              </div>
            </div>

            {/* Địa chỉ */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Địa chỉ</label>
              <div style={{ position: 'relative' }}>
                <MapPin className="w-4 h-4 customer-search-icon" />
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, tên đường, Phường/Xã, Quận/Huyện"
                  className="form-input"
                  style={{ paddingLeft: '40px' }}
                />
              </div>
            </div>
          </div>

          {/* Footer buttons */}
          <div className="customer-modal-footer">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="btn-secondary-pill"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-primary-pill"
            >
              {isSubmitting && (
                <div
                  style={{
                    width: '14px',
                    height: '14px',
                    border: '2px solid rgba(255,255,255,0.4)',
                    borderTopColor: '#ffffff',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                  }}
                />
              )}
              <span>{isEdit ? 'Lưu thay đổi' : 'Tạo khách hàng'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
