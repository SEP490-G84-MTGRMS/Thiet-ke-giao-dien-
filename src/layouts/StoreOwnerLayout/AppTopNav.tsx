import { useState, useRef, useEffect, useCallback, useMemo, Fragment } from "react";
import type { FC, RefObject } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { NotificationBell } from "../../features/notifications/components/NotificationBell";
import {
  DashboardIcon,
  TruckIcon,
  PackageIcon,
  ChevronRightIcon,
  MenuIcon,
} from "../../features/admin/components";
import {
  Gift,
  MessageCircle,
  Settings,
  User,
  Store,
  LogOut,
  ChevronRight,
  Wallet,
  FileText,
} from "lucide-react";
import { useAuthStore } from "../../stores/useAuthStore";
import { authService } from "../../features/auth/authService";
import { BranchSelectorDropdown } from "./BranchSelectorDropdown";
/* ─── Data ─── */

interface NavSubItem {
  label: string;
  to: string;
  badge?: string;
  badgeType?: "red" | "blue" | "orange";
  divider?: boolean;
  desc?: string;
  icon?: FC<{ size?: number; color?: string }> | string;
}

interface NavSection {
  title: string;
  items: NavSubItem[];
}

interface NavGroup {
  id: string;
  label: string;
  icon: FC<{ size?: number; color?: string }>;
  to?: string; // direct link (no dropdown)
  badge?: number | string;
  badgeType?: "red" | "blue" | "orange";
  children?: NavSubItem[];
  sections?: NavSection[];
}

const UsersIcon: FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = "currentColor",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const GiftNavIcon: FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = "currentColor",
}) => <Gift size={size} color={color} />;

const StoreNavIcon: FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = "currentColor",
}) => <Store size={size} color={color} strokeWidth={1.8} />;

const WalletNavIcon: FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = "currentColor",
}) => <Wallet size={size} color={color} strokeWidth={1.8} />;

const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    label: "Tổng quan",
    icon: DashboardIcon,
    to: "/store-owner/dashboard",
  },
  {
    id: "store",
    label: "Cửa hàng",
    icon: StoreNavIcon,
    to: "/store-owner/subscriptions",
  },
  {
    id: "goods",
    label: "Hàng hóa",
    icon: PackageIcon,
    sections: [
      {
        title: "Danh mục & Sản phẩm",
        items: [
          {
            label: "Danh mục hàng hóa",
            to: "/store-owner/products",
          },
          {
            label: "Sản xuất",
            to: "/store-owner/productions",
          },
          {
            label: "Cấu hình giá bán",
            to: "/store-owner/selling-prices",
          },
          {
            label: "Nhóm hàng",
            to: "/store-owner/categories",
          },
        ],
      },
      {
        title: "Kho & Hạn dùng",
        items: [
          {
            label: "Tồn kho cửa hàng",
            to: "/store-owner/inventory",
          },
          {
            label: "Chi tiết lô & Hạn sử dụng",
            to: "/store-owner/batches",
          },
          {
            label: "Kiểm kê hàng hóa",
            to: "/store-owner/stocktakes",
          },
          {
            label: "Chuyển hàng liên kho",
            to: "/store-owner/transfers",
          },
        ],
      },
    ],
  },
  {
    id: "purchasing",
    label: "Nhập hàng",
    icon: TruckIcon,
    sections: [
      {
        title: "Nhập hàng & Nhà cung cấp",
        items: [
          {
            label: "Nhập hàng",
            to: "/store-owner/goods-receipts",
          },
          {
            label: "Danh sách nhà cung cấp",
            to: "/store-owner/suppliers",
          },
        ],
      },
    ],
  },
  {
    id: "finance",
    label: "Tài chính",
    icon: WalletNavIcon,
    sections: [
      {
        title: "Tài chính",
        items: [
          { label: "Sổ quỹ", to: "/store-owner/cashbook" },
          {
            label: "Chi phí vận hành",
            to: "/store-owner/expenses",
          },
          {
            label: "Khách hàng & Nợ khách",
            to: "/store-owner/customers",
          },
        ],
      },
      {
        title: "Báo cáo",
        items: [
          {
            label: "Tổng quan tài chính & lãi lỗ",
            to: "/store-owner/finance",
          },
          { label: "Thuế & sổ sách", to: "/store-owner/tax-snapshots" },
        ],
      },
    ],
  },
  {
    id: "employees",
    label: "Nhân viên",
    icon: UsersIcon,
    sections: [
      {
        title: "Nhân sự & Lương",
        items: [
          { label: "Danh sách nhân viên", to: "/store-owner/employees" },
          {
            label: "Bảng tính lương tháng",
            to: "/store-owner/employees/payroll",
          }

        ],

      },
      {
        title: "Lịch & Chấm công",
        items: [
          {
            label: "Cấu hình ca làm việc",
            to: "/store-owner/employees/shifts"
          },
          {
            label: "Lịch làm việc chi nhánh",
            to: "/store-owner/employees/schedule"
          },
          {
            label: "Bảng chấm công",
            to: "/store-owner/employees/attendance"
          },
          {
            label: "Duyệt đơn yêu cầu",
            to: "/store-owner/employees/approval-requests"
          }
        ],
      }
    ],
  },
  {
    id: "promotions",
    label: "Khuyến mãi",
    icon: GiftNavIcon,
    sections: [
      {
        title: "Chương trình ưu đãi",
        items: [
          {
            label: "Chương trình khuyến mãi",
            to: "/store-owner/promotions",
          },
        ],
      },
      {
        title: "Voucher & Mã giảm giá",
        items: [
          {
            label: "Danh sách Voucher & Coupon",
            to: "/store-owner/vouchers",
          },
        ],
      },
      {
        title: "Tích điểm & Hội viên",
        items: [
          {
            label: "Thiết lập tích điểm",
            to: "/store-owner/loyalty-config",
          },
        ],
      },
    ],
  },
];


/* ─── Chevron Down ─── */
const ChevronDown: FC<{ open: boolean }> = ({ open }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="topnav-chevron"
    style={{
      transition: "transform 0.18s ease",
      transform: open ? "rotate(180deg)" : "rotate(0deg)",
      opacity: 0.85,
    }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

/* ─── Dropdown Active Helpers ─── */
const NAV_PATH_EXCLUSIONS: Record<
  string,
  { excludedSegments?: string[]; excludedParams?: string[] }
> = {
  "/store-owner/suppliers": {
    excludedSegments: ["/products", "/branches"],
    excludedParams: ["view"],
  },
  "/store-owner/suppliers/products": { excludedParams: ["view"] },
  "/store-owner/expenses": { excludedParams: ["view", "tab"] },
  "/store-owner/employees": {
    excludedSegments: ["/schedule", "/shifts", "/attendance", "/payroll"],
    excludedParams: ["view"],
  },
  "/store-owner/employees/schedule": { excludedParams: ["view"] },
  "/store-owner/promotions": { excludedParams: ["view", "action"] },
  "/store-owner/vouchers": { excludedParams: ["view", "action"] },
  "/store-owner/loyalty-config": { excludedParams: ["view", "action"] },
};

function matchesQueryParams(currQuery: string, toQuery: string): boolean {
  const currParams = new URLSearchParams(currQuery);
  const toParams = new URLSearchParams(toQuery);
  let count = 0;
  let match = true;
  toParams.forEach((value, key) => {
    count += 1;
    if (currParams.get(key) !== value) {
      match = false;
    }
  });
  return count > 0 && match;
}

function isQueryNavItemActive(
  toPath: string,
  toQuery: string,
  currPath: string,
  normalizedQuery: string,
): boolean {
  if (
    toPath === "/store-owner/subscriptions" &&
    toQuery === "tab=subscriptions" &&
    !normalizedQuery
  ) {
    return currPath === toPath;
  }
  if (
    toPath === "/store-owner/subscriptions" ||
    toPath === "/store-owner/account"
  ) {
    return currPath === toPath && normalizedQuery === toQuery;
  }
  return currPath === toPath && matchesQueryParams(normalizedQuery, toQuery);
}

function isNavItemActive(
  to: string,
  currPath: string,
  currQuery: string,
): boolean {
  const [toPath, toQuery] = to.split("?");
  const normalizedQuery = currQuery.startsWith("?")
    ? currQuery.slice(1)
    : currQuery;

  if (toQuery) {
    return isQueryNavItemActive(toPath, toQuery, currPath, normalizedQuery);
  }

  const pathMatches =
    currPath === toPath ||
    currPath.startsWith(toPath + "/") ||
    (toPath === "/store-owner/customers" &&
      (currPath === "/customers" || currPath.startsWith("/customers/")));
  if (!pathMatches) {
    return false;
  }

  const rule = NAV_PATH_EXCLUSIONS[toPath];
  if (!rule) {
    return true;
  }

  if (rule.excludedSegments?.some((seg) => currPath.includes(seg))) {
    return false;
  }

  const currParams = new URLSearchParams(normalizedQuery);
  return !rule.excludedParams?.some((param) => currParams.has(param));
}

/* ─── Dropdown ─── */
interface DropdownProps {
  items?: NavSubItem[];
  sections?: NavSection[];
  isOpen: boolean;
  anchorRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  currentPath: string;
}

const NavDropdown: FC<DropdownProps> = ({
  items,
  sections,
  isOpen,
  anchorRef,
  onClose,
  onMouseEnter,
  onMouseLeave,
  currentPath,
}) => {
  const dropRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 100,
    left: 0,
  });

  const updateCoords = useCallback(() => {
    if (anchorRef.current) {
      const rect = anchorRef.current.getBoundingClientRect();
      setCoords({ top: rect.bottom, left: rect.left });
    }
  }, [anchorRef]);

  useEffect(() => {
    updateCoords();
    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, true);
    return () => {
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, true);
    };
  }, [updateCoords]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const handleClick = (e: MouseEvent) => {
      if (
        dropRef.current &&
        !dropRef.current.contains(e.target as Node) &&
        anchorRef.current &&
        !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [isOpen, onClose, anchorRef]);

  const isMega = Boolean(sections && sections.length > 0);
  const hasRichCards = Boolean(items && items.some((i) => Boolean(i.desc)));
  const rect = anchorRef.current?.getBoundingClientRect();
  const top = rect && rect.bottom > 0 ? rect.bottom : coords.top;
  const rawLeft = rect && rect.left > 0 ? rect.left : coords.left;
  const maxLeft =
    typeof window !== "undefined"
      ? window.innerWidth - (isMega ? 700 : hasRichCards ? 360 : 250) - 16
      : rawLeft;
  const left = Math.max(16, Math.min(rawLeft, maxLeft));

  const checkItemActive = (to: string) => {
    const [currPath, currQuery = ""] = currentPath.split("?");
    return isNavItemActive(to, currPath, currQuery);
  };

  return (
    <div
      ref={dropRef}
      className={`topnav-dropdown-bridge ${isOpen ? "is-open" : ""}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: "fixed",
        top,
        left,
        zIndex: 9999,
        paddingTop: 6, // Seamless gapless bridge to keep dropdown open during mouse hover
      }}
    >
      <div
        style={{
          backgroundColor: "#ffffff",
          borderRadius: 12,
          boxShadow:
            "0 12px 36px rgba(0, 30, 90, 0.15), 0 2px 8px rgba(0, 30, 90, 0.06)",
          border: "1px solid var(--border-light)",
          padding: isMega ? "18px 24px" : hasRichCards ? "8px 6px" : "8px 0",
          minWidth: isMega
            ? sections && sections.length <= 2
              ? 460
              : 680
            : hasRichCards
              ? 330
              : 210,
          overflow: "hidden",
          display: isMega ? "flex" : "block",
          gap: isMega ? 20 : 0,
        }}
        role="menu"
      >
        {/* Mega Menu Layout: 3 Columns like KiotViet */}
        {isMega &&
          sections?.map((sec, secIdx) => (
            <div
              key={sec.title}
              style={{
                flex: 1,
                minWidth: 195,
                display: "flex",
                flexDirection: "column",
                gap: 2,
                borderRight:
                  secIdx < sections.length - 1 ? "1px solid #EDF2F9" : "none",
                paddingRight: secIdx < sections.length - 1 ? 20 : 0,
              }}
            >
              <div
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#64748B",
                  padding: "2px 10px 10px",
                  lineHeight: 1.3,
                  userSelect: "none",
                  whiteSpace: "nowrap",
                }}
              >
                {sec.title}
              </div>
              {sec.items.map((item) => {
                const isActive = checkItemActive(item.to);
                return (
                  <Link
                    key={item.label + item.to}
                    to={item.to}
                    onClick={onClose}
                    aria-current={isActive ? "page" : undefined}
                    className={isActive ? "active" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 8,
                      textDecoration: "none",
                      fontSize: "13.5px",
                      fontWeight: isActive ? 600 : 500,
                      color: isActive
                        ? "var(--blue-primary)"
                        : "var(--text-main)",
                      backgroundColor: isActive
                        ? "var(--blue-light)"
                        : "transparent",
                      transition: "all 0.14s ease",
                      whiteSpace: "nowrap",
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor =
                          "var(--bg-soft-blue)";
                        e.currentTarget.style.color = "var(--blue-primary)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = "transparent";
                        e.currentTarget.style.color = "var(--text-main)";
                      }
                    }}
                  >
                    <span style={{ whiteSpace: "nowrap" }}>{item.label}</span>
                    {item.badge && (
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: "var(--radius-pill)",
                          backgroundColor:
                            item.badgeType === "red"
                              ? "#FF3B30"
                              : "var(--blue-light)",
                          color:
                            item.badgeType === "red"
                              ? "#ffffff"
                              : "var(--blue-primary)",
                          fontFamily: "var(--font-sans)",
                          lineHeight: 1.3,
                          letterSpacing: "0.02em",
                          flexShrink: 0,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

        {/* Single-Column List (Standard or Rich Cards) */}
        {!isMega &&
          items?.map((item) => {
            const isActive = checkItemActive(item.to);

            if (hasRichCards) {
              return (
                <Fragment key={item.to}>
                  <Link
                    to={item.to}
                    onClick={onClose}
                    aria-current={isActive ? "page" : undefined}
                    className={isActive ? "active" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "9px 12px",
                      borderRadius: 10,
                      textDecoration: "none",
                      backgroundColor: isActive ? "#F0FDFA" : "transparent",
                      border: isActive ? "1px solid #CCFBF1" : "1px solid transparent",
                      transition: "all 0.15s ease",
                      marginBottom: 2,
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = "#F8FAFC";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = "transparent";
                      }
                    }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        backgroundColor: isActive ? "#CCFBF1" : "#F1F5F9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 18,
                        flexShrink: 0,
                      }}
                    >
                      {typeof item.icon === "string" ? item.icon : item.icon ? <item.icon size={18} /> : "📊"}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "13.5px",
                          fontWeight: 700,
                          color: isActive ? "#0F766E" : "#0F172A",
                          lineHeight: 1.25,
                        }}
                      >
                        {item.label}
                      </div>
                      {item.desc && (
                        <div
                          style={{
                            fontSize: "11.5px",
                            color: "#64748B",
                            marginTop: 2,
                            lineHeight: 1.3,
                            whiteSpace: "normal",
                          }}
                        >
                          {item.desc}
                        </div>
                      )}
                    </div>
                    {item.badge && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          minWidth: 20,
                          height: 20,
                          padding: "0 6px",
                          borderRadius: 10,
                          backgroundColor:
                            item.badgeType === "orange"
                              ? "#EA580C"
                              : item.badgeType === "red"
                                ? "#EF4444"
                                : "#0F766E",
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: 700,
                          lineHeight: 1,
                          flexShrink: 0,
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                </Fragment>
              );
            }

            return (
              <Fragment key={item.to}>
                {item.divider && (
                  <div
                    style={{
                      height: 1,
                      backgroundColor: "#F1F5F9",
                      margin: "5px 0",
                    }}
                  />
                )}
                <Link
                  to={item.to}
                  onClick={onClose}
                  aria-current={isActive ? "page" : undefined}
                  className={isActive ? "active" : undefined}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 18px",
                    textDecoration: "none",
                    fontSize: "13.5px",
                    fontWeight: isActive ? 700 : 500,
                    color: isActive
                      ? "var(--blue-primary)"
                      : "var(--text-muted)",
                    backgroundColor: isActive
                      ? "var(--blue-light)"
                      : "transparent",
                    transition: "all 0.14s ease",
                    position: "relative",
                    whiteSpace: "nowrap",
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor =
                        "var(--bg-soft-blue)";
                      e.currentTarget.style.color = "var(--text-main)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = "transparent";
                      e.currentTarget.style.color = "var(--text-muted)";
                    }
                  }}
                >
                  {isActive && (
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        top: "50%",
                        transform: "translateY(-50%)",
                        width: 3,
                        height: 18,
                        borderRadius: "0 3px 3px 0",
                        backgroundColor: "var(--blue-primary)",
                      }}
                    />
                  )}
                  <ChevronRightIcon
                    size={13}
                    color={isActive ? "var(--blue-primary)" : "#bbb"}
                    style={{ flexShrink: 0 }}
                  />
                  <span style={{ flex: 1, whiteSpace: "nowrap" }}>
                    {item.label}
                  </span>
                  {item.badge && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "1px 7px",
                        borderRadius: "var(--radius-pill)",
                        backgroundColor:
                          item.badgeType === "red"
                            ? "#FF3B30"
                            : item.badgeType === "orange"
                              ? "#EA580C"
                              : isActive
                                ? "rgba(15,118,110,0.15)"
                                : "var(--blue-light)",
                        color:
                          item.badgeType === "red" || item.badgeType === "orange"
                            ? "#ffffff"
                            : "var(--blue-primary)",
                        fontFamily:
                          item.badgeType === "red"
                            ? "var(--font-sans)"
                            : "var(--font-mono)",
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              </Fragment>
            );
          })}
      </div>
    </div>
  );
};

/* ─── Main TopNav Component ─── */
export const AppTopNav: FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const userRole = (user?.role || "").toUpperCase();
  const isEmployee =
    userRole === "EMPLOYEE" ||
    userRole === "CASHIER" ||
    userRole === "STAFF";

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const accountTimerRef = useRef<number | null>(null);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const [is2FAActive, setIs2FAActive] = useState<boolean>(() => Boolean(user?.isTwoFactorEnabled));

  useEffect(() => {
    if (user?.isTwoFactorEnabled !== undefined) {
      setIs2FAActive(Boolean(user.isTwoFactorEnabled));
    }
  }, [user?.isTwoFactorEnabled]);

  useEffect(() => {
    const handle2FAChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ enabled: boolean }>;
      if (customEvent.detail && typeof customEvent.detail.enabled === "boolean") {
        setIs2FAActive(customEvent.detail.enabled);
      }
    };
    window.addEventListener("mtgrms:2fa-changed", handle2FAChange);
    return () => {
      window.removeEventListener("mtgrms:2fa-changed", handle2FAChange);
    };
  }, []);

  // Khi mở popup menu tài khoản hoặc khi khởi động, kiểm tra đồng bộ 2FA từ server
  useEffect(() => {
    if (accountMenuOpen) {
      authService
        .getTwoFactorStatus()
        .then((res) => {
          setIs2FAActive(res.enabled);
          useAuthStore.getState().updateUser({ isTwoFactorEnabled: res.enabled });
        })
        .catch(() => { });
    }
  }, [accountMenuOpen]);

  const visibleNavGroups = useMemo(() => {
    let groups = NAV_GROUPS;
    if (isEmployee) {
      // Ẩn hoàn toàn menu Tài chính, Nhân sự và Cấu hình gói cước gian hàng đối với Employee
      groups = groups.filter(
        (g) => g.id !== "finance" && g.id !== "employees" && g.id !== "store"
      );
    }
    return groups;
  }, [isEmployee]);

  const clearSettingsTimer = useCallback(() => {
    if (settingsTimerRef.current !== null) {
      window.clearTimeout(settingsTimerRef.current);
      settingsTimerRef.current = null;
    }
  }, []);

  const handleSettingsEnter = useCallback(() => {
    clearSettingsTimer();
    setSettingsMenuOpen(true);
  }, [clearSettingsTimer]);

  const handleSettingsLeave = useCallback(() => {
    clearSettingsTimer();
    settingsTimerRef.current = window.setTimeout(() => {
      setSettingsMenuOpen(false);
    }, 220);
  }, [clearSettingsTimer]);
  const anchorRefs = useRef<
    Map<string, RefObject<HTMLDivElement | null>>
  >(new Map());
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearAccountTimer = useCallback(() => {
    if (accountTimerRef.current !== null) {
      window.clearTimeout(accountTimerRef.current);
      accountTimerRef.current = null;
    }
  }, []);

  const handleAccountEnter = useCallback(() => {
    clearAccountTimer();
    setAccountMenuOpen(true);
  }, [clearAccountTimer]);

  const handleAccountLeave = useCallback(() => {
    clearAccountTimer();
    accountTimerRef.current = window.setTimeout(() => {
      setAccountMenuOpen(false);
    }, 220);
  }, [clearAccountTimer]);

  // Close dropdown on route change and cleanup timer
  useEffect(() => {
    clearCloseTimer();
    clearAccountTimer();
    clearSettingsTimer();
    setOpenMenu(null);
    setMobileOpen(false);
    setAccountMenuOpen(false);
    setSettingsMenuOpen(false);
    return () => {
      clearCloseTimer();
      clearAccountTimer();
      clearSettingsTimer();
    };
  }, [location.pathname, clearCloseTimer, clearAccountTimer, clearSettingsTimer]);

  // Close settings menu on click outside or Escape
  useEffect(() => {
    if (!settingsMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        settingsMenuRef.current &&
        !settingsMenuRef.current.contains(event.target as Node)
      ) {
        setSettingsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSettingsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [settingsMenuOpen]);

  // Close account menu on click outside or Escape
  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen]);

  const getAnchorRef = useCallback(
    (id: string): RefObject<HTMLDivElement | null> => {
      if (!anchorRefs.current.has(id)) {
        anchorRefs.current.set(id, { current: null });
      }
      return anchorRefs.current.get(id)!;
    },
    [],
  );

  const handleMenuEnter = useCallback(
    (id: string) => {
      clearCloseTimer();
      setOpenMenu(id);
    },
    [clearCloseTimer],
  );

  const handleMenuLeave = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenMenu(null);
    }, 180);
  }, [clearCloseTimer]);

  const toggleMenu = useCallback(
    (id: string) => {
      clearCloseTimer();
      setOpenMenu((prev) => (prev === id ? null : id));
    },
    [clearCloseTimer],
  );

  const isGroupActive = (group: NavGroup): boolean => {
    if (group.id === "overview") {
      return (
        location.pathname === "/admin/dashboard" ||
        location.pathname === "/admin" ||
        location.pathname === "/admin/" ||
        location.pathname === "/dashboard" ||
        location.pathname === "/store-owner/dashboard" ||
        location.pathname === "/store-owner" ||
        location.pathname === "/store-owner/"
      );
    }
    if (group.id === "goods") {
      return (
        location.pathname === "/store-owner/suppliers/products" ||
        location.pathname.startsWith("/store-owner/suppliers/products/") ||
        location.pathname === "/admin/suppliers/products" ||
        location.pathname.startsWith("/admin/suppliers/products/")
      );
    }
    if (group.id === "purchasing") {
      const isSupplier =
        location.pathname === "/store-owner/suppliers" ||
        location.pathname.startsWith("/store-owner/suppliers/") ||
        location.pathname === "/admin/suppliers" ||
        location.pathname.startsWith("/admin/suppliers/");
      const isProduct =
        location.pathname === "/store-owner/suppliers/products" ||
        location.pathname.startsWith("/store-owner/suppliers/products/") ||
        location.pathname === "/admin/suppliers/products" ||
        location.pathname.startsWith("/admin/suppliers/products/");
      const isPurchaseOrder = location.pathname.includes("/purchase-orders");
      return (isSupplier && !isProduct) || isPurchaseOrder;
    }
    if (group.id === "finance") {
      return (
        location.pathname === "/store-owner/finance" ||
        location.pathname.startsWith("/store-owner/finance/") ||
        location.pathname === "/store-owner/cashbook" ||
        location.pathname.startsWith("/store-owner/cashbook/") ||
        location.pathname === "/store-owner/tax-snapshots" ||
        location.pathname.startsWith("/store-owner/tax-snapshots/") ||
        location.pathname === "/store-owner/expenses" ||
        location.pathname.startsWith("/store-owner/expenses/") ||
        location.pathname === "/admin/expenses" ||
        location.pathname.startsWith("/admin/expenses/") ||
        location.pathname === "/store-owner/customers" ||
        location.pathname.startsWith("/store-owner/customers/") ||
        location.pathname === "/customers" ||
        location.pathname.startsWith("/customers/")
      );
    }
    if (group.id === "employees") {
      return (
        location.pathname === "/store-owner/employees" ||
        location.pathname.startsWith("/store-owner/employees/") ||
        location.pathname === "/store-owner/shifts" ||
        location.pathname.startsWith("/store-owner/shifts/")
      );
    }
    if (group.id === "store") {
      return (
        location.pathname === "/store-owner/subscriptions" ||
        location.pathname.startsWith("/store-owner/subscriptions/") ||
        location.pathname === "/store-owner/settings" ||
        location.pathname.startsWith("/store-owner/settings/")
      );
    }
    if (group.to)
      return (
        location.pathname === group.to ||
        location.pathname.startsWith(group.to + "/")
      );
    if (group.sections) {
      return group.sections.some((sec) =>
        sec.items.some(
          (c) =>
            location.pathname === c.to ||
            location.pathname.startsWith(c.to.split("?")[0] + "/"),
        ),
      );
    }
    if (group.children) {
      return group.children.some(
        (c) =>
          location.pathname === c.to ||
          location.pathname.startsWith(c.to + "/") ||
          (c.to === "/store-owner/suppliers" &&
            (location.pathname === "/admin/suppliers" ||
              location.pathname.startsWith("/admin/suppliers/"))) ||
          (c.to === "/store-owner/suppliers/products" &&
            (location.pathname === "/admin/suppliers/products" ||
              location.pathname.startsWith("/admin/suppliers/products/"))) ||
          (c.to === "/store-owner/purchase-orders/create-matrix" &&
            (location.pathname === "/admin/purchase-orders/create-matrix" ||
              location.pathname.startsWith(
                "/admin/purchase-orders/create-matrix/",
              ))),
      );
    }
    return false;
  };

  return (
    <>
      {/* ── Single Unified Top Navigation Bar (Merged Header & Navigation) ── */}
      <nav
        className="topnav-primary"
        style={{
          backgroundColor: "var(--blue-primary)",
          borderBottom: "1px solid var(--blue-dark)",
          position: "sticky",
          top: 0,
          zIndex: 200,
          boxShadow: "0 2px 10px rgba(0, 50, 150, 0.18)",
        }}
        aria-label="Điều hướng chính"
      >
        <div
          className="topnav-inner"
          style={{
            display: "flex",
            alignItems: "center",
            height: 50,
            padding: "0 20px",
            gap: 12,
            boxSizing: "border-box",
          }}
        >
          {/* Brand Logo & Name */}
          <Link
            to={
              location.pathname.startsWith("/store-owner")
                ? "/store-owner/dashboard"
                : "/admin/dashboard"
            }
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              textDecoration: "none",
              flexShrink: 0,
              marginRight: 10,
            }}
          >
            <img
              className="topnav-brand-logo"
              src="/logo/thviet_logo_white.png"
              alt="THViet - Quản Lý Tạp Hóa Việt"
              style={{ height: 38, width: "auto", objectFit: "contain" }}
            />
          </Link>

          {/* Menus List */}
          <div
            className="topnav-menus-desktop"
            style={{
              display: "flex",
              alignItems: "stretch",
              height: 50,
              gap: 2,
              overflowX: "auto",
              scrollbarWidth: "none",
              msOverflowStyle: "none",
              minWidth: 0,
              flex: 1,
            }}
          >
            {visibleNavGroups.map((group) => {
              const active = isGroupActive(group);
              const isOpen = openMenu === group.id;
              const ref = getAnchorRef(group.id);

              if (group.to) {
                const targetTo =
                  group.id === "overview" &&
                    location.pathname.startsWith("/store-owner")
                    ? "/store-owner/dashboard"
                    : group.to;
                // Direct link (no dropdown)
                return (
                  <NavLink
                    key={group.id}
                    to={targetTo}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "0 clamp(6px, calc((100vw - 1240px) / 50), 14px)",
                      height: "100%",
                      textDecoration: "none",
                      fontSize: 13.5,
                      fontFamily: "var(--font-sans)",
                      fontWeight: active ? 700 : 500,
                      color: "#ffffff",
                      backgroundColor: active
                        ? "rgba(0,0,0,0.2)"
                        : "transparent",
                      borderRadius: 0,
                      borderBottom: active
                        ? "3px solid #ffffff"
                        : "3px solid transparent",
                      transition: "all 0.15s ease",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      boxSizing: "border-box",
                    }}
                    onMouseEnter={(e) => {
                      clearCloseTimer();
                      setOpenMenu(null);
                      if (!active)
                        e.currentTarget.style.backgroundColor =
                          "rgba(255,255,255,0.12)";
                    }}
                    onMouseLeave={(e) => {
                      if (!active)
                        e.currentTarget.style.backgroundColor = "transparent";
                    }}
                  >
                    <group.icon size={16} color="currentColor" />
                    <span>{group.label}</span>
                  </NavLink>
                );
              }

              // Dropdown trigger
              return (
                <div
                  key={group.id}
                  id={`nav-group-${group.id}`}
                  ref={(el) => {
                    ref.current = el;
                  }}
                  className="topnav-group"
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "stretch",
                    height: "100%",
                    flexShrink: 0,
                  }}
                  onMouseEnter={() => handleMenuEnter(group.id)}
                  onMouseOver={() => handleMenuEnter(group.id)}
                  onMouseLeave={handleMenuLeave}
                >
                  <button
                    type="button"
                    id={`nav-btn-${group.id}`}
                    className={`topnav-group-btn ${isOpen ? "is-open" : ""}`}
                    onClick={() => toggleMenu(group.id)}
                    onMouseEnter={() => handleMenuEnter(group.id)}
                    onMouseOver={() => handleMenuEnter(group.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "0 clamp(6px, calc((100vw - 1240px) / 50), 14px)",
                      height: "100%",
                      background: "none",
                      border: "none",
                      borderBottom:
                        active || isOpen
                          ? "3px solid #ffffff"
                          : "3px solid transparent",
                      backgroundColor:
                        active || isOpen ? "rgba(0,0,0,0.2)" : "transparent",
                      color: "#ffffff",
                      fontSize: 13.5,
                      fontWeight: active || isOpen ? 700 : 500,
                      cursor: "pointer",
                      fontFamily: "var(--font-sans)",
                      transition: "all 0.15s ease",
                      whiteSpace: "nowrap",
                      boxSizing: "border-box",
                    }}
                    aria-expanded={isOpen}
                    aria-haspopup="true"
                  >
                    <group.icon size={16} color="currentColor" />
                    <span>{group.label}</span>
                    {group.badge != null && Number(group.badge) > 0 && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          minWidth: 18,
                          height: 18,
                          padding: "0 5px",
                          borderRadius: 9,
                          backgroundColor: "#EA580C",
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: 700,
                          lineHeight: 1,
                        }}
                      >
                        {group.badge}
                      </span>
                    )}
                    <ChevronDown open={isOpen} />
                  </button>

                  {(group.children || group.sections) && (
                    <NavDropdown
                      items={group.children}
                      sections={group.sections}
                      isOpen={isOpen}
                      anchorRef={ref}
                      onClose={() => {
                        clearCloseTimer();
                        setOpenMenu(null);
                      }}
                      onMouseEnter={clearCloseTimer}
                      onMouseLeave={handleMenuLeave}
                      currentPath={location.pathname + location.search}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Right actions: Chọn chi nhánh + Hỗ trợ + Góp ý + Divider + Thông báo + Cài đặt + Profile */}
          <div
            className="topnav-right-actions"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginLeft: "auto",
              flexShrink: 0,
            }}
          >
            {/* 0. Dropdown chọn chi nhánh (chỉ Store Owner) */}
            {!isEmployee && (
              <div className="topnav-branch-desktop">
                <BranchSelectorDropdown />
              </div>
            )}

            {/* 1. Hỗ trợ */}
            <button
              type="button"
              className="topnav-support-btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "none",
                border: "none",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                padding: "6px 8px",
                borderRadius: "var(--radius-pill)",
                transition: "background-color 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  "rgba(255, 255, 255, 0.14)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
              onClick={() =>
                alert(
                  "Tổng đài hỗ trợ THViet: 1900 6522 (8h00 - 22h00 hàng ngày)",
                )
              }
              title="Tổng đài CSKH: 1900 6522"
            >
              <MessageCircle size={15} strokeWidth={2} />
              <span>Hỗ trợ</span>
            </button>

            {/* 2. Divider */}
            <div
              className="topnav-divider"
              style={{
                width: 1,
                height: 18,
                backgroundColor: "rgba(255, 255, 255, 0.25)",
                margin: "0 2px",
              }}
            />

            {/* 4. Bell notification */}
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 4 }}>
              <NotificationBell badgeBorderColor="#0d9488" />
            </div>

            {/* 5. Settings Gear icon with Interactive Dropdown */}
            <div
              className="topnav-settings-wrap"
              style={{ position: "relative" }}
              ref={settingsMenuRef}
              onMouseEnter={handleSettingsEnter}
              onMouseLeave={handleSettingsLeave}
            >
              <button
                type="button"
                onClick={() => {
                  clearSettingsTimer();
                  setSettingsMenuOpen((v) => !v);
                }}
                style={{
                  position: "relative",
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  backgroundColor: settingsMenuOpen || location.pathname === "/store-owner/pos-cash-control" || location.pathname === "/store-owner/cash-control"
                    ? "rgba(255, 255, 255, 0.4)"
                    : "transparent",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  transition: "background-color 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(255, 255, 255, 0.25)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = settingsMenuOpen || location.pathname === "/store-owner/pos-cash-control" || location.pathname === "/store-owner/cash-control"
                    ? "rgba(255, 255, 255, 0.4)"
                    : "transparent";
                }}
                title="Thiết lập gian hàng, thanh toán & Gói dịch vụ"
                aria-expanded={settingsMenuOpen}
                aria-haspopup="true"
              >
                <Settings size={18} strokeWidth={2} />
              </button>

              {settingsMenuOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    paddingTop: 8,
                    zIndex: 1000,
                  }}
                  onMouseEnter={handleSettingsEnter}
                  onMouseLeave={handleSettingsLeave}
                >
                  <div
                    style={{
                      width: 330,
                      backgroundColor: "#ffffff",
                      borderRadius: 14,
                      boxShadow:
                        "0 12px 32px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.08)",
                      border: "1px solid #E2E8F0",
                      overflow: "hidden",
                      display: "flex",
                      flexDirection: "column",
                      fontFamily: "var(--font-sans)",
                    }}
                  >
                    {/* Header menu */}
                    <div
                      style={{
                        padding: "12px 16px",
                        backgroundColor: "#f8fafc",
                        borderBottom: "1px solid #e2e8f0",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Settings size={16} className="text-teal-700" />
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#0f172a",
                          textTransform: "uppercase",
                          letterSpacing: "0.5px",
                        }}
                      >
                        Cài đặt & Thiết lập
                      </span>
                    </div>

                    <div style={{ padding: "8px 0" }}>
                      {/* Mục 1: Hạn mức & Duyệt chi két POS */}
                      <Link
                        to="/store-owner/pos-cash-control"
                        onClick={() => setSettingsMenuOpen(false)}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 16px",
                          textDecoration: "none",
                          color: "inherit",
                          transition: "background-color 0.15s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = "#fefce8";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            backgroundColor: "#fef3c7",
                            color: "#b45309",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                            marginTop: 1,
                          }}
                        >
                          <Wallet size={18} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 700,
                              color: "#92400e",
                            }}
                          >
                            Hạn mức &amp; Duyệt chi két POS
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: "#64748b",
                              marginTop: 2,
                            }}
                          >
                            Hạn mức chi quầy &amp; duyệt phiếu két thu ngân
                          </div>
                        </div>
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 6. Profile Avatar User Dropdown */}
            <div
              style={{ position: "relative" }}
              ref={accountMenuRef}
              onMouseEnter={handleAccountEnter}
              onMouseLeave={handleAccountLeave}
            >
              <button
                type="button"
                onClick={() => {
                  clearAccountTimer();
                  setAccountMenuOpen((v) => !v);
                }}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  backgroundColor: accountMenuOpen
                    ? "rgba(255, 255, 255, 0.4)"
                    : "rgba(255, 255, 255, 0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  marginLeft: 2,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(255, 255, 255, 0.35)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = accountMenuOpen
                    ? "rgba(255, 255, 255, 0.4)"
                    : "rgba(255, 255, 255, 0.2)";
                }}
                title="Tài khoản cá nhân"
                aria-expanded={accountMenuOpen}
                aria-haspopup="true"
              >
                <User size={18} strokeWidth={2} />
              </button>

              {accountMenuOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    paddingTop: 8,
                    zIndex: 1000,
                  }}
                  onMouseEnter={handleAccountEnter}
                  onMouseLeave={handleAccountLeave}
                >
                  <div
                    style={{
                      width: 270,
                      backgroundColor: "#ffffff",
                      borderRadius: 14,
                      boxShadow:
                        "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
                      border: "1px solid #E2E8F0",
                      overflow: "hidden",
                    }}
                  >
                    {/* Header info tài khoản */}
                    <Link
                      to="/store-owner/account?tab=account-profile"
                      onClick={() => setAccountMenuOpen(false)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "16px",
                        textDecoration: "none",
                        backgroundColor: "#F8FAFC",
                        borderBottom: "1px solid #E2E8F0",
                        transition: "background-color 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "#F1F5F9";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "#F8FAFC";
                      }}
                    >
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: "50%",
                          backgroundColor: "#EDF2F7",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          color: "#64748B",
                        }}
                      >
                        <User size={22} strokeWidth={2} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 14.5,
                            fontWeight: 700,
                            color: "#1E293B",
                            lineHeight: 1.3,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {user?.phone || user?.fullName || "0369880798"}
                        </div>
                        {is2FAActive ? (
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: "#10B981",
                              marginTop: 2,
                              whiteSpace: "nowrap",
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                backgroundColor: "#10B981",
                                display: "inline-block",
                                flexShrink: 0,
                              }}
                            />
                            Đã bật xác thực 2 lớp
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 500,
                              color: "#EF4444",
                              marginTop: 2,
                              whiteSpace: "nowrap",
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                backgroundColor: "#EF4444",
                                display: "inline-block",
                                flexShrink: 0,
                              }}
                            />
                            Chưa bật xác thực 2 lớp
                          </div>
                        )}
                      </div>
                      <ChevronRight size={16} color="#94A3B8" />
                    </Link>

                    <div style={{ height: 1, backgroundColor: "#F1F5F9" }} />

                    {/* Ví gian hàng & Hợp đồng (chỉ dành cho Chủ gian hàng & Admin) */}
                    {!isEmployee && (
                      <Link
                        to="/store-owner/account?tab=wallet"
                        onClick={() => setAccountMenuOpen(false)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "11px 16px",
                          textDecoration: "none",
                          color: "#1E293B",
                          backgroundColor: "transparent",
                          transition: "background-color 0.15s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = "#F8FAFC";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <Wallet size={18} strokeWidth={1.9} color="#334155" />
                        <span
                          style={{
                            flex: 1,
                            fontSize: 13.5,
                            fontWeight: 500,
                            color: "#1E293B",
                          }}
                        >
                          Ví tiền
                        </span>
                      </Link>
                    )}

                    <Link
                      to="/store-owner/account?tab=terms"
                      onClick={() => setAccountMenuOpen(false)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "11px 16px",
                        textDecoration: "none",
                        color: "#1E293B",
                        backgroundColor: "transparent",
                        transition: "background-color 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "#F8FAFC";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                      }}
                    >
                      <FileText size={18} strokeWidth={1.9} color="#334155" />
                      <span
                        style={{
                          flex: 1,
                          fontSize: 13.5,
                          fontWeight: 500,
                          color: "#1E293B",
                        }}
                      >
                        Điều khoản & Hợp đồng
                      </span>
                    </Link>

                    <div style={{ height: 1, backgroundColor: "#F1F5F9" }} />

                    {/* Row 5: Đăng xuất */}
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        logout();
                        navigate("/login");
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 16px",
                        border: "none",
                        background: "none",
                        width: "100%",
                        cursor: "pointer",
                        textAlign: "left",
                        transition: "background-color 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "#FEF2F2";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                      }}
                    >
                      <LogOut size={18} strokeWidth={1.9} color="#EF4444" />
                      <span
                        style={{
                          flex: 1,
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: "#EF4444",
                        }}
                      >
                        Đăng xuất
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Mobile hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            style={{
              display: "none",
              width: 32,
              height: 32,
              borderRadius: "var(--radius-pill)",
              border: "1px solid rgba(255, 255, 255, 0.22)",
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#ffffff",
              flexShrink: 0,
              boxSizing: "border-box",
            }}
            className="topnav-hamburger"
            title="Menu"
            aria-label="Mở menu điều hướng"
            aria-expanded={mobileOpen}
          >
            <MenuIcon size={16} />
          </button>
        </div>
      </nav>

      {/* ── Mobile drawer ── */}
      {mobileOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9998,
            backgroundColor: "rgba(15,23,42,0.45)",
          }}
          onClick={() => setMobileOpen(false)}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: 280,
              height: "100%",
              backgroundColor: "#ffffff",
              boxShadow: "4px 0 24px rgba(0,50,150,0.1)",
              padding: "24px 0 32px",
              overflowY: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "0 20px 20px",
                borderBottom: "1px solid var(--border-light)",
                marginBottom: 12,
              }}
            >
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 800,
                  color: "var(--text-main)",
                }}
              >
                MT-GRMS
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--blue-primary)",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Quản lý Chuỗi Tạp Hóa
              </div>
              <div style={{ marginTop: 12 }}>
                <BranchSelectorDropdown />
              </div>
            </div>
            {visibleNavGroups.map((group) => (
              <div key={group.id} style={{ padding: "0 12px 4px" }}>
                {group.to ? (
                  <NavLink
                    to={group.to}
                    onClick={() => setMobileOpen(false)}
                    style={({ isActive }) => ({
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "11px 14px",
                      borderRadius: "var(--radius-pill)",
                      textDecoration: "none",
                      fontSize: 14,
                      fontWeight: isActive ? 700 : 500,
                      color: isActive
                        ? "var(--blue-primary)"
                        : "var(--text-muted)",
                      backgroundColor: isActive
                        ? "var(--blue-light)"
                        : "transparent",
                    })}
                  >
                    <group.icon size={18} />
                    {group.label}
                  </NavLink>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: "var(--text-faint)",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        padding: "10px 14px 4px",
                      }}
                    >
                      {group.label}
                    </div>
                    {group.sections
                      ? group.sections.map((sec) => (
                        <div key={sec.title} style={{ marginBottom: 6 }}>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: "#64748b",
                              padding: "4px 14px 2px 24px",
                            }}
                          >
                            {sec.title}
                          </div>
                          {sec.items.map((child) => {
                            const isActive = isNavItemActive(
                              child.to,
                              location.pathname,
                              location.search,
                            );
                            return (
                              <Link
                                key={child.label + child.to}
                                to={child.to}
                                onClick={() => setMobileOpen(false)}
                                aria-current={isActive ? "page" : undefined}
                                className={isActive ? "active" : undefined}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 10,
                                  padding: "7px 14px 7px 32px",
                                  borderRadius: "var(--radius-pill)",
                                  textDecoration: "none",
                                  fontSize: 13,
                                  fontWeight: isActive ? 700 : 500,
                                  color: isActive
                                    ? "var(--blue-primary)"
                                    : "var(--text-muted)",
                                  backgroundColor: isActive
                                    ? "var(--blue-light)"
                                    : "transparent",
                                }}
                              >
                                <span style={{ flex: 1 }}>{child.label}</span>
                                {child.badge && (
                                  <span
                                    style={{
                                      fontSize: 9.5,
                                      fontWeight: 700,
                                      padding: "1px 6px",
                                      borderRadius: "var(--radius-pill)",
                                      backgroundColor:
                                        child.badgeType === "red"
                                          ? "#FF3B30"
                                          : "#e0f2fe",
                                      color:
                                        child.badgeType === "red"
                                          ? "#ffffff"
                                          : "#0284c7",
                                    }}
                                  >
                                    {child.badge}
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </div>
                      ))
                      : group.children?.map((child) => {
                        const isActive = isNavItemActive(
                          child.to,
                          location.pathname,
                          location.search,
                        );
                        return (
                          <Link
                            key={child.to}
                            to={child.to}
                            onClick={() => setMobileOpen(false)}
                            aria-current={isActive ? "page" : undefined}
                            className={isActive ? "active" : undefined}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              padding: "9px 14px 9px 28px",
                              borderRadius: "var(--radius-pill)",
                              textDecoration: "none",
                              fontSize: 13.5,
                              fontWeight: isActive ? 700 : 500,
                              color: isActive
                                ? "var(--blue-primary)"
                                : "var(--text-muted)",
                              backgroundColor: isActive
                                ? "var(--blue-light)"
                                : "transparent",
                            }}
                          >
                            <ChevronRightIcon size={13} />
                            {child.label}
                            {child.badge && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: "1px 6px",
                                  borderRadius: "var(--radius-pill)",
                                  backgroundColor: "#e0f2fe",
                                  color: "#0284c7",
                                }}
                              >
                                {child.badge}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
