import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { taxSnapshotApi } from '../api/taxSnapshotApi';
import { CreateTaxSnapshotModal } from '../components/CreateTaxSnapshotModal';
import { TaxSnapshotsHistoryView } from '../components/TaxSnapshotsHistoryView';
import { AccountingBooksView } from '../components/AccountingBooksView';
import {
  TaxCalculationMethod,
  TaxPeriodType,
  HouseholdTaxGroup,
  type HouseholdTaxSummaryDto,
  type HouseholdTaxSnapshotDto,
} from '../types/taxSnapshot';
import { financeHttpClient } from '../../../api/financeHttpClient';

vi.mock('../../../api/financeHttpClient', () => ({
  financeHttpClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('Tax Snapshot Finalization & Supersede UI Tests (No PIN)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. taxSnapshotApi Supersede Payload', () => {
    it('createSnapshot includes allowSupersedeExisting and rectificationReason without securityPin', async () => {
      vi.mocked(financeHttpClient.post).mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            id: 'SNAP-2026-Q3-REV2',
            revisionNumber: 2,
            year: 2026,
            periodType: TaxPeriodType.Quarter,
            periodNumber: 3,
            totalTaxAmount: 10000000,
          },
        },
      });

      const res = await taxSnapshotApi.createSnapshot({
        year: 2026,
        periodType: TaxPeriodType.Quarter,
        periodNumber: 3,
        calculationMethod: TaxCalculationMethod.RevenuePercentage,
        applyVatReduction2026: true,
        allowSupersedeExisting: true,
        rectificationReason: 'Dieu chinh theo bien ban kiem tra so 45',
      });

      expect(res.id).toBe('SNAP-2026-Q3-REV2');
      const [, payload] = vi.mocked(financeHttpClient.post).mock.calls[0];
      expect(payload).not.toHaveProperty('securityPin');
      expect(financeHttpClient.post).toHaveBeenCalledWith(
        '/tax/household/snapshots',
        expect.objectContaining({
          allowSupersedeExisting: true,
          rectificationReason: 'Dieu chinh theo bien ban kiem tra so 45',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Idempotency-Key': expect.any(String),
          }),
        })
      );
    });
  });

  describe('2. CreateTaxSnapshotModal 2-Step Flow & Supersede', () => {
    const mockSummary: HouseholdTaxSummaryDto = {
      year: 2026,
      periodType: TaxPeriodType.Quarter,
      periodNumber: 3,
      branchName: 'Toàn hệ thống',
      annualAccumulatedRevenue: 500000000,
      priorPeriodsAccumulatedRevenue: 300000000,
      householdGroup: HouseholdTaxGroup.Group2_1BTo3B,
      householdGroupName: 'Nhóm 2 (1 tỷ - 3 tỷ)',
      calculationMethod: TaxCalculationMethod.RevenuePercentage,
      isTaxExempt: false,
      taxExemptionThreshold: 1000000000,
      grossRevenueInPeriod: 200000000,
      discountAmountInPeriod: 0,
      returnAmountInPeriod: 0,
      taxableRevenueInPeriod: 200000000,
      vatRate: 1.0,
      isVatReduced: false,
      vatTaxableRevenue: 200000000,
      vatAmount: 2000000,
      pitRate: 0.5,
      pitTaxableRevenue: 200000000,
      pitAmount: 1000000,
      deductibleExpensesInPeriod: 0,
      ytdRevenue: 500000000,
      ytdExpenses: 0,
      taxableIncomeYtd: 0,
      taxDueYtd: 0,
      priorDeclaredPitTax: 0,
      overpaidTaxCarry: 0,
      taxableIncomeDeclaration: 0,
      declarationPitAmount: 0,
      totalTaxAmount: 3000000,
      booksSummary: {
        primaryBookCode: 'S2a-HKD',
        totalRecordedRevenue: 200000000,
        totalRecordedExpenses: 0,
        totalCashAndBankReceipts: 200000000,
        totalCashAndBankDisbursements: 0,
        totalTaxObligationsAccrued: 3000000,
        totalTaxPaidToState: 0,
      },
      isFinalized: false,
    };

    it('renders a 2-step wizard with no Security PIN input or PIN management links', () => {
      render(
        <CreateTaxSnapshotModal
          isOpen={true}
          onClose={vi.fn()}
          summary={mockSummary}
          calculationMethod={TaxCalculationMethod.RevenuePercentage}
          applyVatReduction={false}
          onSubmit={vi.fn()}
        />
      );

      expect(screen.getByText('Bước 1/2')).toBeInTheDocument();

      // Move to Step 2 (final confirmation directly without PIN step)
      const nextBtn = screen.getByRole('button', { name: /^Tiếp tục/i });
      fireEvent.click(nextBtn);

      expect(screen.getByText('Bước 2/2')).toBeInTheDocument();
      expect(screen.queryByLabelText('Mã PIN bảo mật')).not.toBeInTheDocument();
      expect(screen.queryByText(/Quên mã PIN/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Đổi mã PIN/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/PIN đã nhập/i)).not.toBeInTheDocument();
    });

    it('displays supersede warning when period is already finalized', () => {
      const existingSnapshot: HouseholdTaxSnapshotDto = {
        id: 'SNAP-2026-Q3-001',
        year: 2026,
        periodType: TaxPeriodType.Quarter,
        periodNumber: 3,
        taxableRevenueInPeriod: 200000000,
        totalTaxAmount: 3000000,
        vatAmount: 2000000,
        pitAmount: 1000000,
        vatRate: 1.0,
        pitRate: 0.5,
        isTaxExempt: false,
        householdGroup: HouseholdTaxGroup.Group2_1BTo3B,
        calculationMethod: TaxCalculationMethod.RevenuePercentage,
        finalizedBy: 'StoreOwner',
        finalizedAtUtc: '2026-10-15T10:00:00Z',
        annualAccumulatedRevenue: 500000000,
        revisionNumber: 1,
      };

      render(
        <CreateTaxSnapshotModal
          isOpen={true}
          onClose={vi.fn()}
          summary={mockSummary}
          calculationMethod={TaxCalculationMethod.RevenuePercentage}
          applyVatReduction={false}
          existingFinalizedSnapshot={existingSnapshot}
          onSubmit={vi.fn()}
        />
      );

      expect(screen.getByText(/Kỳ này đã được chốt\. Bản mới sẽ thay thế/i)).toBeInTheDocument();
      expect(
        screen.getByText('Tôi hiểu và đồng ý tạo bản chốt thay thế')
      ).toBeInTheDocument();
    });

    it('successfully completes 2-step supersede flow when checkbox is checked and reason is provided', async () => {
      const existingSnapshot: HouseholdTaxSnapshotDto = {
        id: 'SNAP-2026-Q1-001',
        year: 2026,
        periodType: TaxPeriodType.Quarter,
        periodNumber: 1,
        taxableRevenueInPeriod: 470000000,
        totalTaxAmount: 0,
        vatAmount: 0,
        pitAmount: 0,
        vatRate: 0,
        pitRate: 0,
        isTaxExempt: true,
        householdGroup: HouseholdTaxGroup.Group1_Under1B,
        calculationMethod: TaxCalculationMethod.RevenuePercentage,
        finalizedBy: 'Cô Ba',
        finalizedAtUtc: '2026-04-12T14:15:00Z',
        annualAccumulatedRevenue: 470000000,
        revisionNumber: 0,
      };

      const handleSubmit = vi.fn().mockResolvedValue({
        id: 'SNAP-2026-Q1-002',
        revisionNumber: 1,
        year: 2026,
        periodType: TaxPeriodType.Quarter,
        periodNumber: 1,
        totalTaxAmount: 0,
        finalizedAtUtc: new Date().toISOString(),
      });

      render(
        <CreateTaxSnapshotModal
          isOpen={true}
          onClose={vi.fn()}
          summary={{ ...mockSummary, year: 2026, periodNumber: 1 }}
          calculationMethod={TaxCalculationMethod.RevenuePercentage}
          applyVatReduction={false}
          existingFinalizedSnapshot={existingSnapshot}
          onSubmit={handleSubmit}
        />
      );

      // Step 1: Next button is disabled until checkbox and reason are provided
      const nextStepBtn = screen.getByRole('button', { name: /^Tiếp tục/i });
      expect(nextStepBtn).toBeDisabled();

      const checkbox = screen.getByRole('checkbox', { name: /Tôi hiểu và đồng ý tạo bản chốt thay thế/i });
      fireEvent.click(checkbox);
      expect(nextStepBtn).toBeDisabled(); // Still disabled because reason is empty

      const reasonInput = screen.getByPlaceholderText(/Nhập lý do điều chỉnh/i);
      fireEvent.change(reasonInput, { target: { value: 'BBĐC-01/2026: Điều chỉnh theo quyết định thanh tra' } });
      expect(nextStepBtn).not.toBeDisabled();

      // Proceed to Step 2
      fireEvent.click(nextStepBtn);

      // Step 2: Consent checkbox MUST default to unchecked (BUG-033)
      const consentCheckbox = screen.getByRole('checkbox', { name: /Tôi xác nhận số liệu trên là chính xác/i });
      expect(consentCheckbox).not.toBeChecked();

      const sealBtn = screen.getByRole('button', { name: /Chốt kỳ sổ/i });
      expect(sealBtn).toBeDisabled();

      fireEvent.click(consentCheckbox);
      expect(consentCheckbox).toBeChecked();
      expect(sealBtn).not.toBeDisabled();

      fireEvent.click(sealBtn);

      await waitFor(() => {
        expect(handleSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            year: 2026,
            periodType: TaxPeriodType.Quarter,
            periodNumber: 1,
            allowSupersedeExisting: true,
            rectificationReason: 'BBĐC-01/2026: Điều chỉnh theo quyết định thanh tra',
            confirmEstimatedCogsResponsible: true,
          })
        );
      });
    });

    it('surfaces a locked-period rejection from the server without creating a local snapshot', async () => {
      vi.mocked(financeHttpClient.post).mockRejectedValue({ response: { data: { message: 'Kỳ tính thuế đã được chốt và khóa sổ.' } } });
      await expect(taxSnapshotApi.createSnapshot({ year: 2026, periodType: TaxPeriodType.Quarter, periodNumber: 4,
        calculationMethod: TaxCalculationMethod.RevenuePercentage, applyVatReduction2026: false })).rejects.toThrow('đã được chốt và khóa sổ');
    });

    it('fails closed in HMAC verification modal when integrity verification fails (BUG-075)', async () => {
      vi.mocked(financeHttpClient.get).mockRejectedValueOnce(new Error('Network error'));

      const snapshot: HouseholdTaxSnapshotDto = {
        id: 'SNAP-2026-Q1-FAIL',
        year: 2026,
        periodType: TaxPeriodType.Quarter,
        periodNumber: 1,
        taxableRevenueInPeriod: 200000000,
        totalTaxAmount: 3000000,
        vatAmount: 2000000,
        pitAmount: 1000000,
        vatRate: 1.0,
        pitRate: 0.5,
        isTaxExempt: false,
        householdGroup: HouseholdTaxGroup.Group2_1BTo3B,
        calculationMethod: TaxCalculationMethod.RevenuePercentage,
        finalizedBy: 'StoreOwner',
        finalizedAtUtc: '2026-04-10T10:00:00Z',
        annualAccumulatedRevenue: 500000000,
        auditSignatureHash: 'abcdef1234567890abcdef1234567890',
      };

      render(
        <TaxSnapshotsHistoryView
          snapshots={[snapshot]}
          isLoading={false}
          onViewDetail={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra toàn vẹn/i }));

      await waitFor(() => {
        expect(screen.getByText(/Phát hiện sai lệch dữ liệu chốt sổ/i)).toBeInTheDocument();
      });

      expect(screen.queryByText(/Dữ liệu chốt sổ nguyên vẹn/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Đã xác minh' })).not.toBeInTheDocument();
      expect(screen.getByText('Đóng')).toBeInTheDocument();
    });

    it('does not hardcode personal signer names in A4 print signature footer (BUG-078)', async () => {
      vi.mocked(financeHttpClient.get).mockResolvedValue({ data: { data: [] } });
      render(
        <AccountingBooksView
          summary={mockSummary}
          year={2026}
          periodType={TaxPeriodType.Quarter}
          periodNumber={3}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('NGƯỜI ĐẠI DIỆN HỘ KINH DOANH')).toBeInTheDocument();
      });

      expect(screen.queryByText('Nguyễn Thị Thu Ngân')).not.toBeInTheDocument();
      expect(screen.queryByText('Trần Văn Kế Toán')).not.toBeInTheDocument();
      expect(screen.queryByText('Cô Ba - Đại diện HKD')).not.toBeInTheDocument();
    });
  });
});
