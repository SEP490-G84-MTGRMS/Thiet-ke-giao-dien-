import { httpClient } from '../../../api/httpClient';
import type { ApiResponse } from '../../../api/types';
import type { PagedResult } from '../types';
import type {
  ProductionOrderItem,
  CreateProductionOrderPayload,
  ProductionOrderFilter,
} from '../types/production.types';

export const productionApi = {
  async getProductionOrders(
    filter: ProductionOrderFilter = {}
  ): Promise<PagedResult<ProductionOrderItem>> {
    const params: Record<string, any> = {
      PageIndex: filter.pageIndex ?? 1,
      PageSize: filter.pageSize ?? 20,
    };
    if (filter.searchTerm && filter.searchTerm.trim() !== '') {
      params.SearchTerm = filter.searchTerm.trim();
    }
    if (filter.branchId && filter.branchId !== 'ALL') {
      params.BranchId = filter.branchId;
    }

    const res = await httpClient.get<ApiResponse<PagedResult<ProductionOrderItem>>>('/productions', {
      params,
    });

    if (res.data?.success && res.data.data) {
      const data = res.data.data;
      const totalCount = data.totalCount ?? (data as any).totalItems ?? (data.items ? data.items.length : 0);
      const pageSize = data.pageSize ?? filter.pageSize ?? 20;
      const pageIndex = data.pageIndex ?? (data as any).page ?? filter.pageIndex ?? 1;
      const totalPages = data.totalPages ?? Math.max(1, Math.ceil(totalCount / pageSize));
      return {
        items: data.items ?? [],
        pageIndex,
        pageSize,
        totalCount,
        totalPages,
        hasPreviousPage: Boolean(data.hasPreviousPage ?? pageIndex > 1),
        hasNextPage: Boolean(data.hasNextPage ?? pageIndex < totalPages),
      };
    }

    return {
      items: [],
      pageIndex: 1,
      pageSize: filter.pageSize ?? 20,
      totalCount: 0,
      totalPages: 0,
      hasPreviousPage: false,
      hasNextPage: false,
    };
  },

  async createProductionOrder(
    payload: CreateProductionOrderPayload
  ): Promise<ProductionOrderItem> {
    const res = await httpClient.post<ApiResponse<ProductionOrderItem>>('/productions', payload);
    if (res.data?.success && res.data.data) {
      return res.data.data;
    }
    throw new Error(res.data?.message || 'Không thể tạo phiếu sản xuất.');
  },
};
