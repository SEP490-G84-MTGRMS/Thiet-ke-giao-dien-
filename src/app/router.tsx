import { createBrowserRouter, Navigate } from 'react-router-dom';
import { PosLayout } from '../layouts/PosLayout';
import { WebStoreLayout } from '../layouts/WebStoreLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { HomePage } from '../pages/HomePage';
import { StoreOwnerLayout } from '../layouts/StoreOwnerLayout';
import { EmployeeLayout } from '../layouts/EmployeeLayout';
import { AdminLayout } from '../layouts/AdminLayout';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { StoreOwnerDashboardPage } from '../features/store-owner-dashboard/pages/StoreOwnerDashboardPage';
import { TenantManagementPage } from '../pages/admin/TenantManagementPage';
// 1. Supplier Feature
import {
  SupplierListPage,
  SupplierDetailPage,
} from '../features/supplier';

// 2b. Goods Receipt Feature (FE-05 / UI-05-03)
import {
  GoodsReceiptListPage,
  GoodsReceiptFormPage,
} from '../features/goods-receipt';

// 2c. Batch & Expiry Feature (FE-02 / UI-02-01)
import { BatchListPage, BatchPackageManagePage } from '../features/batch';

// 2d. Store inventory list (FE-04)
import { InventoryListPage } from '../features/inventory';

// 2f. Stocktake Feature (Phiếu kiểm kê hàng hóa)
import {
  StocktakeListPage,
  StocktakeFormPage,
  StocktakeDetailPage,
} from '../features/stocktake';

// 3. Service Expenses Feature (FE-07)
import { ServiceExpensesPage } from '../features/service-expenses/pages/ServiceExpensesPage';

// 4. Customer CRM Feature (FE-08)
import { CustomerManagementPage } from '../features/customer-crm';

// 5. Product Management Feature (FE-01)
import { ProductSellingPricePage } from '../features/product/pages/ProductSellingPricePage';
import { ProductListPage, ProductionListPage, CategoryListPage } from '../features/product';

// 6. Transfer Feature (FE-15)
import {
  TransferListPage,
  CreateTransferPage,
  ReceiveTransferPage,
  TransferDetailPage,
  CreateUrgentTransferRequestPage,
} from '../features/transfer';

// 7. Employee Management Feature
import {
  EmployeeListPage,
  WorkSchedulePage,
  ShiftConfigPage,
  AttendancePage,
  PayslipManagementPage,
  ApprovalRequestsPage,
} from '../features/employee';

// 8. Promotions Feature
import {
  PromotionListPage,
  VoucherListPage,
  LoyaltyConfigPage,
} from '../features/promotion';

// 9. POS Feature
import {
  PosCheckoutPage,
  PosShiftPage,
  InvoiceManagementPage,
} from '../features/pos';

// 10. Subscriptions & Auth Features
import { SubscriptionPlanPage } from '../pages/admin/SubscriptionPlanPage';
import { SubscriptionPlanDetailPage } from '../pages/admin/SubscriptionPlanDetailPage';
import { SubscriptionPlanCreatePage } from '../pages/admin/SubscriptionPlanCreatePage';
import { SubscriptionPlanEditPage } from '../pages/admin/SubscriptionPlanEditPage';
import { TenantDetailPage } from '../pages/admin/TenantDetailPage';
import { AuditLogPage } from '../pages/admin/AuditLogPage';
import { LoginPage, RegisterPage, ForgotPasswordPage } from '../pages/auth';

// 11. Accounting & Finance Features: Overview, P&L, Cashbook & Tax Snapshots
import { CashbookPage } from '../features/cashbook';
import { TaxSnapshotPage } from '../features/tax-snapshot';
import { FinanceOverviewPage } from '../features/finance/pages/FinanceOverviewPage';
import { StoreSettingsHubPage } from '../pages/store/StoreSettingsHubPage';
import { StaffManagementGate } from '../pages/store/components/StaffManagementGate';
import { AccountManagementPage } from '../pages/store/AccountManagementPage';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { StorePosCashControlPage } from '../features/pos/pages/StorePosCashControlPage';

/**
 * Application client-side router configuration across public, store-owner, POS, and admin portals.
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <HomePage />,
  },

  // ─── ADMIN PORTAL (/admin) ───
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      {
        index: true,
        element: <AdminDashboardPage />,
      },
      {
        path: 'dashboard',
        element: <AdminDashboardPage />,
      },
      {
        path: 'tenants',
        element: <TenantManagementPage />,
      },
      {
        path: 'tenants/:id',
        element: <TenantDetailPage />,
      },
      {
        path: 'master-catalog',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      // ─── Chuyển hướng các nghiệp vụ bán lẻ cửa hàng sang /store-owner ───
      {
        path: 'transfers',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'transfers/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'suppliers',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'suppliers/*',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'products/*',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'subscriptions',
        element: <SubscriptionPlanPage />,
      },
      {
        path: 'subscriptions/create',
        element: <SubscriptionPlanCreatePage />,
      },
      {
        path: 'subscriptions/:id',
        element: <SubscriptionPlanDetailPage />,
      },
      {
        path: 'subscriptions/:id/edit',
        element: <SubscriptionPlanEditPage />,
      },
      {
        path: 'subscriptions/edit/:id',
        element: <SubscriptionPlanEditPage />,
      },
      {
        path: 'billing',
        element: <Navigate to="/admin/tenants" replace />,
      },
      {
        path: 'audit-logs',
        element: <AuditLogPage />,
      },
      {
        path: 'system-logs',
        element: <AuditLogPage />,
      },
      {
        path: 'settings',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'invoices',
        element: <Navigate to="/admin/tenants" replace />,
      },
      {
        path: 'plans',
        element: <SubscriptionPlanPage />,
      },
      {
        path: 'plans/create',
        element: <SubscriptionPlanCreatePage />,
      },
      {
        path: 'plans/:id',
        element: <SubscriptionPlanDetailPage />,
      },
      {
        path: 'plans/:id/edit',
        element: <SubscriptionPlanEditPage />,
      },
      {
        path: 'plans/edit/:id',
        element: <SubscriptionPlanEditPage />,
      },
      {
        path: 'purchase-orders/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'goods-receipts/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'batches/*',
        element: <Navigate to="/store-owner/batches" replace />,
      },
      {
        path: 'expiry/*',
        element: <Navigate to="/store-owner/batches" replace />,
      },
      {
        path: 'expenses/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'customers/*',
        element: <Navigate to="/store-owner/customers" replace />,
      },
      {
        path: 'promotions/*',
        element: <Navigate to="/store-owner/promotions" replace />,
      },
      {
        path: 'vouchers/*',
        element: <Navigate to="/store-owner/vouchers" replace />,
      },
      {
        path: 'reports/pnl',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'pnl',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'cashbook',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'cashbook/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'tax-snapshots',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'tax-snapshots/*',
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'loyalty-config',
        element: <Navigate to="/store-owner/loyalty-config" replace />,
      },
      {
        path: 'orders',
        element: <Navigate to="/store-owner/invoices" replace />,
      },
      {
        path: 'invoices',
        element: <Navigate to="/store-owner/invoices" replace />,
      },
    ],
  },

  // ─── STORE OWNER PORTAL (/store-owner) ───
  {
    path: '/store-owner',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><StoreOwnerDashboardPage /></ProtectedRoute>,
      },
      {
        path: 'dashboard',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><StoreOwnerDashboardPage /></ProtectedRoute>,
      },
      {
        path: 'products',
        element: <ProductListPage />,
      },
      {
        path: 'productions',
        element: <ProductionListPage />,
      },
      {
        path: 'selling-prices',
        element: <ProductSellingPricePage />,
      },
      {
        path: 'categories',
        element: <CategoryListPage />,
      },
      {
        path: 'transfers',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><TransferListPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/create',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><CreateTransferPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/request',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><CreateUrgentTransferRequestPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><TransferDetailPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id/receive',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><ReceiveTransferPage /></ProtectedRoute>,
      },
      {
        path: 'subscriptions',
        element: <StoreSettingsHubPage />,
      },
      {
        path: 'subscriptions/*',
        element: <StoreSettingsHubPage />,
      },
      {
        path: 'settings',
        element: <StoreSettingsHubPage />,
      },
      {
        path: 'settings/*',
        element: <StoreSettingsHubPage />,
      },
      {
        path: 'payment-config',
        element: <Navigate to="/store-owner/subscriptions?tab=finance-accounts" replace />,
      },
      {
        path: 'pos-cash-control',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}>
            <StorePosCashControlPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'cash-control',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}>
            <StorePosCashControlPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'cash-control/*',
        element: <Navigate to="/store-owner/pos-cash-control" replace />,
      },
      {
        path: 'account',
        element: <AccountManagementPage />,
      },
      {
        path: 'account/*',
        element: <AccountManagementPage />,
      },
      {
        path: 'profile',
        element: <Navigate to="/store-owner/account?tab=account-profile" replace />,
      },
      {
        path: 'suppliers',
        element: <SupplierListPage />,
      },
      {
        path: 'suppliers/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'suppliers/branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'suppliers/:id',
        element: <SupplierDetailPage />,
      },
      {
        path: 'suppliers/:id/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'suppliers/:id/branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'stores/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'stores/:id/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'branches/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'purchase-orders/*',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'purchase-orders',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'goods-receipts',
        element: <GoodsReceiptListPage defaultRole="store_owner" />,
      },
      {
        path: 'goods-receipts/create',
        element: <GoodsReceiptFormPage defaultRole="store_owner" />,
      },
      {
        path: 'goods-receipts/:id/edit',
        element: <GoodsReceiptFormPage defaultRole="store_owner" />,
      },
      {
        path: 'goods-receipts/:id',
        element: <GoodsReceiptFormPage defaultRole="store_owner" />,
      },
      {
        path: 'goods-receipts/:id/confirm',
        element: <GoodsReceiptFormPage defaultRole="store_owner" />,
      },
      {
        path: 'supplier-returns/*',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'supplier-returns',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'inventory',
        element: <InventoryListPage />,
      },
      {
        path: 'batches',
        element: <BatchListPage defaultRole="store_owner" />,
      },
      {
        path: 'batches/:batchId/packages',
        element: <BatchPackageManagePage defaultRole="store_owner" />,
      },
      {
        path: 'expiry',
        element: <BatchListPage defaultRole="store_owner" />,
      },
      {
        path: 'stocktakes',
        element: <StocktakeListPage defaultRole="store_owner" />,
      },
      {
        path: 'stocktakes/create',
        element: <StocktakeFormPage defaultRole="store_owner" />,
      },
      {
        path: 'stocktakes/:id',
        element: <StocktakeDetailPage defaultRole="store_owner" />,
      },
      {
        path: 'stocktakes/:id/edit',
        element: <StocktakeFormPage defaultRole="store_owner" />,
      },
      {
        path: 'expenses',
        element: <ServiceExpensesPage />,
      },
      {
        path: 'customers',
        element: <CustomerManagementPage />,
      },
      {
        path: 'reports/pnl',
        element: <Navigate to="/store-owner/finance?tab=pnl" replace />,
      },
      {
        path: 'pnl',
        element: <Navigate to="/store-owner/finance?tab=pnl" replace />,
      },
      {
        path: 'finance',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER']}>
            <FinanceOverviewPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'finance/cashbook',
        element: <Navigate to="/store-owner/cashbook" replace />,
      },
      {
        path: 'finance/*',
        element: <Navigate to="/store-owner/finance" replace />,
      },
      {
        path: 'cashbook',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER']}>
            <CashbookPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'tax-snapshots',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER']}>
            <TaxSnapshotPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'tax',
        element: <Navigate to="/store-owner/tax-snapshots" replace />,
      },
      {
        path: 'accounting-books',
        element: <Navigate to="/store-owner/tax-snapshots" replace />,
      },
      {
        path: 'employees',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><EmployeeListPage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'employees/schedule',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><WorkSchedulePage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'employees/shifts',
        element: <StaffManagementGate><ShiftConfigPage /></StaffManagementGate>,
      },
      {
        path: 'employees/attendance',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><AttendancePage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'employees/approval-requests',
        element: <StaffManagementGate><ApprovalRequestsPage /></StaffManagementGate>,
      },
      {
        path: 'employees/payroll',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><PayslipManagementPage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'promotions',
        element: <PromotionListPage />,
      },
      {
        path: 'vouchers',
        element: <VoucherListPage />,
      },
      {
        path: 'loyalty-config',
        element: <LoyaltyConfigPage />,
      },
      {
        path: 'orders',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      {
        path: 'invoices',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
          {
            path: 'payment-config',
            element: <Navigate to="/store-owner/subscriptions?tab=finance-accounts" replace />,
          },
          {
            path: 'shifts',
            element: (
              <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'ADMIN', 'Admin']}>
                <PosShiftPage />
              </ProtectedRoute>
            ),
          },
    ],
  },

  // ─── DASHBOARD ALIAS (/dashboard) ───
  {
    path: '/dashboard',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <AdminDashboardPage />,
      },
      {
        path: 'products',
        element: <ProductListPage />,
      },
      {
        path: 'categories',
        element: <CategoryListPage />,
      },
      {
        path: 'transfers',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><TransferListPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/create',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><CreateTransferPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/request',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><CreateUrgentTransferRequestPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><TransferDetailPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id/receive',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><ReceiveTransferPage /></ProtectedRoute>,
      },
      {
        path: 'tenants',
        element: <TenantManagementPage />,
      },
      {
        path: 'suppliers',
        element: <SupplierListPage />,
      },
      {
        path: 'suppliers/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'suppliers/branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'suppliers/:id',
        element: <SupplierDetailPage />,
      },
      {
        path: 'suppliers/:id/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'suppliers/:id/branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: 'purchase-orders/*',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'purchase-orders',
        element: <Navigate to="/store-owner/dashboard" replace />,
      },
      {
        path: 'expenses',
        element: <Navigate to="/store-owner/expenses" replace />,
      },
      {
        path: 'customers',
        element: <CustomerManagementPage />,
      },
      {
        path: 'employees',
        element: <StaffManagementGate><EmployeeListPage /></StaffManagementGate>,
      },
      {
        path: 'employees/schedule',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><WorkSchedulePage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'employees/shifts',
        element: <StaffManagementGate><ShiftConfigPage /></StaffManagementGate>,
      },
      {
        path: 'employees/attendance',
        element: <StaffManagementGate><AttendancePage /></StaffManagementGate>,
      },
      {
        path: 'employees/approval-requests',
        element: <StaffManagementGate><ApprovalRequestsPage /></StaffManagementGate>,
      },
      {
        path: 'employees/payroll',
        element: <StaffManagementGate><PayslipManagementPage /></StaffManagementGate>,
      },
      {
        path: 'promotions',
        element: <PromotionListPage />,
      },
      {
        path: 'vouchers',
        element: <VoucherListPage />,
      },
      {
        path: 'loyalty-config',
        element: <LoyaltyConfigPage />,
      },
      {
        path: 'orders',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      {
        path: 'invoices',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      {
        path: 'cashbook',
        element: <Navigate to="/store-owner/cashbook" replace />,
      },
    ],
  },

  // ─── SHORTCUTS TOP-LEVEL ROUTES ───
  // Products
  {
    path: '/products',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <ProductListPage />,
      },
      {
        path: 'categories',
        element: <CategoryListPage />,
      },
    ],
  },
  {
    path: '/categories',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <CategoryListPage />,
      },
    ],
  },

  // Transfers
  {
    path: '/transfers',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><TransferListPage /></ProtectedRoute>,
      },
      {
        path: 'create',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner']}><CreateTransferPage /></ProtectedRoute>,
      },
      {
        path: ':id',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><TransferDetailPage /></ProtectedRoute>,
      },
      {
        path: ':id/receive',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><ReceiveTransferPage /></ProtectedRoute>,
      },
    ],
  },

  // Employees
  {
    path: '/employees',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <StaffManagementGate><EmployeeListPage /></StaffManagementGate>,
      },
      {
        path: 'schedule',
        element: (
          <ProtectedRoute allowedRoles={['STORE_OWNER', 'ADMIN', 'StoreOwner', 'Admin']}>
            <StaffManagementGate><WorkSchedulePage /></StaffManagementGate>
          </ProtectedRoute>
        ),
      },
      {
        path: 'shifts',
        element: <StaffManagementGate><ShiftConfigPage /></StaffManagementGate>,
      },
      {
        path: 'attendance',
        element: <StaffManagementGate><AttendancePage /></StaffManagementGate>,
      },
      {
        path: 'payroll',
        element: <StaffManagementGate><PayslipManagementPage /></StaffManagementGate>,
      },
      {
        path: 'stocktakes',
        element: <StocktakeListPage defaultRole="employee" />,
      },
      {
        path: 'stocktakes/create',
        element: <StocktakeFormPage defaultRole="employee" />,
      },
      {
        path: 'stocktakes/:id',
        element: <StocktakeDetailPage defaultRole="employee" />,
      },
      {
        path: 'stocktakes/:id/edit',
        element: <StocktakeFormPage defaultRole="employee" />,
      },
      {
        path: 'transfers',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><TransferListPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/request',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><CreateUrgentTransferRequestPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><TransferDetailPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id/receive',
        element: <ProtectedRoute allowedRoles={['STORE_OWNER', 'StoreOwner', 'STAFF', 'Staff']}><ReceiveTransferPage /></ProtectedRoute>,
      },
    ],
  },

  // ─── EMPLOYEE PORTAL (/employee) ───
  {
    path: '/employee',
    element: <EmployeeLayout />,
    children: [
      {
        index: true,
        element: <Navigate to="/employee/attendance" replace />,
      },
      {
        path: 'schedule',
        element: <Navigate to="/employee/attendance" replace />,
      },
      {
        path: 'attendance',
        element: <StaffManagementGate isOwner={false}><AttendancePage /></StaffManagementGate>,
      },
      {
        path: 'payroll',
        element: <StaffManagementGate isOwner={false}><PayslipManagementPage /></StaffManagementGate>,
      },
      {
        path: 'inventory',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <InventoryListPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'batches',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <BatchListPage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'batches/:batchId/packages',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <BatchPackageManagePage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'stocktakes',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <StocktakeListPage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'stocktakes/create',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <StocktakeFormPage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'stocktakes/:id',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <StocktakeDetailPage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'stocktakes/:id/edit',
        element: (
          <ProtectedRoute allowedRoles={['STAFF', 'Staff']}>
            <StocktakeFormPage defaultRole="employee" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'transfers',
        element: <ProtectedRoute allowedRoles={['STAFF', 'Staff', 'STORE_OWNER', 'StoreOwner']}><TransferListPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/request',
        element: <ProtectedRoute allowedRoles={['STAFF', 'Staff', 'STORE_OWNER', 'StoreOwner']}><CreateUrgentTransferRequestPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id',
        element: <ProtectedRoute allowedRoles={['STAFF', 'Staff', 'STORE_OWNER', 'StoreOwner']}><TransferDetailPage /></ProtectedRoute>,
      },
      {
        path: 'transfers/:id/receive',
        element: <ProtectedRoute allowedRoles={['STAFF', 'Staff', 'STORE_OWNER', 'StoreOwner']}><ReceiveTransferPage /></ProtectedRoute>,
      },
      {
        path: 'purchase-orders/*',
        element: <Navigate to="/employee/attendance" replace />,
      },
      {
        path: 'purchase-orders',
        element: <Navigate to="/employee/attendance" replace />,
      },
      {
        path: 'goods-receipts/*',
        element: <Navigate to="/employee/attendance" replace />,
      },
      {
        path: 'goods-receipts',
        element: <Navigate to="/employee/attendance" replace />,
      },
    ],
  },

  // Customers
  {
    path: '/customers',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <CustomerManagementPage />,
      },
    ],
  },

  // Suppliers
  {
    path: '/suppliers',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <SupplierListPage />,
      },
      {
        path: 'products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: 'branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
      {
        path: ':id',
        element: <SupplierDetailPage />,
      },
      {
        path: ':id/products',
        element: <Navigate to="/store-owner/products" replace />,
      },
      {
        path: ':id/branches',
        element: <Navigate to="/store-owner/suppliers" replace />,
      },
    ],
  },

  // Expenses Shortcut (FE-07)
  {
    path: '/expenses',
    element: <Navigate to="/store-owner/expenses" replace />,
  },
  {
    path: '/expenses/*',
    element: <Navigate to="/store-owner/expenses" replace />,
  },

  // Tax Snapshots Shortcut - Household Tax Books
  {
    path: '/tax-snapshots',
    element: <Navigate to="/store-owner/tax-snapshots" replace />,
  },
  {
    path: '/tax-snapshots/*',
    element: <Navigate to="/store-owner/tax-snapshots" replace />,
  },
  {
    path: '/tax',
    element: <Navigate to="/store-owner/tax-snapshots" replace />,
  },
  {
    path: '/accounting-books',
    element: <Navigate to="/store-owner/tax-snapshots" replace />,
  },
  {
    path: '/pnl',
    element: <Navigate to="/store-owner/finance?tab=pnl" replace />,
  },

  // Cashbook Shortcut - Cash & Bank Ledger
  {
    path: '/cashbook',
    element: <Navigate to="/store-owner/cashbook" replace />,
  },
  {
    path: '/cashbook/*',
    element: <Navigate to="/store-owner/cashbook" replace />,
  },

  // Cash Control Shortcut - Drawers, Approvals & Shifts
  {
    path: '/cash-control',
    element: <Navigate to="/store-owner/pos-cash-control" replace />,
  },
  {
    path: '/cash-control/*',
    element: <Navigate to="/store-owner/pos-cash-control" replace />,
  },
  {
    path: '/pos-cash-control',
    element: <Navigate to="/store-owner/pos-cash-control" replace />,
  },
  {
    path: '/pos-cash-control/*',
    element: <Navigate to="/store-owner/pos-cash-control" replace />,
  },
  {
    path: '/shifts',
    element: <Navigate to="/store-owner/shifts" replace />,
  },
  {
    path: '/shifts/*',
    element: <Navigate to="/store-owner/shifts" replace />,
  },

  // Promotions
  {
    path: '/promotions',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <PromotionListPage />,
      },
      {
        path: 'vouchers',
        element: <VoucherListPage />,
      },
      {
        path: 'loyalty-config',
        element: <LoyaltyConfigPage />,
      },
    ],
  },

  // ─── POS SYSTEM (/pos) ───
  {
    path: '/pos',
    element: <PosLayout />,
    children: [
      {
        index: true,
        element: <PosCheckoutPage />,
      },
      {
        path: 'orders',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      {
        path: 'invoices',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
    ],
  },

  // ─── EMPLOYEE APP (/employee) ───
  {
    path: '/employee',
    children: [
      {
        index: true,
        element: <Navigate to="/employee/pos" replace />,
      },
      {
        path: 'pos',
        element: <PosLayout />,
        children: [
          {
            index: true,
            element: <PosCheckoutPage />,
          },
          {
            path: 'orders',
            element: <InvoiceManagementPage />,
          },
          {
            path: 'invoices',
            element: <InvoiceManagementPage />,
          },
        ],
      },
      {
        path: 'orders',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      {
        path: 'invoices',
        element: <ProtectedRoute><InvoiceManagementPage /></ProtectedRoute>,
      },
      // Matrix đặt hàng employee đã gắn dưới EmployeeLayout (/employee/... ở block trên)
    ],
  },

  // ─── WEB STORE (/store) ───
  {
    path: '/store',
    element: <WebStoreLayout />,
    children: [
      {
        index: true,
        element: <div className="text-gray-600">Gian hàng trực tuyến Mini Web Store</div>,
      },
    ],
  },

  // ─── AUTHENTICATION (/auth) ───
  {
    path: '/auth',
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <Navigate to="/auth/login" replace />,
      },
      {
        path: 'login',
        element: <LoginPage />,
      },
      {
        path: 'register',
        element: <RegisterPage />,
      },
      {
        path: 'forgot-password',
        element: <ForgotPasswordPage />,
      },
    ],
  },
  // Đường dẫn rút gọn tiện dụng
  {
    path: '/login',
    element: <Navigate to="/auth/login" replace />,
  },
  {
    path: '/register',
    element: <Navigate to="/auth/register" replace />,
  },
  {
    path: '/forgot-password',
    element: <Navigate to="/auth/forgot-password" replace />,
  },

  // ─── BRANCH PORTAL (/branch) ───
  {
    path: '/branch/*',
    element: <Navigate to="/store-owner/dashboard" replace />,
  },

  // ─── GOODS RECEIPTS SHORTCUTS ───
  {
    path: '/goods-receipts/*',
    element: <Navigate to="/store-owner/goods-receipts" replace />,
  },
  {
    path: '/goods-receipts',
    element: <Navigate to="/store-owner/goods-receipts" replace />,
  },
  // /employee/goods-receipts đã gắn dưới EmployeeLayout — không dùng StoreOwnerLayout (staff bị redirect)

  // ─── BATCH & EXPIRY MANAGEMENT SHORTCUTS (FE-02) ───
  {
    path: '/batches',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <BatchListPage defaultRole="store_owner" />,
      },
    ],
  },
  {
    path: '/expiry',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <BatchListPage defaultRole="store_owner" />,
      },
    ],
  },
  // /employee/batches đã gắn dưới EmployeeLayout — không dùng StoreOwnerLayout (staff bị redirect)
  {
    path: '/stocktakes',
    element: <StoreOwnerLayout />,
    children: [
      {
        index: true,
        element: <StocktakeListPage defaultRole="store_owner" />,
      },
      {
        path: 'create',
        element: <StocktakeFormPage defaultRole="store_owner" />,
      },
      {
        path: ':id',
        element: <StocktakeDetailPage defaultRole="store_owner" />,
      },
      {
        path: ':id/edit',
        element: <StocktakeFormPage defaultRole="store_owner" />,
      },
    ],
  },

  // Catch-all fallback
  {
    path: '*',
    element: <Navigate to="/store-owner/dashboard" replace />,
  },
]);

export default router;
