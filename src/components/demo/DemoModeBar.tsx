import type { FC } from 'react';
import { Database, RotateCcw } from 'lucide-react';
import { resetDb } from '../../mock';
import './demo.css';

export const DemoModeBar: FC = () => {
  const handleReset = () => {
    const confirmed = window.confirm(
      'Khôi phục toàn bộ dữ liệu demo về trạng thái mặc định ban đầu?'
    );
    if (confirmed) {
      resetDb();
    }
  };

  return (
    <div className="demo-mode-bar" role="region" aria-label="Thanh chế độ Demo">
      <span className="demo-mode-bar__label">
        <Database size={14} strokeWidth={1.9} />
        <span>Chế độ Demo — dữ liệu mẫu</span>
      </span>
      <button
        type="button"
        className="demo-mode-bar__reset"
        onClick={handleReset}
        title="Xóa dữ liệu đã chỉnh sửa và khôi phục dữ liệu mẫu mặc định"
      >
        <RotateCcw size={13} strokeWidth={2} />
        <span>Khôi phục dữ liệu mẫu</span>
      </button>
    </div>
  );
};
