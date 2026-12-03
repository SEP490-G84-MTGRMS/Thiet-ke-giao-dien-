import { useState, useMemo, useRef, useEffect } from 'react';
import type { FC } from 'react';
import { Search, Plus, X, User, Phone } from 'lucide-react';
import type { Customer } from '../types/pos.types';

interface Props {
  customer: Customer | null;
  onSelectCustomer: (customer: Customer | null) => void;
  onOpenAddCustomerModal: () => void;
  customerSearchList: Customer[];
  inputId?: string;
}

const removeVietnameseTones = (str: string) =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export const PosCustomerPicker: FC<Props> = ({
  customer,
  onSelectCustomer,
  onOpenAddCustomerModal,
  customerSearchList,
  inputId,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const isWalkIn =
    !customer ||
    customer.code === 'KHACHLE' ||
    customer.name.trim().toLowerCase() === 'khách lẻ' ||
    customer.name.trim().toLowerCase() === 'khách hàng lẻ';

  const filteredCustomers = useMemo(() => {
    const qRaw = query.trim();
    const qLower = qRaw.toLowerCase();
    const qClean = removeVietnameseTones(qRaw);
    const phoneQuery = qRaw.replace(/\D/g, '');

    return customerSearchList
      .filter((c) => {
        const isDefaultWalkIn =
          c.code === 'KHACHLE' ||
          c.name.trim().toLowerCase() === 'khách lẻ' ||
          c.name.trim().toLowerCase() === 'khách hàng lẻ';
        if (isDefaultWalkIn) return false;
        if (!qRaw) return true;
        const cleanPhone = (c.phone || '').replace(/\D/g, '');
        const matchPhone = phoneQuery.length > 0 && cleanPhone.includes(phoneQuery);
        const nameRaw = c.name || '';
        const matchName =
          nameRaw.toLowerCase().includes(qLower) ||
          removeVietnameseTones(nameRaw).includes(qClean);
        const matchCode = (c.code || '').toLowerCase().includes(qLower);
        return matchPhone || matchName || matchCode;
      })
      .slice(0, 8);
  }, [customerSearchList, query]);

  if (!isWalkIn && customer) {
    return (
      <div className="pos-kv-cust-picker" ref={wrapRef}>
        <div className="pos-kv-selected-cust">
          <div className="pos-kv-selected-cust-info">
            <User size={14} />
            <span className="pos-kv-selected-cust-name">{customer.name}</span>
            {customer.phone && (
              <span className="pos-kv-selected-cust-phone">{customer.phone}</span>
            )}
            {customer.loyaltyPoints > 0 && (
              <span className="pos-kv-selected-cust-pts">
                {customer.loyaltyPoints.toLocaleString('vi-VN')} điểm
              </span>
            )}
            {customer.currentDebt > 0 && (
              <span className="pos-kv-selected-cust-debt">
                Nợ {customer.currentDebt.toLocaleString('vi-VN')}
              </span>
            )}
          </div>
          <button
            type="button"
            className="pos-kv-selected-cust-clear"
            onClick={() => {
              onSelectCustomer(null);
              setQuery('');
            }}
            title="Bỏ chọn khách hàng"
            aria-label="Bỏ chọn khách hàng"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pos-kv-cust-picker" ref={wrapRef}>
      <div className="pos-kv-cust-search-box" style={{ height: 34 }}>
        <Search size={14} className="pos-kv-cust-search-icon" />
        <input
          type="text"
          id={inputId}
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && filteredCustomers.length > 0) {
              e.preventDefault();
              onSelectCustomer(filteredCustomers[0]);
              setQuery('');
              setIsOpen(false);
            }
          }}
          placeholder="Tìm khách hàng (F4)"
          className="pos-kv-cust-input"
          autoComplete="off"
        />
        <button
          type="button"
          className="pos-kv-cust-add-btn"
          onClick={onOpenAddCustomerModal}
          title="Thêm khách hàng mới"
          aria-label="Thêm khách hàng mới"
        >
          <Plus size={15} />
        </button>
      </div>

      {isOpen && (
        <div className="pos-kv-dropdown-menu pos-kv-cust-dropdown" role="listbox">
          {filteredCustomers.length > 0 ? (
            filteredCustomers.map((c) => (
              <button
                key={c.id}
                type="button"
                role="option"
                className="pos-kv-dropdown-option pos-kv-cust-option"
                onClick={() => {
                  onSelectCustomer(c);
                  setQuery('');
                  setIsOpen(false);
                }}
              >
                <div className="pos-kv-cust-option-top">
                  <span className="pos-kv-cust-option-name">{c.name}</span>
                  {c.phone && (
                    <span className="pos-kv-cust-option-phone">
                      <Phone size={11} />
                      {c.phone}
                    </span>
                  )}
                </div>
                <div className="pos-kv-cust-option-sub">
                  <span>{c.code || 'Khách hàng'}</span>
                  <span className="pos-kv-cust-option-pts">
                    {c.loyaltyPoints.toLocaleString('vi-VN')} điểm
                  </span>
                </div>
              </button>
            ))
          ) : (
            <div className="pos-kv-dropdown-empty">
              Không tìm thấy khách hàng. Bấm + để thêm mới.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
