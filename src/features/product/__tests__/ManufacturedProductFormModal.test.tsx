import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ManufacturedProductFormModal } from '../components/ManufacturedProductFormModal';

vi.mock('../api/productApi', () => ({
  productApi: {
    getProductUnits: vi.fn().mockResolvedValue([]),
  },
}));

const sampleCategories = [
  { id: 'cat-1', code: 'TP', name: 'Thực phẩm chế biến', productCount: 0 },
];

const sampleComponents = [
  {
    id: 'raw-1',
    productCode: 'NL001',
    productName: 'Thịt heo xay',
    baseUnit: 'Kg',
    costPrice: 120000,
    sellingPrice: 150000,
    isRawMaterial: true,
  },
];

describe('ManufacturedProductFormModal', () => {
  it('cho phép thêm nhiều đơn vị tính, tự tính giá bán quy đổi và không chứa phần Số lượng sản xuất / Giá vốn / FEFO / Bán lẻ', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <ManufacturedProductFormModal
        isOpen={true}
        categories={sampleCategories}
        availableProducts={sampleComponents}
        onClose={onClose}
        onSave={onSave}
        onOpenCreateCategoryModal={vi.fn()}
      />
    );

    expect(screen.getByText('Thêm hàng sản xuất')).toBeDefined();
    expect(screen.queryByText('Giá vốn (đ)')).toBeNull();
    expect(screen.queryByText(/Bán & tồn kho/i)).toBeNull();
    expect(screen.queryByText(/Cho phép bán lẻ/i)).toBeNull();
    expect(screen.queryByLabelText('Số lượng khi sản xuất')).toBeNull();

    // Nhập tên hàng sản xuất
    fireEvent.change(screen.getByPlaceholderText('Nhập tên hàng sản xuất (Bắt buộc)'), {
      target: { value: 'Chả lụa nhà làm' },
    });

    // Nhập ĐVT cơ bản & giá bán
    const unitInputs = screen.getAllByPlaceholderText('Hộp, Khay, Lốc, Thùng...');
    fireEvent.change(unitInputs[0], { target: { value: 'Cây' } });

    const priceInputs = screen.getAllByPlaceholderText('0');
    fireEvent.change(priceInputs[0], { target: { value: '50000' } });

    // Thêm đơn vị quy đổi
    fireEvent.click(screen.getByText('Thêm đơn vị'));

    const updatedUnitInputs = screen.getAllByPlaceholderText('Hộp, Khay, Lốc, Thùng...');
    expect(updatedUnitInputs.length).toBe(2);
    fireEvent.change(updatedUnitInputs[1], { target: { value: 'Thùng' } });

    const qtyInput = screen.getByPlaceholderText('4');
    fireEvent.change(qtyInput, { target: { value: '10' } });

    const updatedPriceInputs = screen.getAllByPlaceholderText('0') as HTMLInputElement[];
    expect(updatedPriceInputs[1].value).toBe('500.000');

    fireEvent.click(screen.getByText('Lưu'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          productName: 'Chả lụa nhà làm',
          baseUnit: 'Cây',
          sellingPrice: 50000,
          uomConversions: [
            expect.objectContaining({
              unitName: 'Thùng',
              conversionRate: 10,
              price: 500000,
            }),
          ],
        }),
        []
      );
    });
  });
});
