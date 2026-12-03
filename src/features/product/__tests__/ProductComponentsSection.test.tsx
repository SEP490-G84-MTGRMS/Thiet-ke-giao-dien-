import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import {
  ProductComponentsSection,
  type ComponentProductOption,
} from '../components/ProductComponentsSection';
import type { ComboComponent } from '../types';

const sampleOptions: ComponentProductOption[] = [
  {
    id: 'p-1',
    productCode: 'SP0001',
    productName: 'Thịt heo xay',
    baseUnit: 'Kg',
    costPrice: 120000,
    sellingPrice: 150000,
    isRawMaterial: true,
    sellRawByWeight: true,
  },
  {
    id: 'p-2',
    productCode: 'SP0002',
    productName: 'Gia vị ướp',
    baseUnit: 'Gói',
    costPrice: 10000,
    sellingPrice: 15000,
    isRawMaterial: true,
    sellRawByWeight: false,
  },
  {
    id: 'p-3',
    productCode: 'SP0003',
    productName: 'Nước ngọt đóng chai',
    baseUnit: 'Chai',
    costPrice: 7000,
    sellingPrice: 10000,
    isRawMaterial: false,
  },
];

function Harness({ onApplyTotalCost }: { onApplyTotalCost?: (v: number) => void }) {
  const [items, setItems] = useState<ComboComponent[]>([]);
  return (
    <ProductComponentsSection
      components={items}
      availableProducts={sampleOptions}
      onChange={setItems}
      onApplyTotalCost={onApplyTotalCost}
    />
  );
}

describe('ProductComponentsSection', () => {
  it('hiển thị trạng thái trống và đủ 8 cột theo mẫu', () => {
    render(<Harness />);

    expect(screen.getByText('Hàng thành phần')).toBeDefined();
    expect(screen.getByPlaceholderText('Thêm hàng thành phần')).toBeDefined();
    expect(screen.getByText('Chưa có hàng thành phần')).toBeDefined();

    for (const col of [
      'STT',
      'Mã hàng',
      'Tên hàng thành phần',
      'Số lượng',
      'Giá vốn',
      'Tổng giá vốn',
      'Giá bán',
      'Tổng giá bán',
    ]) {
      expect(screen.getByRole('columnheader', { name: col })).toBeDefined();
    }
  });

  it('cho phép tìm kiếm, thêm thành phần, sửa số lượng, tính tổng và xóa', () => {
    const onApplyTotalCost = vi.fn();
    render(<Harness onApplyTotalCost={onApplyTotalCost} />);

    const searchInput = screen.getByPlaceholderText('Thêm hàng thành phần');
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'thit heo' } });

    fireEvent.click(screen.getByText('Thịt heo xay'));

    expect(screen.queryByText('Chưa có hàng thành phần')).toBeNull();
    expect(screen.getByText('SP0001')).toBeDefined();

    const qtyInput = screen.getByLabelText('Số lượng Thịt heo xay') as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: '2' } });

    expect(screen.getAllByText(/240[.,]000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/300[.,]000/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Áp dụng tổng giá vốn'));
    expect(onApplyTotalCost).toHaveBeenCalledWith(240000);

    fireEvent.click(screen.getByTitle('Xóa hàng thành phần'));
    expect(screen.getByText('Chưa có hàng thành phần')).toBeDefined();
  });

  it('chỉ hiển thị sản phẩm có isRawMaterial = true trong danh sách chọn hàng thành phần', () => {
    render(<Harness />);

    const searchInput = screen.getByPlaceholderText('Thêm hàng thành phần');
    fireEvent.focus(searchInput);

    expect(screen.getByText('Thịt heo xay')).toBeDefined();
    expect(screen.getByText('Gia vị ướp')).toBeDefined();
    expect(screen.queryByText('Nước ngọt đóng chai')).toBeNull();
  });

  it('chỉ cho phép nhập số lẻ (0,5 / 0.5) với sản phẩm bật Cho phép bán lẻ, chặn số lẻ với sản phẩm thường', () => {
    render(<Harness />);

    const searchInput = screen.getByPlaceholderText('Thêm hàng thành phần');
    fireEvent.focus(searchInput);
    fireEvent.click(screen.getByText('Thịt heo xay'));

    fireEvent.focus(searchInput);
    fireEvent.click(screen.getByText('Gia vị ướp'));

    // Thịt heo xay (sellRawByWeight: true) → cho nhập 0,5 và tính 0.5 * 120.000 = 60.000
    const meatQty = screen.getByLabelText('Số lượng Thịt heo xay') as HTMLInputElement;
    fireEvent.change(meatQty, { target: { value: '0,5' } });
    expect(meatQty.value).toBe('0,5');
    expect(screen.getAllByText(/60[.,]000/).length).toBeGreaterThan(0);

    // Gia vị ướp (sellRawByWeight: false) → chặn 0,5 (giữ nguyên giá trị 1)
    const spiceQty = screen.getByLabelText('Số lượng Gia vị ướp') as HTMLInputElement;
    fireEvent.change(spiceQty, { target: { value: '0,5' } });
    expect(spiceQty.value).toBe('1');
  });
});
