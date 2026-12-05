import React from 'react';
import { Camera, X, RotateCw, Plus } from 'lucide-react';
import type { EmployeeFormState } from './useEmployeeForm';

interface EmployeeFaceIdSectionProps {
  form: EmployeeFormState;
}

export const EmployeeFaceIdSection: React.FC<EmployeeFaceIdSectionProps> = ({ form }) => {
  return (
    <div style={{ width: 170, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <input
        ref={form.avatarInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        style={{ display: 'none' }}
        onChange={form.handleAvatarUpload}
      />
      <input
        ref={form.trainingInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        style={{ display: 'none' }}
        onChange={form.handleTrainingImageUpload}
      />

      <div
        className="emp-avatar-upload-box"
        onClick={() => !form.isUploadingAvatar && form.avatarInputRef.current?.click()}
        title={form.avatarUrl ? 'Nhấn để thay đổi ảnh đại diện chính' : 'Nhấn để tải ảnh đại diện lên'}
      >
        {form.isUploadingAvatar ? (
          <div style={{ textAlign: 'center', padding: 8 }}>
            <RotateCw size={24} className="spin-icon" color="#0F766E" style={{ margin: '0 auto 6px' }} />
            <span style={{ fontSize: 11, color: '#0F766E', fontWeight: 600, display: 'block' }}>
              Đang tải lên...
            </span>
          </div>
        ) : form.avatarUrl ? (
          <>
            <img src={form.avatarUrl} alt="Avatar" />
            <button
              type="button"
              onClick={form.handleRemoveAvatar}
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: 'rgba(0, 0, 0, 0.65)',
                color: '#FFFFFF',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="Xóa ảnh đại diện"
            >
              <X size={13} />
            </button>
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                background: 'rgba(15, 23, 42, 0.65)',
                color: '#FFFFFF',
                fontSize: 10,
                padding: '3px 0',
                textAlign: 'center',
                fontWeight: 600,
              }}
            >
              Đổi ảnh chính
            </div>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
              <Camera size={26} color="#94A3B8" />
            </div>
            <span style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>Tải ảnh đại diện</span>
          </div>
        )}
      </div>
      <small style={{ fontSize: 11, color: '#94A3B8', marginTop: 4, textAlign: 'center' }}>
        Ảnh đại diện chính
      </small>

      {/* FaceID Multi-image Training Gallery */}
      <div
        style={{
          width: '100%',
          marginTop: 10,
          padding: '8px 10px',
          background: '#F8FAFC',
          borderRadius: 8,
          border: '1px solid #E2E8F0',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 6,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: '#334155' }}>
            Mẫu FaceID ({form.faceImageUrls.length}/4)
          </span>
          {form.faceImageUrls.length < 4 && (
            <button
              type="button"
              onClick={() => !form.isUploadingAvatar && form.trainingInputRef.current?.click()}
              style={{
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                borderRadius: 4,
                color: '#0F766E',
                fontSize: 10,
                fontWeight: 600,
                cursor: 'pointer',
                padding: '2px 6px',
                display: 'flex',
                alignItems: 'center',
                gap: 2,
              }}
              title="Tải thêm ảnh mẫu khuôn mặt khác để nhận diện chuẩn hơn (ngưỡng 65%)"
            >
              <Plus size={11} /> Thêm ảnh
            </button>
          )}
        </div>

        {form.faceImageUrls.length > 0 ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {form.faceImageUrls.map((imgUrl, idx) => (
              <div
                key={idx}
                onClick={() => form.setAvatarUrl(imgUrl)}
                style={{
                  position: 'relative',
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  overflow: 'hidden',
                  border: imgUrl === form.avatarUrl ? '2px solid #0F766E' : '1px solid #CBD5E1',
                  cursor: 'pointer',
                  background: '#E2E8F0',
                }}
                title={`Mẫu ${idx + 1}${imgUrl === form.avatarUrl ? ' (Đang là avatar chính)' : ' (Bấm để chọn làm avatar)'}`}
              >
                <img
                  src={imgUrl}
                  alt={`Sample ${idx + 1}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    form.handleRemoveTrainingImage(idx);
                  }}
                  style={{
                    position: 'absolute',
                    top: 1,
                    right: 1,
                    width: 13,
                    height: 13,
                    borderRadius: '50%',
                    background: 'rgba(0,0,0,0.65)',
                    color: '#FFF',
                    border: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  title="Xóa mẫu ảnh này"
                >
                  <X size={8} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 10, color: '#94A3B8', textAlign: 'center', padding: '2px 0' }}>
            Chưa có dữ liệu mẫu
          </div>
        )}
      </div>

      {form.faceScanStatus === 'scanning' && (
        <span style={{ fontSize: 11, color: '#0F766E', marginTop: 6, textAlign: 'center', display: 'block', fontWeight: 600 }}>
          {form.faceScanMessage || 'Đang trích xuất FaceID...'}
        </span>
      )}
      {form.faceScanStatus === 'success' && (
        <span style={{ fontSize: 11, color: '#059669', marginTop: 6, textAlign: 'center', display: 'block', fontWeight: 600 }}>
          ✓ {form.faceScanMessage || 'Đã kích hoạt FaceID'}
        </span>
      )}
      {form.faceScanStatus === 'warning' && (
        <span style={{ fontSize: 11, color: '#D97706', marginTop: 6, textAlign: 'center', display: 'block', fontWeight: 500 }} title={form.faceScanMessage || ''}>
          ⚠ {form.faceScanMessage || 'Chưa nhận diện được mặt'}
        </span>
      )}
    </div>
  );
};
