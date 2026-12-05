import { getRegistrationPasswordStrength } from '../../../../auth/authValidation';

export function validateDisplayName(displayName: string): string | null {
  const trimmed = displayName.trim();
  if (!trimmed) return 'Tên hiển thị không được để trống.';
  if (trimmed.length < 2) return 'Tên hiển thị phải từ 2 đến 100 ký tự.';
  if (displayName.length > 100) return 'Tên hiển thị không vượt quá 100 ký tự.';
  if (!/^[\p{L}\s'.\-]+$/u.test(trimmed)) {
    return 'Tên hiển thị không được chứa chữ số hoặc ký tự đặc biệt.';
  }
  return null;
}

export function validateUsername(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) return 'Tên đăng nhập không được để trống.';
  if (trimmed.length < 3) return 'Tên đăng nhập phải từ 3 đến 50 ký tự.';
  if (trimmed.length > 50) return 'Tên đăng nhập không vượt quá 50 ký tự.';
  if (/\s/.test(trimmed)) return 'Tên đăng nhập không được chứa khoảng trắng.';
  if (/[^\x00-\x7F]/.test(trimmed)) {
    return 'Tên đăng nhập chỉ được nhập chữ cái tiếng Việt không dấu (a-z) và chữ số (0-9).';
  }
  if (!/^[a-z0-9._-]+$/i.test(trimmed)) {
    return 'Tên đăng nhập chỉ gồm chữ cái không dấu (a-z), chữ số (0-9), dấu chấm, gạch dưới (_) hoặc gạch ngang (-).';
  }
  return null;
}

export function validatePassword(password: string, isUpdateMode: boolean): string | null {
  if (!isUpdateMode && !password) return 'Mật khẩu khởi tạo không được để trống.';
  if (password && getRegistrationPasswordStrength(password) !== 3) {
    return 'Mật khẩu phải có 8–64 ký tự, gồm chữ hoa, chữ thường, số, ký tự đặc biệt và không có khoảng trắng.';
  }
  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
  isUpdateMode: boolean
): string | null {
  if (!isUpdateMode && !confirmPassword) return 'Vui lòng nhập xác nhận mật khẩu.';
  if ((password || confirmPassword) && password !== confirmPassword) {
    return 'Xác nhận mật khẩu không trùng khớp với mật khẩu đã nhập.';
  }
  return null;
}
