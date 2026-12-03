export interface VietnameseBankOption {
  code: string;
  shortName: string;
  name: string;
}

/** Danh sách ngân hàng Việt Nam hỗ trợ chuyển khoản nhanh Napas 247 & VietQR / SePay */
export const VIETQR_BANKS: readonly VietnameseBankOption[] = [
  { code: 'VCB', shortName: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
  { code: 'MB', shortName: 'MBBank', name: 'Ngân hàng TMCP Quân đội' },
  { code: 'TCB', shortName: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  { code: 'BIDV', shortName: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { code: 'ICB', shortName: 'VietinBank', name: 'Ngân hàng TMCP Công thương Việt Nam' },
  { code: 'VBA', shortName: 'Agribank', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam' },
  { code: 'ACB', shortName: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
  { code: 'VPB', shortName: 'VPBank', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  { code: 'TPB', shortName: 'TPBank', name: 'Ngân hàng TMCP Tiên Phong' },
  { code: 'STB', shortName: 'Sacombank', name: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  { code: 'HDB', shortName: 'HDBank', name: 'Ngân hàng TMCP Phát triển TP. Hồ Chí Minh' },
  { code: 'VIB', shortName: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  { code: 'SHB', shortName: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  { code: 'MSB', shortName: 'MSB', name: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
  { code: 'OCB', shortName: 'OCB', name: 'Ngân hàng TMCP Phương Đông' },
  { code: 'LPB', shortName: 'LPBank', name: 'Ngân hàng TMCP Lộc Phát Việt Nam' },
  { code: 'SEAB', shortName: 'SeABank', name: 'Ngân hàng TMCP Đông Nam Á' },
  { code: 'EIB', shortName: 'Eximbank', name: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
  { code: 'NAB', shortName: 'Nam A Bank', name: 'Ngân hàng TMCP Nam Á' },
  { code: 'ABB', shortName: 'ABBank', name: 'Ngân hàng TMCP An Bình' },
  { code: 'BAB', shortName: 'Bac A Bank', name: 'Ngân hàng TMCP Bắc Á' },
  { code: 'BVB', shortName: 'BaoVietBank', name: 'Ngân hàng TMCP Bảo Việt' },
  { code: 'VCCB', shortName: 'BVBank', name: 'Ngân hàng TMCP Bản Việt (VietCapital)' },
  { code: 'KLB', shortName: 'KienlongBank', name: 'Ngân hàng TMCP Kiên Long' },
  { code: 'NCB', shortName: 'NCB', name: 'Ngân hàng TMCP Quốc Dân' },
  { code: 'PGB', shortName: 'PGBank', name: 'Ngân hàng TMCP Thịnh vượng và Phát triển' },
  { code: 'PVCB', shortName: 'PVcomBank', name: 'Ngân hàng TMCP Đại Chúng Việt Nam' },
  { code: 'SCB', shortName: 'SCB', name: 'Ngân hàng TMCP Sài Gòn' },
  { code: 'SGICB', shortName: 'SaigonBank', name: 'Ngân hàng TMCP Sài Gòn Công Thương' },
  { code: 'VAB', shortName: 'VietABank', name: 'Ngân hàng TMCP Việt Á' },
  { code: 'VIETBANK', shortName: 'Vietbank', name: 'Ngân hàng TMCP Việt Nam Thương Tín' },
  { code: 'COOPBANK', shortName: 'Co-opBank', name: 'Ngân hàng Hợp tác xã Việt Nam' },
  { code: 'GPB', shortName: 'GPBank', name: 'Ngân hàng TNHH MTV Dầu Khí Toàn Cầu' },
  { code: 'CBB', shortName: 'CBBank', name: 'Ngân hàng TNHH MTV Xây dựng Việt Nam' },
  { code: 'OCEANBANK', shortName: 'OceanBank (MBV)', name: 'Ngân hàng TNHH MTV Việt Nam Hiện Đại' },
  { code: 'CAKE', shortName: 'CAKE by VPBank', name: 'Ngân hàng số CAKE by VPBank' },
  { code: 'UBANK', shortName: 'Ubank by VPBank', name: 'Ngân hàng số Ubank by VPBank' },
  { code: 'TIMO', shortName: 'Timo by BVBank', name: 'Ngân hàng số Timo' },
  { code: 'SHBVN', shortName: 'Shinhan Bank', name: 'Ngân hàng TNHH MTV Shinhan Việt Nam' },
  { code: 'WVN', shortName: 'Woori Bank', name: 'Ngân hàng TNHH MTV Woori Việt Nam' },
  { code: 'HSBC', shortName: 'HSBC', name: 'Ngân hàng TNHH MTV HSBC Việt Nam' },
  { code: 'UOB', shortName: 'UOB', name: 'Ngân hàng TNHH MTV United Overseas Bank Việt Nam' },
  { code: 'SCVN', shortName: 'Standard Chartered', name: 'Ngân hàng TNHH MTV Standard Chartered Việt Nam' },
  { code: 'PBVN', shortName: 'Public Bank', name: 'Ngân hàng TNHH MTV Public Việt Nam' },
  { code: 'CIMB', shortName: 'CIMB', name: 'Ngân hàng TNHH MTV CIMB Việt Nam' },
  { code: 'HLBVN', shortName: 'Hong Leong Bank', name: 'Ngân hàng TNHH MTV Hong Leong Việt Nam' },
  { code: 'IVB', shortName: 'Indovina Bank', name: 'Ngân hàng TNHH Indovina' },
  { code: 'VRB', shortName: 'VRB', name: 'Ngân hàng Liên doanh Việt - Nga' },
];

/**
 * Danh sách mã ngân hàng hỗ trợ kết nối tự động qua SePay (API Banking / Webhook biến động số dư).
 * Khi cấu hình chế độ SePay tự động chỉ hiển thị các ngân hàng thuộc danh sách này;
 * chế độ VietQR xác nhận thủ công hỗ trợ toàn bộ VIETQR_BANKS (48 ngân hàng Napas 247).
 */
export const SEPAY_SUPPORTED_BANK_CODES: ReadonlySet<string> = new Set([
  'VCB',   // Vietcombank
  'MB',    // MBBank
  'BIDV',  // BIDV
  'ICB',   // VietinBank
  'TCB',   // Techcombank
  'ACB',   // ACB
  'VPB',   // VPBank
  'TPB',   // TPBank
  'STB',   // Sacombank
  'HDB',   // HDBank
  'VIB',   // VIB
  'MSB',   // MSB
  'OCB',   // OCB
  'KLB',   // KienlongBank
  'ABB',   // ABBank
  'EIB',   // Eximbank
  'SHBVN', // Shinhan Bank
  'LPB',   // LPBank
  'SEAB',  // SeABank
  'BAB',   // Bac A Bank
]);

export const SEPAY_SUPPORTED_BANKS: readonly VietnameseBankOption[] = VIETQR_BANKS.filter((bank) =>
  SEPAY_SUPPORTED_BANK_CODES.has(bank.code)
);

export function isSepaySupportedBank(bankCode?: string | null): boolean {
  if (!bankCode) return false;
  const normalized = bankCode.trim().toUpperCase() === 'CTG' ? 'ICB' : bankCode.trim().toUpperCase();
  return SEPAY_SUPPORTED_BANK_CODES.has(normalized);
}

export function resolveBankDisplayName(bankCode?: string | null, bankName?: string | null): string {
  const normalizedCode = (bankCode ?? '').trim().toUpperCase();
  const canonicalCode = normalizedCode === 'CTG' ? 'ICB' : normalizedCode;
  const matched = canonicalCode
    ? VIETQR_BANKS.find((b) => b.code.toUpperCase() === canonicalCode)
    : undefined;
  const trimmedName = (bankName ?? '').trim();
  if (trimmedName) {
    // Nếu DB cũ lỡ lưu BankName trùng nguyên mã viết tắt (vd "TPB", "MB", "VCB", "CTG"), ưu tiên hiển thị tên đẹp ("TPBank", "MBBank", "Vietcombank", "VietinBank")
    if (matched && (trimmedName.toUpperCase() === matched.code.toUpperCase() || trimmedName.toUpperCase() === normalizedCode)) {
      return matched.shortName;
    }
    return trimmedName;
  }
  return matched?.shortName || (bankCode ?? '').trim() || 'Ngân hàng';
}

export function sanitizeBankAccountNumber(value: string): string {
  return value.replace(/\s+/g, '');
}

export function isValidBankAccountNumber(value?: string | null): boolean {
  if (!value) return false;
  return /^[0-9]{6,19}$/.test(sanitizeBankAccountNumber(value));
}

export function normalizeAccountHolderName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .replace(/\s{2,}/g, ' ')
    .toUpperCase();
}

export function buildVietQrPreviewUrl(input: {
  bankCode?: string;
  accountNumber?: string;
  accountHolderName?: string;
}): string | null {
  const rawBankCode = input.bankCode?.trim();
  const bankCode = rawBankCode?.toUpperCase() === 'CTG' ? 'ICB' : rawBankCode;
  const accountNumber = sanitizeBankAccountNumber(input.accountNumber || '');
  const holder = normalizeAccountHolderName(input.accountHolderName || '').trim();
  if (!bankCode || !/^[a-zA-Z0-9]+$/.test(bankCode) || !/^[0-9]{6,19}$/.test(accountNumber) || holder.length < 2) {
    return null;
  }
  const params = new URLSearchParams({
    addInfo: 'KIEM TRA TAI KHOAN',
    accountName: holder,
  });
  return `https://img.vietqr.io/image/${bankCode}-${accountNumber}-qr_only.png?${params}`;
}

export function normalizeVietQrContent(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D').replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 50);
}

export function buildVietQrUrl(input: {
  bankCode?: string;
  accountNumber?: string;
  accountHolderName?: string;
  amount: number;
  description: string;
}): string | null {
  const rawBankCode = input.bankCode?.trim();
  const bankCode = rawBankCode?.toUpperCase() === 'CTG' ? 'ICB' : rawBankCode;
  const accountNumber = input.accountNumber?.trim();
  const holder = input.accountHolderName?.trim();
  if (!bankCode || !/^[a-zA-Z0-9]+$/.test(bankCode) ||
      !accountNumber || !/^[a-zA-Z0-9]{1,19}$/.test(accountNumber) || !holder ||
      !Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > 9_999_999_999_999) return null;

  const params = new URLSearchParams({
    amount: String(input.amount),
    addInfo: normalizeVietQrContent(input.description),
    accountName: holder,
  });
  return `https://img.vietqr.io/image/${bankCode}-${accountNumber}-compact2.svg?${params}`;
}
