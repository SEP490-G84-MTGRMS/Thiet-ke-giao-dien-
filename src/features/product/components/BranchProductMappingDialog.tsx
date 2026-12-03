import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Pencil, X } from 'lucide-react';
import { branchManagementApi } from '../../../pages/store/api/branchManagementApi';
import { storeProductApi } from '../api/storeProductApi';
import type { StoreProductItem } from '../types/storeProduct.types';
import { EditStoreProductModal } from './EditStoreProductModal';
import './BranchProductMappingDialog.css';

const PAGE_SIZE = 100;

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
  return readAllPages((pageIndex) => storeProductApi.getStoreProducts({
    storeId: branchId,
    pageIndex,
    pageSize: PAGE_SIZE,
    statusFilter: 'ALL',
    stockAlertFilter: 'ALL',
  }));
}

interface Props {
  initialSourceId: string;
  onClose: () => void;
}

export function BranchProductMappingDialog({ initialSourceId, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [sourceChoice, setSourceChoice] = useState(initialSourceId);
  const [targetId, setTargetId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StoreProductItem | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const branches = useQuery({
    queryKey: ['product-mapping', 'branches'],
    queryFn: () => readAllPages(async (pageIndex) => {
      const result = await branchManagementApi.getBranches({ status: 'Active', pageIndex, pageSize: PAGE_SIZE });
      if (!result.success || !result.data) throw new Error('Không thể tải danh sách chi nhánh.');
      return { items: result.data.items, total: result.data.totalItems };
    }),
  });
  const branchOptions = branches.data ?? [];
  const sourceId = branchOptions.some((branch) => branch.id === sourceChoice) ? sourceChoice : '';
  const hasTarget = targetId !== sourceId && branchOptions.some((branch) => branch.id === targetId);
  const source = useQuery({
    queryKey: ['product-mapping', 'catalog', sourceId],
    queryFn: () => readCatalog(sourceId),
    enabled: Boolean(sourceId),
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
  const sourceProducts = new Map(source.data?.map((product) => [product.productId, product]));
  const targetProducts = new Map(hasTarget ? target.data?.products.map((product) => [product.productId, product]) : undefined);
  const rowIds = new Set([...sourceProducts.keys(), ...targetProducts.keys()]);
  const assignable = new Set(target.data?.assignable.filter((product) => !product.isAlreadyAssigned).map((product) => product.id));
  const canAssign = hasTarget && target.isSuccess && !target.isFetching && source.isSuccess && !source.isFetching;
  const pendingIds = canAssign
    ? [...selected].filter((id) => sourceProducts.has(id) && !targetProducts.has(id) && assignable.has(id))
    : [];

  const clearSelection = () => {
    setSelected(new Set());
    setNotice(undefined);
  };

  const assignSelected = async () => {
    if (saving || !pendingIds.length) return;
    setSaving(true);
    setNotice(undefined);
    let submitted = false;
    try {
      await storeProductApi.assignProducts({ storeId: targetId, productIds: pendingIds });
      submitted = true;
      const result = await target.refetch({ throwOnError: true });
      const assigned = new Set(result.data?.products.map((product) => product.productId));
      const remaining = pendingIds.filter((id) => !assigned.has(id));
      setSelected(new Set(remaining));
      setNotice(remaining.length
        ? { text: `Đã xác nhận ${pendingIds.length - remaining.length}/${pendingIds.length} sản phẩm tại chi nhánh đích.`, error: true }
        : { text: `Đã gán ${pendingIds.length} sản phẩm vào chi nhánh đích.` });
    } catch {
      setNotice({
        text: submitted
          ? 'Đã gửi yêu cầu gán. Hãy tải lại để xác nhận danh mục chi nhánh đích.'
          : 'Không thể gán sản phẩm. Vui lòng thử lại.',
        error: true,
      });
    } finally {
      setSaving(false);
    }
  };

  const loading = branches.isPending || Boolean(sourceId && source.isPending) || (hasTarget && target.isFetching && !target.data);
  const loadError = branches.isError || (Boolean(sourceId) && source.isError) || (hasTarget && target.isError);

  return (
    <dialog
      ref={dialogRef}
      className="branch-mapping-dialog"
      aria-labelledby="branch-mapping-title"
      onKeyDown={(event) => {
        if (editingProduct && event.key === 'Escape') event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving && !editingProduct) onClose();
      }}
    >
      <div className="branch-mapping-content" inert={Boolean(editingProduct)}>
        <header className="branch-mapping-header">
          <h2 id="branch-mapping-title">Gán sản phẩm sang chi nhánh</h2>
          <button type="button" className="po-btn po-btn-secondary" aria-label="Đóng" onClick={onClose} disabled={saving}>
            <X size={17} />
          </button>
        </header>

        <div className="branch-mapping-branches">
          <div className="branch-mapping-field">
            <label htmlFor="branch-mapping-source">Chi nhánh nguồn</label>
            <select id="branch-mapping-source" value={sourceId} disabled={saving || !branchOptions.length} onChange={(event) => {
              const nextSource = event.target.value;
              setSourceChoice(nextSource);
              if (nextSource === targetId) setTargetId('');
              clearSelection();
            }}>
              <option value="">Chọn chi nhánh nguồn</option>
              {branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </div>
          <div className="branch-mapping-field">
            <label htmlFor="branch-mapping-target">Chi nhánh đích</label>
            <select id="branch-mapping-target" value={hasTarget ? targetId : ''} disabled={saving || !sourceId || branchOptions.length < 2} onChange={(event) => {
              setTargetId(event.target.value);
              clearSelection();
            }}>
              <option value="">Chọn chi nhánh đích</option>
              {branchOptions.filter((branch) => branch.id !== sourceId).map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </select>
          </div>
        </div>

        {loadError || loading ? (
          <div className="branch-mapping-message">
            {loadError ? (
              <>
                <span role="alert">Không thể tải dữ liệu đối chiếu.</span>{' '}
                <button type="button" className="po-btn po-btn-secondary" disabled={saving} onClick={() => {
                  if (branches.isError) void branches.refetch();
                  if (sourceId && source.isError) void source.refetch();
                  if (hasTarget && target.isError) void target.refetch();
                }}>Tải lại</button>
              </>
            ) : <span role="status">Đang tải dữ liệu đối chiếu…</span>}
          </div>
        ) : (
          <div className="branch-mapping-results">
            <div className="branch-mapping-columns branch-mapping-column-headings">
              <h3>Sản phẩm tại nguồn</h3>
              <h3>Sản phẩm tại đích</h3>
            </div>
            {rowIds.size ? (
              <ul className="branch-mapping-list" aria-label="Sản phẩm từ nguồn sang đích">
                {[...rowIds].map((id) => {
                  const product = sourceProducts.get(id);
                  const destinationProduct = targetProducts.get(id);
                  const checked = selected.has(id);
                  const alreadyAssigned = Boolean(destinationProduct);
                  const eligible = assignable.has(id);
                  const showPreview = checked && !alreadyAssigned && eligible;
                  const destination = destinationProduct ?? (showPreview ? product : undefined);
                  return (
                    <li key={id} className="branch-mapping-columns">
                      {product ? (
                        <label className="branch-mapping-product">
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${product.name} (${product.sku})`}
                            checked={checked}
                            disabled={!canAssign || saving || (!alreadyAssigned && !eligible)}
                            aria-describedby={checked && alreadyAssigned ? `branch-mapping-existing-${id}` : undefined}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setSelected((previous) => {
                                const next = new Set(previous);
                                if (checked) next.add(product.productId);
                                else next.delete(product.productId);
                                return next;
                              });
                            }}
                          />
                          <span>
                            <span className="branch-mapping-name">{product.name}</span>
                            <small>{product.sku}{canAssign && !alreadyAssigned && !eligible && ' · Không khả dụng để gán'}</small>
                          </span>
                        </label>
                      ) : <div className="branch-mapping-product" />}
                      {showPreview && <ArrowRight className="branch-mapping-arrow" size={20} aria-hidden="true" />}
                      <div className="branch-mapping-product branch-mapping-preview">
                        {destination && (
                          <span>
                            <span className="branch-mapping-name">{destination.name}</span>
                            <small>{destination.sku}</small>
                            {checked && alreadyAssigned && (
                              <small id={`branch-mapping-existing-${id}`} className="branch-mapping-duplicate" role="alert">
                                Đã tồn tại tại chi nhánh đích
                              </small>
                            )}
                          </span>
                        )}
                        {destinationProduct && (
                          <button
                            type="button"
                            className="po-btn po-btn-secondary branch-mapping-edit"
                            aria-label={`Chỉnh sửa ${destinationProduct.name} tại chi nhánh đích`}
                            disabled={saving}
                            onClick={() => setEditingProduct(destinationProduct)}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="branch-mapping-message">
                {sourceId ? 'Chưa có sản phẩm để hiển thị.' : 'Chọn chi nhánh nguồn để xem sản phẩm.'}
              </p>
            )}
          </div>
        )}

        <footer className="branch-mapping-footer">
          <span role={notice?.error ? 'alert' : 'status'}>
            {notice?.text ?? (branchOptions.length === 1 ? 'Cần thêm một chi nhánh đang hoạt động để gán sản phẩm.' : 'Chọn các sản phẩm còn thiếu tại chi nhánh đích.')}
          </span>
          <button type="button" className="po-btn po-btn-primary" onClick={() => void assignSelected()} disabled={saving || !pendingIds.length}>
            {saving ? 'Đang gán…' : `Gán sản phẩm${pendingIds.length ? ` (${pendingIds.length})` : ''}`}
          </button>
        </footer>
      </div>
      {editingProduct && (
        <EditStoreProductModal
          isOpen
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
          onSave={async (storeId, productId, input) => {
            await storeProductApi.updateProduct(storeId, productId, input);
            await target.refetch();
            setNotice({ text: 'Đã cập nhật sản phẩm tại chi nhánh đích.' });
          }}
        />
      )}
    </dialog>
  );
}
