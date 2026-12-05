import React from 'react';
import { X, Eye, EyeOff, User, AlertCircle, CheckCircle2, Loader2, Info } from 'lucide-react';
import { useCreateUserForm } from './useCreateUserForm';

export interface CreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  employeeId?: string;
  employeeName?: string;
  employeeCode?: string;
  phone?: string;
  initialUsername?: string;
  branchName?: string;
  deferSave?: boolean;
  onSuccess: (user: { id: string; username: string; role: string; displayName?: string; password?: string }) => void;
}

export const CreateUserModal: React.FC<CreateUserModalProps> = (props) => {
  const { isOpen, onClose, employeeId, employeeName, employeeCode, branchName } = props;
  const form = useCreateUserForm(props);

  if (!isOpen) return null;

  return (
    <div
      className="emp-modal-overlay"
      style={{
        zIndex: 1250,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="emp-modal-card"
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: 'min(90vh, 640px)',
          backgroundColor: '#FFFFFF',
          borderRadius: 12,
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 22px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#F8FAFC',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                backgroundColor: '#CCFBF1',
                color: '#0F766E',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <User size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: '#0F172A' }}>
                {form.isUpdateMode ? 'Cập nhật tài khoản đăng nhập' : 'Cấp tài khoản đăng nhập'}
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748B' }}>
                {form.isUpdateMode
                  ? 'Thay đổi thông tin tài khoản hoặc đặt lại mật khẩu cho nhân viên'
                  : 'Tạo thông tin đăng nhập hệ thống MT-GRMS cho nhân viên'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={form.isSubmitting}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: '#94A3B8',
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={form.handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              overflowY: 'auto',
              flex: 1,
              minHeight: 0,
            }}
          >
            {/* Banner Thông tin nhân viên */}
            {(employeeName || employeeCode || branchName) && (
              <div
                style={{
                  backgroundColor: '#F0FDFA',
                  border: '1px solid #99F6E4',
                  borderRadius: 8,
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 12.5,
                  color: '#0F766E',
                }}
              >
                <div>
                  <span style={{ fontWeight: 700 }}>{employeeName || 'Nhân viên'}</span>
                  {employeeCode && <span style={{ marginLeft: 6, color: '#0D9488' }}>({employeeCode})</span>}
                </div>
                {branchName && <div style={{ fontSize: 11.5, color: '#115E59' }}>{branchName}</div>}
              </div>
            )}

            {/* Thông báo lỗi */}
            {form.errorMessage && (
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: '#FEE2E2',
                  border: '1px solid #FCA5A5',
                  color: '#B91C1C',
                  borderRadius: 8,
                  fontSize: 12.5,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{form.errorMessage}</span>
              </div>
            )}

            {/* Thông báo thành công */}
            {form.successMessage && (
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: '#DCFCE7',
                  border: '1px solid #86EFAC',
                  color: '#15803D',
                  borderRadius: 8,
                  fontSize: 12.5,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span>{form.successMessage}</span>
              </div>
            )}

            {/* Lưu ý nếu nhân viên chưa lưu */}
            {!employeeId && (
              <div
                style={{
                  backgroundColor: '#FEF3C7',
                  border: '1px solid #FDE68A',
                  borderRadius: 8,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 12,
                  color: '#92400E',
                }}
              >
                <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Nhân viên đang tạo mới. Tên tài khoản sẽ được tạm lưu và cấp chính thức sau khi bạn lưu hồ sơ nhân viên.
                </span>
              </div>
            )}

            {/* Tên hiển thị */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', margin: 0 }}>
                  Tên hiển thị <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <span style={{ fontSize: 11, color: form.displayName.length > 100 ? '#EF4444' : '#94A3B8' }}>
                  {form.displayName.length}/100
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="VD: Nguyễn Văn A"
                  value={form.displayName}
                  maxLength={100}
                  onChange={(e) => {
                    form.setDisplayName(e.target.value);
                    if (!form.touched.displayName) form.markTouched('displayName');
                    if (form.errorMessage) form.setErrorMessage(null);
                  }}
                  onBlur={() => {
                    form.setDisplayName((prev) => prev.replace(/\s+/g, ' ').trim());
                    form.markTouched('displayName');
                  }}
                  disabled={form.isSubmitting}
                  required
                  style={{
                    width: '100%',
                    padding: '8.5px 12px',
                    borderRadius: 6,
                    border: `1px solid ${(form.touched.displayName || form.hasSubmitted) && form.displayNameError ? '#EF4444' : '#CBD5E1'}`,
                    fontSize: 13,
                    color: '#0F172A',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>
              {(form.touched.displayName || form.hasSubmitted) && form.displayNameError && (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.displayNameError}
                </div>
              )}
            </div>

            {/* Tên đăng nhập */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', margin: 0 }}>
                  Tên đăng nhập <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <span style={{ fontSize: 11, color: form.username.length > 50 ? '#EF4444' : '#94A3B8' }}>
                  {form.username.length}/50
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="VD: cashier_lan hoặc nv001"
                  value={form.username}
                  maxLength={50}
                  onChange={(e) => {
                    form.setUsername(e.target.value.toLowerCase());
                    if (!form.touched.username) form.markTouched('username');
                    if (form.errorMessage) form.setErrorMessage(null);
                  }}
                  onBlur={() => form.markTouched('username')}
                  disabled={form.isSubmitting}
                  required
                  style={{
                    width: '100%',
                    padding: '8.5px 12px',
                    borderRadius: 6,
                    border: `1px solid ${(form.touched.username || form.hasSubmitted) && form.usernameError ? '#EF4444' : '#CBD5E1'}`,
                    fontSize: 13,
                    color: '#0F172A',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>
              {(form.touched.username || form.hasSubmitted) && form.usernameError ? (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.usernameError}
                </div>
              ) : (
                <span style={{ fontSize: 11, color: '#64748B', marginTop: 4, display: 'block' }}>
                  Từ 3 - 50 ký tự, chỉ gồm chữ cái không dấu (a-z), chữ số (0-9), dấu chấm, gạch dưới/ngang.
                </span>
              )}
            </div>

            {/* Mật khẩu */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', margin: 0 }}>
                  {form.isUpdateMode ? 'Mật khẩu mới' : 'Mật khẩu khởi tạo'}{' '}
                  {!form.isUpdateMode ? (
                    <span style={{ color: '#EF4444' }}>*</span>
                  ) : (
                    <span style={{ fontSize: 11, fontWeight: 400, color: '#64748B' }}>(Để trống nếu không đổi)</span>
                  )}
                </label>
                <span style={{ fontSize: 11, color: form.password.length > 64 ? '#EF4444' : '#94A3B8' }}>
                  {form.password.length}/64
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={form.showPassword ? 'text' : 'password'}
                  placeholder={
                    form.isUpdateMode
                      ? 'Nhập mật khẩu mới nếu muốn thay đổi'
                      : '8–64 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt'
                  }
                  value={form.password}
                  maxLength={64}
                  onChange={(e) => {
                    form.setPassword(e.target.value);
                    if (!form.touched.password) form.markTouched('password');
                    if (form.errorMessage) form.setErrorMessage(null);
                  }}
                  onBlur={() => form.markTouched('password')}
                  disabled={form.isSubmitting}
                  required={!form.isUpdateMode}
                  style={{
                    width: '100%',
                    padding: '8.5px 36px 8.5px 12px',
                    borderRadius: 6,
                    border: `1px solid ${(form.touched.password || form.hasSubmitted) && form.passwordError ? '#EF4444' : '#CBD5E1'}`,
                    fontSize: 13,
                    color: '#0F172A',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => form.setShowPassword((prev) => !prev)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94A3B8',
                    padding: 4,
                  }}
                  tabIndex={-1}
                >
                  {form.showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {(form.touched.password || form.hasSubmitted) && form.passwordError ? (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.passwordError}
                </div>
              ) : (
                <span style={{ fontSize: 11, color: '#64748B', marginTop: 4, display: 'block' }}>
                  8–64 ký tự, gồm chữ hoa, chữ thường, số, ký tự đặc biệt và không có khoảng trắng.
                </span>
              )}
            </div>

            {/* Xác nhận mật khẩu */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', margin: 0 }}>
                  {form.isUpdateMode ? 'Xác nhận mật khẩu mới' : 'Xác nhận mật khẩu'}{' '}
                  {!form.isUpdateMode && <span style={{ color: '#EF4444' }}>*</span>}
                </label>
                <span style={{ fontSize: 11, color: form.confirmPassword.length > 64 ? '#EF4444' : '#94A3B8' }}>
                  {form.confirmPassword.length}/64
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={form.showConfirmPassword ? 'text' : 'password'}
                  placeholder={form.isUpdateMode ? 'Nhập lại mật khẩu mới nếu thay đổi' : 'Nhập lại mật khẩu khởi tạo'}
                  value={form.confirmPassword}
                  maxLength={64}
                  onChange={(e) => {
                    form.setConfirmPassword(e.target.value);
                    if (!form.touched.confirmPassword) form.markTouched('confirmPassword');
                    if (form.errorMessage) form.setErrorMessage(null);
                  }}
                  onBlur={() => form.markTouched('confirmPassword')}
                  disabled={form.isSubmitting}
                  required={!form.isUpdateMode}
                  style={{
                    width: '100%',
                    padding: '8.5px 36px 8.5px 12px',
                    borderRadius: 6,
                    border: `1px solid ${(form.touched.confirmPassword || form.hasSubmitted) && form.confirmPasswordError ? '#EF4444' : '#CBD5E1'}`,
                    fontSize: 13,
                    color: '#0F172A',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => form.setShowConfirmPassword((prev) => !prev)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94A3B8',
                    padding: 4,
                  }}
                  tabIndex={-1}
                >
                  {form.showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {(form.touched.confirmPassword || form.hasSubmitted) && form.confirmPasswordError && (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.confirmPasswordError}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '12px 22px',
              borderTop: '1px solid #E2E8F0',
              backgroundColor: '#F8FAFC',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={form.isSubmitting}
              style={{
                padding: '8.5px 16px',
                borderRadius: 6,
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: '#475569',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={form.isSubmitting}
              style={{
                padding: '8.5px 20px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: '#0F766E',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                boxShadow: '0 2px 4px rgba(15, 118, 110, 0.2)',
              }}
            >
              {form.isSubmitting && <Loader2 size={15} className="animate-spin" />}
              <span>
                {form.isSubmitting
                  ? (form.isUpdateMode ? 'Đang cập nhật...' : 'Đang cấp tài khoản...')
                  : (form.isUpdateMode ? 'Lưu thay đổi' : 'Cấp tài khoản')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
