import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Info,
  Store,
  X,
} from 'lucide-react';
import { branchManagementApi } from '../../../pages/store/api/branchManagementApi';
import { storeProductApi } from '../api/storeProductApi';
import './BranchProductMappingDialog.css';

const PAGE_SIZE = 100;

export interface SelectedMappingProduct {
  id: string;
  productCode: string;
  productName: string;
  barcode?: string;
  baseUnit?: string;
  sellingPrice: number;
  costPrice?: number | null;
  status?: string;
}

interface BasicFieldDraft {
  name: string;
  retailPrice: number;
}

async function readAllPages<T>(readPage: (page: number) => Promise<{ items: T[]; total: number }>) {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await readPage(page);
    items.push(...result.items);
    if (items.length >= result.total) return items;
    if (!result.items.length) throw new Error('Danh sách tải chưa đầy đủ.');
  }
}

function readCatalog(branchId: string) {
  return readAllPages((pageIndex) =>
    storeProductApi.getStoreProducts({
      storeId: branchId,
      pageIndex,
      pageSize: PAGE_SIZE,
      statusFilter: 'ALL',
      stockAlertFilter: 'ALL',
    })
  );
}

interface Props {
  initialSourceId?: string;
  activeBranchName?: string;
  selectedProducts?: SelectedMappingProduct[];
  onClose: () => void;
  onAssigned?: () => void;
}

export function BranchProductMappingDialog({
  initialSourceId = '',
  activeBranchName = '',
  selectedProducts,
  onClose,
  onAssigned,
}: Props) {
  const isSelectionMode = Boolean(selectedProducts && selectedProducts.length > 0);
  const [sourceChoice, setSourceChoice] = useState(initialSourceId);
  const [targetId, setTargetId] = useState('');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [selectionFilter, setSelectionFilter] = useState<'ALL' | 'CHECKED' | 'UNCHECKED'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'MISSING' | 'EXISTING'>('ALL');
  const [basicDrafts, setBasicDrafts] = useState<Record<string, BasicFieldDraft>>({});
  const [expandedEditIds, setExpandedEditIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const branches = useQuery({
    queryKey: ['product-mapping', 'branches'],
    queryFn: () =>
      readAllPages(async (pageIndex) => {
        const result = await branchManagementApi.getBranches({
          status: 'Active',
          pageIndex,
          pageSize: PAGE_SIZE,
        });
        if (!result.success || !result.data) throw new Error('Không thể tải danh sách chi nhánh.');
        return { items: result.data.items, total: result.data.totalItems };
      }),
  });

  const branchOptions = branches.data ?? [];
  const activeBranchObj = branchOptions.find((b) => b.id === sourceChoice);
  const displaySourceBranchName =
    activeBranchObj?.name || activeBranchName || (sourceChoice === 'ALL' ? 'Toàn hệ thống' : 'Chưa xác định');
  const sourceId =
    !isSelectionMode && branchOptions.some((branch) => branch.id === sourceChoice) ? sourceChoice : '';
  const hasTarget =
    Boolean(targetId) &&
    (isSelectionMode || targetId !== sourceId) &&
    branchOptions.some((branch) => branch.id === targetId);
  const targetBranchObj = branchOptions.find((b) => b.id === targetId);

  const source = useQuery({
    queryKey: ['product-mapping', 'catalog', sourceId],
    queryFn: () => readCatalog(sourceId),
    enabled: !isSelectionMode && Boolean(sourceId),
  });

  const target = useQuery({
    queryKey: ['product-mapping', 'target', targetId],
    queryFn: async () => {
      const [products, assignable] = await Promise.all([
        readCatalog(targetId),
        storeProductApi.getAssignableProducts(targetId),
      ]);
      return { products, assignable };
    },
    enabled: hasTarget,
  });

  const sourceItems = useMemo(() => {
    if (isSelectionMode && selectedProducts) {
      return selectedProducts.map((p) => ({
        productId: p.id,
        name: p.productName,
        sku: p.productCode,
        barcode: p.barcode || '',
        baseUnit: p.baseUnit || 'Cái',
        retailPrice: Number(p.sellingPrice ?? 0),
        status: p.status || 'Active',
      }));
    }
    return (source.data ?? []).map((p) => ({
      productId: p.productId,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      baseUnit: p.stockUnit || p.unit || 'Cái',
      retailPrice: Number(p.retailPrice ?? 0),
      status: p.status,
    }));
  }, [isSelectionMode, selectedProducts, source.data]);

  const sourceMap = useMemo(
    () => new Map(sourceItems.map((item) => [item.productId, item])),
    [sourceItems]
  );

  const targetProducts = useMemo(
    () => new Map(hasTarget ? target.data?.products.map((p) => [p.productId, p]) : undefined),
    [hasTarget, target.data]
  );

  const assignable = useMemo(
    () =>
      new Set(
        target.data?.assignable
          .filter((product) => !product.isAlreadyAssigned)
          .map((product) => product.id)
      ),
    [target.data]
  );

  const canOperate =
    hasTarget &&
    target.isSuccess &&
    !target.isFetching &&
    (isSelectionMode || (source.isSuccess && !source.isFetching));

  // Chỉ tự tick sẵn các SP CHƯA CÓ và đủ điều kiện gán (SP đã có tại CN đích không cho phép gán lại)
  useEffect(() => {
    if (!canOperate) return;
    const initialChecked = sourceItems
      .filter((item) => !targetProducts.has(item.productId) && assignable.has(item.productId))
      .map((item) => item.productId);
    setCheckedIds(new Set(initialChecked));
    setExpandedEditIds(new Set());
  }, [canOperate, targetId, sourceItems, targetProducts, assignable]);

  const pendingAssignIds = canOperate
    ? sourceItems
        .map((i) => i.productId)
        .filter((id) => checkedIds.has(id) && !targetProducts.has(id) && assignable.has(id))
    : [];

  const hasPendingActions = pendingAssignIds.length > 0;

  const summaryCounts = useMemo(() => {
    let existingCount = 0;
    let missingCount = 0;
    let checkedCount = 0;
    let uncheckedCount = 0;
    for (const item of sourceItems) {
      if (hasTarget && targetProducts.has(item.productId)) existingCount += 1;
      else missingCount += 1;
      if (checkedIds.has(item.productId)) checkedCount += 1;
      else uncheckedCount += 1;
    }
    return {
      total: sourceItems.length,
      existingCount,
      missingCount,
      checkedCount,
      uncheckedCount,
    };
  }, [sourceItems, hasTarget, targetProducts, checkedIds]);

  const visibleItems = useMemo(() => {
    return sourceItems.filter((item) => {
      const isExisting = targetProducts.has(item.productId);
      const isChecked = checkedIds.has(item.productId);
      if (hasTarget) {
        if (selectionFilter === 'CHECKED' && !isChecked) return false;
        if (selectionFilter === 'UNCHECKED' && isChecked) return false;
        if (statusFilter === 'EXISTING' && !isExisting) return false;
        if (statusFilter === 'MISSING' && isExisting) return false;
      }
      return true;
    });
  }, [sourceItems, targetProducts, checkedIds, hasTarget, selectionFilter, statusFilter]);

  const getDraft = (productId: string): BasicFieldDraft => {
    const existingDraft = basicDrafts[productId];
    if (existingDraft) return existingDraft;
    const dest = targetProducts.get(productId);
    if (dest) {
      return {
        name: dest.name || '',
        retailPrice: Number(dest.retailPrice ?? 0),
      };
    }
    const src = sourceMap.get(productId);
    return {
      name: src?.name || '',
      retailPrice: Number(src?.retailPrice ?? 0),
    };
  };

  const updateDraft = (productId: string, patch: Partial<BasicFieldDraft>) => {
    setBasicDrafts((prev) => ({
      ...prev,
      [productId]: {
        ...getDraft(productId),
        ...patch,
      },
    }));
  };

  const toggleInlineEdit = (productId: string) => {
    setExpandedEditIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const applyChanges = async () => {
    if (saving || !hasPendingActions) return;
    setSaving(true);
    setNotice(undefined);
    try {
      await storeProductApi.assignProducts({ storeId: targetId, productIds: pendingAssignIds });

      // Always initialize newly assigned products as Inactive, with source/edited selling price
      await Promise.all(
        pendingAssignIds.map((id) => {
          const src = sourceMap.get(id);
          const draft = getDraft(id);
          return storeProductApi.updateProduct(targetId, id, {
            name: draft.name.trim() || src?.name || '',
            retailPrice: Math.max(0, Number(draft.retailPrice) || 0),
            status: 'Inactive',
          });
        })
      );

      await target.refetch({ throwOnError: true });
      setExpandedEditIds(new Set());
      onAssigned?.();

      setNotice({
        text: `Đã gán ${pendingAssignIds.length} sản phẩm vào ${targetBranchObj?.name || 'chi nhánh đích'} (mặc định Ngừng bán, tồn 0, giá vốn 0 đ).`,
      });
    } catch {
      setNotice({
        text: 'Không thể gán sản phẩm sang chi nhánh đích. Vui lòng thử lại.',
        error: true,
      });
    } finally {
      setSaving(false);
    }
  };

  const loading =
    branches.isPending ||
    (!isSelectionMode && Boolean(sourceId) && source.isPending) ||
    (hasTarget && target.isFetching && !target.data);
  const loadError =
    branches.isError ||
    (!isSelectionMode && Boolean(sourceId) && source.isError) ||
    (hasTarget && target.isError);

  const submitButtonLabel = () => {
    if (saving) return 'Đang gán…';
    return `Gán sản phẩm${pendingAssignIds.length ? ` (${pendingAssignIds.length})` : ''}`;
  };

  return (
    <div
      className="branch-mapping-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-mapping-title"
        className="branch-mapping-dialog"
      >
        <header className="branch-mapping-header">
          <h2 id="branch-mapping-title">Gán sản phẩm sang chi nhánh</h2>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            aria-label="Đóng"
            onClick={onClose}
            disabled={saving}
          >
            <X size={17} />
          </button>
        </header>

        <div className="branch-mapping-branches">
          <div className="branch-mapping-field">
            <label htmlFor="branch-mapping-source-info">Chi nhánh đang chọn</label>
            {isSelectionMode ? (
              <div id="branch-mapping-source-info" className="branch-mapping-branch-readonly">
                <Store size={14} color="#0f766e" />
                <span>{displaySourceBranchName}</span>
              </div>
            ) : (
              <select
                id="branch-mapping-source-info"
                value={sourceId}
                disabled={saving || !branchOptions.length}
                onChange={(event) => {
                  const nextSource = event.target.value;
                  setSourceChoice(nextSource);
                  if (nextSource === targetId) setTargetId('');
                  setCheckedIds(new Set());
                  setNotice(undefined);
                }}
              >
                <option value="">Chọn chi nhánh nguồn</option>
                {branchOptions.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <span className="branch-mapping-header-arrow" aria-hidden="true">
            <ArrowRight size={18} />
          </span>

          <div className="branch-mapping-field">
            <label htmlFor="branch-mapping-target">Chi nhánh đích</label>
            <select
              id="branch-mapping-target"
              value={hasTarget ? targetId : ''}
              disabled={saving || !branchOptions.length || (!isSelectionMode && (!sourceId || branchOptions.length < 2))}
              onChange={(event) => {
                setTargetId(event.target.value);
                setCheckedIds(new Set());
                setSelectionFilter('ALL');
                setStatusFilter('ALL');
                setNotice(undefined);
              }}
            >
              <option value="">Chọn chi nhánh đích</option>
              {branchOptions
                .filter((branch) =>
                  sourceChoice && sourceChoice !== 'ALL'
                    ? branch.id !== sourceChoice
                    : isSelectionMode || branch.id !== sourceId
                )
                .map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* Bộ lọc chọn / bỏ chọn (trái) & trạng thái đối chiếu (phải) */}
        {hasTarget && (
          <div className="branch-mapping-toolbar">
            <select
              className="branch-mapping-filter-select"
              value={selectionFilter}
              onChange={(e) => setSelectionFilter(e.target.value as 'ALL' | 'CHECKED' | 'UNCHECKED')}
              aria-label="Lọc theo chọn và bỏ chọn"
            >
              <option value="ALL">Tất cả lựa chọn ({summaryCounts.total})</option>
              <option value="CHECKED">Đang chọn ({summaryCounts.checkedCount})</option>
              <option value="UNCHECKED">Đã bỏ chọn ({summaryCounts.uncheckedCount})</option>
            </select>

            <div className="branch-mapping-toolbar-right">
              <select
                className="branch-mapping-filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'MISSING' | 'EXISTING')}
                aria-label="Lọc trạng thái tại chi nhánh đích"
              >
                <option value="ALL">Tất cả trạng thái ({summaryCounts.total})</option>
                <option value="MISSING">Chưa có ({summaryCounts.missingCount})</option>
                <option value="EXISTING">Đã có ({summaryCounts.existingCount})</option>
              </select>
            </div>
          </div>
        )}

        {loadError || loading ? (
          <div className="branch-mapping-message">
            {loadError ? (
              <>
                <span role="alert">Không thể tải dữ liệu đối chiếu.</span>{' '}
                <button
                  type="button"
                  className="po-btn po-btn-secondary"
                  disabled={saving}
                  onClick={() => {
                    if (branches.isError) void branches.refetch();
                    if (!isSelectionMode && sourceId && source.isError) void source.refetch();
                    if (hasTarget && target.isError) void target.refetch();
                  }}
                >
                  Tải lại
                </button>
              </>
            ) : (
              <span role="status">Đang tải dữ liệu đối chiếu…</span>
            )}
          </div>
        ) : (
          <div className="branch-mapping-results">
            <div className="branch-mapping-columns branch-mapping-column-headings">
              <h3>{isSelectionMode ? `Sản phẩm đã chọn (${visibleItems.length})` : 'Sản phẩm tại nguồn'}</h3>
              <h3>
                Đối chiếu tại {targetBranchObj ? targetBranchObj.name : 'chi nhánh đích'}
              </h3>
            </div>
            {visibleItems.length > 0 ? (
              <ul className="branch-mapping-list" aria-label="Danh sách đối chiếu sản phẩm sang chi nhánh đích">
                {visibleItems.map((item) => {
                  const id = item.productId;
                  const destinationProduct = targetProducts.get(id);
                  const alreadyAssigned = Boolean(destinationProduct);
                  const eligible = assignable.has(id);
                  const checked = checkedIds.has(id);
                  const willAssign = hasTarget && checked && !alreadyAssigned && eligible;
                  const isExcludedMissing = hasTarget && !checked && !alreadyAssigned && eligible;
                  const canToggleCheckbox = canOperate && !alreadyAssigned && eligible;
                  const canEditRightCard = hasTarget && !saving && !alreadyAssigned && eligible && checked;
                  const draft = getDraft(id);
                  const isEditingInline = expandedEditIds.has(id) && canEditRightCard;

                  return (
                    <li key={id} className="branch-mapping-columns">
                      <label className={`branch-mapping-product ${isExcludedMissing ? 'is-excluded' : ''}`}>
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${item.name} (${item.sku})`}
                          checked={checked}
                          disabled={saving || !canToggleCheckbox}
                          onChange={(event) => {
                            const nextChecked = event.target.checked;
                            setCheckedIds((previous) => {
                              const next = new Set(previous);
                              if (nextChecked) next.add(id);
                              else next.delete(id);
                              return next;
                            });
                          }}
                        />
                        <span className="branch-mapping-product-info">
                          <span className="branch-mapping-name">{item.name}</span>
                          <small>
                            {item.sku} · Giá bán: {item.retailPrice.toLocaleString('vi-VN')} đ
                            {canOperate && alreadyAssigned && ' · Đã có tại CN đích (không gán lại)'}
                            {canOperate && !alreadyAssigned && !eligible && ' · Không khả dụng để gán'}
                          </small>
                        </span>
                      </label>

                      {willAssign && (
                        <ArrowRight className="branch-mapping-arrow" size={18} aria-hidden="true" />
                      )}

                      <div
                        className={`branch-mapping-product branch-mapping-preview ${canEditRightCard ? 'is-clickable' : ''} ${isEditingInline ? 'is-expanded' : ''} ${isExcludedMissing ? 'is-excluded-card' : ''}`}
                        onClick={() => {
                          if (canEditRightCard) toggleInlineEdit(id);
                        }}
                        title={
                          canEditRightCard
                            ? isEditingInline
                              ? 'Bấm để thu gọn khung chỉnh sửa'
                              : 'Bấm để chỉnh sửa thông tin cơ bản trước khi gán'
                            : undefined
                        }
                      >
                        {!hasTarget ? (
                          <span className="branch-mapping-placeholder">
                            Chọn chi nhánh đích để đối chiếu
                          </span>
                        ) : alreadyAssigned && destinationProduct ? (
                          <div className="branch-mapping-dest-wrap">
                            <div className="branch-mapping-dest-head">
                              <span className="branch-mapping-badge is-existing">
                                <CheckCircle2 size={12} />
                                Đã có
                              </span>
                              <span
                                className={`branch-mapping-status-tag ${destinationProduct.status === 'Active' ? 'is-active' : 'is-inactive'}`}
                              >
                                {destinationProduct.status === 'Active' ? 'Đang bán' : 'Ngừng bán'}
                              </span>
                              <span
                                className="branch-mapping-rule-info"
                                tabIndex={0}
                                aria-label="Sản phẩm đã có tại chi nhánh đích, không cho phép gán lại"
                                data-tooltip="Sản phẩm đã có tại chi nhánh đích — không cho phép gán lại và hệ thống sẽ không xóa sản phẩm bên đích."
                                title="Sản phẩm đã có tại chi nhánh đích — không cho phép gán lại và hệ thống sẽ không xóa sản phẩm bên đích."
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Info size={14} />
                              </span>
                            </div>

                            <div className="branch-mapping-dest-name">{destinationProduct.name}</div>
                            <div className="branch-mapping-dest-meta">
                              <span>
                                Giá bán: <b>{destinationProduct.retailPrice.toLocaleString('vi-VN')} đ</b>
                              </span>
                              <span>
                                · Tồn: {Number(destinationProduct.currentStock ?? 0).toLocaleString('vi-VN')}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="branch-mapping-dest-wrap">
                            <div className="branch-mapping-dest-head">
                              <span
                                className={`branch-mapping-badge is-missing ${isExcludedMissing ? 'is-dimmed' : ''}`}
                              >
                                <CircleDashed size={12} />
                                Chưa có
                              </span>
                              {eligible && (
                                <span
                                  className={`branch-mapping-status-tag is-inactive ${isExcludedMissing ? 'is-dimmed' : ''}`}
                                >
                                  Ngừng bán
                                </span>
                              )}
                              {!eligible ? (
                                <span className="branch-mapping-duplicate">Không đủ điều kiện gán</span>
                              ) : isExcludedMissing ? null : (
                                <ChevronRight
                                  size={15}
                                  className={`branch-mapping-chevron ${isEditingInline ? 'is-open' : ''}`}
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            {eligible && !isEditingInline && (
                              <div className={isExcludedMissing ? 'branch-mapping-struck' : undefined}>
                                <div className="branch-mapping-dest-name">{draft.name || item.name}</div>
                                <div className="branch-mapping-dest-meta">
                                  <span>
                                    Giá bán: <b>{draft.retailPrice.toLocaleString('vi-VN')} đ</b>
                                  </span>
                                  <span>· Giá vốn: 0 đ</span>
                                  <span>· Tồn: 0</span>
                                </div>
                              </div>
                            )}

                            {eligible && checked && isEditingInline && (
                              <div
                                className="branch-mapping-inline-editor"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <label className="branch-mapping-inline-full">
                                  <span>Tên sản phẩm</span>
                                  <input
                                    type="text"
                                    value={draft.name}
                                    onChange={(e) => updateDraft(id, { name: e.target.value })}
                                    placeholder="Nhập tên sản phẩm..."
                                  />
                                </label>
                                <label className="branch-mapping-inline-full">
                                  <span>Giá bán (đ)</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={500}
                                    value={draft.retailPrice}
                                    onChange={(e) =>
                                      updateDraft(id, {
                                        retailPrice: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    placeholder="Nhập giá bán tại chi nhánh đích..."
                                  />
                                </label>
                                <div className="branch-mapping-inline-defaults branch-mapping-inline-full">
                                  <span>
                                    Trạng thái: <b>Ngừng bán</b>
                                  </span>
                                  <span>
                                    Giá vốn: <b>0 đ</b>
                                  </span>
                                  <span>
                                    Tồn kho: <b>0</b>
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="branch-mapping-message">
                {selectionFilter !== 'ALL' || statusFilter !== 'ALL'
                  ? 'Không có sản phẩm phù hợp với bộ lọc đã chọn.'
                  : 'Chưa có sản phẩm để hiển thị.'}
              </p>
            )}
          </div>
        )}

        <footer className="branch-mapping-footer">
          <span role={notice?.error ? 'alert' : 'status'}>
            {notice?.text ??
              (hasTarget
                ? summaryCounts.missingCount === 0
                  ? `Tất cả ${summaryCounts.existingCount} sản phẩm đã có tại chi nhánh đích (không cho phép gán lại).`
                  : `Đã có ${summaryCounts.existingCount} SP (không gán lại) · Chưa có ${summaryCounts.missingCount} SP (tự động Ngừng bán, tồn 0, giá vốn 0 đ, mặc định lấy giá bán từ nguồn).`
                : 'Chọn chi nhánh đích để đối chiếu sản phẩm đã có / chưa có và gán nhanh.')}
          </span>
          <button
            type="button"
            className="po-btn po-btn-primary"
            onClick={() => void applyChanges()}
            disabled={saving || !hasPendingActions}
          >
            {submitButtonLabel()}
          </button>
        </footer>
      </div>
    </div>
  );
}
