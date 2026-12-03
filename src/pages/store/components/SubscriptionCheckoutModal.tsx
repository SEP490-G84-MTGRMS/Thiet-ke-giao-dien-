// src/pages/store/components/SubscriptionCheckoutModal.tsx
import { useState, useEffect, useRef, type FC } from "react";
import {
  X,
  Wallet,
  CheckCircle2,
  Check,
  Building2,
  ShieldCheck,
  AlertCircle,
  Users,
  Sparkles,
  Store,
  Clock,
} from "lucide-react";
import type { SubscriptionPlanItem, StoreInfo } from "../storeData";
import { storeApi, mapStoreProblemMessage, type ProUpgradeQuote } from "../api/storeApi";

interface SubscriptionCheckoutModalProps {
  plan: SubscriptionPlanItem;
  storeInfo: StoreInfo;
  onClose: () => void;
  onSuccess: (result: {
    planName: string;
    months: number;
    totalAmount: number;
    paymentMethod: "Wallet";
    subscriptionExpiresAt?: string;
    daysRemaining?: number;
  }) => void;
}

export const SubscriptionCheckoutModal: FC<SubscriptionCheckoutModalProps> = ({
  plan,
  storeInfo,
  onClose,
  onSuccess,
}) => {
  const isTrialPlan = (plan.code || plan.id || "").toUpperCase() === "TRIAL";
  const isPro = (plan.code || plan.id || "").toUpperCase() === "PRO";
  const [isUpgrade] = useState(() => isPro && storeInfo.currentPlanCode === "STANDARD"
    && !!storeInfo.subscriptionExpiresAtUtc
    && new Date(storeInfo.subscriptionExpiresAtUtc).getTime() > Date.now());

  // 3 chu kỳ: 3 tháng | 6 tháng | 1 năm (12 tháng)
  const [cycle, setCycle] = useState<"keep" | "3m" | "6m" | "12m">(isUpgrade ? "keep" : "6m");
  const [extraBranches, setExtraBranches] = useState<number>(0);
  const [hasStaffAddon, setHasStaffAddon] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quote, setQuote] = useState<{ months: number; branches: number; data: ProUpgradeQuote } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const dialogEl = dialogRef.current;
    const getFocusable = () =>
      dialogEl
        ? Array.from(
            dialogEl.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];

    const firstFocusable = getFocusable()[0];
    firstFocusable?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isProcessing) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab") {
        const focusables = getFocusable();
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [isProcessing, onClose]);

  const months = isTrialPlan || cycle === "keep" ? 0 : cycle === "3m" ? 3 : cycle === "6m" ? 6 : 12;
  const bonusMonths = !isTrialPlan && cycle === "12m" ? 1 : 0;
  const currentQuote = isUpgrade && quote?.months === months && quote.branches === extraBranches ? quote.data : null;

  useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
  }, [months, extraBranches, hasStaffAddon]);

  useEffect(() => {
    if (!isUpgrade) return;
    let active = true;
    storeApi.quoteProUpgrade({ planCode: "PRO", months, extraBranches })
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setQuote({ months, branches: extraBranches, data: res.data });
          setQuoteError(null);
        } else {
          setQuoteError(res.message || "Không lấy được báo giá nâng cấp.");
        }
      })
      .catch((err: unknown) => {
        if (active) setQuoteError(mapStoreProblemMessage(err));
      });
    return () => { active = false; };
  }, [isUpgrade, months, extraBranches, quoteRefresh]);

  // Tính toán chi phí
  const basePrice = isTrialPlan ? 0 : plan.monthlyPrice * months;
  const branchAddonPrice =
    isPro && !isTrialPlan ? extraBranches * 80000 * months : 0;
  const staffAddonPrice =
    !isPro && !isTrialPlan && hasStaffAddon ? 30000 * months : 0;
  const subTotal = basePrice + branchAddonPrice + staffAddonPrice;
  const vatAmount = Math.round(subTotal * 0.1); // VAT 10%
  const grandTotal = isUpgrade ? currentQuote?.total ?? 0 : subTotal + vatAmount;

  const hasEnoughWalletBalance = isTrialPlan
    ? true
    : (!isUpgrade || !!currentQuote) && storeInfo.walletBalance >= grandTotal;
  const missingAmount = Math.max(0, grandTotal - storeInfo.walletBalance);

  // Chuẩn hóa danh sách tính năng bên cột trái
  const planFeatures =
    plan.features && plan.features.length > 0
      ? plan.features
      : isTrialPlan
        ? [
            "Thời hạn sử dụng: 3 ngày miễn phí",
            "1 tài khoản chủ cửa hàng quản trị",
            "Mở khóa sẵn Quản lý nhân viên (Trải nghiệm)",
            "Quản lý tồn kho theo Lô & Hạn sử dụng FEFO 3 mức màu",
            "Quy đổi Thùng sang Lon 1 chạm",
            "Quét mã vạch bán hàng & kiểm kho",
            "Giải pháp thanh toán Napas VietQR tự động",
            "Không tự động gia hạn sau khi hết hạn",
          ]
        : isPro
          ? [
              "Mặc định sẵn 2 chi nhánh kiêm kho hàng",
              "Đã bao gồm sẵn Quản lý nhân viên (Không giới hạn tài khoản)",
              "Quản lý tồn kho theo Lô & Hạn sử dụng FEFO 3 mức màu",
              "Điều chuyển hàng hóa giữa các chi nhánh chuỗi",
              "Báo cáo doanh thu & P&L đa chi nhánh",
              "Giải pháp thanh toán Napas VietQR tự động",
              "Hỗ trợ ưu tiên qua hotline kỹ thuật 24/7",
            ]
          : [
              "1 tài khoản chủ cửa hàng quản trị",
              "Quản lý tồn kho theo Lô & Hạn sử dụng FEFO 3 mức màu",
              "Quy đổi Thùng sang Lon 1 chạm",
              "Quét mã vạch bán hàng & kiểm kho",
              "Giải pháp thanh toán Napas VietQR tự động",
              "Tùy chọn mua thêm: Quản lý & Phân quyền nhân viên (+30k/tháng)",
              "Không hỗ trợ quản lý chuỗi đa chi nhánh",
            ];

  const planDisplayName = plan.name.startsWith("Gói")
    ? plan.name
    : `Gói ${plan.name}`;

  const handleConfirmPayment = async () => {
    setErrorMessage(null);
    if (isUpgrade && !currentQuote) return;
    if (!isTrialPlan && !hasEnoughWalletBalance) {
      setErrorMessage(
        `Số dư ví gian hàng không đủ. Vui lòng nạp thêm ${new Intl.NumberFormat("vi-VN").format(missingAmount)} đ vào ví.`,
      );
      return;
    }

    setIsProcessing(true);
    try {
      if (isTrialPlan) {
        const res = await storeApi.activateTrial(idempotencyKeyRef.current);
        if (res.success && res.data) {
          const expiresAt = res.data.trialExpiresAt ?? undefined;
          const daysRemaining = expiresAt
            ? Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
            : 3;
          setIsProcessing(false);
          setIsCompleted(true);
          setTimeout(() => {
            onSuccess({
              planName: "Gói Dùng Thử (Trải Nghiệm)",
              months: 0,
              totalAmount: 0,
              paymentMethod: "Wallet",
              subscriptionExpiresAt: expiresAt,
              daysRemaining,
            });
          }, 600);
          return;
        }
        setIsProcessing(false);
        setErrorMessage(res.message || "Không thể kích hoạt gói dùng thử.");
        return;
      }

      const res = await storeApi.purchaseSubscription({
        planCode: plan.code || plan.id,
        months,
        extraBranches: isPro ? extraBranches : 0,
        hasStaffManagementAddon: isPro ? true : hasStaffAddon,
        requestId: idempotencyKeyRef.current,
        paymentMethod: "Wallet",
        quoteAt: currentQuote?.quoteAt,
        expectedExpiry: currentQuote?.expectedExpiry,
        expectedTotal: currentQuote?.total,
      });

      if (res.success && res.data) {
        setIsProcessing(false);
        setIsCompleted(true);
        setTimeout(() => {
          onSuccess({
            planName: res.data.planName || plan.name,
            months: months + bonusMonths,
            totalAmount: res.data.totalAmount,
            paymentMethod: "Wallet",
            subscriptionExpiresAt: res.data.subscriptionExpiresAt,
            daysRemaining: res.data.daysRemaining,
          });
        }, 600);
        return;
      }

      setIsProcessing(false);
      setErrorMessage(res.message || "Thanh toán không thành công.");
    } catch (err: unknown) {
      setIsProcessing(false);
      setErrorMessage(mapStoreProblemMessage(err));
      if (isUpgrade) {
        setQuote(null);
        setQuoteRefresh((value) => value + 1);
      }
    }
  };

  return (
    <div className="store-modal-backdrop" onClick={() => !isProcessing && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-modal-title"
        className="store-modal-dialog"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 1080,
          width: "95%",
          fontFamily: "var(--font-sans)",
          borderRadius: 10,
          overflow: "hidden",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header tinh gọn, không bị dài hay trôi chữ */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 24px",
            borderBottom: "1px solid #EDF2F9",
            backgroundColor: "#FFFFFF",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                backgroundColor: isTrialPlan
                  ? "#F1F5F9"
                  : isPro
                    ? "var(--blue-light)"
                    : "#ECFDF5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: isTrialPlan
                  ? "#475569"
                  : isPro
                    ? "var(--blue-primary)"
                    : "#059669",
                flexShrink: 0,
              }}
            >
              <ShieldCheck size={22} strokeWidth={2.2} />
            </div>
            <div>
              <h3
                id="checkout-modal-title"
                style={{
                  margin: 0,
                  fontSize: 16.5,
                  fontWeight: 800,
                  color: "#0F172A",
                  letterSpacing: "-0.01em",
                }}
              >
                {isTrialPlan
                  ? "Kích hoạt Gói Dùng Thử"
                  : "Đăng ký & Nâng cấp gói dịch vụ"}
              </h3>
              <p
                style={{ margin: "2px 0 0 0", fontSize: 12, color: "#64748B" }}
              >
                {isTrialPlan
                  ? "Trải nghiệm 3 ngày miễn phí full tính năng cho gian hàng"
                  : "Xác nhận chu kỳ dịch vụ và thanh toán qua Ví gian hàng"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              color: "#64748B",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "#F1F5F9";
              e.currentTarget.style.color = "#0F172A";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
              e.currentTarget.style.color = "#64748B";
            }}
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        {/* Modal Content */}
        {isCompleted ? (
          <div
            style={{
              padding: "48px 24px",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 14,
              backgroundColor: "#FFFFFF",
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                backgroundColor: "#ECFDF5",
                border: "2px solid #A7F3D0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#059669",
              }}
            >
              <CheckCircle2 size={36} strokeWidth={2.4} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#0F172A" }}>
              {isTrialPlan
                ? "Kích hoạt Dùng thử thành công!"
                : "Thanh toán & Gia hạn thành công!"}
            </div>
            <p
              style={{
                margin: 0,
                fontSize: 13.5,
                color: "#475569",
                lineHeight: 1.5,
                maxWidth: 420,
              }}
            >
              {isTrialPlan
                ? "Gian hàng của bạn đã được kích hoạt 3 ngày trải nghiệm miễn phí với toàn bộ tính năng cao cấp."
                : isUpgrade
                  ? "Gian hàng đã được nâng cấp lên Pro."
                  : `Hệ thống đã kích hoạt ${plan.name} với thời hạn ${months + bonusMonths} tháng.`}
            </p>
          </div>
        ) : (
          /* Bố cục Split: Cột trái (Tính năng gói) & Cột phải (Cấu hình chu kỳ & Thanh toán) */
          <div className="checkout-modal-split">
            {/* ================= CỘT BÊN TRÁI: TÍNH NĂNG & QUYỀN LỢI GÓI CƯỚC ================= */}
            <div
              style={{
                backgroundColor: "#F8FAFC",
                borderRight: "1px solid #E2E8F0",
                padding: "28px 24px",
                display: "flex",
                flexDirection: "column",
                gap: 18,
              }}
            >
              {/* Badge & Tên gói */}
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 12px",
                    borderRadius: 10,
                    backgroundColor: isTrialPlan
                      ? "#E2E8F0"
                      : isPro
                        ? "#EBF5FF"
                        : "#ECFDF5",
                    color: isTrialPlan
                      ? "#475569"
                      : isPro
                        ? "var(--blue-primary)"
                        : "#059669",
                    fontSize: 12.5,
                    fontWeight: 700,
                    marginBottom: 10,
                  }}
                >
                  <Sparkles size={14} />
                  {isTrialPlan
                    ? "Trải Nghiệm Miễn Phí"
                    : isPro
                      ? "Chuỗi Cửa Hàng"
                      : "Cửa Hàng Độc Lập"}
                </div>

                <h4
                  style={{
                    margin: "0 0 8px 0",
                    fontSize: 19,
                    fontWeight: 800,
                    color: "#0F172A",
                    letterSpacing: "-0.01em",
                  }}
                >
                  {plan.name}
                </h4>

                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    marginBottom: 10,
                  }}
                >
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 900,
                      color: isPro ? "var(--blue-primary)" : "#0F172A",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {isTrialPlan
                      ? "Miễn phí"
                      : `${new Intl.NumberFormat("vi-VN").format(plan.monthlyPrice)} đ`}
                  </span>
                  <span
                    style={{ fontSize: 14, color: "#64748B", fontWeight: 500 }}
                  >
                    {isTrialPlan ? "/ 3 ngày" : "/ tháng"}
                  </span>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: 13.5,
                    color: "#475569",
                    lineHeight: 1.6,
                    fontWeight: 500,
                  }}
                >
                  {plan.tagline ||
                    (isTrialPlan
                      ? "Trải nghiệm toàn diện các tính năng cao cấp của MT-GRMS."
                      : isPro
                        ? "Dành cho chuỗi siêu thị bán lẻ, chuyên môn hóa quy trình kho chuỗi."
                        : "Dành cho tiệm tạp hóa, siêu thị mini độc lập.")}
                </p>
              </div>

              {/* Thông tin quy mô & thời hạn */}
              <div
                style={{
                  backgroundColor: "#FFFFFF",
                  borderRadius: 14,
                  border: "1px solid #E2E8F0",
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  fontSize: 13.5,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    color: "#334155",
                  }}
                >
                  {isPro ? (
                    <Building2
                      size={18}
                      color="var(--blue-primary)"
                      style={{ flexShrink: 0 }}
                    />
                  ) : (
                    <Store
                      size={18}
                      color="#059669"
                      style={{ flexShrink: 0 }}
                    />
                  )}
                  <span>
                    <strong>Quy mô:</strong>{" "}
                    {isTrialPlan
                      ? "1 chi nhánh kiêm kho hàng"
                      : isPro
                        ? "Sẵn 2 chi nhánh kiêm kho hàng"
                        : "1 chi nhánh kiêm kho hàng"}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    color: "#334155",
                  }}
                >
                  <Clock size={18} color="#64748B" style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Thời hạn:</strong>{" "}
                    {isTrialPlan
                      ? "3 ngày trải nghiệm"
                      : isUpgrade && cycle === "keep"
                        ? "Giữ ngày hết hạn hiện tại"
                        : `${months} tháng${bonusMonths > 0 ? " (+1 tháng)" : ""}`}
                  </span>
                </div>
              </div>

              {/* Danh sách tính năng bao gồm */}
              <div>
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#475569",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    marginBottom: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <CheckCircle2 size={15} color="#059669" />
                  <span>Tính năng bao gồm ({planFeatures.length})</span>
                </div>

                <div
                  style={{ display: "flex", flexDirection: "column", gap: 11 }}
                >
                  {planFeatures.map((feat, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          backgroundColor: "#ECFDF5",
                          border: "1px solid #A7F3D0",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#059669",
                          flexShrink: 0,
                          marginTop: 1,
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </div>
                      <span
                        style={{
                          fontSize: 13.5,
                          color: "#1E293B",
                          lineHeight: 1.5,
                          fontWeight: 500,
                        }}
                      >
                        {feat}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Ghi chú an toàn & bảo mật */}
              <div
                style={{
                  marginTop: "auto",
                  padding: "12px 14px",
                  backgroundColor: "#FFFFFF",
                  borderRadius: 12,
                  border: "1px solid #E2E8F0",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <ShieldCheck
                  size={18}
                  color="#059669"
                  style={{ flexShrink: 0 }}
                />
                <span
                  style={{
                    fontSize: 12.5,
                    color: "#475569",
                    lineHeight: 1.45,
                    fontWeight: 500,
                  }}
                >
                  Dữ liệu được sao lưu tự động & bảo mật đa tầng trên đám mây.
                </span>
              </div>
            </div>

            {/* ================= CỘT BÊN PHẢI: CẤU HÌNH CHU KỲ & THANH TOÁN ================= */}
            <div
              style={{
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: 18,
                backgroundColor: "#FFFFFF",
              }}
            >
              {isTrialPlan ? (
                /* Luồng kích hoạt Gói Dùng Thử */
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 16 }}
                >
                  <div>
                    <h4
                      style={{
                        margin: "0 0 6px 0",
                        fontSize: 15,
                        fontWeight: 700,
                        color: "#0F172A",
                      }}
                    >
                      Xác nhận kích hoạt Dùng thử
                    </h4>
                    <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>
                      Bắt đầu ngay 3 ngày trải nghiệm không giới hạn tính năng
                      của nền tảng MT-GRMS.
                    </p>
                  </div>

                  <div
                    style={{
                      padding: "16px",
                      backgroundColor: "#F8FAFC",
                      borderRadius: 14,
                      border: "1px solid #E2E8F0",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13.5,
                      }}
                    >
                      <span style={{ color: "#64748B" }}>
                        Thời hạn dùng thử:
                      </span>
                      <span style={{ fontWeight: 700, color: "#0F172A" }}>
                        3 ngày miễn phí
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13.5,
                      }}
                    >
                      <span style={{ color: "#64748B" }}>Quy mô áp dụng:</span>
                      <span style={{ fontWeight: 600, color: "#0F172A" }}>
                        1 chi nhánh kiêm kho hàng
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13.5,
                      }}
                    >
                      <span style={{ color: "#64748B" }}>
                        Quyền lợi nhân viên:
                      </span>
                      <span style={{ fontWeight: 600, color: "#059669" }}>
                        Mở khóa đầy đủ trải nghiệm
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        paddingTop: 10,
                        borderTop: "1px dashed #CBD5E1",
                        fontSize: 14,
                      }}
                    >
                      <span style={{ fontWeight: 700, color: "#0F172A" }}>
                        Chi phí thanh toán:
                      </span>
                      <span
                        style={{
                          fontWeight: 800,
                          color: "#059669",
                          fontSize: 16,
                        }}
                      >
                        0 đ (Miễn phí)
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Luồng cấu hình Gói Thường / Gói Pro */
                <>
                  {/* 1. Chọn chu kỳ: 3 tháng | 6 tháng | 1 năm */}
                  <div>
                    <label
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#334155",
                        marginBottom: 8,
                        display: "block",
                      }}
                    >
                      {isUpgrade ? "1. Chọn thời hạn Pro" : "1. Chọn chu kỳ gia hạn"}
                    </label>
                    {isUpgrade && (
                      <button type="button" className="btn btn-outline" aria-pressed={cycle === "keep"}
                        disabled={isProcessing} onClick={() => setCycle("keep")}>
                        {cycle === "keep" ? "✓ " : ""}Giữ ngày hết hạn hiện tại
                      </button>
                    )}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: 10,
                      }}
                    >
                      {/* 3 Tháng */}
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => setCycle("3m")}
                        style={{
                          padding: "12px 8px",
                          borderRadius: 14,
                          border:
                            cycle === "3m"
                              ? "2px solid var(--blue-primary)"
                              : "1px solid #E2E8F0",
                          backgroundColor:
                            cycle === "3m" ? "var(--blue-light)" : "#FFFFFF",
                          cursor: "pointer",
                          textAlign: "center",
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          transition: "all 0.15s ease",
                          fontFamily: "var(--font-sans)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: "#0F172A",
                          }}
                        >
                          3 Tháng
                        </span>
                        <span style={{ fontSize: 11, color: "#64748B" }}>
                          Linh hoạt
                        </span>
                      </button>

                      {/* 6 Tháng */}
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => setCycle("6m")}
                        style={{
                          padding: "12px 8px",
                          borderRadius: 14,
                          border:
                            cycle === "6m"
                              ? "2px solid var(--blue-primary)"
                              : "1px solid #E2E8F0",
                          backgroundColor:
                            cycle === "6m" ? "var(--blue-light)" : "#FFFFFF",
                          cursor: "pointer",
                          textAlign: "center",
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          transition: "all 0.15s ease",
                          fontFamily: "var(--font-sans)",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: "#0F172A",
                          }}
                        >
                          6 Tháng
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color: "#059669",
                            fontWeight: 600,
                          }}
                        >
                          Phổ biến
                        </span>
                      </button>

                      {/* 1 Năm */}
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => setCycle("12m")}
                        style={{
                          padding: "12px 8px",
                          borderRadius: 14,
                          border:
                            cycle === "12m"
                              ? "2px solid var(--blue-primary)"
                              : "1px solid #E2E8F0",
                          backgroundColor:
                            cycle === "12m" ? "var(--blue-light)" : "#FFFFFF",
                          cursor: "pointer",
                          textAlign: "center",
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          position: "relative",
                          transition: "all 0.15s ease",
                          fontFamily: "var(--font-sans)",
                        }}
                      >
                        <span
                          style={{
                            position: "absolute",
                            top: -8,
                            right: 6,
                            backgroundColor: "var(--blue-primary)",
                            color: "#FFFFFF",
                            fontSize: 9,
                            fontWeight: 800,
                            padding: "1.5px 6px",
                            borderRadius: "var(--radius-pill)",
                            letterSpacing: "0.02em",
                          }}
                        >
                          +1 THÁNG
                        </span>
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: "#0F172A",
                          }}
                        >
                          1 Năm
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--blue-primary)",
                            fontWeight: 600,
                          }}
                        >
                          Tặng 1 tháng
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* 2. Tiện ích mở rộng (Addons) */}
                  <div>
                    <label
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#334155",
                        marginBottom: 8,
                        display: "block",
                      }}
                    >
                      2. Tùy chọn mở rộng
                    </label>

                    {!isPro ? (
                      /* Gói Thường: Checkbox Option Quản lý & Phân quyền nhân viên */
                      <div
                        onClick={() => !isProcessing && setHasStaffAddon(!hasStaffAddon)}
                        style={{
                          border: hasStaffAddon
                            ? "1.5px solid var(--blue-primary)"
                            : "1px solid #E2E8F0",
                          borderRadius: 14,
                          padding: "12px 14px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          backgroundColor: hasStaffAddon
                            ? "var(--blue-light)"
                            : "#FFFFFF",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              backgroundColor: hasStaffAddon
                                ? "var(--blue-primary)"
                                : "#F1F5F9",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: hasStaffAddon ? "#FFFFFF" : "#64748B",
                              flexShrink: 0,
                            }}
                          >
                            <Users size={16} />
                          </div>
                          <div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#0F172A",
                              }}
                            >
                              Quản lý & Phân quyền nhân viên
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748B" }}>
                              +30.000 đ/tháng (Không giới hạn tài khoản nhân
                              viên)
                            </div>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={hasStaffAddon}
                          disabled={isProcessing}
                          onChange={(e) => setHasStaffAddon(e.target.checked)}
                          style={{
                            width: 18,
                            height: 18,
                            accentColor: "var(--blue-primary)",
                            cursor: "pointer",
                          }}
                        />
                      </div>
                    ) : (
                      /* Gói Pro: Stepper Mua thêm chi nhánh */
                      <div
                        style={{
                          border: "1px solid #E2E8F0",
                          borderRadius: 14,
                          padding: "12px 14px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          backgroundColor: "#FFFFFF",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              backgroundColor: "var(--blue-light)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "var(--blue-primary)",
                              flexShrink: 0,
                            }}
                          >
                            <Building2 size={16} />
                          </div>
                          <div>
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#0F172A",
                              }}
                            >
                              Mua thêm chi nhánh
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748B" }}>
                              +80.000 đ/tháng/chi nhánh (Mặc định sẵn 2 chi
                              nhánh)
                            </div>
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <button
                            type="button"
                            disabled={isProcessing || extraBranches === 0}
                            onClick={() =>
                              setExtraBranches(Math.max(0, extraBranches - 1))
                            }
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: "50%",
                              border: "1px solid #CBD5E1",
                              background: "#FFFFFF",
                              cursor: extraBranches > 0 ? "pointer" : "default",
                              fontWeight: 700,
                              fontSize: 14,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: extraBranches > 0 ? "#0F172A" : "#CBD5E1",
                            }}
                          >
                            -
                          </button>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: 13.5,
                              minWidth: 20,
                              textAlign: "center",
                              color: "#0F172A",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {extraBranches}
                          </span>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => setExtraBranches(extraBranches + 1)}
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: "50%",
                              border: "1px solid var(--blue-primary)",
                              background: "var(--blue-light)",
                              cursor: "pointer",
                              fontWeight: 700,
                              fontSize: 14,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "var(--blue-primary)",
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}

                  </div>

                  {/* 3. Phương thức thanh toán (DUY NHẤT VÍ GIAN HÀNG) */}
                  <div>
                    <label
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#334155",
                        marginBottom: 8,
                        display: "block",
                      }}
                    >
                      3. Phương thức thanh toán
                    </label>
                    <div
                      style={{
                        border: "1.5px solid var(--blue-primary)",
                        borderRadius: 14,
                        padding: "12px 14px",
                        backgroundColor: "var(--blue-light)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            backgroundColor: "#FFFFFF",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--blue-primary)",
                            flexShrink: 0,
                            boxShadow: "0 2px 6px rgba(15, 118, 110, 0.1)",
                          }}
                        >
                          <Wallet size={19} strokeWidth={2.2} />
                        </div>
                        <div>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: "#0F172A",
                            }}
                          >
                            Trừ tiền trực tiếp vào Ví gian hàng
                          </div>
                          <div
                            style={{
                              fontSize: 11.5,
                              color: "#475569",
                              marginTop: 1,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            Số dư hiện tại:{" "}
                            <strong style={{ color: "#059669" }}>
                              {new Intl.NumberFormat("vi-VN").format(
                                storeInfo.walletBalance,
                              )}{" "}
                              đ
                            </strong>
                          </div>
                        </div>
                      </div>
                      {hasEnoughWalletBalance ? (
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: "#059669",
                            backgroundColor: "#ECFDF5",
                            border: "1px solid #A7F3D0",
                            padding: "3px 9px",
                            borderRadius: 10,
                          }}
                        >
                          ✓ Đủ số dư
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: "#DC2626",
                            backgroundColor: "#FEF2F2",
                            border: "1px solid #FECACA",
                            padding: "3px 9px",
                            borderRadius: 10,
                          }}
                        >
                          Chưa đủ số dư
                        </span>
                      )}
                    </div>

                    {!hasEnoughWalletBalance && (!isUpgrade || currentQuote) && (
                      <div
                        style={{
                          marginTop: 8,
                          padding: "8px 12px",
                          borderRadius: 10,
                          backgroundColor: "#FFF5F5",
                          border: "1px solid #FED7D7",
                          fontSize: 11.5,
                          color: "#C53030",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <AlertCircle size={15} style={{ flexShrink: 0 }} />
                        <span>
                          Số dư ví còn thiếu{" "}
                          <strong>
                            {new Intl.NumberFormat("vi-VN").format(
                              missingAmount,
                            )}{" "}
                            đ
                          </strong>
                          . Vui lòng nạp thêm tiền vào ví để hoàn tất giao dịch.
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 4. Chi tiết thanh toán */}
                  <div
                    style={{
                      backgroundColor: "#F8FAFC",
                      border: "1px solid #EDF2F9",
                      borderRadius: 14,
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                      fontSize: 12.5,
                    }}
                  >
                    {isUpgrade ? (
                      <div aria-live="polite">
                        {currentQuote ? (
                          <>
                            <div>Pro cho thời gian còn lại (gồm thuế): {currentQuote.remainingPro.toLocaleString("vi-VN")} đ</div>
                            <div>Khấu trừ gói Thường và tiện ích còn lại: {Math.min(currentQuote.credit, currentQuote.remainingPro).toLocaleString("vi-VN")} đ</div>
                            {currentQuote.additionalTerm > 0 && (
                              <div>Kỳ mua thêm từ {new Date(currentQuote.expectedExpiry).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} (gồm thuế): {currentQuote.additionalTerm.toLocaleString("vi-VN")} đ</div>
                            )}
                            {currentQuote.branches > 0 && <div>Chi nhánh thêm trong thời gian còn lại: {currentQuote.branches.toLocaleString("vi-VN")} đ</div>}
                            <div>Hết hạn lúc {new Date(currentQuote.expiresAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</div>
                          </>
                        ) : quoteError ? (
                          <button type="button" onClick={() => { setQuoteError(null); setQuoteRefresh((value) => value + 1); }}>
                            {quoteError} Lấy lại báo giá
                          </button>
                        ) : "Đang lấy báo giá…"}
                      </div>
                    ) : <>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        color: "#64748B",
                      }}
                    >
                      <span>
                        {planDisplayName} ({months} tháng
                        {bonusMonths > 0 ? " + tặng 1 tháng" : ""}):
                      </span>
                      <span
                        style={{
                          fontWeight: 600,
                          color: "#0F172A",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {new Intl.NumberFormat("vi-VN").format(basePrice)} đ
                      </span>
                    </div>

                    {(extraBranches > 0 || hasStaffAddon) && (
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          color: "#64748B",
                        }}
                      >
                        <span>
                          {extraBranches > 0
                            ? `Thêm ${extraBranches} chi nhánh (${months} tháng)`
                            : `Option Quản lý nhân viên (${months} tháng)`}
                          :
                        </span>
                        <span
                          style={{
                            fontWeight: 600,
                            color: "#0F172A",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {new Intl.NumberFormat("vi-VN").format(
                            branchAddonPrice + staffAddonPrice,
                          )}{" "}
                          đ
                        </span>
                      </div>
                    )}

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        color: "#64748B",
                      }}
                    >
                      <span>Thuế GTGT (VAT 10%):</span>
                      <span
                        style={{
                          fontWeight: 600,
                          color: "#0F172A",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {new Intl.NumberFormat("vi-VN").format(vatAmount)} đ
                      </span>
                    </div>
                    </>}

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        paddingTop: 8,
                        borderTop: "1px solid #E2E8F0",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: "#0F172A",
                        }}
                      >
                        Tổng thanh toán:
                      </span>
                      <span
                        style={{
                          color: "var(--blue-primary)",
                          fontVariantNumeric: "tabular-nums",
                          fontSize: 18,
                          fontWeight: 800,
                          letterSpacing: "-0.02em",
                        }}
                      >
                        {new Intl.NumberFormat("vi-VN").format(grandTotal)} đ
                      </span>
                    </div>
                  </div>
                </>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  style={{
                    marginTop: 10,
                    padding: "10px 14px",
                    borderRadius: 12,
                    border: "1px solid #FECACA",
                    backgroundColor: "#FEF2F2",
                    color: "#B91C1C",
                    fontSize: 13,
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div
                style={{
                  paddingTop: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: 10,
                }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: "8px 18px",
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid #CBD5E1",
                    backgroundColor: "#FFFFFF",
                    color: "#475569",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  disabled={
                    isProcessing || (!isTrialPlan && !hasEnoughWalletBalance)
                  }
                  style={{
                    padding: "8px 22px",
                    borderRadius: "var(--radius-pill)",
                    backgroundColor:
                      !isTrialPlan && !hasEnoughWalletBalance
                        ? "#CBD5E1"
                        : "var(--blue-primary)",
                    color: "#FFFFFF",
                    border: "none",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor:
                      !isTrialPlan && !hasEnoughWalletBalance
                        ? "not-allowed"
                        : "pointer",
                    boxShadow:
                      !isTrialPlan && !hasEnoughWalletBalance
                        ? "none"
                        : "0 3px 12px rgba(15, 118, 110, 0.28)",
                    transition: "all 0.15s ease",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  {isProcessing
                    ? "Đang xử lý..."
                    : isTrialPlan
                      ? "Kích hoạt dùng thử 3 ngày (0 đ)"
                      : isUpgrade && !currentQuote
                        ? "Chờ báo giá"
                        : hasEnoughWalletBalance
                        ? "Xác nhận thanh toán"
                        : "Số dư ví không đủ"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
