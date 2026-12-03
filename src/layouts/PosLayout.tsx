import type { FC } from 'react';
import { Outlet } from 'react-router-dom';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';

export const PosLayout: FC = () => {
  return (
    <div
      className="pos-layout-root h-screen w-full overflow-hidden flex flex-col"
      style={{ backgroundColor: '#F7FAFF', color: '#111827' }}
    >
      <main className="pos-layout-main flex-1 min-h-0 overflow-hidden flex flex-col">
        <ProtectedRoute>
          <Outlet />
        </ProtectedRoute>
      </main>
    </div>
  );
};
