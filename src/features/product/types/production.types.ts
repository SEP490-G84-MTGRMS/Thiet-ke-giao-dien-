export interface ProductionComponentUsage {
  productId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  perUnitQty: number;
  requiredQty: number;
  stockBefore: number;
  stockAfter: number;
  costPrice: number;
}

export interface ProductionOrderItem {
  id: string;
  code: string;
  productId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  branchId: string;
  branchName: string;
  quantity: number;
  productStockBefore: number;
  productStockAfter: number;
  totalCost: number;
  note?: string | null;
  status: 'Completed' | 'Cancelled';
  createdBy: string;
  createdAt: string;
  components: ProductionComponentUsage[];
}

export interface CreateProductionOrderPayload {
  productId: string;
  branchId: string;
  quantity: number;
  note?: string;
  components: Array<{
    productId: string;
    productCode?: string;
    productName?: string;
    baseUnit?: string;
    perUnitQty: number;
    costPrice?: number;
  }>;
}

export interface ProductionOrderFilter {
  searchTerm?: string;
  branchId?: string;
  pageIndex?: number;
  pageSize?: number;
}
