import React from 'react';
import { Trash2 } from 'lucide-react';
import type { SalaryType } from '../../../types';
import type { EmployeeFormState } from './useEmployeeForm';

interface EmployeeSalarySectionProps {
  form: EmployeeFormState;
}

export const EmployeeSalarySection: React.FC<EmployeeSalarySectionProps> = ({ form }) => {
  return (
    <div>
      <div className="emp-section-card">
        <div className="emp-section-title">Hình thức & Mức lương chính</div>
        <div className="emp-grid-2">
          <div className="emp-form-group">
            <label className="emp-form-label">Hình thức trả lương</label>
            <select
              className="emp-form-select"
              value={form.salaryType}
              onChange={(e) => form.setSalaryType(e.target.value as SalaryType)}
            >
              <option value="monthly">Lương cố định theo tháng</option>
              <option value="hourly">Lương theo giờ làm việc</option>
              <option value="shift">Lương theo ca làm việc</option>
            </select>
          </div>

          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>
                {form.salaryType === 'monthly'
                  ? 'Mức lương chính (VNĐ/tháng)'
                  : form.salaryType === 'hourly'
                    ? 'Mức lương chính (VNĐ/giờ)'
                    : 'Mức lương chính (VNĐ/ca)'}
              </label>
              {form.baseSalary !== '' && !isNaN(Number(form.baseSalary)) && (
                <span style={{ fontSize: 11, color: '#0F766E', fontWeight: 600 }}>
                  {Number(form.baseSalary).toLocaleString('vi-VN')} đ
                </span>
              )}
            </div>
            <input
              type="number"
              step="50000"
              min="0"
              max="1000000000"
              className="emp-form-input"
              placeholder={
                form.salaryType === 'monthly'
                  ? 'VD: 7,500,000'
                  : form.salaryType === 'hourly'
                    ? 'VD: 30,000'
                    : 'VD: 250,000'
              }
              value={form.baseSalary === '' ? '' : form.baseSalary}
              onChange={(e) => {
                form.setBaseSalary(e.target.value === '' ? '' : Number(e.target.value));
                if (!form.touched.baseSalary) form.markTouched('baseSalary');
              }}
              onBlur={() => form.markTouched('baseSalary')}
              style={{
                borderColor: (form.touched.baseSalary || form.hasSubmitted) && form.baseSalaryError ? '#EF4444' : undefined,
              }}
            />
            {(form.touched.baseSalary || form.hasSubmitted) && form.baseSalaryError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.baseSalaryError}
              </div>
            )}
          </div>
        </div>

        {form.salaryType === 'monthly' && (
          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: '1px dashed #E2E8F0',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                fontSize: 13.5,
                fontWeight: 600,
                color: '#0F172A',
              }}
            >
              <input
                type="checkbox"
                checked={form.hasLaborContract}
                onChange={(e) => {
                  const checked = e.target.checked;
                  form.setHasLaborContract(checked);
                  if (checked && form.insuranceBaseSalary === '' && form.baseSalary !== '') {
                    form.setInsuranceBaseSalary(form.baseSalary);
                  }
                  if (!form.touched.insuranceBaseSalary) form.markTouched('insuranceBaseSalary');
                }}
                style={{ width: 16, height: 16, accentColor: '#0F766E' }}
              />
              <span>Có hợp đồng lao động (Trích đóng BHXH 8% + BHYT 1.5% + BHTN 1% = 10.5%)</span>
            </label>

            {form.hasLaborContract && (
              <div className="emp-form-group" style={{ marginBottom: 0, maxWidth: 380 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className="emp-form-label" style={{ marginBottom: 0 }}>
                    Mức lương đóng bảo hiểm (VNĐ/tháng) <span className="emp-required">*</span>
                  </label>
                  {form.insuranceBaseSalary !== '' && !isNaN(Number(form.insuranceBaseSalary)) && (
                    <span style={{ fontSize: 11, color: '#0F766E', fontWeight: 600 }}>
                      {Number(form.insuranceBaseSalary).toLocaleString('vi-VN')} đ
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step="50000"
                  min="0"
                  max="1000000000"
                  className="emp-form-input"
                  placeholder="VD: 5,000,000"
                  value={form.insuranceBaseSalary === '' ? '' : form.insuranceBaseSalary}
                  onChange={(e) => {
                    form.setInsuranceBaseSalary(e.target.value === '' ? '' : Number(e.target.value));
                    if (!form.touched.insuranceBaseSalary) form.markTouched('insuranceBaseSalary');
                  }}
                  onBlur={() => form.markTouched('insuranceBaseSalary')}
                  style={{
                    borderColor:
                      (form.touched.insuranceBaseSalary || form.hasSubmitted) && form.insuranceBaseSalaryError
                        ? '#EF4444'
                        : undefined,
                  }}
                />
                <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 4 }}>
                  Dự kiến trích đóng 10.5%:{' '}
                  <strong style={{ color: '#0F172A' }}>
                    {Math.round(
                      (form.insuranceBaseSalary === '' ? Number(form.baseSalary) || 0 : Number(form.insuranceBaseSalary) || 0) *
                        0.105
                    ).toLocaleString('vi-VN')}{' '}
                    đ/tháng
                  </strong>
                </div>
                {(form.touched.insuranceBaseSalary || form.hasSubmitted) && form.insuranceBaseSalaryError && (
                  <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span>•</span> {form.insuranceBaseSalaryError}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* OT Config */}
      <div className="emp-section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <div className="emp-section-title" style={{ marginBottom: 2 }}>Hệ số làm thêm giờ (OT)</div>
          </div>
        </div>

        <div className="emp-grid-2">
          {/* Tăng ca ngày thường */}
          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>Ngày thường</label>
              {form.otWeekday && (
                <span style={{ fontSize: 11, fontWeight: 600, color: '#0F766E' }}>
                  x{((parseInt(form.otWeekday.replace('%', '')) || 0) / 100).toFixed(1)} lương/giờ
                </span>
              )}
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type="number"
                min={100}
                max={500}
                step={10}
                className="emp-form-input"
                style={{
                  paddingRight: 36,
                  fontWeight: 600,
                  borderColor: (form.touched.otWeekday || form.hasSubmitted) && form.otWeekdayError ? '#EF4444' : undefined,
                }}
                value={form.otWeekday ? form.otWeekday.replace('%', '') : ''}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  form.setOtWeekday(val ? `${val}%` : '');
                  if (!form.touched.otWeekday) form.markTouched('otWeekday');
                }}
                onBlur={() => form.markTouched('otWeekday')}
                placeholder="150"
              />
              <span style={{ position: 'absolute', right: 12, color: '#64748B', fontWeight: 600, pointerEvents: 'none' }}>
                %
              </span>
            </div>
            {(form.touched.otWeekday || form.hasSubmitted) && form.otWeekdayError && (
              <div style={{ color: '#DC2626', fontSize: 12, marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.otWeekdayError}
              </div>
            )}
          </div>

          {/* Tăng ca Chủ nhật / Ngày nghỉ */}
          <div className="emp-form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="emp-form-label" style={{ marginBottom: 0 }}>Chủ nhật / Nghỉ tuần</label>
              {form.otSunday && (
                <span style={{ fontSize: 11, fontWeight: 600, color: '#0F766E' }}>
                  x{((parseInt(form.otSunday.replace('%', '')) || 0) / 100).toFixed(1)} lương/giờ
                </span>
              )}
            </div>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type="number"
                min={100}
                max={500}
                step={10}
                className="emp-form-input"
                style={{
                  paddingRight: 36,
                  fontWeight: 600,
                  borderColor: (form.touched.otSunday || form.hasSubmitted) && form.otSundayError ? '#EF4444' : undefined,
                }}
                value={form.otSunday ? form.otSunday.replace('%', '') : ''}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  form.setOtSunday(val ? `${val}%` : '');
                  form.setOtDayOff(val ? `${val}%` : '');
                  if (!form.touched.otSunday) form.markTouched('otSunday');
                }}
                onBlur={() => form.markTouched('otSunday')}
                placeholder="200"
              />
              <span style={{ position: 'absolute', right: 12, color: '#64748B', fontWeight: 600, pointerEvents: 'none' }}>
                %
              </span>
            </div>
            {(form.touched.otSunday || form.hasSubmitted) && form.otSundayError && (
              <div style={{ color: '#DC2626', fontSize: 12, marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.otSundayError}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Phụ cấp */}
      <div className="emp-section-card">
        <div className="emp-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>Phụ cấp lương</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 400 }}>
              <input
                type="checkbox"
                checked={form.enableAllowance}
                onChange={(e) => form.setEnableAllowance(e.target.checked)}
                style={{ accentColor: '#0F766E' }}
              />
              <span>Áp dụng phụ cấp</span>
            </label>
          </div>
          <button
            type="button"
            style={{
              background: '#F0FDFA',
              border: '1px solid #99F6E4',
              color: '#0F766E',
              borderRadius: 6,
              padding: '4px 12px',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
            onClick={form.handleAddAllowanceRow}
          >
            + Thêm khoản phụ cấp
          </button>
        </div>

        {form.enableAllowance && (
          <>
            <table className="emp-table" style={{ border: '1px solid #E2E8F0', borderRadius: 8, marginTop: 8 }}>
              <thead>
                <tr>
                  <th style={{ width: 44, textAlign: 'center' }}>Bật</th>
                  <th>Tên khoản phụ cấp</th>
                  <th style={{ width: 220 }}>Số tiền (VNĐ)</th>
                  <th style={{ width: 44, textAlign: 'center' }}></th>
                </tr>
              </thead>
              <tbody>
                {form.allowances.length > 0 ? (
                  form.allowances.map((al) => (
                    <tr key={al.id}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={al.enabled}
                          onChange={() => form.handleAllowanceToggle(al.id)}
                          style={{ accentColor: '#0F766E' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="emp-form-input"
                          style={{ height: 32 }}
                          placeholder="Tên khoản phụ cấp (VD: Ăn trưa, xăng xe, trách nhiệm...)"
                          value={al.name}
                          onChange={(e) => form.handleAllowanceNameChange(al.id, e.target.value)}
                          disabled={!al.enabled}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          className="emp-form-input"
                          style={{ height: 32 }}
                          step="10000"
                          min="0"
                          placeholder="Số tiền (VD: 500,000)"
                          value={!al.amount ? '' : al.amount}
                          onChange={(e) =>
                            form.handleAllowanceAmountChange(
                              al.id,
                              e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                            )
                          }
                          disabled={!al.enabled}
                        />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#EF4444',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 4,
                          }}
                          onClick={() => form.handleDeleteAllowance(al.id)}
                          title="Xóa phụ cấp này"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#94A3B8', padding: 20 }}>
                      Chưa có khoản phụ cấp nào. Bấm "+ Thêm khoản phụ cấp" để tạo mới.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {form.allowancesError && (
              <div style={{ fontSize: 12, color: '#DC2626', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>•</span> {form.allowancesError}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 12,
                marginTop: 10,
                padding: '8px 14px',
                background: '#F8FAFC',
                borderRadius: 6,
                border: '1px solid #E2E8F0',
                fontSize: 13,
                fontWeight: 600,
                color: '#334155',
              }}
            >
              <span>Tổng phụ cấp đang áp dụng:</span>
              <span style={{ color: '#0F766E', fontSize: 15, fontWeight: 700 }}>
                {form.totalAllowances.toLocaleString('vi-VN')} đ
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
