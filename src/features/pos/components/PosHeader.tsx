import { useState, useRef, useEffect, useCallback } from 'react';
import type { FC } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Menu,
  Plus,
  ChevronLeft,
  ChevronRight,
  Layers,
  Receipt,
  Package,
  ArrowLeftRight,
  DoorOpen,
  Lock,
  Search,
  ScanBarcode,
  RefreshCw,
} from 'lucide-react';
import type { OrderTab, Product } from '../types/pos.types';
import type { ShiftDetailResponse } from '../types/posShift.types';
import type { PackageScanDto } from '../../batch/api/repackApi';
import { useAuthStore } from '../../../stores/useAuthStore';

interface Props {
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onBarcodeSubmit?: (e?: React.FormEvent) => void;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  packageHits?: PackageScanDto[];
  onSelectPackage?: (hit: PackageScanDto) => void;
  tabs?: OrderTab[];
  activeTabId?: number;
  onSelectTab?: (id: number) => void;
  onCloseTab?: (id: number) => void;
  onAddTab?: () => void;
  onOpenInventoryLookup?: () => void;
  onOpenAddProductModal?: (prefillName?: string) => void;
  currentShift?: ShiftDetailResponse | null;
  onOpenCashMovement?: () => void;
  onOpenShift?: () => void;
  onOpenCloseShift?: () => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const PosHeader: FC<Props> = ({
  searchQuery = '',
  onSearchChange,
  onBarcodeSubmit,
  products = [],
  onSelectProduct,
  packageHits = [],
  onSelectPackage,
  tabs = [],
  activeTabId = 1,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onOpenInventoryLookup,
  onOpenAddProductModal,
  currentShift,
  onOpenCashMovement,
  onOpenShift,
  onOpenCloseShift,
  onNotify,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();
  const isStoreOwner = user?.role === 'STORE_OWNER' || user?.role === 'ADMIN';
  const rawCashierName = user?.fullName || (isStoreOwner ? 'Trần Văn Chủ' : 'Lê Thị Thu Ngân');
  const cashierDisplayName = rawCashierName.replace(/\s*\([^)]*\)/g, '').trim();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Autocomplete Search State
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Drag & Scroll State cho dãy Tab hóa đơn
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [isDraggingTabs, setIsDraggingTabs] = useState(false);
  const [dragStartX, setDragStartX] = useState(0);
  const [scrollLeftState, setScrollLeftState] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const matchingProducts = trimmedQuery
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(trimmedQuery) ||
          p.sku.toLowerCase().includes(trimmedQuery) ||
          p.barcode.toLowerCase().includes(trimmedQuery)
      )
    : products.slice(0, 15);
  type SearchHit =
    | { kind: 'product'; product: Product }
    | { kind: 'package'; hit: PackageScanDto };
  const searchHits: SearchHit[] = [
    ...matchingProducts.map((product) => ({ kind: 'product' as const, product })),
    ...packageHits.map((hit) => ({ kind: 'package' as const, hit })),
  ];
  const totalHitCount = searchHits.length;

  const checkScrollable = useCallback(() => {
    if (tabsScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = tabsScrollRef.current;
      setCanScrollLeft(scrollLeft > 2);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
    }
  }, []);

  useEffect(() => {
    checkScrollable();
    window.addEventListener('resize', checkScrollable);
    return () => window.removeEventListener('resize', checkScrollable);
  }, [tabs.length, checkScrollable]);

  useEffect(() => {
    if (tabsScrollRef.current) {
      const activeEl = tabsScrollRef.current.querySelector('.pos-kv-tab.active') as HTMLElement | null;
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      setTimeout(checkScrollable, 200);
    }
  }, [activeTabId, tabs.length, checkScrollable]);

  const handleTabsWheel = (e: React.WheelEvent) => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollLeft += e.deltaY;
      checkScrollable();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDraggingTabs(true);
    setDragStartX(e.pageX - (tabsScrollRef.current?.offsetLeft || 0));
    setScrollLeftState(tabsScrollRef.current?.scrollLeft || 0);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingTabs || !tabsScrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - (tabsScrollRef.current.offsetLeft || 0);
    const walk = (x - dragStartX) * 1.5;
    tabsScrollRef.current.scrollLeft = scrollLeftState - walk;
    checkScrollable();
  };

  const handleMouseUpOrLeave = () => {
    setIsDraggingTabs(false);
  };

  const handleScrollLeft = () => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollBy({ left: -160, behavior: 'smooth' });
      setTimeout(checkScrollable, 200);
    }
  };

  const handleScrollRight = () => {
    if (tabsScrollRef.current) {
      tabsScrollRef.current.scrollBy({ left: 160, behavior: 'smooth' });
      setTimeout(checkScrollable, 200);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) {
        setIsMenuOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    const handleOpenSearch = () => {
      setIsSearchDropdownOpen(true);
      setHighlightedIndex(-1);
      const inputEl = document.getElementById('product_search') as HTMLInputElement | null;
      inputEl?.focus();
    };
    window.addEventListener('pos:open-product-search', handleOpenSearch);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('pos:open-product-search', handleOpenSearch);
    };
  }, []);

  const handleSelectProductItem = (product: Product) => {
    onSelectProduct?.(product);
    onSearchChange?.('');
    setIsSearchDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleSelectPackageItem = (hit: PackageScanDto) => {
    onSelectPackage?.(hit);
    onSearchChange?.('');
    setIsSearchDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const handleSelectHit = (hit: SearchHit) => {
    if (hit.kind === 'product') handleSelectProductItem(hit.product);
    else handleSelectPackageItem(hit.hit);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsSearchDropdownOpen(true);
      setHighlightedIndex((prev) =>
        totalHitCount === 0 ? -1 : prev < totalHitCount - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIsSearchDropdownOpen(true);
      setHighlightedIndex((prev) =>
        totalHitCount === 0 ? -1 : prev > 0 ? prev - 1 : totalHitCount - 1
      );
    } else if (e.key === 'Escape') {
      setIsSearchDropdownOpen(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      if (!q) return;

      const exactMatch = products.find(
        (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q
      );
      if (exactMatch) {
        handleSelectProductItem(exactMatch);
        return;
      }

      const exactPackage = packageHits.find(
        (h) =>
          h.package.internalCode.toLowerCase() === q ||
          (h.package.barcode || '').toLowerCase() === q
      );
      if (exactPackage) {
        handleSelectPackageItem(exactPackage);
        return;
      }

      if (highlightedIndex >= 0 && highlightedIndex < totalHitCount) {
        handleSelectHit(searchHits[highlightedIndex]);
        return;
      }

      if (totalHitCount === 1) {
        handleSelectHit(searchHits[0]);
        return;
      }

      if (totalHitCount > 1) {
        setIsSearchDropdownOpen(true);
        if (highlightedIndex === -1) {
          setHighlightedIndex(0);
        }
        return;
      }

      onBarcodeSubmit?.();
    }
  };

  const triggerSearchAction = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      const inputEl = document.getElementById('product_search') as HTMLInputElement | null;
      inputEl?.focus();
      inputEl?.select();
      return;
    }
    const q = trimmed.toLowerCase();
    const exactMatch = products.find(
      (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q
    );
    if (exactMatch) {
      handleSelectProductItem(exactMatch);
      return;
    }
    const exactPackage = packageHits.find(
      (h) =>
        h.package.internalCode.toLowerCase() === q ||
        (h.package.barcode || '').toLowerCase() === q
    );
    if (exactPackage) {
      handleSelectPackageItem(exactPackage);
      return;
    }
    if (totalHitCount === 1) {
      handleSelectHit(searchHits[0]);
    } else if (totalHitCount > 1) {
      setIsSearchDropdownOpen(true);
    } else {
      onBarcodeSubmit?.();
    }
  };

  return (
    <header className="pos-kv-header">
      {/* 1. Thanh tìm hàng hóa + nút quét mã */}
      <div className="pos-kv-search-wrap" ref={searchContainerRef}>
        <form
          className="pos-kv-search-box"
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <Search size={15} className="pos-kv-search-icon" />
          <input
            type="text"
            id="product_search"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange?.(e.target.value);
              setIsSearchDropdownOpen(true);
              setHighlightedIndex(-1);
            }}
            onFocus={() => {
              if (searchQuery.trim().length > 0) {
                setIsSearchDropdownOpen(true);
              }
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Tìm hàng hóa (F2)"
            className="pos-kv-search-input"
            autoComplete="off"
          />
        </form>

        <button
          type="button"
          className="pos-kv-header-icon-btn"
          onClick={triggerSearchAction}
          title="Quét mã vạch / Tìm sản phẩm"
          aria-label="Quét mã vạch"
        >
          <ScanBarcode size={17} />
        </button>

        {/* Autocomplete Dropdown — tối giản, đồng bộ thiết kế POS */}
        {isSearchDropdownOpen && (searchQuery.trim().length > 0 || totalHitCount > 0) && (
          <div className="pos-kv-search-dropdown">
            {totalHitCount > 0 ? (
              <div className="pos-kv-search-list">
                {searchHits.map((hit, index) => {
                  if (hit.kind === 'product') {
                    const p = hit.product;
                    return (
                      <div
                        key={`p-${p.id}`}
                        className={`pos-kv-search-row ${highlightedIndex === index ? 'active' : ''}`}
                        onClick={() => handleSelectProductItem(p)}
                        onMouseEnter={() => setHighlightedIndex(index)}
                      >
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt={p.name} className="pos-kv-search-thumb" />
                        ) : (
                          <div className="pos-kv-search-thumb-empty">
                            <Package size={16} />
                          </div>
                        )}

                        <div className="pos-kv-search-info">
                          <div className="pos-kv-search-row-top">
                            <span className="pos-kv-search-name">{p.name}</span>
                            <span className="pos-kv-search-price">{p.basePrice.toLocaleString('vi-VN')}</span>
                          </div>
                          <div className="pos-kv-search-row-sub">
                            <span>
                              {p.barcode || p.sku}
                              {' · '}
                              <span className={p.quantityOnHand <= 0 ? 'is-out' : ''}>
                                {p.quantityOnHand > 0 ? `Tồn: ${p.quantityOnHand} ${p.baseUnit}` : 'Hết hàng'}
                              </span>
                            </span>
                            <span className="pos-kv-search-unit">{p.baseUnit}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const pkg = hit.hit.package;
                  return (
                    <div
                      key={`k-${pkg.id}`}
                      className={`pos-kv-search-row ${highlightedIndex === index ? 'active' : ''}`}
                      onClick={() => handleSelectPackageItem(hit.hit)}
                      onMouseEnter={() => setHighlightedIndex(index)}
                    >
                      <div className="pos-kv-search-thumb-empty">
                        <Package size={16} />
                      </div>
                      <div className="pos-kv-search-info">
                        <div className="pos-kv-search-row-top">
                          <span className="pos-kv-search-name">
                            {pkg.name?.trim() || `Khay · ${hit.hit.productName}`}
                          </span>
                          <span className="pos-kv-search-price">{pkg.sellingPrice.toLocaleString('vi-VN')}</span>
                        </div>
                        <div className="pos-kv-search-row-sub">
                          <span>
                            {pkg.internalCode || pkg.barcode || '—'} · {pkg.netWeight} kg · Lô {hit.hit.batchCode || '—'}
                          </span>
                          <span className="pos-kv-search-unit">khay</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="pos-kv-search-empty">
                Không tìm thấy &quot;{searchQuery}&quot;
              </div>
            )}

            {onOpenAddProductModal && (
              <button
                type="button"
                className="pos-kv-search-add-btn"
                onClick={() => {
                  const q = searchQuery.trim();
                  setIsSearchDropdownOpen(false);
                  onOpenAddProductModal(q);
                }}
              >
                <Plus size={15} />
                <span>Thêm sản phẩm mới</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. Dãy Tab hóa đơn dạng tab trình duyệt nằm ngay trên thanh tiêu đề */}
      {tabs.length > 0 && (
        <div className="pos-kv-tabs-wrap">
          {canScrollLeft && (
            <button
              type="button"
              className="pos-kv-tab-scroll-btn"
              onClick={handleScrollLeft}
              title="Cuộn trái"
            >
              <ChevronLeft size={14} />
            </button>
          )}

          <div
            ref={tabsScrollRef}
            className={`pos-kv-tabs-scroll ${isDraggingTabs ? 'is-dragging' : ''}`}
            onWheel={handleTabsWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onMouseLeave={handleMouseUpOrLeave}
            onScroll={checkScrollable}
          >
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={`pos-kv-tab ${activeTabId === tab.id ? 'active' : ''}`}
                onClick={() => onSelectTab?.(tab.id)}
              >
                <span className="pos-kv-tab-name">{tab.name}</span>
                {(tabs.length > 1 || tab.cart.length > 0) && (
                  <button
                    type="button"
                    className="pos-kv-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab?.(tab.id);
                    }}
                    title={tabs.length > 1 ? 'Đóng hóa đơn' : 'Làm mới hóa đơn'}
                  >
                    &times;
                  </button>
                )}
              </div>
            ))}
          </div>

          {canScrollRight && (
            <button
              type="button"
              className="pos-kv-tab-scroll-btn"
              onClick={handleScrollRight}
              title="Cuộn phải"
            >
              <ChevronRight size={14} />
            </button>
          )}

          <button
            type="button"
            className="pos-kv-add-tab-btn"
            onClick={onAddTab}
            title="Thêm hóa đơn mới (F1)"
            aria-label="Thêm hóa đơn mới"
          >
            <Plus size={15} strokeWidth={2.5} />
          </button>
        </div>
      )}

      {/* 3. Cụm icon tiện ích & menu bên phải */}
      <div className="pos-kv-header-right">
        {!isStoreOwner && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {currentShift ? (
              <>
                <span className="pos-kv-shift-pill" title={`Ca đang mở: ${currentShift.shiftName}`}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor:
                        currentShift.status === 'Closing' || currentShift.status === 3 ? '#fca5a5' : '#6ee7b7',
                    }}
                  />
                  <b>{currentShift.shiftCode}</b>
                </span>
                {onOpenCloseShift && (
                  <button
                    type="button"
                    className="pos-kv-header-pill-btn"
                    onClick={onOpenCloseShift}
                    title="Kiểm đếm & Chốt ca"
                  >
                    <Lock size={13} />
                    <span>Chốt ca</span>
                  </button>
                )}
              </>
            ) : (
              onOpenShift && (
                <button
                  type="button"
                  className="pos-kv-header-pill-btn"
                  onClick={onOpenShift}
                  title="Mở ca làm việc"
                >
                  <DoorOpen size={14} />
                  <span>Mở ca</span>
                </button>
              )
            )}
          </div>
        )}

        {onOpenInventoryLookup && (
          <button
            type="button"
            className="pos-kv-header-icon-btn"
            onClick={onOpenInventoryLookup}
            title="Tra cứu tồn kho & Lô FEFO"
            aria-label="Tra cứu tồn kho"
          >
            <Layers size={16} />
          </button>
        )}

        <button
          type="button"
          className="pos-kv-header-icon-btn"
          onClick={() => navigate(location.pathname.startsWith('/employee') ? '/employee/orders' : '/pos/orders')}
          title="Quản lý đơn hàng & Đổi trả"
          aria-label="Đơn hàng"
        >
          <Receipt size={16} />
        </button>

        <button
          type="button"
          className="pos-kv-header-icon-btn"
          onClick={() => window.location.reload()}
          title="Đồng bộ lại dữ liệu"
          aria-label="Đồng bộ"
        >
          <RefreshCw size={15} />
        </button>

        <span className="pos-kv-header-user" title={rawCashierName}>
          {cashierDisplayName}
        </span>

        {/* Menu Hamburger 3 gạch */}
        <div className="pos-hamburger-wrapper" ref={menuRef}>
          <button
            type="button"
            className={`pos-kv-header-icon-btn ${isMenuOpen ? 'active' : ''}`}
            onClick={() => setIsMenuOpen((prev) => !prev)}
            title="Menu thao tác quầy"
            aria-label="Menu"
          >
            <Menu size={18} />
          </button>

          {isMenuOpen && (
            <div className="pos-hamburger-dropdown">
              {isStoreOwner ? (
                <>
                  <button
                    type="button"
                    className="pos-dropdown-item"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate('/store-owner/dashboard');
                    }}
                  >
                    <ArrowLeft size={16} className="text-teal-700" />
                    <div className="item-content">
                      <div className="item-title">Về trang quản lý</div>
                      <div className="item-desc">Tổng quan cửa hàng &amp; báo cáo</div>
                    </div>
                  </button>
                  <div style={{ height: 1, backgroundColor: '#e2e8f0', margin: '4px 0' }} />
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="pos-dropdown-item"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate('/employee/attendance');
                    }}
                  >
                    <ArrowLeft size={16} className="text-teal-700" />
                    <div className="item-content">
                      <div className="item-title">Về trang nhân viên</div>
                      <div className="item-desc">Chấm công, phiếu lương &amp; đơn hàng</div>
                    </div>
                  </button>
                  <div style={{ height: 1, backgroundColor: '#e2e8f0', margin: '4px 0' }} />
                </>
              )}

              {onOpenInventoryLookup && (
                <button
                  type="button"
                  className="pos-dropdown-item"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenInventoryLookup();
                  }}
                >
                  <Layers size={16} className="text-teal-700" />
                  <div className="item-content">
                    <div className="item-title">Tra cứu tồn kho &amp; Lô FEFO</div>
                    <div className="item-desc">Xem tồn kho, hạn dùng &amp; chọn lô</div>
                  </div>
                </button>
              )}

              <button
                type="button"
                className="pos-dropdown-item"
                onClick={() => {
                  setIsMenuOpen(false);
                  navigate(location.pathname.startsWith('/employee') ? '/employee/orders' : '/pos/orders');
                }}
              >
                <Receipt size={16} className="text-teal-700" />
                <div className="item-content">
                  <div className="item-title">Đơn hàng &amp; Đổi trả</div>
                  <div className="item-desc">Tra cứu hóa đơn &amp; in lại bill</div>
                </div>
              </button>

              {!isStoreOwner && onOpenCashMovement && (
                <button
                  type="button"
                  className="pos-dropdown-item"
                  onClick={() => {
                    setIsMenuOpen(false);
                    if (!currentShift) {
                      onNotify?.('Vui lòng mở ca trước khi lập phiếu thu/chi két.', 'warning');
                      onOpenShift?.();
                      return;
                    }
                    onOpenCashMovement();
                  }}
                >
                  <ArrowLeftRight size={16} className="text-teal-700" />
                  <div className="item-content">
                    <div className="item-title">Thu / Chi tiền mặt két</div>
                    <div className="item-desc">
                      {currentShift ? 'Gửi tiền, rút tiền hoặc chi phát sinh' : 'Cần mở ca trước'}
                    </div>
                  </div>
                </button>
              )}

              {!isStoreOwner && currentShift && onOpenCloseShift && (
                <button
                  type="button"
                  className="pos-dropdown-item"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenCloseShift();
                  }}
                >
                  <Lock size={16} className="text-teal-700" />
                  <div className="item-content">
                    <div className="item-title">Kiểm đếm &amp; Chốt ca</div>
                    <div className="item-desc">Khóa quầy, kiểm tiền &amp; bàn giao ca</div>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
