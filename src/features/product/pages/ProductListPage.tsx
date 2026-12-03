import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { productApi } from '../api/productApi';
import { storeProductApi } from '../api/storeProductApi';
import {
  Plus,
  Folder,
  Layers,
  Loader2,
  ArrowRightLeft,
  Edit3,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  Ban,
  Package,
  Factory,
} from 'lucide-react';
import type { ProductItem, Category, UomConversion } from '../types';
import { categoryApi } from '../api/categoryApi';
import { CategoryModal } from '../components/CategoryModal';
import { ProductFormModal } from '../components/ProductFormModal';
import { ManufacturedProductFormModal } from '../components/ManufacturedProductFormModal';
import type { ComponentProductOption } from '../components/ProductComponentsSection';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { ProductDeleteConfirmModal } from '../components/ProductDeleteConfirmModal';
import { ProductImportModal } from '../components/ProductImportModal';
import {
  MasterProductFilterBar,
  type MasterProductFilterValues,
  type MasterProductSuggestionSource,
} from '../components/MasterProductFilterBar';
import { MasterProductTable } from '../components/MasterProductTable';
import {
  BranchProductMappingDialog,
  type SelectedMappingProduct,
} from '../components/BranchProductMappingDialog';
import { NotificationModal } from '../../../components/common';
import { useAuthStore } from '../../../stores/useAuthStore';
import { useBranchScope } from '../../../hooks/useBranchScope';
import { AdminToast, type ToastState } from '../../admin/components';
import '../../purchase-order/purchase-order.css';
import '../../supplier/supplier.css';
import '../product.css';

const DEFAULT_PRODUCT_FILTERS: MasterProductFilterValues = {
  skus: [],
  names: [],
  barcodes: [],
  categoryId: 'ALL',
  statusFilter: 'ALL',
};

// Hàm chuẩn hóa tiếng Việt loại bỏ dấu thanh & ký tự đặc biệt phục vụ tìm kiếm thông minh
const removeVietnameseTones = (str?: string | null): string => {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
};

export const ProductListPage: React.FC = () => {
  // State
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pageIndex, setPageIndex] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [excelBusy, setExcelBusy] = useState<boolean>(false);
  const [isBranchMappingOpen, setIsBranchMappingOpen] = useState<boolean>(false);

  // RBAC switch (StoreOwner vs Staff) for BR-SEC-01 verification
  const currentUser = useAuthStore((state) => state.user);
  const { scopedBranchId, topbarBranch } = useBranchScope();
  const isOwnerRole = (role?: string | null) =>
    role === 'STORE_OWNER' || role === 'ADMIN';
  const initialRole: 'StoreOwner' | 'Cashier' =
    isOwnerRole(currentUser?.role) ? 'StoreOwner' : 'Cashier';
  const [userRole, setUserRole] = useState<'StoreOwner' | 'Cashier'>(initialRole);

  // Sync role if auth state changes
  useEffect(() => {
    setUserRole(isOwnerRole(currentUser?.role) ? 'StoreOwner' : 'Cashier');
  }, [currentUser?.role]);

  // Filter state (chip-token — layout giống Sản phẩm theo NCC)
  const [appliedFilters, setAppliedFilters] =
    useState<MasterProductFilterValues>(DEFAULT_PRODUCT_FILTERS);
  /** Nguồn gợi ý filter — toàn bộ SP, không phụ thuộc trang bảng */
  const [suggestionProducts, setSuggestionProducts] = useState<MasterProductSuggestionSource[]>([]);
  const [componentProducts, setComponentProducts] = useState<ComponentProductOption[]>([]);

  // 1. Tải danh mục thực tế từ backend
  const fetchCategories = useCallback(async () => {
    try {
      const catList = await categoryApi.getCategories();
      const mapped: Category[] = catList.map((c) => ({
        id: c.id,
        code: c.code || c.categoryCode || '',
        name: c.name,
        description: c.description,
        productCount: c.productCount ?? 0,
        depth: 0,
      }));
      setCategories(mapped);
    } catch (err) {
      console.error('Lỗi khi tải danh mục từ backend:', err);
    }
  }, []);

  const fetchSuggestionProducts = useCallback(async () => {
    try {
      const all = await productApi.getAllProducts(
        scopedBranchId ? { branchId: scopedBranchId } : undefined
      );
      setSuggestionProducts(
        all.map((p) => ({
          id: p.id,
          productCode: p.productCode || (p as { sku?: string }).sku || p.barcode || '',
          productName: p.name || (p as { productName?: string }).productName || '',
          barcode: p.barcode || '',
        }))
      );
      setComponentProducts(
        all.map((p) => ({
          id: p.id,
          productCode: p.productCode || (p as { sku?: string }).sku || p.barcode || '',
          productName: p.name || (p as { productName?: string }).productName || '',
          barcode: p.barcode || '',
          baseUnit: p.baseUnit || (p as { unitName?: string }).unitName || 'Cái',
          costPrice: p.costPrice != null ? Number(p.costPrice) : 0,
          sellingPrice: p.sellingPrice ?? (p as { basePrice?: number }).basePrice ?? 0,
          isRawMaterial: Boolean(p.isRawMaterial),
          sellRawByWeight: Boolean(p.sellRawByWeight),
        }))
      );
    } catch (err) {
      console.error('Lỗi khi tải danh sách gợi ý filter sản phẩm:', err);
    }
  }, [scopedBranchId]);

  useEffect(() => {
    fetchCategories();
    void fetchSuggestionProducts();
  }, [fetchCategories, fetchSuggestionProducts]);

  // 2. Tải danh sách sản phẩm thực tế từ backend
  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await productApi.getProductsPaged({
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        pageIndex,
        pageSize,
        skus: appliedFilters.skus.length > 0 ? appliedFilters.skus : undefined,
        names: appliedFilters.names.length > 0 ? appliedFilters.names : undefined,
        barcodes: appliedFilters.barcodes.length > 0 ? appliedFilters.barcodes : undefined,
        categoryId:
          appliedFilters.categoryId !== 'ALL' ? appliedFilters.categoryId : undefined,
        categoryIds:
          appliedFilters.categoryId !== 'ALL' ? [appliedFilters.categoryId] : undefined,
        status:
          appliedFilters.statusFilter !== 'ALL' ? appliedFilters.statusFilter : undefined,
      });
      if (res && res.items) {
        const mapped: ProductItem[] = await Promise.all(
          res.items.map(async (p) => {
            const rawUnitPrices = (p as any).unitPrices as Array<{
              id?: string;
              unitName: string;
              conversionRate: number;
              price: number;
              barcode?: string | null;
              isBaseUnit?: boolean;
              isPurchaseUnit?: boolean;
            }> | undefined;
            let uomConversions: UomConversion[] = (p as any).uomConversions || [];
            let isBaseUnitPurchaseUnit: boolean | undefined = p.isBaseUnitPurchaseUnit;
            let purchaseUnit: string | undefined = p.purchaseUnit ?? undefined;
            if (uomConversions.length === 0 && Array.isArray(rawUnitPrices)) {
              const baseRow = rawUnitPrices.find((u) => u.isBaseUnit);
              const purchaseRow = rawUnitPrices.find((u) => Boolean(u.isPurchaseUnit));
              if (purchaseRow) {
                isBaseUnitPurchaseUnit = Boolean(purchaseRow.isBaseUnit);
                purchaseUnit = purchaseRow.unitName;
              } else if (baseRow) {
                isBaseUnitPurchaseUnit = baseRow.isPurchaseUnit ?? true;
              }
              uomConversions = rawUnitPrices
                .filter((u) => !u.isBaseUnit)
                .sort((a, b) => (a.conversionRate || 1) - (b.conversionRate || 1))
                .map((u, idx) => ({
                  id: u.id || `${p.id}-u-${idx}`,
                  unitName: u.unitName,
                  conversionRate: u.conversionRate,
                  price: u.price,
                  barcode: u.barcode ?? undefined,
                  isPurchaseUnit: Boolean(u.isPurchaseUnit),
                }));
            } else if (uomConversions.length === 0 && !Array.isArray(rawUnitPrices) && p.id) {
              const isGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id);
              if (isGuid) {
                try {
                  const units = await productApi.getProductUnits(p.id);
                  if (units && units.length > 0) {
                    const baseRow = units.find((u) => u.isBaseUnit);
                    const purchaseRow = units.find((u) => Boolean(u.isPurchaseUnit));
                    if (purchaseRow) {
                      isBaseUnitPurchaseUnit = Boolean(purchaseRow.isBaseUnit);
                      purchaseUnit = purchaseRow.unitName;
                    } else if (baseRow) {
                      isBaseUnitPurchaseUnit = baseRow.isPurchaseUnit ?? true;
                    }
                    uomConversions = units
                      .filter((u) => !u.isBaseUnit)
                      .map((u) => ({
                        id: u.id,
                        unitName: u.unitName,
                        conversionRate: u.conversionRate,
                        price: u.price,
                        barcode: u.barcode ?? undefined,
                        isPurchaseUnit: Boolean(u.isPurchaseUnit),
                      }));
                  }
                } catch {
                  // ignore network or not found
                }
              }
            }
            return {
              id: p.id,
              productCode: p.productCode || (p as any).sku || p.barcode || 'SP000000',
              barcode: p.barcode || '',
              productName: p.name || (p as any).productName || '',
              categoryId: p.categoryId,
              categoryName: p.categoryName || 'Chung',
              baseUnit: p.baseUnit || (p as any).unitName || 'Cái',
              sellingPrice: p.sellingPrice ?? (p as any).basePrice ?? 0,
              costPrice: p.costPrice != null ? Number(p.costPrice) : null,
              minStock: p.minStock ?? 0,
              maxStock: p.maxStock ?? 1000,
              vatRate: p.vatRate ?? 0,
              onHand: 0,
              committed: 0,
              status: (p.status === 'Active' ? 'Active' : 'Discontinued') as 'Active' | 'Discontinued',
              createdAt: p.createdAt ? new Date(p.createdAt).toLocaleDateString('vi-VN') : '',
              rawCreatedAt: p.createdAt || '',
              updatedAt: p.updatedAt ? new Date(p.updatedAt).toLocaleDateString('vi-VN') : '',
              imageUrl: p.imageUrl ?? undefined,
              imageUrls: p.imageUrls || (p.imageUrl ? [p.imageUrl] : []),
              description: p.description ?? undefined,
              internalNote: p.internalNote ?? undefined,
              taxCategory: (p as any).taxCategory || 'STANDARD_1PCT',
              isFavorite: Boolean(p.isFavorite),
              hasBatches: Boolean(p.hasBatches),
              nearExpiryThresholdDays: p.nearExpiryThresholdDays ?? null,
              allowRepack: Boolean((p as { allowRepack?: boolean }).allowRepack),
              isRawMaterial: Boolean((p as { isRawMaterial?: boolean }).isRawMaterial),
              sellRawByWeight: p.sellRawByWeight ?? true,
              processedSellingPricePerKg:
                (p as { processedSellingPricePerKg?: number | null }).processedSellingPricePerKg ?? null,
              eligibleForVatReduction: Boolean((p as any).eligibleForVatReduction),
              isBaseUnitPurchaseUnit,
              purchaseUnit,
              uomConversions,
              comboComponents: Array.isArray((p as any).comboComponents) ? (p as any).comboComponents : [],
            };
          })
        );
        setProducts(mapped);
        setTotalCount(res.totalCount);
      } else {
        setProducts([]);
        setTotalCount(0);
      }
    } catch (err) {
      console.error('Lỗi khi tải danh sách sản phẩm qua axios:', err);
      setProducts([]);
      setTotalCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [scopedBranchId, pageIndex, pageSize, appliedFilters]);

  useEffect(() => {
    setPageIndex(1);
    setSelectedProductIds([]);
    setIsBulkEditMenuOpen(false);
  }, [scopedBranchId]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Modals state
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categoryToEdit, setCategoryToEdit] = useState<Category | null>(null);

  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<ProductItem | null>(null);
  const [isManufacturedModalOpen, setIsManufacturedModalOpen] = useState(false);
  const [manufacturedProductToEdit, setManufacturedProductToEdit] = useState<ProductItem | null>(null);

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Table selection & bulk modals
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [isBulkEditMenuOpen, setIsBulkEditMenuOpen] = useState<boolean>(false);
  const [isStatusSubmenuOpen, setIsStatusSubmenuOpen] = useState<boolean>(false);
  const bulkEditMenuRef = useRef<HTMLDivElement | null>(null);
  const [isAddProductMenuOpen, setIsAddProductMenuOpen] = useState<boolean>(false);
  const addProductMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isBulkEditMenuOpen) {
      setIsStatusSubmenuOpen(false);
      return;
    }
    const onOutside = (e: MouseEvent) => {
      if (bulkEditMenuRef.current && !bulkEditMenuRef.current.contains(e.target as Node)) {
        setIsBulkEditMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isBulkEditMenuOpen]);

  useEffect(() => {
    if (!isAddProductMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (addProductMenuRef.current && !addProductMenuRef.current.contains(e.target as Node)) {
        setIsAddProductMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAddProductMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isAddProductMenuOpen]);

  // Delete product modal states
  const [productToDelete, setProductToDelete] = useState<ProductItem | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  // Notification Modal (Success / Error alerts)
  const [notificationModal, setNotificationModal] = useState<{
    isOpen: boolean;
    type?: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string | React.ReactNode;
    itemCode?: string;
  } | null>(null);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3000);
  };

  // Category Actions

  const handleSaveCategory = async (
    name: string,
    id?: string,
    code?: string,
    description?: string
  ) => {
    try {
      if (id) {
        // Cập nhật nhóm hàng qua backend API
        const updatedDto = await categoryApi.updateCategory(id, {
          name,
          code,
          description,
        });
        setCategories((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                ...c,
                name: updatedDto.name,
                code: updatedDto.code || updatedDto.categoryCode || c.code,
                description: updatedDto.description,
              }
              : c
          )
        );
        showToast(`Đã cập nhật nhóm hàng: ${name}`);
      } else {
        // Tạo mới nhóm hàng trên backend API
        const createdDto = await categoryApi.createCategory({
          name,
          code,
          description,
        });
        const newCat: Category = {
          id: createdDto.id,
          code: createdDto.code || createdDto.categoryCode || '',
          name: createdDto.name,
          description: createdDto.description,
          productCount: createdDto.productCount ?? 0,
          depth: 0,
        };
        setCategories((prev) => [newCat, ...prev]);
        showToast(`Đã tạo nhóm hàng mới: ${createdDto.name} (${newCat.code})`);
      }
      // Làm mới danh mục và danh sách sản phẩm từ server
      await fetchCategories();
      fetchProducts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Có lỗi xảy ra khi lưu nhóm hàng.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const cat = categories.find((c) => c.id === id);
    if (!cat) return;
    try {
      await categoryApi.deleteCategory(id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setAppliedFilters((prev) => (prev.categoryId === id ? { ...prev, categoryId: 'ALL' } : prev));
      showToast(`Đã xóa nhóm hàng: ${cat.name}`);
      await fetchCategories();
      fetchProducts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể xóa nhóm hàng.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  // Product CRUD (kết nối trực tiếp Backend ProductsController & ProductUnitsController)
  const handleSaveProduct = async (
    data: Partial<ProductItem>,
    saveAndAddNew?: boolean,
    deletedUnitIds?: string[],
    overrideProductToEdit?: ProductItem | null
  ) => {
    const targetToEdit = overrideProductToEdit !== undefined ? overrideProductToEdit : productToEdit;
    try {
      if (targetToEdit) {
        if (scopedBranchId) {
          await storeProductApi.updateProduct(scopedBranchId, targetToEdit.id, {
            name: data.productName || targetToEdit.productName,
            retailPrice: data.sellingPrice ?? targetToEdit.sellingPrice,
            status: (data.status ?? targetToEdit.status) === 'Active' ? 'Active' : 'Inactive',
          });
        } else {
          // Cập nhật sản phẩm qua PUT /api/products/{id}
          await productApi.updateProduct(targetToEdit.id, {
            name: data.productName || targetToEdit.productName,
            categoryId: data.categoryId || targetToEdit.categoryId,
            sellingPrice: data.sellingPrice ?? targetToEdit.sellingPrice,
            barcode: data.barcode?.trim() || undefined,
            baseUnit: data.baseUnit?.trim() || targetToEdit.baseUnit || 'Cái',
            costPrice: data.costPrice,
            vatRate: data.vatRate ?? targetToEdit.vatRate ?? 0,
            status: data.status ?? targetToEdit.status,
            imageUrl: data.imageUrl,
            imageUrls: data.imageUrls || (data.imageUrl ? [data.imageUrl] : []),
            description: data.description,
            internalNote: data.internalNote,
            isFavorite: data.isFavorite ?? targetToEdit.isFavorite,
            hasBatches: data.hasBatches !== undefined ? data.hasBatches : Boolean(targetToEdit.hasBatches),
            nearExpiryThresholdDays:
              data.nearExpiryThresholdDays !== undefined
                ? data.nearExpiryThresholdDays
                : targetToEdit.nearExpiryThresholdDays ?? null,
            allowRepack: data.allowRepack !== undefined ? data.allowRepack : Boolean(targetToEdit.allowRepack),
            isRawMaterial: data.isRawMaterial !== undefined ? data.isRawMaterial : Boolean(targetToEdit.isRawMaterial),
            processedSellingPricePerKg:
              data.processedSellingPricePerKg !== undefined
                ? data.processedSellingPricePerKg
                : targetToEdit.processedSellingPricePerKg ?? null,
            eligibleForVatReduction: data.eligibleForVatReduction ?? targetToEdit.eligibleForVatReduction ?? false,
            taxCategory: data.taxCategory ?? targetToEdit.taxCategory ?? 'STANDARD_1PCT',
            sellRawByWeight: data.sellRawByWeight ?? targetToEdit.sellRawByWeight ?? true,
            isBaseUnitPurchaseUnit: data.isBaseUnitPurchaseUnit ?? targetToEdit.isBaseUnitPurchaseUnit,
          });
        }

        // 1. Xóa các đơn vị quy đổi đã bị người dùng gỡ bỏ qua DELETE /api/product-units/{id}
        if (deletedUnitIds && deletedUnitIds.length > 0) {
          for (const unitId of deletedUnitIds) {
            try {
              await productApi.deleteProductUnit(unitId);
            } catch (delErr) {
              console.warn(`Lỗi khi xóa đơn vị quy đổi ${unitId}:`, delErr);
            }
          }
        }

        // 2. Xử lý thêm mới hoặc cập nhật các đơn vị quy đổi
        if (data.uomConversions && data.uomConversions.length > 0) {
          const validUnits = data.uomConversions.filter((u) => u.unitName && u.unitName.trim() !== '');
          for (const uom of validUnits) {
            if (uom.id.startsWith('uom-')) {
              try {
                await productApi.createProductUnit(targetToEdit.id, {
                  unitName: uom.unitName,
                  conversionRate: uom.conversionRate,
                  price: uom.price,
                  barcode: uom.barcode?.trim() || null,
                  isBaseUnit: false,
                  isPurchaseUnit: Boolean(uom.isPurchaseUnit),
                });
              } catch (unitErr) {
                console.warn('Lỗi khi thêm đơn vị quy đổi:', unitErr);
              }
            } else {
              // Cập nhật đơn vị quy đổi hiện có qua PUT /api/product-units/{id}
              try {
                await productApi.updateProductUnit(uom.id, {
                  unitName: uom.unitName,
                  conversionRate: uom.conversionRate,
                  price: uom.price,
                  barcode: uom.barcode?.trim() || null,
                  isBaseUnit: false,
                  isPurchaseUnit: Boolean(uom.isPurchaseUnit),
                });
              } catch (unitErr) {
                console.warn(`Lỗi khi cập nhật đơn vị quy đổi ${uom.id}:`, unitErr);
              }
            }
          }
        }

        showToast(`Cập nhật hàng hóa "${data.productName}" thành công.`);
        setProducts((prev) =>
          prev.map((p) =>
            p.id === targetToEdit.id
              ? {
                  ...p,
                  ...data,
                  hasBatches: data.hasBatches !== undefined ? data.hasBatches : Boolean(p.hasBatches),
                  isFavorite: data.isFavorite !== undefined ? data.isFavorite : Boolean(p.isFavorite),
                }
              : p
          )
        );
        if (selectedProduct && selectedProduct.id === targetToEdit.id) {
          setSelectedProduct({
            ...selectedProduct,
            ...data,
            hasBatches: data.hasBatches !== undefined ? data.hasBatches : Boolean(selectedProduct.hasBatches),
          } as ProductItem);
        }
      } else {
        // Tạo mới sản phẩm trên Backend qua POST /api/products
        const created = await productApi.createProduct({
          name: data.productName!,
          categoryId: data.categoryId!,
          sellingPrice: data.sellingPrice || 0,
          productCode: data.productCode?.trim() || undefined,
          barcode: data.barcode?.trim() || undefined,
          baseUnit: data.baseUnit?.trim() || 'Cái',
          costPrice: data.costPrice,
          vatRate: data.vatRate ?? 0,
          imageUrl: data.imageUrl,
          imageUrls: data.imageUrls || (data.imageUrl ? [data.imageUrl] : []),
          description: data.description,
          internalNote: data.internalNote,
          isFavorite: data.isFavorite ?? false,
          status: data.status || 'Active',
          hasBatches: data.hasBatches ?? false,
          nearExpiryThresholdDays: data.nearExpiryThresholdDays ?? null,
          allowRepack: data.allowRepack ?? false,
          isRawMaterial: data.isRawMaterial ?? false,
          processedSellingPricePerKg: data.processedSellingPricePerKg ?? null,
          eligibleForVatReduction: data.eligibleForVatReduction ?? false,
          taxCategory: data.taxCategory ?? 'STANDARD_1PCT',
          sellRawByWeight: data.sellRawByWeight ?? true,
          isBaseUnitPurchaseUnit: data.isBaseUnitPurchaseUnit ?? true,
          comboComponents: data.comboComponents,
          productType: data.comboComponents?.length ? 'MANUFACTURED' : undefined,
        });

        // Thêm các đơn vị quy đổi cho sản phẩm vừa tạo qua POST /api/products/{id}/units
        if (data.uomConversions && data.uomConversions.length > 0) {
          const validUnits = data.uomConversions.filter((u) => u.unitName && u.unitName.trim() !== '');
          for (const uom of validUnits) {
            try {
              await productApi.createProductUnit(created.id, {
                unitName: uom.unitName.trim(),
                conversionRate: uom.conversionRate || 1,
                price: uom.price || 0,
                barcode: uom.barcode?.trim() || null,
                isBaseUnit: false,
                isPurchaseUnit: Boolean(uom.isPurchaseUnit),
              });
            } catch (unitErr: any) {
              console.warn('Lỗi khi thêm đơn vị quy đổi:', unitErr);
              showToast(`Lỗi khi tạo đơn vị tính "${uom.unitName}": ${unitErr?.message || 'Không thành công'}`, 'warning');
            }
          }
        }

        showToast(`Tạo mới hàng hóa "${created.name || data.productName}" thành công.`);
      }

      // Làm mới danh mục và danh sách sản phẩm từ backend
      await fetchCategories();
      await fetchProducts();
      await fetchSuggestionProducts();

      if (saveAndAddNew) {
        setProductToEdit(null);
      } else {
        setIsProductFormOpen(false);
        setProductToEdit(null);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Có lỗi xảy ra khi lưu hàng hóa.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleDeleteProduct = (product: ProductItem) => {
    setProductToDelete(product);
  };

  const handleConfirmSingleDelete = async () => {
    if (!productToDelete) return;
    setIsDeleting(true);
    try {
      await productApi.deleteProduct(productToDelete.id);
      showToast(`Đã xóa hàng hóa "${productToDelete.productName}" thành công.`);
      setNotificationModal({
        isOpen: true,
        type: 'success',
        title: 'Xóa hàng hóa thành công',
        message: `Đã xóa hàng hóa "${productToDelete.productName}" khỏi danh mục kinh doanh.`,
        itemCode: productToDelete.productCode,
      });
      if (selectedProduct?.id === productToDelete.id) {
        setIsDetailModalOpen(false);
        setSelectedProduct(null);
      }
      if (productToEdit?.id === productToDelete.id) {
        setIsProductFormOpen(false);
        setProductToEdit(null);
      }
      setSelectedProductIds((prev) => prev.filter((id) => id !== productToDelete.id));
      setProductToDelete(null);
      await fetchCategories();
      await fetchProducts();
      await fetchSuggestionProducts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Có lỗi xảy ra khi xóa hàng hóa.';
      showToast(msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedProductIds.length === 0) return;
    setIsDeleting(true);
    try {
      let successCount = 0;
      for (const id of selectedProductIds) {
        try {
          await productApi.deleteProduct(id);
          successCount++;
        } catch (delErr) {
          console.warn(`Lỗi khi xóa hàng hóa ${id}:`, delErr);
        }
      }
      showToast(`Đã xóa thành công ${successCount} hàng hóa đã chọn.`);
      setNotificationModal({
        isOpen: true,
        type: 'success',
        title: 'Xóa hàng hóa thành công',
        message: `Đã xóa thành công ${successCount} hàng hóa đã chọn khỏi danh mục kinh doanh.`,
      });
      setSelectedProductIds([]);
      setIsBulkDeleteOpen(false);
      if (selectedProduct && selectedProductIds.includes(selectedProduct.id)) {
        setIsDetailModalOpen(false);
        setSelectedProduct(null);
      }
      await fetchCategories();
      await fetchProducts();
      await fetchSuggestionProducts();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Có lỗi xảy ra khi xóa hàng hóa đã chọn.';
      showToast(msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleStatus = async (product: ProductItem) => {
    const nextStatus = product.status === 'Active' ? 'Discontinued' : 'Active';
    try {
      if (scopedBranchId) {
        await storeProductApi.toggleStatus(
          scopedBranchId,
          product.id,
          nextStatus === 'Active' ? 'Active' : 'Inactive'
        );
      } else {
        await productApi.updateProduct(product.id, {
          name: product.productName,
          categoryId: product.categoryId,
          sellingPrice: product.sellingPrice,
          barcode: product.barcode?.trim() || undefined,
          baseUnit: product.baseUnit || 'Cái',
          costPrice: product.costPrice,
          vatRate: product.vatRate ?? 0,
          status: nextStatus,
          imageUrl: product.imageUrl,
          imageUrls: product.imageUrls,
          description: product.description,
          internalNote: product.internalNote,
          isFavorite: product.isFavorite ?? false,
          hasBatches: product.hasBatches ?? false,
          nearExpiryThresholdDays: product.nearExpiryThresholdDays ?? null,
          allowRepack: product.allowRepack ?? false,
          isRawMaterial: product.isRawMaterial ?? false,
          processedSellingPricePerKg: product.processedSellingPricePerKg ?? null,
          eligibleForVatReduction: product.eligibleForVatReduction ?? false,
          taxCategory: product.taxCategory ?? 'STANDARD_1PCT',
          sellRawByWeight: product.sellRawByWeight ?? true,
          isBaseUnitPurchaseUnit: product.isBaseUnitPurchaseUnit,
        });
      }
      setProducts((current) =>
        current.map((item) => (item.id === product.id ? { ...item, status: nextStatus } : item))
      );
      if (selectedProduct?.id === product.id) {
        setSelectedProduct({ ...selectedProduct, status: nextStatus });
      }
    showToast(
      `Đã chuyển trạng thái sản phẩm sang: ${nextStatus === 'Active' ? 'Đang bán' : 'Ngừng kinh doanh'}`
    );
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể đổi trạng thái sản phẩm.', 'error');
    }
  };

  const handleToggleHasBatches = async (product: ProductItem, nextVal: boolean) => {
    try {
      await productApi.updateProduct(product.id, {
        name: product.productName,
        categoryId: product.categoryId,
        sellingPrice: product.sellingPrice,
        barcode: product.barcode?.trim() || undefined,
        baseUnit: product.baseUnit?.trim() || 'Cái',
        costPrice: product.costPrice ?? undefined,
        vatRate: product.vatRate ?? 0,
        status: product.status,
        imageUrl: product.imageUrl,
        imageUrls: product.imageUrls || (product.imageUrl ? [product.imageUrl] : []),
        description: product.description,
        internalNote: product.internalNote,
        isFavorite: Boolean(product.isFavorite),
        hasBatches: nextVal,
        nearExpiryThresholdDays: product.nearExpiryThresholdDays ?? null,
        allowRepack: product.allowRepack ?? false,
        isRawMaterial: product.isRawMaterial ?? false,
        processedSellingPricePerKg: product.processedSellingPricePerKg ?? null,
        eligibleForVatReduction: Boolean(product.eligibleForVatReduction),
        taxCategory: product.taxCategory ?? 'STANDARD_1PCT',
        sellRawByWeight: product.sellRawByWeight ?? true,
        isBaseUnitPurchaseUnit: product.isBaseUnitPurchaseUnit,
      });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, hasBatches: nextVal } : p))
      );
      if (selectedProduct && selectedProduct.id === product.id) {
        setSelectedProduct({ ...selectedProduct, hasBatches: nextVal });
      }
      showToast(
        nextVal
          ? `Đã bật quản lý theo lô & HSD cho "${product.productName}"`
          : `Đã tắt quản lý theo lô & HSD cho "${product.productName}"`
      );
    } catch (err: any) {
      showToast(
        err?.response?.data?.message || err?.message || 'Không thể cập nhật trạng thái quản lý theo lô.',
        'error'
      );
    }
  };

  const handleDuplicateProduct = async (product: ProductItem) => {
    try {
      const created = await productApi.createProduct({
        name: `${product.productName} (Bản sao)`,
        categoryId: product.categoryId,
        sellingPrice: product.sellingPrice,
        baseUnit: product.baseUnit || 'Cái',
        costPrice: product.costPrice,
        vatRate: product.vatRate ?? 0,
        status: product.status,
        imageUrl: product.imageUrl,
        imageUrls: product.imageUrls,
        description: product.description,
        internalNote: product.internalNote,
        isFavorite: product.isFavorite ?? false,
        hasBatches: product.hasBatches ?? false,
        nearExpiryThresholdDays: product.nearExpiryThresholdDays ?? null,
        allowRepack: product.allowRepack ?? false,
        isRawMaterial: product.isRawMaterial ?? false,
        processedSellingPricePerKg: product.processedSellingPricePerKg ?? null,
        eligibleForVatReduction: product.eligibleForVatReduction ?? false,
        taxCategory: product.taxCategory ?? 'STANDARD_1PCT',
        sellRawByWeight: product.sellRawByWeight ?? true,
        isBaseUnitPurchaseUnit: product.isBaseUnitPurchaseUnit ?? true,
      });
      for (const unit of product.uomConversions || []) {
        await productApi.createProductUnit(created.id, {
          unitName: unit.unitName,
          conversionRate: unit.conversionRate,
          price: unit.price,
          barcode: null,
          isBaseUnit: false,
          isPurchaseUnit: unit.isPurchaseUnit ?? false,
        });
      }
      await fetchProducts();
      await fetchSuggestionProducts();
      showToast(`Đã sao chép thành công sản phẩm: ${created.name}`);
    setIsDetailModalOpen(false);
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể sao chép sản phẩm.', 'error');
    }
  };

  // Lọc client theo multi-token / status (API đã lọc 1 keyword + category)
  const filteredProducts = useMemo(() => {
    const skuTokens = appliedFilters.skus.map((s) => s.toLowerCase());
    const nameTokens = appliedFilters.names.map((s) => removeVietnameseTones(s));
    const barcodeTokens = appliedFilters.barcodes.map((s) => s.toLowerCase());

    return products
      .filter((item) => {
        if (appliedFilters.statusFilter !== 'ALL' && item.status !== appliedFilters.statusFilter) {
          return false;
        }
        if (skuTokens.length > 0) {
        const code = (item.productCode || '').toLowerCase();
          if (!skuTokens.some((t) => code.includes(t))) return false;
        }
        if (nameTokens.length > 0) {
          const name = removeVietnameseTones(item.productName || '');
          if (!nameTokens.some((t) => name.includes(t))) return false;
        }
        if (barcodeTokens.length > 0) {
        const barcode = (item.barcode || '').toLowerCase();
          const unitHit = item.uomConversions?.some((u) =>
            barcodeTokens.some((t) => (u.barcode || '').toLowerCase().includes(t))
          );
          if (!barcodeTokens.some((t) => barcode.includes(t)) && !unitHit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const codeCmp = (a.productCode || '').localeCompare(b.productCode || '', undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (codeCmp !== 0) return codeCmp;
        return (a.productName || '').localeCompare(b.productName || '', 'vi', { sensitivity: 'base' });
      });
  }, [products, appliedFilters]);



  const buildExcelApiFilter = () => {
    return {
      skus: appliedFilters.skus.length > 0 ? appliedFilters.skus : undefined,
      names: appliedFilters.names.length > 0 ? appliedFilters.names : undefined,
      barcodes: appliedFilters.barcodes.length > 0 ? appliedFilters.barcodes : undefined,
      categoryId: appliedFilters.categoryId !== 'ALL' ? appliedFilters.categoryId : undefined,
      categoryIds: appliedFilters.categoryId !== 'ALL' ? [appliedFilters.categoryId] : undefined,
      status: appliedFilters.statusFilter !== 'ALL' ? appliedFilters.statusFilter : undefined,
    };
  };

  const handleExport = async () => {
    setExcelBusy(true);
    try {
      const fileName = await productApi.exportProductsExcel(buildExcelApiFilter());
      showToast(`Đã xuất file Excel: ${fileName}`, 'success');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Không thể xuất file Excel.';
      showToast(message, 'error');
    } finally {
      setExcelBusy(false);
    }
  };

  const handleBulkChangeStatus = async (nextStatus: 'Active' | 'Discontinued') => {
    if (selectedProductIds.length === 0) return;
    const targets = products.filter((p) => selectedProductIds.includes(p.id));
    if (targets.length === 0) return;
    try {
      await Promise.all(
        targets.map((product) =>
          scopedBranchId
            ? storeProductApi.toggleStatus(
                scopedBranchId,
                product.id,
                nextStatus === 'Active' ? 'Active' : 'Inactive'
              )
            : productApi.updateProduct(product.id, {
                name: product.productName,
                categoryId: product.categoryId,
                sellingPrice: product.sellingPrice,
                barcode: product.barcode?.trim() || undefined,
                baseUnit: product.baseUnit || 'Cái',
                costPrice: product.costPrice,
                vatRate: product.vatRate ?? 0,
                status: nextStatus,
                imageUrl: product.imageUrl,
                imageUrls: product.imageUrls,
                description: product.description,
                internalNote: product.internalNote,
                isFavorite: product.isFavorite ?? false,
                hasBatches: product.hasBatches ?? false,
                nearExpiryThresholdDays: product.nearExpiryThresholdDays ?? null,
                allowRepack: product.allowRepack ?? false,
                isRawMaterial: product.isRawMaterial ?? false,
                processedSellingPricePerKg: product.processedSellingPricePerKg ?? null,
                eligibleForVatReduction: product.eligibleForVatReduction ?? false,
                taxCategory: product.taxCategory ?? 'STANDARD_1PCT',
                sellRawByWeight: product.sellRawByWeight ?? true,
                isBaseUnitPurchaseUnit: product.isBaseUnitPurchaseUnit,
              })
        )
      );
      setProducts((current) =>
        current.map((item) =>
          selectedProductIds.includes(item.id) ? { ...item, status: nextStatus } : item
        )
      );
      setSelectedProductIds([]);
      showToast(
        `Đã chuyển ${targets.length} sản phẩm sang trạng thái: ${nextStatus === 'Active' ? 'Đang bán' : 'Ngừng kinh doanh'}`
      );
    } catch (err: any) {
      showToast(err?.response?.data?.message || err?.message || 'Không thể cập nhật trạng thái hàng loạt.', 'error');
    }
  };

  const selectedProductsForMapping = useMemo<SelectedMappingProduct[]>(
    () =>
      products
        .filter((p) => selectedProductIds.includes(p.id))
        .map((p) => ({
          id: p.id,
          productCode: p.productCode,
          productName: p.productName,
          barcode: p.barcode,
          baseUnit: p.baseUnit,
          sellingPrice: p.sellingPrice,
          costPrice: p.costPrice,
          status: p.status,
        })),
    [products, selectedProductIds]
  );

  const handleExcelImported = async (result: { summary: { createCount: number; updateCount: number; errorCount: number } }) => {
    await fetchCategories();
    await fetchProducts();
    await fetchSuggestionProducts();
    const { createCount, updateCount, errorCount } = result.summary;
    showToast(
      `Import hoàn tất: +${createCount} mới, ${updateCount} cập nhật${errorCount > 0 ? `, ${errorCount} lỗi bỏ qua` : ''}.`,
      errorCount > 0 ? 'warning' : 'success'
    );
  };

                      return (
                        <div
      className="po-matrix-container"
                          style={{
        width: '100%',
        maxWidth: '100%',
        height: '100%',
        maxHeight: '100%',
                            display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
                              minWidth: 0,
        flex: 1,
                                overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      <div className="so-list-header">
        <div>
          <h1 className="so-list-title">
            <Layers size={22} color="var(--blue-primary, #0f766e)" />
            <span>Hàng hóa</span>
            {isLoading && (
              <Loader2 size={16} className="animate-spin" style={{ color: 'var(--blue-primary, #0f766e)' }} />
            )}
          </h1>
          </div>

        <div className="so-list-header-actions">
          {selectedProductIds.length > 0 && (
            <div ref={bulkEditMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="po-btn po-btn-secondary"
                onClick={() => setIsBulkEditMenuOpen((prev) => !prev)}
                style={{
                  borderColor: '#0066FF',
                  color: '#0066FF',
                  backgroundColor: '#F0F6FF',
                }}
              >
                <Edit3 size={14} />
                <span>Chỉnh sửa ({selectedProductIds.length})</span>
                <ChevronDown size={14} />
              </button>

              {isBulkEditMenuOpen && (
                <div
                  role="menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    zIndex: 600,
                    minWidth: 224,
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #DBE9FE',
                    borderRadius: 12,
                    boxShadow: '0 14px 34px rgba(0, 30, 90, 0.14)',
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  {isOwnerRole(currentUser?.role) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsBulkEditMenuOpen(false);
                        setIsBranchMappingOpen(true);
                      }}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#0f172a',
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        textAlign: 'left',
                      }}
                    >
                      <ArrowRightLeft size={14} color="#0f766e" />
                      <span>Gán sang chi nhánh</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    aria-expanded={isStatusSubmenuOpen}
                    onClick={() => setIsStatusSubmenuOpen((prev) => !prev)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: isStatusSubmenuOpen ? '#f0fdfa' : 'transparent',
                      color: isStatusSubmenuOpen ? '#0f766e' : '#0f172a',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <RefreshCw size={14} color="#0f766e" />
                      <span>Chuyển trạng thái</span>
                    </span>
                    {isStatusSubmenuOpen ? (
                      <ChevronDown size={14} color="#0f766e" />
                    ) : (
                      <ChevronRight size={14} color="#64748b" />
                    )}
                  </button>

                  {isStatusSubmenuOpen && (
                    <div
                      style={{
                        marginTop: 2,
                        marginLeft: 10,
                        paddingLeft: 8,
                        borderLeft: '2px solid #ccfbf1',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsBulkEditMenuOpen(false);
                          void handleBulkChangeStatus('Active');
                        }}
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: 7,
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: '#15803d',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          textAlign: 'left',
                        }}
                      >
                        <CheckCircle2 size={14} color="#16a34a" />
                        <span>Đang bán</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsBulkEditMenuOpen(false);
                          void handleBulkChangeStatus('Discontinued');
                        }}
                        style={{
                          width: '100%',
                          padding: '7px 10px',
                          borderRadius: 7,
                          border: 'none',
                          backgroundColor: 'transparent',
                          color: '#475569',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          textAlign: 'left',
                        }}
                      >
                        <Ban size={14} color="#64748b" />
                        <span>Ngừng kinh doanh</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <Link
            to="/store-owner/categories"
            className="po-btn po-btn-secondary"
            title="Quản lý nhóm hàng"
          >
            <Folder size={14} />
            <span>Nhóm hàng</span>
          </Link>
          <div ref={addProductMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="po-btn po-btn-primary"
              aria-haspopup="menu"
              aria-expanded={isAddProductMenuOpen}
              onClick={() => setIsAddProductMenuOpen((prev) => !prev)}
            >
              <Plus size={14} />
              <span>Thêm hàng hóa</span>
              <ChevronDown size={14} />
            </button>

            {isAddProductMenuOpen && (
              <div role="menu" className="product-add-dropdown-menu">
                <button
                  type="button"
                  role="menuitem"
                  className="product-add-dropdown-item"
                  onClick={() => {
                    setIsAddProductMenuOpen(false);
                    setProductToEdit(null);
                    setIsProductFormOpen(true);
                  }}
                >
                  <Package size={15} color="#0F766E" />
                  <span>Tạo hàng hóa</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="product-add-dropdown-item"
                  onClick={() => {
                    setIsAddProductMenuOpen(false);
                    setManufacturedProductToEdit(null);
                    setIsManufacturedModalOpen(true);
                  }}
                >
                  <Factory size={15} color="#0F766E" />
                  <span>Tạo hàng sản xuất</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isBranchMappingOpen && isOwnerRole(currentUser?.role) && selectedProductsForMapping.length > 0 && (
        <BranchProductMappingDialog
          initialSourceId={topbarBranch.id}
          activeBranchName={topbarBranch.name}
          selectedProducts={selectedProductsForMapping}
          onClose={() => setIsBranchMappingOpen(false)}
          onAssigned={() => {
            showToast('Đã gán sản phẩm sang chi nhánh đích (mặc định Ngừng bán, tồn 0, giá vốn 0 đ).');
            void fetchProducts();
          }}
        />
      )}

      <div style={{ flexShrink: 0, marginBottom: 8, minWidth: 0, maxWidth: '100%' }}>
        <MasterProductFilterBar
          initialValues={appliedFilters}
          products={products}
          suggestionProducts={suggestionProducts}
          categories={categories}
          onSearch={(values) => {
            setAppliedFilters(values);
            setPageIndex(1);
          }}
          onReset={() => {
            setAppliedFilters(DEFAULT_PRODUCT_FILTERS);
            setSelectedProductIds([]);
            setIsBulkEditMenuOpen(false);
            setPageIndex(1);
          }}
          onExport={handleExport}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          excelBusy={excelBusy}
        />
                          </div>

      {/* 2. Table — cùng cấu trúc header/body/footer với SP theo NCC */}
      <MasterProductTable
        products={filteredProducts}
        totalCount={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        userRole={userRole}
        isLoading={isLoading}
        selectedIds={selectedProductIds}
        onSelectionChange={setSelectedProductIds}
        onPageChange={(page) => setPageIndex(page)}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setPageIndex(1);
        }}
        onEdit={(prod) => {
          setIsDetailModalOpen(false);
          if (prod.comboComponents?.length) {
            setManufacturedProductToEdit(prod);
            setIsManufacturedModalOpen(true);
          } else {
            setProductToEdit(prod);
            setIsProductFormOpen(true);
          }
        }}
        onChangeStatus={(prod, nextStatus) => {
          if (prod.status !== nextStatus) {
            void handleToggleStatus(prod);
          }
        }}
        onOpenCreate={() => {
          setProductToEdit(null);
          setIsProductFormOpen(true);
        }}
      />

      {/* 3. Product Form Modal (Add / Edit Standard Product) */}
      <ProductFormModal
        isOpen={isProductFormOpen}
        productToEdit={productToEdit}
        categories={categories}
        onClose={() => setIsProductFormOpen(false)}
        onSave={handleSaveProduct}
        onOpenCreateCategoryModal={() => {
          setCategoryToEdit(null);
          setIsCategoryModalOpen(true);
        }}
        userRole={userRole}
      />

      {/* 3b. Manufactured Product Form Modal (Tạo / Sửa hàng sản xuất riêng biệt) */}
      <ManufacturedProductFormModal
        isOpen={isManufacturedModalOpen}
        productToEdit={manufacturedProductToEdit}
        categories={categories}
        availableProducts={
          componentProducts.length > 0
            ? componentProducts
            : products.map((p) => ({
                id: p.id,
                productCode: p.productCode,
                productName: p.productName,
                barcode: p.barcode,
                baseUnit: p.baseUnit,
                costPrice: p.costPrice ?? 0,
                sellingPrice: p.sellingPrice ?? 0,
                isRawMaterial: Boolean(p.isRawMaterial),
                sellRawByWeight: Boolean(p.sellRawByWeight),
              }))
        }
        onClose={() => {
          setIsManufacturedModalOpen(false);
          setManufacturedProductToEdit(null);
        }}
        onSave={async (data, deletedUnitIds) => {
          await handleSaveProduct(data, false, deletedUnitIds, manufacturedProductToEdit);
          setIsManufacturedModalOpen(false);
          setManufacturedProductToEdit(null);
        }}
        onOpenCreateCategoryModal={() => {
          setCategoryToEdit(null);
          setIsCategoryModalOpen(true);
        }}
        userRole={userRole}
      />

      {/* 4. Product Detail Modal */}
      <ProductDetailModal
        isOpen={isDetailModalOpen}
        product={selectedProduct}
        onClose={() => setIsDetailModalOpen(false)}
        onEdit={(prod) => {
          setIsDetailModalOpen(false);
          setProductToEdit(prod);
          setIsProductFormOpen(true);
        }}
        onDelete={handleDeleteProduct}
        onToggleStatus={handleToggleStatus}
        onToggleHasBatches={handleToggleHasBatches}
        onDuplicate={handleDuplicateProduct}
        userRole={userRole}
      />

      {/* 5. Product Delete Confirm Modal (Single) */}
      <ProductDeleteConfirmModal
        isOpen={Boolean(productToDelete)}
        onClose={() => setProductToDelete(null)}
        onConfirm={handleConfirmSingleDelete}
        productName={productToDelete?.productName}
        productCode={productToDelete?.productCode}
        isDeleting={isDeleting}
      />

      {/* 6. Product Delete Confirm Modal (Bulk) */}
      <ProductDeleteConfirmModal
        isOpen={isBulkDeleteOpen}
        onClose={() => setIsBulkDeleteOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        itemCount={selectedProductIds.length}
        isDeleting={isDeleting}
      />

      {/* 7. Category Modal (Placed last with high z-index to always render on top when opened from form modals) */}
      <CategoryModal
        isOpen={isCategoryModalOpen}
        categoryToEdit={categoryToEdit}
        existingCategories={categories}
        onClose={() => setIsCategoryModalOpen(false)}
        onSave={handleSaveCategory}
        onDelete={handleDeleteCategory}
      />

      {/* 8. Excel Import Modal (Tải mẫu + Xem trước + Ghi sổ Backend) */}
      <ProductImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImported={handleExcelImported}
      />

      {/* 9. Notification Modal (Success / Alert popup) */}
      {notificationModal && (
        <NotificationModal
          isOpen={notificationModal.isOpen}
          onClose={() => setNotificationModal(null)}
          type={notificationModal.type}
          title={notificationModal.title}
          message={notificationModal.message}
          itemCode={notificationModal.itemCode}
        />
      )}
    </div>
  );
};
