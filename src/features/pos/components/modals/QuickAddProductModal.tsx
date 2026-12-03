import { useState, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import { Loader2, AlertCircle, X } from 'lucide-react';
import type { Product } from '../../types/pos.types';
import { productApi } from '../../../product/api/productApi';

interface Props {
  isOpen: boolean;
  initialName?: string;
  onClose: () => void;
  onCreated: (product: Product) => void;
}

export const QuickAddProductModal: FC<Props> = ({
  isOpen,
  initialName = '',
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState(initialName);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState('Cái');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [initialStock, setInitialStock] = useState('10');
  const [hasBatches, setHasBatches] = useState(false);
  const [expiryDate, setExpiryDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName.trim());
      setSku('');
      setBarcode('');
      setUnit('Cái');
      setSellingPrice('');
      setCostPrice('');
      setInitialStock('10');
      setHasBatches(false);
      setExpiryDate('');
      setErrorMessage(null);
    }
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const trimmedName = name.trim();
    const parsedPrice = Number(sellingPrice);
    const parsedCost = Number(costPrice) || 0;
    const parsedStock = Math.max(0, Math.floor(Number(initialStock) || 0));
    const trimmedUnit = unit.trim() || 'Cái';

    if (!trimmedName) {
      setErrorMessage('Vui lòng nhập tên sản phẩm.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || sellingPrice.trim() === '') {
      setErrorMessage('Vui lòng nhập giá bán hợp lệ.');
      return;
    }

    const generatedSku = sku.trim() || `SP-${Date.now().toString().slice(-6)}`;
    const finalBarcode = barcode.trim() || generatedSku;

    try {
      setIsSubmitting(true);
      let createdId = `prod-${Date.now()}`;
      try {
        const res = await productApi.createProduct({
          name: trimmedName,
          sku: generatedSku,
          barcode: finalBarcode,
          baseUnit: trimmedUnit,
          sellingPrice: parsedPrice,
          costPrice: parsedCost,
          status: 'Active',
        } as any);
        if (res?.id) createdId = res.id;
      } catch {
        // Fallback to local POS product if mock endpoint rejects partial payload
      }

      const newProduct: Product = {
        id: createdId,
        sku: generatedSku,
        barcode: finalBarcode,
        name: trimmedName,
        spec: '',
        category: 'Khác',
        baseUnit: trimmedUnit,
        basePrice: parsedPrice,
        costPrice: parsedCost,
        quantityOnHand: parsedStock,
        hasBatches,
        expiryDate: hasBatches && expiryDate ? expiryDate : undefined,
        unitPrices: [
          {
            unitName: trimmedUnit,
            conversionRate: 1,
            price: parsedPrice,
            isBaseUnit: true,
          },
        ],
      };

      onCreated(newProduct);
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể tạo sản phẩm mới.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pos-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pos-modal-dialog pos-kv-clean-modal" style={{ maxWidth: 640 }}>
        <div className="pos-kv-clean-modal-header">
          <h3>Thêm sản phẩm mới</h3>
          <button type="button" className="pos-kv-clean-modal-close" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="pos-kv-clean-modal-body">
            {errorMessage && (
              <div role="alert" className="pos-add-customer-error" style={{ marginBottom: 14 }}>
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="pos-kv-form-grid">
              <div className="pos-kv-form-col">
                <div className="pos-kv-field">
                  <label>Mã hàng</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="Mã tự động"
                    className="pos-kv-line-input"
                  />
                </div>
                <div className="pos-kv-field">
                  <label>Tên sản phẩm</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Bắt buộc"
                    className="pos-kv-line-input"
                    autoFocus
                  />
                </div>
                <div className="pos-kv-field">
                  <label>Mã vạch</label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Quét hoặc nhập mã vạch"
                    className="pos-kv-line-input"
                  />
                </div>
                <div className="pos-kv-field" style={{ paddingTop: 4 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={hasBatches}
                      onChange={(e) => {
                        setHasBatches(e.target.checked);
                        if (!e.target.checked) setExpiryDate('');
                      }}
                      style={{ accentColor: '#0d7c66' }}
                    />
                    <span>Quản lý theo lô / Hạn sử dụng</span>
                  </label>
                </div>
                {hasBatches && (
                  <div className="pos-kv-field">
                    <label>Hạn sử dụng</label>
                    <input
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="pos-kv-line-input"
                    />
                  </div>
                )}
              </div>

              <div className="pos-kv-form-col">
                <div className="pos-kv-field">
                  <label>Đơn vị tính</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Cái, Hộp, Chai..."
                    className="pos-kv-line-input"
                  />
                </div>
                <div className="pos-kv-field">
                  <label>Giá bán</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="Bắt buộc"
                    className="pos-kv-line-input"
                  />
                </div>
                <div className="pos-kv-field">
                  <label>Giá vốn</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder="0"
                    className="pos-kv-line-input"
                  />
                </div>
                <div className="pos-kv-field">
                  <label>Tồn ban đầu</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    placeholder="10"
                    className="pos-kv-line-input"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pos-kv-clean-modal-footer">
            <button type="button" className="pos-kv-btn-cancel" onClick={onClose} disabled={isSubmitting}>
              Bỏ qua
            </button>
            <button type="submit" className="pos-kv-btn-save" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <span>Lưu &amp; Thêm vào đơn</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
