import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Trash2,
  AlertCircle,
  Camera,
  ChevronDown,
  Save,
  Search,
  Check,
  Folder,
  Plus,
  Loader2,
} from 'lucide-react';
import type { ProductItem, Category, ComboComponent, UomConversion } from '../types';
import { readFileAsDataUrl } from '../../../utils/imageFile';
import { productApi } from '../api/productApi';
import {
  ProductComponentsSection,
  type ComponentProductOption,
} from './ProductComponentsSection';

type FormUnitRow = {
  id: string;
  unitName: string;
  convertsToQty: number;
  sellingPrice: number;
  sellingPriceDirty?: boolean;
  isBaseUnit: boolean;
  isPurchaseUnit: boolean;
};

const newUnitRowId = () => `uom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const createUnitRow = (partial?: Partial<FormUnitRow>): FormUnitRow => ({
  id: newUnitRowId(),
  unitName: '',
  convertsToQty: 1,
  sellingPrice: 0,
  sellingPriceDirty: false,
  isBaseUnit: false,
  isPurchaseUnit: false,
  ...partial,
});

const thStyle: React.CSSProperties = { padding: '10px 10px', fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap' };
const tdStyle: React.CSSProperties = { padding: '8px 10px' };
const cellInputStyle: React.CSSProperties = { height: 34, padding: '6px 10px', fontSize: 13 };
const cellErrorStyle: React.CSSProperties = { color: '#DC2626', fontSize: 11, marginTop: 3 };

const sectionCardStyle: React.CSSProperties = {
  border: '1px solid #E2E8F0',
  borderRadius: 10,
  padding: '18px 20px',
  backgroundColor: '#FFFFFF',
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  color: '#0F172A',
  margin: '0 0 12px 0',
  paddingBottom: 8,
  borderBottom: '1px solid #F1F5F9',
};

const errorBorderStyle: React.CSSProperties = { borderColor: '#EF4444', boxShadow: '0 0 0 2px rgba(239, 68, 68, 0.12)' };

const formatCurrencyInput = (num: number): string => {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Math.round(num).toLocaleString('vi-VN');
};

const parseCurrencyInput = (raw: string): number => {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
};

const removeVietnameseTones = (str: string): string =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

const ToggleSwitch: React.FC<{
  checked: boolean;
  disabled?: boolean;
  label?: string;
  onChange: (next: boolean) => void;
}> = ({ checked, disabled, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-label={label}
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    style={{
      position: 'relative',
      width: 40,
      height: 22,
      flexShrink: 0,
      borderRadius: 6,
      border: 'none',
      padding: 0,
      background: checked ? '#0D9488' : '#CBD5E1',
      opacity: disabled ? 0.55 : 1,
      cursor: disabled ? 'not-allowed' : 'pointer',
      transition: 'background 0.15s ease',
    }}
  >
    <span
      style={{
        position: 'absolute',
        top: 3,
        left: checked ? 21 : 3,
        width: 16,
        height: 16,
        borderRadius: '50%',
        background: '#FFFFFF',
        boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
        transition: 'left 0.15s ease',
      }}
    />
  </button>
);

interface ManufacturedProductFormModalProps {
  isOpen: boolean;
  productToEdit?: ProductItem | null;
  categories: Category[];
  availableProducts: ComponentProductOption[];
  onClose: () => void;
  onSave: (product: Partial<ProductItem>, deletedUnitIds?: string[]) => Promise<void> | void;
  onOpenCreateCategoryModal: () => void;
  userRole?: string;
}

export const ManufacturedProductFormModal: React.FC<ManufacturedProductFormModalProps> = ({
  isOpen,
  productToEdit,
  categories,
  availableProducts,
  onClose,
  onSave,
  onOpenCreateCategoryModal,
}) => {
  const isEditing = Boolean(productToEdit);

  // 1. Thông tin chung
  const [productCode, setProductCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [productName, setProductName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [previewImageModalUrl, setPreviewImageModalUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Category searchable dropdown
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [categorySearchKeyword, setCategorySearchKeyword] = useState('');
  const categoryDropdownRef = useRef<HTMLDivElement>(null);

  // 2. Hàng thành phần
  const [components, setComponents] = useState<ComboComponent[]>([]);

  // 3. Đơn vị & giá (giống ProductFormModal, không có cột Giá vốn)
  const [unitRows, setUnitRows] = useState<FormUnitRow[]>([
    createUnitRow({ isBaseUnit: true, isPurchaseUnit: true }),
  ]);
  const [deletedUnitIds, setDeletedUnitIds] = useState<string[]>([]);
  const baseUnitInputRef = useRef<HTMLInputElement>(null);

  // Trạng thái kinh doanh & mô tả
  const [productStatus, setProductStatus] = useState<'Active' | 'Discontinued'>('Active');
  const [description, setDescription] = useState('');

  // Form states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [validationPopupMsg, setValidationPopupMsg] = useState('');

  useEffect(() => {
    if (!isCategoryDropdownOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(event.target as Node)) {
        setIsCategoryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isCategoryDropdownOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsCategoryDropdownOpen(false);
      setCategorySearchKeyword('');
      return;
    }

    if (productToEdit) {
      setProductCode(productToEdit.productCode || '');
      setBarcode(productToEdit.barcode || '');
      setProductName(productToEdit.productName || '');
      setCategoryId(productToEdit.categoryId || '');
      setImages(
        productToEdit.imageUrls && productToEdit.imageUrls.length > 0
          ? productToEdit.imageUrls
          : productToEdit.imageUrl
            ? [productToEdit.imageUrl]
            : []
      );
      setComponents(productToEdit.comboComponents || []);
      setDeletedUnitIds([]);

      const initialBase = createUnitRow({
        id: 'base',
        unitName: productToEdit.baseUnit || '',
        convertsToQty: 1,
        sellingPrice: productToEdit.sellingPrice ?? 0,
        isBaseUnit: true,
        isPurchaseUnit: productToEdit.isBaseUnitPurchaseUnit ?? true,
      });

      const initialExtras: FormUnitRow[] = (productToEdit.uomConversions || []).map((u) =>
        createUnitRow({
          id: u.id,
          unitName: u.unitName || '',
          convertsToQty: Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1,
          sellingPrice: u.price ?? 0,
          sellingPriceDirty: true,
          isBaseUnit: false,
          isPurchaseUnit: Boolean(u.isPurchaseUnit),
        })
      );
      setUnitRows([initialBase, ...initialExtras]);

      if (initialExtras.length === 0 && productToEdit.id) {
        const isGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productToEdit.id);
        if (isGuid) {
          productApi
            .getProductUnits(productToEdit.id)
            .then((units) => {
              if (!units || units.length === 0) return;
              const baseUnitApi = units.find((u) => u.isBaseUnit);
              const nonBase = units.filter((u) => !u.isBaseUnit);
              setUnitRows([
                createUnitRow({
                  id: baseUnitApi?.id || 'base',
                  unitName: baseUnitApi?.unitName || productToEdit.baseUnit || '',
                  convertsToQty: 1,
                  sellingPrice: baseUnitApi?.price ?? productToEdit.sellingPrice ?? 0,
                  isBaseUnit: true,
                  isPurchaseUnit: baseUnitApi?.isPurchaseUnit ?? true,
                }),
                ...nonBase.map((u) =>
                  createUnitRow({
                    id: u.id,
                    unitName: u.unitName || '',
                    convertsToQty: Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1,
                    sellingPrice: u.price ?? 0,
                    sellingPriceDirty: true,
                    isBaseUnit: false,
                    isPurchaseUnit: Boolean(u.isPurchaseUnit),
                  })
                ),
              ]);
            })
            .catch(() => {});
        }
      }

      setProductStatus(
        productToEdit.status === 'Discontinued' || productToEdit.status === 'Inactive'
          ? 'Discontinued'
          : 'Active'
      );
      setDescription((productToEdit.description || '').trim());
    } else {
      setProductCode('');
      setBarcode('');
      setProductName('');
      setCategoryId(categories[0]?.id || '');
      setImages([]);
      setComponents([]);
      setUnitRows([createUnitRow({ isBaseUnit: true, isPurchaseUnit: true })]);
      setDeletedUnitIds([]);
      setProductStatus('Active');
      setDescription('');
    }

    setIsSubmitting(false);
    setHasSubmitted(false);
    setValidationPopupMsg('');
    setPreviewImageModalUrl(null);
  }, [isOpen, productToEdit]);

  const prevCatCountRef = useRef(categories.length);
  useEffect(() => {
    if (categories.length > prevCatCountRef.current) {
      const latest = categories[categories.length - 1];
      if (latest) setCategoryId(latest.id);
    }
    prevCatCountRef.current = categories.length;
  }, [categories]);

  if (!isOpen) return null;

  const filteredCategories = categories.filter((c) => {
    const kw = categorySearchKeyword.trim().toLowerCase();
    if (!kw) return true;
    const kwNoTone = removeVietnameseTones(kw);
    return (
      c.name.toLowerCase().includes(kw) ||
      removeVietnameseTones(c.name).includes(kwNoTone) ||
      Boolean(
        c.code &&
          (c.code.toLowerCase().includes(kw) || removeVietnameseTones(c.code).includes(kwNoTone))
      )
    );
  });

  const selectedCategory = categories.find((c) => c.id === categoryId);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (images.length + files.length > 10) {
      setValidationPopupMsg('Tối đa 10 ảnh cho mỗi sản phẩm.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsUploadingImage(true);
    try {
      const nextUrls: string[] = [];
      for (const file of Array.from(files)) {
        if (!allowedTypes.has(file.type)) {
          setValidationPopupMsg('Chỉ hỗ trợ định dạng ảnh JPG, PNG, WEBP hoặc GIF.');
          continue;
        }
        if (file.size > 5 * 1024 * 1024) {
          setValidationPopupMsg(`Ảnh "${file.name}" vượt quá giới hạn 5MB.`);
          continue;
        }
        const dataUrl = await readFileAsDataUrl(file);
        nextUrls.push(dataUrl);
      }
      if (nextUrls.length > 0) {
        setImages((prev) => [...prev, ...nextUrls].slice(0, 10));
      }
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveImage = (idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSetMainImage = (idx: number) => {
    setImages((prev) => {
      if (idx <= 0 || idx >= prev.length) return prev;
      const target = prev[idx];
      return [target, ...prev.filter((_, i) => i !== idx)];
    });
  };

  const baseRow = unitRows.find((r) => r.isBaseUnit) ?? unitRows[0];
  const baseUnitName = baseRow?.unitName ?? '';
  const hasTransactions = Boolean(productToEdit?.hasTransactions);

  const handleAddUnitRow = () => {
    if (!baseUnitName.trim()) {
      setValidationPopupMsg('Vui lòng nhập tên đơn vị cơ bản trước khi thêm đơn vị quy đổi.');
      setTimeout(() => baseUnitInputRef.current?.focus(), 0);
      return;
    }
    const baseSelling = baseRow?.sellingPrice ?? 0;
    setUnitRows((prev) => [
      ...prev,
      createUnitRow({
        unitName: '',
        convertsToQty: 1,
        sellingPrice: baseSelling,
        sellingPriceDirty: false,
        isBaseUnit: false,
        isPurchaseUnit: false,
      }),
    ]);
  };

  const handleUpdateUnitRow = (
    id: string,
    field: keyof FormUnitRow,
    value: string | number | boolean
  ) => {
    const target = unitRows.find((r) => r.id === id);
    if (!target) return;

    if (target.isBaseUnit && field === 'sellingPrice') {
      const nextBaseSelling = Number(value) || 0;
      setUnitRows((prev) =>
        prev.map((r) => {
          if (r.id === id) return { ...r, sellingPrice: nextBaseSelling };
          if (!r.isBaseUnit && !r.sellingPriceDirty) {
            const qty = Number(r.convertsToQty) > 0 ? Number(r.convertsToQty) : 0;
            return { ...r, sellingPrice: Math.round(nextBaseSelling * qty) };
          }
          return r;
        })
      );
      return;
    }

    if (!target.isBaseUnit && field === 'convertsToQty') {
      const nextQty = Number(value) || 0;
      const currentBaseSelling = baseRow?.sellingPrice ?? 0;
      setUnitRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                convertsToQty: nextQty,
                ...(!r.sellingPriceDirty
                  ? { sellingPrice: Math.round(currentBaseSelling * nextQty) }
                  : {}),
              }
            : r
        )
      );
      return;
    }

    if (!target.isBaseUnit && field === 'sellingPrice') {
      setUnitRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, sellingPrice: Number(value) || 0, sellingPriceDirty: true }
            : r
        )
      );
      return;
    }

    setUnitRows((prev) =>
      prev.map((r) => (r.id === id ? ({ ...r, [field]: value } as FormUnitRow) : r))
    );
  };

  const handleRemoveUnitRow = (id: string) => {
    const removed = unitRows.find((r) => r.id === id);
    if (!removed || removed.isBaseUnit) return;
    if (!id.startsWith('uom-') && id !== 'base') {
      setDeletedUnitIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
    setUnitRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSubmit = async () => {
    setHasSubmitted(true);
    setValidationPopupMsg('');

    const trimmedCode = productCode.trim();
    const trimmedBarcode = barcode.trim();
    const trimmedName = productName.trim();
    const base = unitRows.find((r) => r.isBaseUnit) ?? unitRows[0];
    const trimmedUnit = (base?.unitName || '').trim();

    if (trimmedCode && (trimmedCode.length > 50 || /\s/.test(trimmedCode))) {
      setValidationPopupMsg('Mã hàng tối đa 50 ký tự và không chứa khoảng trắng.');
      return;
    }
    if (trimmedBarcode && (trimmedBarcode.length > 50 || /\s/.test(trimmedBarcode))) {
      setValidationPopupMsg('Mã vạch tối đa 50 ký tự và không chứa khoảng trắng.');
      return;
    }
    if (!trimmedName) {
      setValidationPopupMsg('Vui lòng nhập tên hàng sản xuất.');
      return;
    }
    if (trimmedName.length > 200) {
      setValidationPopupMsg('Tên hàng sản xuất không được vượt quá 200 ký tự.');
      return;
    }
    if (!categoryId) {
      setValidationPopupMsg('Vui lòng chọn nhóm hàng.');
      return;
    }
    if (!trimmedUnit) {
      setValidationPopupMsg('Vui lòng nhập tên đơn vị cơ bản.');
      return;
    }
    if (trimmedUnit.length > 30) {
      setValidationPopupMsg('Đơn vị tính không được vượt quá 30 ký tự.');
      return;
    }

    const seenUnitNames = new Set<string>();
    for (const row of unitRows) {
      const uName = (row.unitName || '').trim();
      if (!uName) {
        setValidationPopupMsg('Vui lòng nhập tên cho tất cả các đơn vị.');
        return;
      }
      if (uName.length > 30) {
        setValidationPopupMsg(`Tên đơn vị "${uName}" không được vượt quá 30 ký tự.`);
        return;
      }
      const lower = uName.toLowerCase();
      if (seenUnitNames.has(lower)) {
        setValidationPopupMsg(`Tên đơn vị "${uName}" bị trùng.`);
        return;
      }
      seenUnitNames.add(lower);
      if (!row.isBaseUnit && (!Number.isFinite(row.convertsToQty) || row.convertsToQty <= 0 || row.convertsToQty > 100_000)) {
        setValidationPopupMsg(`Đơn vị "${uName}": hệ số quy đổi phải lớn hơn 0 và không vượt quá 100.000.`);
        return;
      }
      if (row.sellingPrice < 0 || row.sellingPrice > 1_000_000_000) {
        setValidationPopupMsg(`Giá bán của đơn vị "${uName}" phải từ 0 đến 1.000.000.000 đ.`);
        return;
      }
    }

    if (description.trim().length > 1000) {
      setValidationPopupMsg('Mô tả / ghi chú không được vượt quá 1000 ký tự.');
      return;
    }

    const invalidComp = components.find((c) => !Number.isFinite(c.quantity) || c.quantity <= 0);
    if (invalidComp) {
      setValidationPopupMsg(`Số lượng của hàng thành phần "${invalidComp.productName}" phải lớn hơn 0.`);
      return;
    }

    const rawMaterialById = new Map(
      availableProducts.filter((p) => Boolean(p.isRawMaterial)).map((p) => [p.id, p])
    );
    const nonRawComp = components.find((c) => !rawMaterialById.has(c.productId));
    if (nonRawComp) {
      setValidationPopupMsg(
        `Hàng thành phần "${nonRawComp.productName}" không phải là hàng nguyên liệu. Chỉ được chọn sản phẩm thuộc loại hàng nguyên liệu.`
      );
      return;
    }

    const invalidDecimalComp = components.find((c) => {
      const opt = rawMaterialById.get(c.productId);
      return !opt?.sellRawByWeight && !Number.isInteger(c.quantity);
    });
    if (invalidDecimalComp) {
      setValidationPopupMsg(
        `Hàng thành phần "${invalidDecimalComp.productName}" không bật "Cho phép nhập số lượng thập phân" nên số lượng phải là số nguyên dương.`
      );
      return;
    }

    const computedCostPrice = Math.round(
      components.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.costPrice) || 0), 0)
    );

    const extras = unitRows.filter((r) => r.id !== base.id);
    const unitsToSave: UomConversion[] = extras.map((r) => ({
      id: r.id,
      unitName: r.unitName.trim(),
      conversionRate: r.convertsToQty > 0 ? r.convertsToQty : 1,
      barcode: '',
      price: r.sellingPrice || 0,
      productCode: trimmedCode || 'Mã tự động',
      isPurchaseUnit: Boolean(r.isPurchaseUnit),
    }));

    try {
      setIsSubmitting(true);

      const payload: Partial<ProductItem> = {
        productCode: trimmedCode || undefined,
        barcode: trimmedBarcode || undefined,
        productName: trimmedName,
        categoryId,
        categoryName: selectedCategory ? selectedCategory.name : 'Khác',
        imageUrl: images[0] || undefined,
        imageUrls: images,
        baseUnit: trimmedUnit,
        sellingPrice: base.sellingPrice,
        costPrice: computedCostPrice,
        status: productStatus,
        hasBatches: false,
        nearExpiryThresholdDays: null,
        allowRepack: false,
        isRawMaterial: false,
        sellRawByWeight: false,
        isBaseUnitPurchaseUnit: true,
        purchaseUnit: trimmedUnit,
        uomConversions: unitsToSave,
        description: description.trim() || undefined,
        comboComponents: components,
      };

      await onSave(payload, deletedUnitIds);
      onClose();
    } catch (err: any) {
      setValidationPopupMsg(err?.message || 'Có lỗi xảy ra khi lưu hàng sản xuất.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="custom-modal-backdrop">
      <div
        className="custom-modal-box"
        style={{
          maxWidth: 1160,
          width: '96vw',
          height: 'min(88vh, 900px)',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderRadius: 8,
        }}
      >
        {/* HEADER */}
        <div className="custom-modal-header" style={{ padding: '16px 24px', flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0F172A' }}>
              {isEditing
                ? `Chỉnh sửa hàng sản xuất - ${productToEdit?.productName}`
                : 'Thêm hàng sản xuất'}
            </h3>
          </div>
          <button
            type="button"
            className="custom-modal-close"
            onClick={onClose}
            disabled={isSubmitting}
            title="Đóng"
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}
        <div
          className="custom-modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            backgroundColor: '#F8FAFC',
          }}
        >
          {/* 1. THÔNG TIN CHUNG */}
          <div style={sectionCardStyle}>
            <h4 style={{ ...sectionTitleStyle, marginBottom: 16 }}>1. Thông tin chung</h4>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 280px',
                gap: 24,
                alignItems: 'start',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  {/* Mã hàng */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>Mã hàng</label>
                      {!isEditing && (
                        <span style={{ fontSize: 11, color: productCode.length > 50 ? '#DC2626' : '#94A3B8' }}>
                          {productCode.length}/50
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      className="filter-input"
                      placeholder="Mã tự động sinh"
                      value={productCode}
                      onChange={(e) => setProductCode(e.target.value)}
                      disabled={isEditing}
                      style={
                        isEditing
                          ? { backgroundColor: '#F1F5F9', cursor: 'not-allowed', color: '#64748B' }
                          : undefined
                      }
                    />
                  </div>

                  {/* Mã vạch */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>Mã vạch</label>
                      <span style={{ fontSize: 11, color: barcode.length > 50 ? '#DC2626' : '#94A3B8' }}>
                        {barcode.length}/50
                      </span>
                    </div>
                    <input
                      type="text"
                      className="filter-input"
                      placeholder="Nhập hoặc quét mã vạch"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                    />
                  </div>
                </div>

                {/* Tên hàng sản xuất */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>
                      Tên hàng sản xuất <span style={{ color: '#EF4444' }}>*</span>
                    </label>
                    <span style={{ fontSize: 11, color: productName.length > 200 ? '#DC2626' : '#94A3B8' }}>
                      {productName.length}/200
                    </span>
                  </div>
                  <input
                    type="text"
                    className="filter-input"
                    placeholder="Nhập tên hàng sản xuất (Bắt buộc)"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    style={hasSubmitted && !productName.trim() ? errorBorderStyle : undefined}
                  />
                </div>

                {/* Nhóm hàng */}
                <div ref={categoryDropdownRef} style={{ position: 'relative' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>
                      Nhóm hàng <span style={{ color: '#EF4444' }}>*</span>
                    </label>
                    <button
                      type="button"
                      onClick={onOpenCreateCategoryModal}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0F766E',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      + Tạo mới
                    </button>
                  </div>

                  <div
                    onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      minHeight: 38,
                      padding: '6px 12px',
                      background: '#FFFFFF',
                      border:
                        hasSubmitted && !categoryId
                          ? '1.5px solid #EF4444'
                          : isCategoryDropdownOpen
                            ? '1.5px solid #0D9488'
                            : '1px solid #CBD5E1',
                      borderRadius: 8,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                      <Folder size={16} color={selectedCategory ? '#0F766E' : '#94A3B8'} style={{ flexShrink: 0 }} />
                      {selectedCategory ? (
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            color: '#0F172A',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {selectedCategory.name}
                        </span>
                      ) : (
                        <span style={{ fontSize: 13, color: '#94A3B8' }}>Chọn nhóm hàng (Bắt buộc)...</span>
                      )}
                    </div>
                    <ChevronDown size={16} color="#64748B" />
                  </div>

                  {isCategoryDropdownOpen && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 60,
                        background: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        borderRadius: 10,
                        boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ padding: 8, borderBottom: '1px solid #F1F5F9', position: 'relative' }}>
                        <Search
                          size={14}
                          color="#94A3B8"
                          style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)' }}
                        />
                        <input
                          type="text"
                          value={categorySearchKeyword}
                          onChange={(e) => setCategorySearchKeyword(e.target.value)}
                          placeholder="Tìm nhóm hàng..."
                          style={{
                            width: '100%',
                            height: 32,
                            padding: '4px 10px 4px 30px',
                            border: '1px solid #E2E8F0',
                            borderRadius: 6,
                            fontSize: 12.5,
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                      <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                        {filteredCategories.length === 0 ? (
                          <div style={{ padding: 14, textAlign: 'center', fontSize: 12.5, color: '#64748B' }}>
                            Không tìm thấy nhóm hàng
                          </div>
                        ) : (
                          filteredCategories.map((c) => {
                            const isSelected = c.id === categoryId;
                            return (
                              <div
                                key={c.id}
                                onClick={() => {
                                  setCategoryId(c.id);
                                  setIsCategoryDropdownOpen(false);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '8px 12px',
                                  cursor: 'pointer',
                                  background: isSelected ? '#F0FDFA' : 'transparent',
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: 13,
                                    fontWeight: isSelected ? 600 : 400,
                                    color: isSelected ? '#0F766E' : '#1E293B',
                                  }}
                                >
                                  {c.name}
                                </span>
                                {isSelected && <Check size={15} color="#0D9488" />}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Cột phải: Ảnh sản phẩm */}
              <div
                style={{
                  border: '1px dashed #CBD5E1',
                  borderRadius: 10,
                  padding: 14,
                  backgroundColor: '#F8FAFC',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleImageUpload}
                />

                {isUploadingImage ? (
                  <div style={{ padding: '26px 0', display: 'flex', alignItems: 'center', gap: 8, color: '#0F766E', fontSize: 13 }}>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Đang tải ảnh...</span>
                  </div>
                ) : images.length > 0 ? (
                  <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <img
                      src={images[0]}
                      alt="Ảnh hàng sản xuất"
                      onClick={() => setPreviewImageModalUrl(images[0])}
                      style={{
                        width: '100%',
                        height: 120,
                        objectFit: 'cover',
                        borderRadius: 8,
                        cursor: 'pointer',
                        border: '1px solid #E2E8F0',
                      }}
                    />
                    <button
                      type="button"
                      className="btn-secondary-white"
                      style={{ padding: '4px 12px', fontSize: 12 }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Plus size={12} style={{ marginRight: 4 }} /> Thêm ảnh
                    </button>
                  </div>
                ) : (
                  <>
                    <Camera size={26} color="#475569" style={{ marginBottom: 8 }} />
                    <button
                      type="button"
                      className="btn-secondary-white"
                      style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      + Thêm ảnh
                    </button>
                    <span style={{ fontSize: 11, color: '#64748B' }}>(Tối đa 5MB)</span>
                  </>
                )}

                {images.length > 1 && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {images.map((img, idx) => (
                      <div
                        key={idx}
                        onClick={() => (idx === 0 ? setPreviewImageModalUrl(img) : handleSetMainImage(idx))}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 6,
                          overflow: 'hidden',
                          position: 'relative',
                          border: idx === 0 ? '2px solid #0D9488' : '1px solid #CBD5E1',
                          cursor: 'pointer',
                        }}
                      >
                        <img src={img} alt={`thumb-${idx}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveImage(idx);
                          }}
                          style={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            background: 'rgba(0,0,0,0.6)',
                            color: '#FFFFFF',
                            border: 'none',
                            fontSize: 10,
                            padding: '1px 4px',
                            cursor: 'pointer',
                          }}
                        >
                          &times;
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. HÀNG THÀNH PHẦN */}
          <ProductComponentsSection
            components={components}
            availableProducts={availableProducts}
            excludeProductId={productToEdit?.id}
            onChange={setComponents}
            disabled={isSubmitting}
          />

          {/* 3. ĐƠN VỊ & GIÁ */}
          <div style={sectionCardStyle}>
            <h4 style={sectionTitleStyle}>2. Đơn vị &amp; giá</h4>

            <div style={{ border: '1px solid #E2E8F0', borderRadius: 8, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', color: '#475569' }}>
                    <th style={{ ...thStyle, textAlign: 'left', minWidth: 165 }}>Đơn vị</th>
                    <th style={{ ...thStyle, textAlign: 'left', minWidth: 210 }}>Quy đổi</th>
                    <th style={{ ...thStyle, textAlign: 'right', width: 170, minWidth: 150 }}>
                      Giá bán <span style={{ color: '#EF4444' }}>*</span>
                    </th>
                    <th style={{ ...thStyle, width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {unitRows.map((row) => {
                    const lockBaseName = hasTransactions && row.isBaseUnit;
                    const showUnitNameErr = hasSubmitted && !row.unitName.trim();
                    const showConversionErr =
                      hasSubmitted && !row.isBaseUnit && (!Number.isFinite(row.convertsToQty) || row.convertsToQty <= 0);

                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid #F1F5F9', verticalAlign: 'top' }}>
                        <td style={tdStyle}>
                          <div
                            style={{
                              fontSize: 11.5,
                              lineHeight: '16px',
                              height: 16,
                              fontWeight: row.isBaseUnit ? 600 : 500,
                              color: row.isBaseUnit ? '#0F766E' : '#475569',
                              marginBottom: 4,
                            }}
                          >
                            {row.isBaseUnit ? 'Tên đơn vị cơ bản' : 'Tên đơn vị'}
                          </div>
                          <input
                            ref={row.isBaseUnit ? baseUnitInputRef : undefined}
                            type="text"
                            className="filter-input"
                            placeholder="Hộp, Khay, Lốc, Thùng..."
                            value={row.unitName}
                            disabled={lockBaseName}
                            title={lockBaseName ? 'Đã có giao dịch — không đổi tên đơn vị cơ bản' : undefined}
                            onChange={(e) => handleUpdateUnitRow(row.id, 'unitName', e.target.value)}
                            style={{
                              ...cellInputStyle,
                              width: '100%',
                              boxSizing: 'border-box',
                              ...(lockBaseName
                                ? { backgroundColor: '#F1F5F9', color: '#64748B', cursor: 'not-allowed' }
                                : {}),
                              ...(showUnitNameErr ? errorBorderStyle : {}),
                            }}
                          />
                          {showUnitNameErr && <div style={cellErrorStyle}>Vui lòng nhập tên đơn vị.</div>}
                        </td>

                        <td style={tdStyle}>
                          <div style={{ paddingTop: 20 }}>
                            {row.isBaseUnit ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                  type="text"
                                  className="filter-input"
                                  value="1"
                                  disabled
                                  readOnly
                                  title="Hệ số quy đổi của đơn vị cơ bản luôn là 1"
                                  style={{
                                    ...cellInputStyle,
                                    width: 64,
                                    textAlign: 'center',
                                    backgroundColor: '#F1F5F9',
                                    color: '#64748B',
                                    cursor: 'not-allowed',
                                  }}
                                />
                                <span style={{ color: '#94A3B8', fontSize: 12 }}>
                                  Đơn vị tồn kho (chuẩn = 1)
                                </span>
                              </div>
                            ) : (
                              <div>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    flexWrap: 'nowrap',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  <input
                                    type="number"
                                    className="filter-input"
                                    min={0.0001}
                                    step="any"
                                    placeholder="4"
                                    value={row.convertsToQty === 0 ? '' : row.convertsToQty}
                                    onChange={(e) =>
                                      handleUpdateUnitRow(
                                        row.id,
                                        'convertsToQty',
                                        e.target.value === '' ? 0 : Number(e.target.value)
                                      )
                                    }
                                    onFocus={(e) => e.target.select()}
                                    style={{
                                      ...cellInputStyle,
                                      width: 80,
                                      flexShrink: 0,
                                      textAlign: 'center',
                                      ...(showConversionErr ? errorBorderStyle : {}),
                                    }}
                                  />
                                  <span style={{ color: '#64748B', fontSize: 12.5, fontWeight: 500 }}>
                                    {baseUnitName.trim() || 'đơn vị cơ bản'}
                                  </span>
                                </div>
                                {showConversionErr && (
                                  <div style={cellErrorStyle}>Hệ số quy đổi phải lớn hơn 0.</div>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        <td style={tdStyle}>
                          <div style={{ paddingTop: 20 }}>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="filter-input"
                              placeholder="0"
                              value={formatCurrencyInput(row.sellingPrice)}
                              onChange={(e) =>
                                handleUpdateUnitRow(row.id, 'sellingPrice', parseCurrencyInput(e.target.value))
                              }
                              onFocus={(e) => e.target.select()}
                              style={{
                                ...cellInputStyle,
                                width: '100%',
                                boxSizing: 'border-box',
                                textAlign: 'right',
                                fontWeight: row.isBaseUnit ? 600 : 400,
                              }}
                            />
                          </div>
                        </td>

                        <td style={{ ...tdStyle, textAlign: 'center' }}>
                          {!row.isBaseUnit && (
                            <div style={{ paddingTop: 25, display: 'flex', justifyContent: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleRemoveUnitRow(row.id)}
                                title="Xóa đơn vị"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  color: '#64748B',
                                  padding: 4,
                                  display: 'inline-flex',
                                }}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <button
                type="button"
                onClick={handleAddUnitRow}
                title="Thêm đơn vị"
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0F766E',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '4px 0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Plus size={14} /> Thêm đơn vị
              </button>
            </div>
          </div>

          {/* 4. MÔ TẢ / GHI CHÚ */}
          <div style={sectionCardStyle}>
            <h4 style={sectionTitleStyle}>3. Mô tả / ghi chú</h4>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>Nội dung</label>
              <span style={{ fontSize: 11, color: description.length > 1000 ? '#DC2626' : '#94A3B8' }}>
                {description.length}/1000
              </span>
            </div>
            <textarea
              className="filter-input"
              rows={3}
              placeholder="Ghi chú công thức sản xuất, bảo quản hoặc hướng dẫn cho nhân viên..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        {/* FOOTER */}
        <div
          className="custom-modal-footer"
          style={{
            padding: '16px 28px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>
              {productStatus === 'Active' ? 'Đang bán' : 'Ngừng KD'}
            </span>
            <ToggleSwitch
              label="Trạng thái kinh doanh"
              checked={productStatus === 'Active'}
              disabled={isSubmitting}
              onChange={(next) => setProductStatus(next ? 'Active' : 'Discontinued')}
            />
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <button
              type="button"
              className="btn-secondary-white"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                borderRadius: 8,
                width: 120,
                height: 40,
                minHeight: 40,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Bỏ qua
            </button>
            <button
              type="button"
              className="btn-primary-teal"
              style={{
                borderRadius: 8,
                width: 120,
                height: 40,
                minHeight: 40,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
              disabled={isSubmitting}
              onClick={handleSubmit}
            >
              <Save size={16} />
              <span>{isSubmitting ? 'Đang lưu...' : isEditing ? 'Cập nhật' : 'Lưu'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox xem ảnh */}
      {previewImageModalUrl && (
        <div
          className="custom-modal-backdrop"
          style={{ zIndex: 10002, backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
          onClick={() => setPreviewImageModalUrl(null)}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              background: '#FFFFFF',
              borderRadius: 14,
              padding: 12,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewImageModalUrl}
              alt="Chi tiết ảnh"
              style={{ maxWidth: '82vw', maxHeight: '80vh', objectFit: 'contain', borderRadius: 8, display: 'block' }}
            />
          </div>
        </div>
      )}

      {/* Validation Alert Popup */}
      {validationPopupMsg && (
        <div
          className="custom-modal-backdrop"
          style={{ zIndex: 10001, backgroundColor: 'rgba(15, 23, 42, 0.65)' }}
          onClick={() => setValidationPopupMsg('')}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: 14,
              padding: '24px 28px',
              maxWidth: 420,
              width: '90%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: '#FEF2F2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
              }}
            >
              <AlertCircle size={28} color="#EF4444" />
            </div>
            <h4 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: '#0F172A' }}>
              Thông tin chưa hợp lệ
            </h4>
            <p style={{ margin: '0 0 20px', fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
              {validationPopupMsg}
            </p>
            <button
              type="button"
              className="btn-primary-teal"
              style={{ width: '100%', padding: '10px 16px', fontWeight: 600, fontSize: 14, borderRadius: 8, justifyContent: 'center' }}
              onClick={() => setValidationPopupMsg('')}
              autoFocus
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
