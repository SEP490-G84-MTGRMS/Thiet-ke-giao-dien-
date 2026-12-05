import React from 'react';
import { Search, ChevronDown, X, Check, Building2, AlertTriangle } from 'lucide-react';
import type { Employee, Branch } from '../../../types';
import type { EmployeeFormState } from './useEmployeeForm';
import { PREDEFINED_BANKS } from './employeeFormValidators';
import { EmployeeFaceIdSection } from './EmployeeFaceIdSection';

interface EmployeeBasicInfoSectionProps {
  form: EmployeeFormState;
  employee?: Employee | null;
  branches: Branch[];
}

export const EmployeeBasicInfoSection: React.FC<EmployeeBasicInfoSectionProps> = ({
  form,
  employee,
  branches,
}) => {
  const currentBranch = branches.find((b) => b.id === form.workingBranchId);

  return (
    <div>
      {/* 1. THÔNG TIN KHỞI TẠO */}
      <div className="emp-section-card">
        <div className="emp-section-title">Thông tin khởi tạo</div>
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div className="emp-form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="emp-form-label" style={{ marginBottom: 0 }}>
                  Tên nhân viên <span className="required">*</span>
                </label>
                <span style={{ fontSize: 11, color: form.fullName.length > 100 ? '#EF4444' : '#94A3B8' }}>
                  {form.fullName.length}/100
                </span>
              </div>
              <input
                type="text"
                className="emp-form-input"
                placeholder="Nhập họ và tên đầy đủ"
                value={form.fullName}
                maxLength={100}
                onChange={(e) => {
                  form.setFullName(e.target.value);
                  if (!form.touched.fullName) form.markTouched('fullName');
                }}
                onBlur={() => {
                  form.setFullName((prev) => prev.replace(/\s+/g, ' ').trim());
                  form.markTouched('fullName');
                }}
                style={{
                  borderColor: (form.touched.fullName || form.hasSubmitted) && form.fullNameError ? '#EF4444' : undefined,
                }}
                required
              />
              {(form.touched.fullName || form.hasSubmitted) && form.fullNameError && (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.fullNameError}
                </div>
              )}
              {!form.fullNameError && form.duplicateNameWarning && (
                <div style={{ fontSize: 12, color: '#D97706', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                  <span>{form.duplicateNameWarning}</span>
                </div>
              )}
            </div>

            <div className="emp-grid-2">
              <div className="emp-form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className="emp-form-label" style={{ marginBottom: 0 }}>
                    Mã nhân viên {employee && <span style={{ fontSize: 11, color: '#64748B' }}>(Cố định)</span>}
                  </label>
                  {!employee && (
                    <span style={{ fontSize: 11, color: form.employeeCode.length > 30 ? '#EF4444' : '#94A3B8' }}>
                      {form.employeeCode.length}/30
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  className="emp-form-input"
                  placeholder={employee ? employee.employeeCode : 'Tự sinh nếu bỏ trống (NV000001)'}
                  value={form.employeeCode}
                  disabled={!!employee}
                  maxLength={30}
                  onChange={(e) => {
                    form.setEmployeeCode(e.target.value.toUpperCase());
                    if (!form.touched.employeeCode) form.markTouched('employeeCode');
                  }}
                  onBlur={() => form.markTouched('employeeCode')}
                  style={{
                    borderColor: (form.touched.employeeCode || form.hasSubmitted) && form.employeeCodeError ? '#EF4444' : undefined,
                    backgroundColor: employee ? '#F1F5F9' : undefined,
                    cursor: employee ? 'not-allowed' : undefined,
                  }}
                />
                {(form.touched.employeeCode || form.hasSubmitted) && form.employeeCodeError && (
                  <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>•</span> {form.employeeCodeError}
                  </div>
                )}
              </div>

              <div className="emp-form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className="emp-form-label" style={{ marginBottom: 0 }}>
                    Số điện thoại <span className="required">*</span>
                  </label>
                  <span style={{ fontSize: 11, color: form.phone.length > 20 ? '#EF4444' : '#94A3B8' }}>
                    {form.phone.length}/20
                  </span>
                </div>
                <input
                  type="tel"
                  className="emp-form-input"
                  placeholder="03x, 05x, 07x, 08x, 09x..."
                  value={form.phone}
                  maxLength={20}
                  onChange={(e) => {
                    form.setPhone(e.target.value);
                    if (!form.touched.phone) form.markTouched('phone');
                  }}
                  onBlur={() => {
                    form.setPhone((prev) => prev.trim().replace(/^\+84/, '0'));
                    form.markTouched('phone');
                  }}
                  style={{
                    borderColor: (form.touched.phone || form.hasSubmitted) && form.phoneError ? '#EF4444' : undefined,
                  }}
                  required
                />
                {(form.touched.phone || form.hasSubmitted) && form.phoneError && (
                  <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>•</span> {form.phoneError}
                  </div>
                )}
              </div>
            </div>

            <div className="emp-form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="emp-form-label" style={{ marginBottom: 0 }}>Email</label>
                <span style={{ fontSize: 11, color: form.email.length > 100 ? '#EF4444' : '#94A3B8' }}>
                  {form.email.length}/100
                </span>
              </div>
              <input
                type="email"
                className="emp-form-input"
                placeholder="Ví dụ: nguyenvana@gmail.com hoặc nhanvien@mtmart.vn"
                value={form.email}
                maxLength={100}
                onChange={(e) => {
                  form.setEmail(e.target.value);
                  if (!form.touched.email) form.markTouched('email');
                }}
                onBlur={() => form.markTouched('email')}
                style={{
                  borderColor: (form.touched.email || form.hasSubmitted) && form.emailError ? '#EF4444' : undefined,
                }}
              />
              {(form.touched.email || form.hasSubmitted) && form.emailError && (
                <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>•</span> {form.emailError}
                </div>
              )}
            </div>
          </div>

          {/* Upload Avatar & FaceID Multi-image Training */}
          <EmployeeFaceIdSection form={form} />
        </div>
      </div>

      {/* 2. THÔNG TIN CÔNG VIỆC */}
      <div className="emp-section-card">
        <div className="emp-section-title">Thông tin công việc</div>
        <div className="emp-form-group">
          <label className="emp-form-label">Ngày bắt đầu làm việc</label>
          <input
            type="date"
            className="emp-form-input"
            value={form.startDate}
            onChange={(e) => form.setStartDate(e.target.value)}
          />
        </div>

        {/* Chi nhánh làm việc - Searchable Single-Select UI */}
        <div className="emp-form-group" ref={form.branchDropdownRef} style={{ position: 'relative' }}>
          <label className="emp-form-label">
            Chi nhánh làm việc <span className="required">*</span>
          </label>

          <div
            onClick={() => form.setIsBranchDropdownOpen((prev) => !prev)}
            style={{
              height: 40,
              padding: '0 12px',
              border: `1px solid ${form.hasSubmitted && !form.workingBranchId ? '#EF4444' : form.isBranchDropdownOpen ? '#0F766E' : '#CBD5E1'}`,
              borderRadius: 8,
              background: '#FFFFFF',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              transition: 'all 0.15s ease',
              boxShadow: form.isBranchDropdownOpen ? '0 0 0 3px rgba(15, 118, 110, 0.15)' : 'none',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden', flex: 1 }}>
              <Building2 size={16} color="#64748B" style={{ flexShrink: 0 }} />

              {!currentBranch ? (
                <span style={{ color: '#94A3B8', fontSize: 13 }}>Chọn chi nhánh làm việc...</span>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: '#1E293B',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                      overflow: 'hidden',
                    }}
                  >
                    {currentBranch.name}
                  </span>
                  {currentBranch.isMain && (
                    <span
                      style={{
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: '#E2E8F0',
                        color: '#475569',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      Trụ sở
                    </span>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', color: '#64748B' }}>
              <ChevronDown
                size={16}
                style={{
                  transform: form.isBranchDropdownOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s ease',
                }}
              />
            </div>
          </div>

          {form.isBranchDropdownOpen && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                marginTop: 6,
                background: '#FFFFFF',
                border: '1px solid #E2E8F0',
                borderRadius: 10,
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                zIndex: 1000,
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '8px 10px', borderBottom: '1px solid #F1F5F9' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: 6,
                    padding: '5px 10px',
                  }}
                >
                  <Search size={14} color="#94A3B8" />
                  <input
                    type="text"
                    value={form.branchSearchKeyword}
                    onChange={(e) => form.setBranchSearchKeyword(e.target.value)}
                    placeholder="Tìm kiếm chi nhánh theo tên..."
                    style={{
                      border: 'none',
                      background: 'transparent',
                      outline: 'none',
                      width: '100%',
                      fontSize: 13,
                      color: '#1E293B',
                    }}
                    autoFocus
                  />
                  {form.branchSearchKeyword && (
                    <button
                      type="button"
                      onClick={() => form.setBranchSearchKeyword('')}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        color: '#94A3B8',
                        padding: 0,
                        display: 'flex',
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div style={{ maxHeight: 210, overflowY: 'auto', padding: '4px 0' }}>
                {form.filteredBranches.length ? (
                  form.filteredBranches.map((b) => {
                    const isSelected = form.workingBranchId === b.id;
                    return (
                      <div
                        key={b.id}
                        onClick={() => form.handleSelectBranch(b.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 14px',
                          cursor: 'pointer',
                          background: isSelected ? '#F0FDFA' : 'transparent',
                          transition: 'background 0.12s ease',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) e.currentTarget.style.background = '#F8FAFC';
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              fontSize: 13,
                              fontWeight: isSelected ? 600 : 400,
                              color: isSelected ? '#0F766E' : '#1E293B',
                            }}
                          >
                            {b.name}
                          </span>
                          {b.isMain && (
                            <span
                              style={{
                                fontSize: 10,
                                padding: '1px 6px',
                                borderRadius: 4,
                                background: '#E2E8F0',
                                color: '#475569',
                                fontWeight: 600,
                              }}
                            >
                              Trụ sở
                            </span>
                          )}
                        </div>

                        {isSelected && <Check size={16} color="#0F766E" />}
                      </div>
                    );
                  })
                ) : (
                  <div style={{ padding: '16px 12px', textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>
                    Không tìm thấy chi nhánh nào phù hợp
                  </div>
                )}
              </div>
            </div>
          )}
          {form.hasSubmitted && !form.workingBranchId && (
            <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span>•</span> Chi nhánh làm việc bắt buộc phải được chọn.
            </div>
          )}
        </div>

        <div className="emp-grid-2">
          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="emp-form-label">Tài khoản đăng nhập</label>
              {!form.userName && (
                <button
                  type="button"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#0F766E',
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                  onClick={() => form.setShowCreateUser(true)}
                >
                  + Tạo tài khoản
                </button>
              )}
            </div>
            <input
              type="text"
              className="emp-form-input"
              placeholder="Chưa liên kết tài khoản"
              value={form.userName || (form.userId ? `ID: ${form.userId}` : '')}
              readOnly
              onClick={() => form.setShowCreateUser(true)}
              style={{
                backgroundColor: '#F8FAFC',
                cursor: 'pointer',
              }}
              title={form.userName ? 'Nhấn để cập nhật thông tin tài khoản' : 'Nhấn để tạo tài khoản'}
            />
          </div>

          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>Ghi chú</label>
              <span style={{ fontSize: 11, color: form.note.length > 500 ? '#EF4444' : '#94A3B8' }}>
                {form.note.length}/500
              </span>
            </div>
            <input
              type="text"
              className="emp-form-input"
              placeholder="Ghi chú nhân sự..."
              value={form.note}
              maxLength={500}
              onChange={(e) => {
                form.setNote(e.target.value);
                if (!form.touched.note) form.markTouched('note');
              }}
              onBlur={() => form.markTouched('note')}
              style={{
                borderColor: (form.touched.note || form.hasSubmitted) && form.noteError ? '#EF4444' : undefined,
              }}
            />
            {(form.touched.note || form.hasSubmitted) && form.noteError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.noteError}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. THÔNG TIN NGÂN HÀNG */}
      <div className="emp-section-card">
        <div className="emp-section-title">Thông tin tài khoản ngân hàng</div>
        <div className="emp-grid-2">
          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>Số tài khoản</label>
              <span style={{ fontSize: 11, color: form.bankAccountNumber.length > 30 ? '#EF4444' : '#94A3B8' }}>
                {form.bankAccountNumber.length}/30
              </span>
            </div>
            <input
              type="text"
              className="emp-form-input"
              placeholder="Chữ không dấu và số, viết liền (VD: 19036688999012)"
              value={form.bankAccountNumber}
              maxLength={30}
              onChange={(e) => {
                form.setBankAccountNumber(e.target.value);
                if (!form.touched.bankAccountNumber) form.markTouched('bankAccountNumber');
              }}
              onBlur={() => form.markTouched('bankAccountNumber')}
              style={{
                borderColor: (form.touched.bankAccountNumber || form.hasSubmitted) && form.bankAccountNumberError ? '#EF4444' : undefined,
              }}
            />
            {(form.touched.bankAccountNumber || form.hasSubmitted) && form.bankAccountNumberError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.bankAccountNumberError}
              </div>
            )}
          </div>

          <div className="emp-form-group">
            <label className="emp-form-label">Ngân hàng</label>
            <select
              className="emp-form-select"
              value={form.bankSelect}
              onChange={(e) => form.setBankSelect(e.target.value)}
            >
              {PREDEFINED_BANKS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
              <option value="OTHER">Ngân hàng khác...</option>
            </select>
          </div>
        </div>

        {form.bankSelect === 'OTHER' && (
          <div className="emp-form-group" style={{ marginTop: 12 }}>
            <label className="emp-form-label" style={{ color: '#0F766E', fontWeight: 600 }}>
              Tên ngân hàng khác <span style={{ color: '#EF4444' }}>*</span>
            </label>
            <input
              type="text"
              className="emp-form-input"
              placeholder="Nhập tên ngân hàng (VD: Shinhan Bank, Woori Bank...)"
              value={form.customBankName}
              onChange={(e) => form.setCustomBankName(e.target.value)}
              style={{
                borderColor: form.hasSubmitted && !form.customBankName.trim() ? '#EF4444' : undefined,
              }}
              autoFocus
            />
            {form.hasSubmitted && !form.customBankName.trim() && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> Vui lòng nhập tên ngân hàng khác!
              </div>
            )}
          </div>
        )}

        <div className="emp-form-group" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <label className="emp-form-label" style={{ marginBottom: 0 }}>Tên chủ tài khoản</label>
            <span style={{ fontSize: 11, color: form.bankAccountHolder.length > 100 ? '#EF4444' : '#94A3B8' }}>
              {form.bankAccountHolder.length}/100
            </span>
          </div>
          <input
            type="text"
            className="emp-form-input"
            placeholder="VD: NGUYEN VAN A (Tự in hoa)"
            value={form.bankAccountHolder}
            maxLength={100}
            onChange={(e) => {
              form.setBankAccountHolder(e.target.value.toUpperCase());
              if (!form.touched.bankAccountHolder) form.markTouched('bankAccountHolder');
            }}
            onBlur={() => form.markTouched('bankAccountHolder')}
            style={{
              borderColor: (form.touched.bankAccountHolder || form.hasSubmitted) && form.bankAccountHolderError ? '#EF4444' : undefined,
            }}
          />
          {(form.touched.bankAccountHolder || form.hasSubmitted) && form.bankAccountHolderError && (
            <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span>•</span> {form.bankAccountHolderError}
            </div>
          )}
        </div>
      </div>

      {/* 4. THÔNG TIN CÁ NHÂN */}
      <div className="emp-section-card">
        <div className="emp-section-title">Thông tin cá nhân</div>
        <div className="emp-grid-3">
          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>
                Số CMND / CCCD <span className="required">*</span>
              </label>
              <span style={{ fontSize: 11, color: form.citizenId.length !== 12 && form.citizenId.length > 0 ? '#EF4444' : '#94A3B8' }}>
                {form.citizenId.length}/12
              </span>
            </div>
            <input
              type="text"
              className="emp-form-input"
              placeholder="Đúng 12 chữ số CCCD"
              value={form.citizenId}
              maxLength={12}
              onChange={(e) => {
                const val = e.target.value.replace(/[^0-9]/g, '');
                form.setCitizenId(val);
                if (!form.touched.citizenId) form.markTouched('citizenId');
              }}
              onBlur={() => form.markTouched('citizenId')}
              style={{
                borderColor: (form.touched.citizenId || form.hasSubmitted) && form.citizenIdError ? '#EF4444' : undefined,
              }}
            />
            {(form.touched.citizenId || form.hasSubmitted) && form.citizenIdError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.citizenIdError}
              </div>
            )}
          </div>

          <div className="emp-form-group">
            <label className="emp-form-label">Ngày sinh</label>
            <input
              type="date"
              className="emp-form-input"
              value={form.dateOfBirth}
              onChange={(e) => {
                form.setDateOfBirth(e.target.value);
                if (!form.touched.dateOfBirth) form.markTouched('dateOfBirth');
              }}
              onBlur={() => form.markTouched('dateOfBirth')}
              style={{
                borderColor: (form.touched.dateOfBirth || form.hasSubmitted) && form.dateOfBirthAndStartDateError ? '#EF4444' : undefined,
              }}
            />
            {(form.touched.dateOfBirth || form.hasSubmitted) && form.dateOfBirthAndStartDateError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.dateOfBirthAndStartDateError}
              </div>
            )}
          </div>

          <div className="emp-form-group">
            <label className="emp-form-label">Giới tính</label>
            <div style={{ display: 'flex', gap: 16, height: 40, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="radio"
                  name="gender"
                  checked={form.gender === 'male'}
                  onChange={() => form.setGender('male')}
                  style={{ accentColor: '#0F766E' }}
                />
                <span>Nam</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="radio"
                  name="gender"
                  checked={form.gender === 'female'}
                  onChange={() => form.setGender('female')}
                  style={{ accentColor: '#0F766E' }}
                />
                <span>Nữ</span>
              </label>
            </div>
          </div>
        </div>

        <div className="emp-form-group" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <label className="emp-form-label" style={{ marginBottom: 0 }}>Địa chỉ</label>
            <span style={{ fontSize: 11, color: form.address.length > 255 ? '#EF4444' : '#94A3B8' }}>
              {form.address.length}/255
            </span>
          </div>
          <input
            type="text"
            className="emp-form-input"
            placeholder="Số nhà, đường phố, phường/xã, quận/huyện, tỉnh/thành..."
            value={form.address}
            maxLength={255}
            onChange={(e) => {
              form.setAddress(e.target.value);
              if (!form.touched.address) form.markTouched('address');
            }}
            onBlur={() => form.markTouched('address')}
            style={{
              borderColor: (form.touched.address || form.hasSubmitted) && form.addressError ? '#EF4444' : undefined,
            }}
          />
          {(form.touched.address || form.hasSubmitted) && form.addressError && (
            <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span>•</span> {form.addressError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
