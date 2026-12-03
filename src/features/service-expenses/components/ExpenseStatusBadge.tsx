import type { FC } from 'react';
import type { ExpenseStatus } from '../types/expense.types';
import { getVietnamTodayIso } from '../../employee/lib/vietnamTime';

const calculateRealDaysDiff = (dueDate: string): number =>
  (Date.parse(getVietnamTodayIso()) - Date.parse(dueDate)) / 86_400_000;

interface ExpenseStatusBadgeProps {
  status: ExpenseStatus;
  dueDate?: string;
  approvalStatus?: string;
}

const renderDotStatus = (label: string, dotColor: string, textColor: string, title?: string) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      fontSize: '12px',
      fontWeight: 500,
      color: textColor,
      whiteSpace: 'nowrap',
    }}
    title={title}
  >
    <span
      style={{
        width: 6,
        height: 6,
        borderRadius: '50%',
        backgroundColor: dotColor,
        flexShrink: 0,
      }}
    />
    <span>{label}</span>
  </span>
);

export const ExpenseStatusBadge: FC<ExpenseStatusBadgeProps> = ({
  status,
  dueDate,
  approvalStatus,
}) => {
  if (status === 'Paid') {
    return renderDotStatus('Đã thanh toán', '#0f766e', '#0f766e');
  }

  if (status === 'Cancelled') {
    return renderDotStatus('Đã hủy', '#94a3b8', '#64748b');
  }

  if (approvalStatus === 'PaymentFailed') {
    return renderDotStatus(
      'Chi thất bại',
      '#dc2626',
      '#b91c1c',
      'Xuất quỹ thất bại (số dư két không đủ), cần chi lại'
    );
  }

  if (approvalStatus === 'Approved') {
    return renderDotStatus(
      'Chờ chi tiền',
      '#0284c7',
      '#0369a1',
      'Đã phê duyệt, sẵn sàng xuất quỹ chi tiền'
    );
  }

  const daysDiff = dueDate ? calculateRealDaysDiff(dueDate) : 0;

  if (daysDiff > 0) {
    return renderDotStatus(`Quá hạn ${daysDiff} ngày`, '#dc2626', '#b91c1c');
  }

  if (daysDiff === 0 && dueDate) {
    return renderDotStatus('Hạn hôm nay', '#d97706', '#b45309');
  }

  return renderDotStatus(
    dueDate ? `Còn ${Math.abs(daysDiff)} ngày` : 'Chờ duyệt',
    '#d97706',
    '#475569'
  );
};
