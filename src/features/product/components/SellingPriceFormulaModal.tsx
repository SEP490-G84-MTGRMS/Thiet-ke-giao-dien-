import { useEffect, useRef, useState } from 'react';
import type { FC, FormEvent } from 'react';
import { Calculator, Check, X } from 'lucide-react';
import { formatVND } from '../../../utils/formatCurrency';

export type PriceFormulaBase = 'cost' | 'lastImport' | 'currentSelling';
export type PriceFormulaOperator = 'add' | 'sub';
export type PriceFormulaUnit = 'percent' | 'vnd';

export interface SellingPriceEditTarget {
  storeId: string;
  productId: string;
  sku: string;
  productName: string;
  unitId?: string;
  unitName: string;
  isBaseUnit: boolean;
  conversionRate: number;
  costPrice: number;
  lastImportPrice: number;
  currentSellingPrice: number;
}

interface SellingPriceFormulaModalProps {
  target: SellingPriceEditTarget | null;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (target: SellingPriceEditTarget, nextPrice: number) => void;
}

const BASE_LABELS: Record<PriceFormulaBase, string> = {
  cost: 'Giá vốn',
  lastImport: 'Giá nhập gần nhất',
  currentSelling: 'Giá bán hiện tại',
};

const QUICK_MARKUPS = [10, 15, 20, 25, 30];

const formatInputNumber = (val: number): string => {
  if (!Number.isFinite(val) || val <= 0) return '0';
  return new Intl.NumberFormat('vi-VN').format(Math.round(val));
};

const parseDigits = (raw: string): number => {
  const cleaned = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return cleaned === '' ? 0 : Number(cleaned);
};

export const SellingPriceFormulaModal: FC<SellingPriceFormulaModalProps> = ({
  target,
  isSaving = false,
  onClose,
  onSave,
}) => {
  const [priceValue, setPriceValue] = useState<number>(0);
  const [formulaBase, setFormulaBase] = useState<PriceFormulaBase>('cost');
  const [operator, setOperator] = useState<PriceFormulaOperator>('add');
  const [deltaRaw, setDeltaRaw] = useState<string>('');
  const [deltaUnit, setDeltaUnit] = useState<PriceFormulaUnit>('percent');
  const [activeFormulaNote, setActiveFormulaNote] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!target) return;
    setPriceValue(Math.max(0, Math.round(target.currentSellingPrice || 0)));
    setFormulaBase('cost');
    setOperator('add');
    setDeltaRaw('');
    setDeltaUnit('percent');
    setActiveFormulaNote('');
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => clearTimeout(t);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, isSaving, onClose]);

  if (!target) return null;

  const getBaseAmount = (base: PriceFormulaBase): number => {
    if (base === 'cost') return target.costPrice;
    if (base === 'lastImport') return target.lastImportPrice;
    return target.currentSellingPrice;
  };

  const applyFormula = (
    nextBase: PriceFormulaBase,
    nextOp: PriceFormulaOperator,
    nextDeltaStr: string,
    nextUnit: PriceFormulaUnit
  ) => {
    const baseAmt = getBaseAmount(nextBase);
    const num = Number(nextDeltaStr.replace(',', '.')) || 0;
    if (nextDeltaStr.trim() === '') {
      setActiveFormulaNote('');
      return;
    }
    const deltaAmt = nextUnit === 'percent' ? (baseAmt * num) / 100 : num;
    const computed = Math.max(0, Math.round(nextOp === 'add' ? baseAmt + deltaAmt : baseAmt - deltaAmt));
    setPriceValue(computed);
    const sign = nextOp === 'add' ? '+' : '-';
    const suffix = nextUnit === 'percent' ? `${num}%` : formatVND(num);
    setActiveFormulaNote(`${BASE_LABELS[nextBase]} (${formatVND(baseAmt)}) ${sign} ${suffix}`);
  };

  const handleRound = (step: number) => {
    const rounded = Math.round(priceValue / step) * step;
    setPriceValue(Math.max(0, rounded));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    onSave(target, Math.max(0, Math.round(priceValue)));
  };

  const profitAmount = priceValue - target.costPrice;
  const profitMarginPct =
    priceValue > 0 ? ((profitAmount / priceValue) * 100).toFixed(1) : '0.0';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Thiết lập giá bán ${target.productName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1150,
        backgroundColor: 'rgba(15, 23, 42, 0.42)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: 480,
          backgroundColor: '#FFFFFF',
          borderRadius: 10,
          border: '1px solid #DBE9FE',
          boxShadow: '0 20px 48px rgba(0, 30, 90, 0.18)',
          overflow: 'hidden',
          fontFamily: "'Be Vietnam Pro', -apple-system, sans-serif",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #EDF2F9',
            backgroundColor: '#F7FAFF',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calculator size={17} color="#0066FF" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0F172A' }}>
                Thiết lập giá bán
              </h3>
            </div>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 12.5,
                color: '#475569',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <strong style={{ color: '#0F172A' }}>{target.productName}</strong>
              {' · '}
              <span style={{ fontFamily: "'JetBrains Mono', Consolas, monospace" }}>
                {target.sku}
              </span>
              {' · ĐVT: '}
              <strong style={{ color: '#0066FF' }}>{target.unitName}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng"
            style={{
              width: 30,
              height: 30,
              borderRadius: 6,
              border: '1px solid #E2E8F0',
              backgroundColor: '#FFFFFF',
              color: '#64748B',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Reference prices strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
            }}
          >
            {[
              { label: 'Giá vốn', val: target.costPrice },
              { label: 'Giá nhập gần nhất', val: target.lastImportPrice },
              { label: 'Giá bán hiện tại', val: target.currentSellingPrice },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  padding: '8px 10px',
                  borderRadius: 12,
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E5EDF8',
                }}
              >
                <div style={{ fontSize: 11, color: '#64748B', fontWeight: 500 }}>
                  {item.label}
                </div>
                <div
                  style={{
                    marginTop: 2,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: '#0F172A',
                    fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatVND(item.val)}
                </div>
              </div>
            ))}
          </div>

          {/* Direct editable selling price */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <label
                htmlFor="selling-price-direct-input"
                style={{ fontSize: 12.5, fontWeight: 700, color: '#0F172A' }}
              >
                Giá bán mới (VNĐ)
              </label>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => handleRound(500)}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    borderRadius: 6,
                    border: '1px solid #DBE9FE',
                    backgroundColor: '#F0F6FF',
                    color: '#0052CC',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Làm tròn 500đ
                </button>
                <button
                  type="button"
                  onClick={() => handleRound(1000)}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    borderRadius: 6,
                    border: '1px solid #DBE9FE',
                    backgroundColor: '#F0F6FF',
                    color: '#0052CC',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Làm tròn 1.000đ
                </button>
              </div>
            </div>
            <input
              ref={inputRef}
              id="selling-price-direct-input"
              type="text"
              inputMode="numeric"
              value={formatInputNumber(priceValue)}
              onChange={(e) => {
                setPriceValue(parseDigits(e.target.value));
                setActiveFormulaNote('');
              }}
              style={{
                width: '100%',
                height: 40,
                padding: '0 14px',
                borderRadius: 12,
                border: '1.5px solid #0066FF',
                backgroundColor: '#F7FAFF',
                color: '#0F172A',
                fontSize: 16,
                fontWeight: 700,
                textAlign: 'right',
                fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                fontVariantNumeric: 'tabular-nums',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            <div
              style={{
                marginTop: 5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 11.5,
                color: profitAmount < 0 ? '#FF3B30' : '#00A846',
                fontWeight: 600,
              }}
            >
              <span>
                {activeFormulaNote ? `Công thức: ${activeFormulaNote}` : 'Nhập trực tiếp hoặc chọn công thức bên dưới'}
              </span>
              <span style={{ fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)", whiteSpace: 'nowrap' }}>
                {profitAmount >= 0 ? `+${formatVND(profitAmount)}` : formatVND(profitAmount)} ({profitMarginPct}%)
              </span>
            </div>
          </div>

          {/* Formula Builder Box */}
          <div
            style={{
              padding: 14,
              borderRadius: 8,
              backgroundColor: '#F8FAFC',
              border: '1px solid #E5EDF8',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
              Tính nhanh theo công thức
            </div>

            {/* Base selector */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['cost', 'lastImport', 'currentSelling'] as PriceFormulaBase[]).map((b) => {
                const active = formulaBase === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      setFormulaBase(b);
                      applyFormula(b, operator, deltaRaw, deltaUnit);
                    }}
                    style={{
                      height: 28,
                      padding: '0 11px',
                      borderRadius: 6,
                      border: active ? '1px solid #0066FF' : '1px solid #CBD5E1',
                      backgroundColor: active ? '#0066FF' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#334155',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {BASE_LABELS[b]}
                  </button>
                );
              })}
            </div>

            {/* Operator + Value + Unit */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div
                style={{
                  display: 'inline-flex',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF',
                }}
              >
                {(['add', 'sub'] as PriceFormulaOperator[]).map((op) => {
                  const active = operator === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => {
                        setOperator(op);
                        applyFormula(formulaBase, op, deltaRaw, deltaUnit);
                      }}
                      style={{
                        width: 34,
                        height: 32,
                        border: 'none',
                        backgroundColor: active ? '#E8F1FF' : '#FFFFFF',
                        color: active ? '#0066FF' : '#475569',
                        fontSize: 14,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {op === 'add' ? '+' : '−'}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                inputMode="decimal"
                placeholder={deltaUnit === 'percent' ? 'VD: 20' : 'VD: 5000'}
                aria-label="Giá trị công thức"
                value={deltaRaw}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9.,]/g, '');
                  setDeltaRaw(raw);
                  applyFormula(formulaBase, operator, raw, deltaUnit);
                }}
                style={{
                  flex: 1,
                  height: 32,
                  padding: '0 10px',
                  borderRadius: 10,
                  border: '1px solid #CBD5E1',
                  backgroundColor: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: 13,
                  fontWeight: 600,
                  textAlign: 'right',
                  fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                  outline: 'none',
                }}
              />

              <div
                style={{
                  display: 'inline-flex',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF',
                }}
              >
                {(['percent', 'vnd'] as PriceFormulaUnit[]).map((u) => {
                  const active = deltaUnit === u;
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setDeltaUnit(u);
                        applyFormula(formulaBase, operator, deltaRaw, u);
                      }}
                      style={{
                        height: 32,
                        padding: '0 10px',
                        border: 'none',
                        backgroundColor: active ? '#E8F1FF' : '#FFFFFF',
                        color: active ? '#0066FF' : '#475569',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {u === 'percent' ? '%' : 'VNĐ'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick markup pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: '#64748B', fontWeight: 500 }}>Nhanh:</span>
              {QUICK_MARKUPS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setOperator('add');
                    setDeltaUnit('percent');
                    setDeltaRaw(String(pct));
                    applyFormula(formulaBase, 'add', String(pct), 'percent');
                  }}
                  style={{
                    height: 24,
                    padding: '0 9px',
                    borderRadius: 6,
                    border: '1px solid #DBE9FE',
                    backgroundColor: '#FFFFFF',
                    color: '#0066FF',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  +{pct}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #EDF2F9',
            backgroundColor: '#F8FAFC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 6,
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF',
              color: '#334155',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving}
            style={{
              height: 36,
              padding: '0 18px',
              borderRadius: 6,
              border: '1px solid #0066FF',
              backgroundColor: '#0066FF',
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 600,
              cursor: isSaving ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Check size={15} />
            <span>{isSaving ? 'Đang lưu...' : 'Lưu giá bán'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
