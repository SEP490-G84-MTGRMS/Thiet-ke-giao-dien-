import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CreateProductionOrderModal } from '../components/CreateProductionOrderModal';
import { productionApi } from '../api/productionApi';
import type { ProductResponse } from '../types';

vi.mock('../api/productionApi', () => ({
  productionApi: {
    createProductionOrder: vi.fn(),
  },
}));

const branches = [{ id: 'br-1', code: 'CN01', name: 'Chi nhánh Trung tâm' }];

const products: ProductResponse[] = [
  {
    id: 'raw-1',
    productCode: 'SP000016',
    barcode: '',
    name: 'Khay Xốp cỡ vừa',
    categoryId: 'cat-1',
    categoryName: 'Bao bì',
    baseUnit: 'cai',
    sellingPrice: 2000,
    costPrice: 1000,
    minStock: 10,
    maxStock: 500,
    status: 'Active',
    hasBatches: false,
    isFavorite: false,
    isRawMaterial: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'raw-2',
    productCode: 'SP000017',
    barcode: '',
    name: 'Dưa hấu táo mini Hàn Quốc',
    categoryId: 'cat-1',
    categoryName: 'Trái cây',
    baseUnit: 'kg',
    sellingPrice: 45000,
    costPrice: 30000,
    minStock: 5,
    maxStock: 100,
    status: 'Active',
    hasBatches: true,
    isFavorite: false,
    isRawMaterial: true,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'mfg-1',
    productCode: 'SP000099',
    barcode: '',
    name: 'Dưa hấu gọt sẵn khay',
    categoryId: 'cat-1',
    categoryName: 'Chế biến',
    baseUnit: 'Khay',
    sellingPrice: 35000,
    costPrice: 10000,
    minStock: 5,
    maxStock: 100,
    productType: 'MANUFACTURED',
    status: 'Active',
    hasBatches: false,
    isFavorite: false,
    comboComponents: [
      {
        id: 'c-1',
        productId: 'raw-1',
        productCode: 'SP000016',
        productName: 'Khay Xốp cỡ vừa',
        quantity: 1,
        costPrice: 1000,
      },
      {
        id: 'c-2',
        productId: 'raw-2',
        productCode: 'SP000017',
        productName: 'Dưa hấu táo mini Hàn Quốc',
        quantity: 0.3,
        costPrice: 30000,
      },
    ],
    createdAt: '2026-12-01T00:00:00Z',
  },
];

describe('CreateProductionOrderModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hiển thị bảng đối chiếu tồn kho và chặn xác nhận sản xuất khi nguyên liệu không đủ tồn', () => {
    render(
      <CreateProductionOrderModal
        isOpen={true}
        branches={branches}
        defaultBranchId="br-1"
        products={products}
        initialStockByProductId={{
          'raw-1': 0,
          'raw-2': 7.5,
          'mfg-1': 2,
        }}
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />
    );

    // Không còn dropdown Chi nhánh sản xuất trong modal
    expect(screen.queryByLabelText(/Chi nhánh sản xuất/i)).toBeNull();

    // Chọn sản phẩm sản xuất
    fireEvent.click(screen.getByText('Chọn sản phẩm sản xuất...'));
    fireEvent.click(screen.getByText('Dưa hấu gọt sẵn khay'));

    expect(screen.getByText('Bảng dự tính sử dụng nguyên liệu')).toBeDefined();
    expect(screen.queryByPlaceholderText('Thêm hàng thành phần...')).toBeNull();
    for (const col of ['Mã thành phần', 'Tên thành phần', 'Tồn kho', 'Sử dụng']) {
      expect(screen.getByRole('columnheader', { name: col })).toBeDefined();
    }
    expect(screen.queryByRole('columnheader', { name: /Định mức/i })).toBeNull();

    expect(screen.getByText('Khay Xốp cỡ vừa (cai)')).toBeDefined();
    expect(screen.getByText('Dưa hấu táo mini Hàn Quốc (kg)')).toBeDefined();
    expect(screen.getByText('7.500')).toBeDefined();
    expect(screen.getByText('0.300')).toBeDefined();
    expect(screen.getByRole('alert').textContent).toContain('Không đủ tồn kho');

    fireEvent.click(screen.getByText('Xác nhận sản xuất'));
    expect(screen.getByText(/Không đủ tồn kho nguyên liệu để sản xuất/)).toBeDefined();
    expect(productionApi.createProductionOrder).not.toHaveBeenCalled();
  });

  it('gọi API tạo phiếu sản xuất khi tất cả nguyên liệu đều đủ tồn kho', async () => {
    const onCreated = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    vi.mocked(productionApi.createProductionOrder).mockResolvedValueOnce({
      id: 'po-1',
      code: 'SX-20261203-001',
      productId: 'mfg-1',
      productCode: 'SP000099',
      productName: 'Dưa hấu gọt sẵn khay',
      baseUnit: 'Khay',
      branchId: 'br-1',
      branchName: 'Chi nhánh Trung tâm',
      quantity: 5,
      productStockBefore: 2,
      productStockAfter: 7,
      totalCost: 50000,
      status: 'Completed',
      createdBy: 'Chủ cửa hàng',
      createdAt: '2026-12-03T16:00:00Z',
      components: [],
    });

    render(
      <CreateProductionOrderModal
        isOpen={true}
        branches={branches}
        defaultBranchId="br-1"
        products={products}
        initialStockByProductId={{
          'raw-1': 10,
          'raw-2': 7.5,
          'mfg-1': 2,
        }}
        onClose={onClose}
        onCreated={onCreated}
      />
    );

    fireEvent.click(screen.getByText('Chọn sản phẩm sản xuất...'));
    fireEvent.click(screen.getByText('Dưa hấu gọt sẵn khay'));

    fireEvent.change(screen.getByLabelText(/Số lượng khi sản xuất/i), {
      target: { value: '5' },
    });

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByText('Xác nhận sản xuất'));

    await waitFor(() => {
      expect(productionApi.createProductionOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'mfg-1',
          branchId: 'br-1',
          quantity: 5,
          components: [
            expect.objectContaining({ productId: 'raw-1', perUnitQty: 1 }),
            expect.objectContaining({ productId: 'raw-2', perUnitQty: 0.3 }),
          ],
        })
      );
    });
    expect(onCreated).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
