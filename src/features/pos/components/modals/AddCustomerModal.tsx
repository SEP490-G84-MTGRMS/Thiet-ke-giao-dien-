import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import { Loader2, AlertCircle, X } from 'lucide-react';
import type { Customer } from '../../types/pos.types';
import { customerApi } from '../../../customer-crm/api/customerApi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customer: Customer) => void;
}

export const AddCustomerModal: FC<Props> = ({ isOpen, onClose, onSave }) => {
  const [customerCode, setCustomerCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');
  const [ward, setWard] = useState('');
  const [group, setGroup] = useState('Khách lẻ');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Nam' | 'Nữ'>('Nam');
  const [email, setEmail] = useState('');
  const [facebook, setFacebook] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setErrorMessage(null);

    const trimmedName = name.trim();
    const normalizedPhone = phone.trim().replace(/[\s().-]/g, '');
    const trimmedEmail = email.trim();

    if (!trimmedName || !normalizedPhone) {
      setErrorMessage('Vui lòng nhập Tên khách hàng và Điện thoại.');
      return;
    }

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setErrorMessage('Tên khách hàng phải có từ 2 đến 100 ký tự.');
      return;
    }

    if (!/^\+?\d{9,15}$/.test(normalizedPhone)) {
      setErrorMessage('Số điện thoại phải gồm 9–15 chữ số.');
      return;
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Email không đúng định dạng.');
      return;
    }

    if (dob && new Date(`${dob}T00:00:00`).getTime() > Date.now()) {
      setErrorMessage('Ngày sinh không thể ở tương lai.');
      return;
    }

    const fullAddress = [address.trim(), ward.trim(), area.trim()].filter(Boolean).join(', ');
    if (fullAddress.length > 250) {
      setErrorMessage('Địa chỉ sau khi ghép tối đa 250 ký tự.');
      return;
    }

    try {
      setIsSubmitting(true);
      const created = await customerApi.createCustomer({
        fullName: trimmedName,
        phoneNumber: normalizedPhone,
        email: trimmedEmail || undefined,
        address: fullAddress || undefined,
        membershipTier: group === 'Khách VIP' ? 'VIP' : 'Standard',
      });

      const cAny = created as any;
      const newCust: Customer = {
        id: created.id,
        code: customerCode.trim() || cAny.code || cAny.customerCode || `KH${Math.floor(100000 + Math.random() * 900000)}`,
        name: created.fullName || trimmedName,
        phone: created.phoneNumber || normalizedPhone,
        email: created.email || trimmedEmail || undefined,
        group: group || created.membershipTier || 'Khách lẻ',
        dob: dob || undefined,
        gender,
        address: created.address || fullAddress || undefined,
        area: area.trim() || undefined,
        ward: ward.trim() || undefined,
        note: [note.trim(), facebook.trim() ? `FB: ${facebook.trim()}` : ''].filter(Boolean).join(' · ') || undefined,
        loyaltyPoints: created.loyaltyPoints ?? 0,
        membershipTier: created.membershipTier || 'Standard',
        debtCount: 0,
        totalDebtPurchased: 0,
        currentDebt: created.currentDebtAR ?? 0,
      };

      onSave(newCust);
      setCustomerCode('');
      setName('');
      setPhone('');
      setAddress('');
      setArea('');
      setWard('');
      setGroup('Khách lẻ');
      setDob('');
      setGender('Nam');
      setEmail('');
      setFacebook('');
      setNote('');
      setErrorMessage(null);
      onClose();
    } catch (err: any) {
      const backendMsg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể lưu khách hàng. Vui lòng thử lại.';
      setErrorMessage(backendMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void handleSubmit();
  };

  return (
    <div className="pos-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pos-modal-dialog pos-kv-clean-modal" style={{ maxWidth: 820 }}>
        <div className="pos-kv-clean-modal-header">
          <h3>Thêm khách hàng</h3>
          <button
            type="button"
            className="pos-kv-clean-modal-close"
            onClick={onClose}
            aria-label="Đóng"
            title="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit}>
          <div className="pos-kv-clean-modal-body">
            {errorMessage && (
              <div role="alert" className="pos-add-customer-error" style={{ marginBottom: 16 }}>
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="pos-kv-form-grid">
              {/* Cột trái */}
              <div className="pos-kv-form-col">
                <div className="pos-kv-field">
                  <label>Mã khách hàng</label>
                  <input
                    type="text"
                    value={customerCode}
                    onChange={(e) => setCustomerCode(e.target.value)}
                    placeholder="Mã mặc định"
                    className="pos-kv-line-input"
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Tên khách hàng</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                    placeholder="Bắt buộc"
                    className="pos-kv-line-input"
                    autoFocus
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Điện thoại</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={20}
                    autoComplete="tel"
                    placeholder="Bắt buộc"
                    className="pos-kv-line-input"
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Địa chỉ</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    maxLength={250}
                    placeholder="Số nhà, tòa nhà, ngõ, đường"
                    className="pos-kv-line-input"
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Khu vực</label>
                  <input
                    type="text"
                    list="pos-area-suggestions"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    maxLength={120}
                    placeholder="Chọn Tỉnh/TP - Quận/Huyện"
                    className="pos-kv-line-input"
                  />
                  <datalist id="pos-area-suggestions">
                    <option value="Hà Nội - Hoàn Kiếm" />
                    <option value="Hà Nội - Cầu Giấy" />
                    <option value="Hà Nội - Đống Đa" />
                    <option value="Hà Nội - Thanh Xuân" />
                    <option value="TP. Hồ Chí Minh - Quận 1" />
                    <option value="TP. Hồ Chí Minh - Bình Thạnh" />
                    <option value="Đà Nẵng - Hải Châu" />
                  </datalist>
                </div>

                <div className="pos-kv-field">
                  <label>Phường xã</label>
                  <input
                    type="text"
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    maxLength={120}
                    placeholder="Chọn Phường/Xã"
                    className="pos-kv-line-input"
                  />
                </div>
              </div>

              {/* Cột phải */}
              <div className="pos-kv-form-col">
                <div className="pos-kv-field">
                  <label>Nhóm</label>
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    className="pos-kv-line-input"
                  >
                    <option value="Khách lẻ">Khách lẻ</option>
                    <option value="Khách thân thiết">Khách thân thiết</option>
                    <option value="Khách VIP">Khách VIP</option>
                    <option value="Khách sỉ">Khách sỉ</option>
                  </select>
                </div>

                <div className="pos-kv-field">
                  <label>Ngày sinh</label>
                  <div className="pos-kv-dob-gender-row">
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="pos-kv-line-input"
                      style={{ flex: 1, minWidth: 120 }}
                    />
                    <label className="pos-kv-inline-radio">
                      <input
                        type="radio"
                        name="gender_select"
                        checked={gender === 'Nam'}
                        onChange={() => setGender('Nam')}
                      />
                      <span>Nam</span>
                    </label>
                    <label className="pos-kv-inline-radio">
                      <input
                        type="radio"
                        name="gender_select"
                        checked={gender === 'Nữ'}
                        onChange={() => setGender('Nữ')}
                      />
                      <span>Nữ</span>
                    </label>
                  </div>
                </div>

                <div className="pos-kv-field">
                  <label>Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={254}
                    className="pos-kv-line-input"
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Facebook</label>
                  <input
                    type="text"
                    value={facebook}
                    onChange={(e) => setFacebook(e.target.value)}
                    maxLength={120}
                    className="pos-kv-line-input"
                  />
                </div>

                <div className="pos-kv-field">
                  <label>Ghi chú</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={500}
                    className="pos-kv-line-input"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pos-kv-clean-modal-footer">
            <button
              type="button"
              className="pos-kv-btn-cancel"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Bỏ qua
            </button>
            <button
              type="submit"
              className="pos-kv-btn-save"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <span>Lưu</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
