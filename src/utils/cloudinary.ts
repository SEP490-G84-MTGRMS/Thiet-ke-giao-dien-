export interface ImageUploadResponse {
  url: string;
  publicId: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
}

/**
 * Demo mode: đọc ảnh trực tiếp thành Data URL cục bộ (không gọi Cloudinary / backend)
 */
export async function uploadImageToCloudinary(
  file: File,
  _folder: string = 'mtgrms/products'
): Promise<string> {
  if (!file) {
    throw new Error('Vui lòng chọn tệp hình ảnh hợp lệ.');
  }

  const maxSizeBytes = 5 * 1024 * 1024;
  if (file.size > maxSizeBytes) {
    throw new Error('Kích thước ảnh vượt quá giới hạn tối đa 5MB.');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc tệp hình ảnh.'));
      }
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
    reader.readAsDataURL(file);
  });
}

