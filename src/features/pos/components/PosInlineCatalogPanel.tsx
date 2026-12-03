import { useState, useMemo } from 'react';
import type { FC } from 'react';
import {
  Search,
  Package,
  ArrowRight,
  SlidersHorizontal,
  X,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { Customer, Product } from '../types/pos.types';
import { PosCustomerPicker } from './PosCustomerPicker';

interface Props {
  products: Product[];
  categories: Array<string | { id: string; name: string; count?: number }>;
  onAddToCart: (product: Product) => void;
  finalAmount: number;
  totalItemQuantity: number;
  onProceedToPayment: () => void;
  customer: Customer | null;
  onSelectCustomer: (customer: Customer | null) => void;
  onOpenAddCustomerModal: () => void;
  customerSearchList: Customer[];
}

type StockFilter = 'all' | 'in_stock' | 'out_of_stock';
type SortOption = 'default' | 'price_asc' | 'price_desc' | 'name_asc';

export const PosInlineCatalogPanel: FC<Props> = ({
  products,
  categories,
  onAddToCart,
  finalAmount,
  totalItemQuantity,
  onProceedToPayment,
  customer,
  onSelectCustomer,
  onOpenAddCustomerModal,
  customerSearchList,
}) => {
  const [keyword, setKeyword] = useState('');

  // Bộ lọc trong drawer trượt từ bên phải
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [openSections, setOpenSections] = useState({
    category: true,
    stock: true,
    sort: true,
  });

  const toggleSection = (key: 'category' | 'stock' | 'sort') => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const categoryList = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of categories) {
      const name = (typeof c === 'string' ? c : c.name).trim();
      if (!name || name.toLowerCase() === 'tất cả') continue;
      if (!map.has(name)) map.set(name, 0);
    }
    for (const p of products) {
      const name = (p.category || '').trim();
      if (!name) continue;
      map.set(name, (map.get(name) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [categories, products]);

  const activeFilterCount =
    selectedCategories.length +
    (stockFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'default' ? 1 : 0);

  const toggleCategory = (catName: string) => {
    setSelectedCategories((prev) =>
      prev.includes(catName) ? prev.filter((c) => c !== catName) : [...prev, catName]
    );
  };

  const handleResetFilters = () => {
    setSelectedCategories([]);
    setStockFilter('all');
    setSortBy('default');
  };

  const filteredProducts = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategories.length > 0) {
        const pCat = (p.category || '').trim().toLowerCase();
        const match = selectedCategories.some((c) => c.toLowerCase() === pCat);
        if (!match) return false;
      }
      if (stockFilter === 'in_stock' && p.quantityOnHand <= 0) return false;
      if (stockFilter === 'out_of_stock' && p.quantityOnHand > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => a.basePrice - b.basePrice);
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => b.basePrice - a.basePrice);
    }
    if (sortBy === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    return list;
  }, [products, selectedCategories, stockFilter, sortBy, keyword]);

  return (
    <div className="pos-kv-catalog-panel">
      {/* Thông tin khách hàng */}
      <PosCustomerPicker
        customer={customer}
        onSelectCustomer={onSelectCustomer}
        onOpenAddCustomerModal={onOpenAddCustomerModal}
        customerSearchList={customerSearchList}
        inputId="customer_search"
      />

      {/* Thanh tìm kiếm sản phẩm + nút Bộ lọc */}
      <div className="pos-kv-catalog-search-row">
        <div className="pos-kv-cust-search-box" style={{ height: 34, flex: 1 }}>
          <Search size={14} className="pos-kv-cust-search-icon" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Lọc sản phẩm..."
            className="pos-kv-cust-input"
          />
          {keyword && (
            <button
              type="button"
              className="pos-kv-cust-add-btn"
              onClick={() => setKeyword('')}
              title="Xóa từ khóa"
              aria-label="Xóa từ khóa"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <button
          type="button"
          className={`pos-kv-filter-trigger ${activeFilterCount > 0 ? 'has-active' : ''}`}
          onClick={() => setIsFilterOpen(true)}
          title="Bộ lọc sản phẩm"
        >
          <SlidersHorizontal size={15} />
          <span>Lọc</span>
          {activeFilterCount > 0 && (
            <span className="pos-kv-filter-badge">{activeFilterCount}</span>
          )}
        </button>
      </div>

      {/* Lưới thẻ sản phẩm */}
      <div className="pos-kv-catalog-grid-wrap">
        {filteredProducts.length > 0 ? (
          <div className="pos-kv-catalog-grid">
            {filteredProducts.map((p) => {
              const outOfStock = p.quantityOnHand <= 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  className={`pos-kv-prod-card ${outOfStock ? 'is-out' : ''}`}
                  onClick={() => onAddToCart(p)}
                  title={outOfStock ? 'Hết hàng' : `Thêm ${p.name}`}
                >
                  <div className="pos-kv-prod-thumb">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} />
                    ) : (
                      <Package size={22} />
                    )}
                    <span className={`pos-kv-prod-stock ${outOfStock ? 'is-out' : ''}`}>
                      {outOfStock ? 'Hết' : `${p.quantityOnHand}`}
                    </span>
                  </div>
                  <div className="pos-kv-prod-body">
                    <div className="pos-kv-prod-name">{p.name}</div>
                    <div className="pos-kv-prod-price">
                      {p.basePrice.toLocaleString('vi-VN')} đ
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="pos-kv-catalog-empty">
            Không tìm thấy sản phẩm phù hợp
          </div>
        )}
      </div>

      {/* Thanh chuyển sang thanh toán cố định đáy */}
      <div className="pos-kv-catalog-footer">
        <div className="pos-kv-catalog-total">
          <span>Tổng tiền ({totalItemQuantity})</span>
          <b>{finalAmount.toLocaleString('vi-VN')} đ</b>
        </div>
        <button
          type="button"
          className="pos-kv-catalog-pay-btn"
          onClick={onProceedToPayment}
        >
          <span>Thanh toán</span>
          <ArrowRight size={15} />
        </button>
      </div>

      {/* Drawer bộ lọc trượt từ bên phải */}
      {isFilterOpen && (
        <div
          className="pos-kv-filter-backdrop"
          onClick={() => setIsFilterOpen(false)}
        >
          <aside
            className="pos-kv-filter-drawer"
            onClick={(e) => e.stopPropagation()}
            aria-label="Bộ lọc sản phẩm"
          >
            <div className="pos-kv-filter-drawer-head">
              <h3>Bộ lọc sản phẩm</h3>
              <button
                type="button"
                className="pos-kv-filter-close"
                onClick={() => setIsFilterOpen(false)}
                aria-label="Đóng bộ lọc"
              >
                <X size={18} />
              </button>
            </div>

            <div className="pos-kv-filter-drawer-body">
              {/* Nhóm hàng / Loại hàng */}
              <div className="pos-kv-filter-section">
                <div className="pos-kv-filter-section-title">
                  <button
                    type="button"
                    className="pos-kv-filter-collapse-btn"
                    onClick={() => toggleSection('category')}
                  >
                    {openSections.category ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>Loại hàng</span>
                  </button>
                  {selectedCategories.length > 0 && (
                    <button
                      type="button"
                      className="pos-kv-filter-clear-link"
                      onClick={() => setSelectedCategories([])}
                    >
                      Bỏ chọn ({selectedCategories.length})
                    </button>
                  )}
                </div>
                {openSections.category && (
                  <div className="pos-kv-filter-check-list">
                    {categoryList.map((cat) => {
                      const checked = selectedCategories.includes(cat.name);
                      return (
                        <label key={cat.name} className="pos-kv-filter-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCategory(cat.name)}
                          />
                          <span className="pos-kv-filter-check-label">{cat.name}</span>
                          <span className="pos-kv-filter-check-count">{cat.count}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Tình trạng tồn kho */}
              <div className="pos-kv-filter-section">
                <div className="pos-kv-filter-section-title">
                  <button
                    type="button"
                    className="pos-kv-filter-collapse-btn"
                    onClick={() => toggleSection('stock')}
                  >
                    {openSections.stock ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>Tình trạng tồn kho</span>
                  </button>
                </div>
                {openSections.stock && (
                  <div className="pos-kv-filter-radio-group">
                    {(
                      [
                        { value: 'all', label: 'Tất cả' },
                        { value: 'in_stock', label: 'Còn hàng' },
                        { value: 'out_of_stock', label: 'Hết hàng' },
                      ] as const
                    ).map((opt) => (
                      <label key={opt.value} className="pos-kv-filter-check">
                        <input
                          type="radio"
                          name="pos-catalog-stock"
                          checked={stockFilter === opt.value}
                          onChange={() => setStockFilter(opt.value)}
                        />
                        <span className="pos-kv-filter-check-label">{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Sắp xếp */}
              <div className="pos-kv-filter-section">
                <div className="pos-kv-filter-section-title">
                  <button
                    type="button"
                    className="pos-kv-filter-collapse-btn"
                    onClick={() => toggleSection('sort')}
                  >
                    {openSections.sort ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>Sắp xếp theo</span>
                  </button>
                </div>
                {openSections.sort && (
                  <div className="pos-kv-filter-radio-group">
                    {(
                      [
                        { value: 'default', label: 'Mặc định' },
                        { value: 'price_asc', label: 'Giá thấp đến cao' },
                        { value: 'price_desc', label: 'Giá cao đến thấp' },
                        { value: 'name_asc', label: 'Tên A → Z' },
                      ] as const
                    ).map((opt) => (
                      <label key={opt.value} className="pos-kv-filter-check">
                        <input
                          type="radio"
                          name="pos-catalog-sort"
                          checked={sortBy === opt.value}
                          onChange={() => setSortBy(opt.value)}
                        />
                        <span className="pos-kv-filter-check-label">{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pos-kv-filter-drawer-foot">
              <button
                type="button"
                className="pos-kv-filter-reset-btn"
                onClick={handleResetFilters}
              >
                Đặt lại
              </button>
              <button
                type="button"
                className="pos-kv-filter-apply-btn"
                onClick={() => setIsFilterOpen(false)}
              >
                Xem {filteredProducts.length} sản phẩm
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
