import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProductListPage } from '../pages/ProductListPage';
import { productApi } from '../api/productApi';
import { categoryApi } from '../api/categoryApi';
import { useAuthStore } from '../../../stores/useAuthStore';

vi.mock('../api/productApi', () => ({
  productApi: {
    getProductsPaged: vi.fn(),
    getProductUnits: vi.fn().mockResolvedValue([]),
    createProduct: vi.fn(),
    createProductUnit: vi.fn(),
    updateProduct: vi.fn(),
    updateProductUnit: vi.fn(),
    deleteProduct: vi.fn(),
    deleteProductUnit: vi.fn(),
  },
}));

vi.mock('../api/categoryApi', () => ({
  categoryApi: {
    getCategories: vi.fn(),
  },
}));

const mockSampleProduct = {
  id: 'p-1',
  productCode: 'SP000001',
  barcode: '8930000000001',
  name: 'Nước suối Aquafina 500ml',
  categoryId: 'cat-1',
  categoryName: 'Nước uống',
  baseUnit: 'Chai',
  sellingPrice: 5000,
  costPrice: 3500,
  minStock: 10,
  maxStock: 100,
  vatRate: 0,
  status: 'Active',
  hasBatches: false,
  isFavorite: false,
  createdAt: '2026-10-30T00:00:00Z',
};

describe('ProductListPage - Task T3 Server-side Table & Pagination Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'usr-1',
        email: 'owner@mtgrms.vn',
        fullName: 'Chủ Cửa Hàng',
        role: 'STORE_OWNER',
        tenantId: 'tenant_mt_mart_01',
      },
      token: 'mock-token',
      isAuthenticated: true,
    });
  });

  it('render thành công tiêu đề và gọi API lấy danh sách trang đầu tiên', async () => {
    (categoryApi.getCategories as any).mockResolvedValueOnce([
      {
        id: 'cat-1',
        categoryCode: 'CAT-01',
        name: 'Nước uống',
        productCount: 1,
      },
    ]);

    (productApi.getProductsPaged as any).mockResolvedValueOnce({
      items: [mockSampleProduct],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 45,
      totalPages: 3,
      hasPreviousPage: false,
      hasNextPage: true,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    // Kiểm tra header
    expect(screen.getByRole('heading', { level: 1, name: 'Hàng hóa' })).toBeDefined();

    // Chờ API hoàn thành và hiển thị trên bảng
    await waitFor(() => {
      expect(productApi.getProductsPaged).toHaveBeenCalledWith(
        expect.objectContaining({
          pageIndex: 1,
          pageSize: 20,
        })
      );
    });

    // Kiểm tra TablePagination component được hiển thị
    expect(screen.getByText(/Hiển thị/)).toBeDefined();
    expect(screen.getAllByText(/hàng hóa/).length).toBeGreaterThan(0);
  });
});

describe('ProductListPage - Task T6 BR-SEC-01 Phân quyền Giá vốn theo Vai trò', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Hiển thị cột "Giá vốn" và giá trị khi vai trò người dùng là STORE_OWNER / StoreOwner', async () => {
    useAuthStore.setState({
      user: {
        id: 'usr-owner',
        email: 'owner@mtgrms.vn',
        fullName: 'Chủ Cửa Hàng',
        role: 'STORE_OWNER',
        tenantId: 'tenant_mt_mart_01',
      },
      token: 'mock-token',
      isAuthenticated: true,
    });

    (categoryApi.getCategories as any).mockResolvedValueOnce([]);
    (productApi.getProductsPaged as any).mockResolvedValueOnce({
      items: [mockSampleProduct],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Nước suối Aquafina 500ml')).toBeDefined();
    });

    // Phải nhìn thấy header cột "Giá vốn"
    expect(screen.getByRole('columnheader', { name: 'Giá vốn' })).toBeDefined();
    // Phải nhìn thấy giá trị giá vốn formatted (3,500 đ hoặc 3.500 đ)
    const costPriceRegex = /3[.,]500/;
    expect(screen.getByText(costPriceRegex)).toBeDefined();
  });

  it('Ẩn hoàn toàn cột "Giá vốn" (cả th và td) khi vai trò người dùng là STAFF / Cashier', async () => {
    useAuthStore.setState({
      user: {
        id: 'usr-cashier',
        email: 'cashier@mtgrms.vn',
        fullName: 'Thu Ngân Quầy',
        role: 'STAFF',
        tenantId: 'tenant_mt_mart_01',
      },
      token: 'mock-token',
      isAuthenticated: true,
    });

    (categoryApi.getCategories as any).mockResolvedValueOnce([]);
    (productApi.getProductsPaged as any).mockResolvedValueOnce({
      items: [mockSampleProduct],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Nước suối Aquafina 500ml')).toBeDefined();
    });

    // KHÔNG được có header cột "Giá vốn" trong DOM
    expect(screen.queryByRole('columnheader', { name: 'Giá vốn' })).toBeNull();
    // KHÔNG được hiển thị giá trị giá vốn trong DOM
    const costPriceRegex = /3[.,]500/;
    expect(screen.queryByText(costPriceRegex)).toBeNull();
    // Vẫn hiển thị giá bán bình thường
    const sellingPriceRegex = /5[.,]000/;
    expect(screen.getByText(sellingPriceRegex)).toBeDefined();
  });

  it('hiển thị đồng thời đơn vị và giá bán theo từng đơn vị (REQ-07)', async () => {
    useAuthStore.setState({
      user: {
        id: 'usr-owner',
        email: 'owner@mtgrms.vn',
        fullName: 'Chủ Cửa Hàng',
        role: 'STORE_OWNER',
        tenantId: 'tenant_mt_mart_01',
      },
      token: 'mock-token',
      isAuthenticated: true,
    });

    const mockProductWithUnits = {
      ...mockSampleProduct,
      id: 'p-units',
      name: 'Nước ngọt Coca Cola 320ml',
      baseUnit: 'chai',
      sellingPrice: 10000,
      uomConversions: [
        {
          id: 'uom-coca-thung',
          unitName: 'thung',
          conversionRate: 24,
          price: 220000,
        },
      ],
    };

    (categoryApi.getCategories as any).mockResolvedValueOnce([]);
    (productApi.getProductsPaged as any).mockResolvedValueOnce({
      items: [mockProductWithUnits],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Nước ngọt Coca Cola 320ml')).toBeDefined();
    });

    expect(screen.getByText('chai')).toBeDefined();
    expect(screen.queryByText('thung')).toBeNull();
    expect(screen.getByText(/10[.,]000/)).toBeDefined();
    expect(screen.getByText(/220[.,]000/)).toBeDefined();
  });

  it('cập nhật hàng hóa và đồng bộ đơn vị tính qua API khi lưu chỉnh sửa (REQ-09)', async () => {
    const mockProductWithUnits = {
      ...mockSampleProduct,
      id: 'prod-update-1',
      name: 'Nước tăng lực Sting Dâu 330ml',
      uomConversions: [
        {
          id: 'guid-unit-sting-1',
          unitName: 'Lốc 6 lon',
          conversionRate: 6,
          barcode: '8930000000006',
          price: 58000,
        },
      ],
    };

    (categoryApi.getCategories as any).mockResolvedValue([]);
    (productApi.getProductsPaged as any).mockResolvedValue({
      items: [mockProductWithUnits],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });
    (productApi.updateProduct as any).mockResolvedValue({
      ...mockProductWithUnits,
      name: 'Nước tăng lực Sting Dâu 330ml (Mới)',
    });
    (productApi.deleteProductUnit as any).mockResolvedValue(undefined);
    (productApi.updateProductUnit as any).mockResolvedValue({
      id: 'guid-unit-sting-1',
      unitName: 'Lốc 6 lon',
      conversionRate: 6,
      price: 60000,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Nước tăng lực Sting Dâu 330ml')).toBeDefined();
    });

    fireEvent.click(screen.getByTitle('Chỉnh sửa hàng hóa'));

    // Modal ProductFormModal mở ra, kiểm tra ô tên sản phẩm
    await waitFor(() => {
      expect(screen.getByDisplayValue('Nước tăng lực Sting Dâu 330ml')).toBeDefined();
    });

    // Sửa tên sản phẩm
    const nameInput = screen.getByDisplayValue('Nước tăng lực Sting Dâu 330ml');
    fireEvent.change(nameInput, { target: { value: 'Nước tăng lực Sting Dâu 330ml (Mới)' } });

    // Click nút "Cập nhật"
    const updateBtn = screen.getByText('Cập nhật');
    fireEvent.click(updateBtn);

    // Xác minh productApi.updateProduct và productApi.updateProductUnit được gọi
    await waitFor(() => {
      expect(productApi.updateProduct).toHaveBeenCalledWith(
        'prod-update-1',
        expect.objectContaining({
          name: 'Nước tăng lực Sting Dâu 330ml (Mới)',
        })
      );
      expect(productApi.updateProductUnit).toHaveBeenCalledWith(
        'guid-unit-sting-1',
        expect.objectContaining({
          unitName: 'Lốc 6 lon',
          price: 58000,
        })
      );
    });
  });

  it('master catalog không cung cấp thao tác xóa hoặc chọn xóa hàng loạt', async () => {
    useAuthStore.setState({ user: { id: 'owner', email: 'owner@mtgrms.vn', fullName: 'Owner', role: 'STORE_OWNER', tenantId: 'tenant_mt_mart_01' }, isAuthenticated: true });
    vi.mocked(categoryApi.getCategories).mockResolvedValue([]);
    vi.mocked(productApi.getProductsPaged).mockResolvedValue({ items: [mockSampleProduct], pageIndex: 1, pageSize: 20, totalCount: 1, totalPages: 1, hasPreviousPage: false, hasNextPage: false });
    render(<MemoryRouter><ProductListPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(mockSampleProduct.name)).toBeDefined());
    expect(screen.queryByTitle('Xóa hàng hóa')).toBeNull();
    expect(screen.queryByText('Xóa đã chọn')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(productApi.deleteProduct).not.toHaveBeenCalled();
  });

  it('cập nhật thành công hasBatches khi chỉnh sửa sản phẩm', async () => {
    (categoryApi.getCategories as any).mockResolvedValue([
      { id: 'cat-1', name: 'Nước uống', productCount: 1 },
    ]);
    (productApi.getProductsPaged as any).mockResolvedValue({
      items: [mockSampleProduct],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });
    (productApi.updateProduct as any).mockResolvedValue({
      ...mockSampleProduct,
      hasBatches: true,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Nước suối Aquafina 500ml')).toBeDefined();
    });

    // Click vào dòng sản phẩm để mở modal chi tiết
    fireEvent.click(screen.getByTitle('Chỉnh sửa hàng hóa'));

    await waitFor(() => {
      expect(screen.getByRole('switch', { name: /Quản lý theo lô & hạn sử dụng/i })).toBeDefined();
    });

    const checkbox = screen.getByRole('switch', { name: /Quản lý theo lô & hạn sử dụng/i }) as HTMLInputElement;
    expect(checkbox.getAttribute('aria-checked')).toBe('false');

    // Click tickbox
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');

    // Bấm Cập nhật
    fireEvent.click(screen.getByText('Cập nhật'));

    // Kiểm tra API updateProduct được gọi với hasBatches: true
    await waitFor(() => {
      expect(productApi.updateProduct).toHaveBeenCalledWith(
        'p-1',
        expect.objectContaining({
          hasBatches: true,
        })
      );
    });
  });

  it('chỉ hiển thị đơn vị nhập ở cột Đơn vị ngay cả khi sản phẩm có nhiều đơn vị quy đổi', async () => {
    const multiUnitProduct = {
      ...mockSampleProduct,
      id: 'p-milo',
      productCode: 'SP000008',
      name: 'Sữa Milo 80ml',
      baseUnit: 'Hộp',
      sellingPrice: 10000,
      isBaseUnitPurchaseUnit: false,
      purchaseUnit: 'Thùng',
      unitPrices: [
        { id: 'u-1', productId: 'p-milo', unitName: 'Hộp', conversionRate: 1, price: 10000, isBaseUnit: true, isPurchaseUnit: false, createdAt: '' },
        { id: 'u-3', productId: 'p-milo', unitName: 'Thùng', conversionRate: 48, price: 420000, isBaseUnit: false, isPurchaseUnit: true, createdAt: '' },
        { id: 'u-2', productId: 'p-milo', unitName: 'Lốc', conversionRate: 4, price: 32000, isBaseUnit: false, isPurchaseUnit: false, createdAt: '' },
      ],
    };

    (categoryApi.getCategories as any).mockResolvedValueOnce([]);
    (productApi.getProductsPaged as any).mockResolvedValueOnce({
      items: [multiUnitProduct],
      pageIndex: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    });

    render(<MemoryRouter><ProductListPage /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText('Sữa Milo 80ml')).toBeDefined();
    });

    expect(screen.getByText('Thùng')).toBeDefined();
    expect(screen.queryByText('×4')).toBeNull();
    expect(screen.queryByText('×48')).toBeNull();
    expect(screen.queryByText('Lốc')).toBeNull();
  });
});
