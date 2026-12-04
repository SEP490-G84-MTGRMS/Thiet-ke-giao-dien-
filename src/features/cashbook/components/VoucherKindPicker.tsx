import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { PAYMENT_OPTIONS, RECEIPT_OPTIONS, type VoucherKind, type VoucherMode } from './voucherKinds';

const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();

interface SavedCustomKind {
  label: string;
  defaultCountInTax: boolean;
}

interface PickerOption extends VoucherKind {
  isCustom: boolean;
  isLockedAccounting: boolean;
}

function readCustomKinds(key: string): SavedCustomKind[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(raw)) return [];
    const results: SavedCustomKind[] = [];
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        results.push({ label: item.trim(), defaultCountInTax: true });
      } else if (
        item &&
        typeof item === 'object' &&
        typeof (item as SavedCustomKind).label === 'string' &&
        (item as SavedCustomKind).label.trim()
      ) {
        results.push({
          label: (item as SavedCustomKind).label.trim(),
          defaultCountInTax: Boolean((item as SavedCustomKind).defaultCountInTax),
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

function readAccountingOverrides(key: string): Record<string, boolean> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const result: Record<string, boolean> = {};
    for (const [label, flag] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof flag === 'boolean') result[label] = flag;
    }
    return result;
  } catch {
    return {};
  }
}

function isLockedKindCode(code: string): boolean {
  return code === 'INTERNAL_TRANSFER' || code === 'TAX_PAYMENT';
}

/**
 * Searchable voucher category picker with "+ Tạo mới" and per-item Eye inspect/edit for P&L accounting flag.
 */
export function VoucherKindPicker({
  mode,
  tenant,
  value,
  onChange,
}: {
  mode: VoucherMode;
  tenant: string;
  value: VoucherKind | null;
  onChange: (value: VoucherKind) => void;
}) {
  const isPayment = mode === 'PAYMENT';
  const action = isPayment ? 'chi' : 'thu';
  const defaults = isPayment ? PAYMENT_OPTIONS : RECEIPT_OPTIONS;
  const customKey = (isPayment ? 'cashbook.payment-kinds.' : 'cashbook.receipt-kinds.') + tenant;
  const overrideKey =
    (isPayment ? 'cashbook.payment-kind-overrides.' : 'cashbook.receipt-kind-overrides.') + tenant;

  const pickerRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [inspecting, setInspecting] = useState<PickerOption | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCountInTax, setEditCountInTax] = useState(true);
  const [query, setQuery] = useState('');
  const [newIncludeInTax, setNewIncludeInTax] = useState(true);
  const [savedKinds, setSavedKinds] = useState<SavedCustomKind[]>([]);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
        setInspecting(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const toCustomOption = (item: SavedCustomKind): PickerOption => ({
    label: item.label,
    code: isPayment ? 'OTHER_PAYMENT' : 'OTHER_INCOME',
    defaultCountInTax: item.defaultCountInTax,
    isCustom: true,
    isLockedAccounting: false,
  });

  const defaultOptions: PickerOption[] = defaults.map((opt) => {
    const locked = isLockedKindCode(opt.code);
    const hasOverride = !locked && Object.prototype.hasOwnProperty.call(overrides, opt.label);
    return {
      ...opt,
      defaultCountInTax: hasOverride ? overrides[opt.label] : opt.defaultCountInTax,
      isCustom: false,
      isLockedAccounting: locked,
    };
  });

  const options: PickerOption[] = [...defaultOptions, ...savedKinds.map(toCustomOption)];
  const matches = options.filter((option) => fold(option.label).includes(fold(query)));

  function close() {
    setOpen(false);
    setCreating(false);
    setInspecting(null);
    trigger.current?.focus();
  }

  function choose(option: VoucherKind) {
    onChange({
      code: option.code,
      label: option.label,
      defaultCountInTax: option.defaultCountInTax,
    });
    close();
  }

  function openInspect(option: PickerOption) {
    setCreating(false);
    setError('');
    setInspecting(option);
    setEditLabel(option.label);
    setEditCountInTax(option.defaultCountInTax);
  }

  function create() {
    const label = query.trim();
    if (!label) return;
    try {
      const saved = readCustomKinds(customKey);
      const existing = [...defaultOptions, ...saved.map(toCustomOption)].find(
        (option) => fold(option.label) === fold(label)
      );
      if (existing) {
        choose(existing);
        return;
      }
      const nextItem: SavedCustomKind = { label, defaultCountInTax: newIncludeInTax };
      const next = [...saved, nextItem];
      localStorage.setItem(customKey, JSON.stringify(next));
      setSavedKinds(next);
      choose(toCustomOption(nextItem));
    } catch {
      setError(`Không lưu được loại ${action}. Vui lòng thử lại.`);
    }
  }

  function saveInspect() {
    if (!inspecting || inspecting.isLockedAccounting) return;
    const nextLabel = inspecting.isCustom ? editLabel.trim() : inspecting.label;
    if (!nextLabel) {
      setError(`Tên loại ${action} không được để trống.`);
      return;
    }

    try {
      if (inspecting.isCustom) {
        const duplicate = options.some(
          (opt) => opt.label !== inspecting.label && fold(opt.label) === fold(nextLabel)
        );
        if (duplicate) {
          setError(`Loại ${action} "${nextLabel}" đã tồn tại.`);
          return;
        }
        const nextSaved = savedKinds.map((item) =>
          item.label === inspecting.label
            ? { label: nextLabel, defaultCountInTax: editCountInTax }
            : item
        );
        localStorage.setItem(customKey, JSON.stringify(nextSaved));
        setSavedKinds(nextSaved);
      } else {
        const nextOverrides = { ...overrides, [inspecting.label]: editCountInTax };
        localStorage.setItem(overrideKey, JSON.stringify(nextOverrides));
        setOverrides(nextOverrides);
      }

      if (value && fold(value.label) === fold(inspecting.label)) {
        onChange({
          code: inspecting.code,
          label: nextLabel,
          defaultCountInTax: editCountInTax,
        });
      }
      setInspecting(null);
      setError('');
    } catch {
      setError(`Không cập nhật được loại ${action}. Vui lòng thử lại.`);
    }
  }

  function deleteCustomKind() {
    if (!inspecting || !inspecting.isCustom) return;
    try {
      const nextSaved = savedKinds.filter((item) => item.label !== inspecting.label);
      localStorage.setItem(customKey, JSON.stringify(nextSaved));
      setSavedKinds(nextSaved);
      setInspecting(null);
      setError('');
    } catch {
      setError(`Không xóa được loại ${action}. Vui lòng thử lại.`);
    }
  }

  return (
    <div
      ref={pickerRef}
      className="rv-picker"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (inspecting) {
            setInspecting(null);
            setError('');
          } else {
            close();
          }
        }
      }}
    >
      <button
        id="rv-kind"
        ref={trigger}
        type="button"
        className="rv-trigger"
        aria-expanded={open}
        aria-controls={open ? 'rv-kind-panel' : undefined}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          setSavedKinds(readCustomKinds(customKey));
          setOverrides(readAccountingOverrides(overrideKey));
          setQuery('');
          setNewIncludeInTax(true);
          setCreating(false);
          setInspecting(null);
          setError('');
          setOpen(true);
        }}
      >
        <span>{value?.label || `Chọn loại ${action}`}</span>
        <ChevronDown size={15} />
      </button>

      {open && (
        <div id="rv-kind-panel" className="rv-menu" ref={panel}>
          {inspecting ? (
            <div className="rv-kind-inspect">
              <div className="rv-kind-inspect-head">
                <button
                  type="button"
                  className="rv-kind-back"
                  onClick={() => {
                    setInspecting(null);
                    setError('');
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Quay lại</span>
                </button>
                <span className="rv-kind-origin">
                  {inspecting.isCustom ? 'Loại tự tạo' : 'Mặc định'}
                </span>
              </div>

              <div className="rv-kind-inspect-body">
                <div className={`rv-kind-status${editCountInTax ? ' is-on' : ''}`}>
                  {editCountInTax
                    ? 'Đang hạch toán vào kết quả kinh doanh'
                    : 'Không hạch toán vào kết quả kinh doanh'}
                </div>

                <label className="rv-kind-field">
                  <span>Tên loại {action}</span>
                  <input
                    type="text"
                    maxLength={100}
                    readOnly={!inspecting.isCustom}
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                  />
                </label>

                <label className={`rv-kind-check${inspecting.isLockedAccounting ? ' is-disabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={editCountInTax}
                    disabled={inspecting.isLockedAccounting}
                    onChange={(e) => setEditCountInTax(e.target.checked)}
                  />
                  <span>Hạch toán vào kết quả hoạt động kinh doanh</span>
                </label>

                {inspecting.isLockedAccounting && (
                  <p className="rv-kind-lock-note">
                    {inspecting.code === 'INTERNAL_TRANSFER'
                      ? 'Chuyển/rút nội bộ giữa các quỹ không tính vào kết quả kinh doanh.'
                      : 'Khoản nộp thuế nhà nước không tính vào chi phí vận hành.'}
                  </p>
                )}

                {error && (
                  <p className="rv-kind-inline-err" role="alert">
                    {error}
                  </p>
                )}
              </div>

              <div className="rv-kind-inspect-foot">
                {inspecting.isCustom ? (
                  <button type="button" className="rv-kind-delete" onClick={deleteCustomKind}>
                    <Trash2 size={13} />
                    <span>Xóa</span>
                  </button>
                ) : (
                  <span />
                )}
                <div className="rv-kind-inspect-actions">
                  <button
                    type="button"
                    className="rv-kind-btn-sec"
                    onClick={() => {
                      setInspecting(null);
                      setError('');
                    }}
                  >
                    Đóng
                  </button>
                  {!inspecting.isLockedAccounting && (
                    <button type="button" className="rv-kind-btn-pri" onClick={saveInspect}>
                      Cập nhật
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="rv-search">
                <Search size={15} />
                <input
                  autoFocus
                  maxLength={100}
                  aria-label={creating ? `Tên loại ${action} mới` : `Tìm loại ${action}`}
                  placeholder={creating ? `Tên loại ${action} mới (bắt buộc)` : 'Tìm kiếm'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (creating) create();
                      else if (matches.length) choose(matches[0]);
                    }
                  }}
                />
              </div>

              {creating ? (
                <div className="rv-kind-create-check">
                  <label className="rv-kind-check">
                    <input
                      type="checkbox"
                      checked={newIncludeInTax}
                      onChange={(e) => setNewIncludeInTax(e.target.checked)}
                    />
                    <span>Hạch toán vào kết quả hoạt động kinh doanh</span>
                  </label>
                </div>
              ) : (
                <div className="rv-options">
                  {matches.map((option) => (
                    <div key={option.label} className="rv-option-row">
                      <button
                        type="button"
                        className="rv-option-select"
                        onClick={() => choose(option)}
                      >
                        <span className="rv-option-label">{option.label}</span>
                        {value?.label === option.label && <Check size={14} className="rv-option-check" />}
                      </button>
                      <button
                        type="button"
                        className="rv-option-eye"
                        aria-label={`Xem và cập nhật ${option.label}`}
                        title={
                          option.defaultCountInTax
                            ? 'Đang hạch toán KQKD — bấm để xem / cập nhật'
                            : 'Không hạch toán KQKD — bấm để xem / cập nhật'
                        }
                        onClick={() => openInspect(option)}
                      >
                        <Eye size={14} />
                      </button>
                    </div>
                  ))}
                  {!matches.length && <p>Không tìm thấy loại {action}</p>}
                </div>
              )}

              {error && (
                <p className="rv-kind-inline-err" role="alert">
                  {error}
                </p>
              )}

              <button
                type="button"
                className="rv-create"
                disabled={creating && !query.trim()}
                onClick={() => {
                  if (creating) {
                    create();
                    return;
                  }
                  setCreating(true);
                  setNewIncludeInTax(true);
                  panel.current?.querySelector('input')?.focus();
                }}
              >
                <Plus size={15} />
                <span>{creating ? `Lưu loại ${action}` : 'Tạo mới'}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
