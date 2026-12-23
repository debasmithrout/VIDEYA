import { useState } from 'react';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { recordAdminFinanceExpense } from '@/services/sellingGstService';
import type { SellingGstDashboardData } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';
import { computeGstComposition } from './financeDisplayHelpers';

export function SellingGstCoreBreakdowns({
  data,
  isDevPreview,
  endDateIst,
  canSeeFinancialDetails,
  expandedSections,
  onToggleSection,
  onToast,
}: {
  data: SellingGstDashboardData;
  isDevPreview: boolean;
  endDateIst: string;
  canSeeFinancialDetails: boolean;
  expandedSections: Record<'A' | 'C' | 'D' | 'E', boolean>;
  onToggleSection: (key: 'A' | 'C' | 'D' | 'E') => void;
  onToast: (msg: string) => void;
}) {
  const [expCategory, setExpCategory] = useState('Courier / Packaging');
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expSaving, setExpSaving] = useState(false);

  const gstComp = computeGstComposition(data.gstSummary);

  return (
    <div className="space-y-5 min-w-0">
      {/* Section A/B & Section C */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        <section className="min-w-0 admin-card overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('A')}
            className="w-full px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#0A84FF] block">
                Sections A &amp; B
              </span>
              <span className="font-bold text-sm text-[#111827]">
                Product Sales &amp; Customer Fee Collections
              </span>
            </div>
            {expandedSections.A ? (
              <ChevronUp className="w-4 h-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B]" />
            )}
          </button>

          {expandedSections.A && (
            <div className="p-5 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#475569]">Total Product MRP (Illustrative Base)</span>
                <strong className="font-mono text-[#111827] tabular-nums">
                  {formatInr(data.productSalesSummary.totalMrpInr)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">Units Sold ({data.dateRange.periodLabel})</span>
                <strong className="font-mono text-[#111827] tabular-nums" data-testid="section-a-units-sold">
                  {data.productSalesSummary.unitsSold !== null
                    ? `${data.productSalesSummary.unitsSold} units`
                    : data.sectionStatus?.products?.status === 'restricted'
                      ? 'RESTRICTED (403)'
                      : 'UNAVAILABLE'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">Product + Coupon Discounts</span>
                <span className="font-mono text-[#D97706] tabular-nums">
                  -
                  {formatInr(
                    data.productSalesSummary.productDiscountsInr +
                      data.productSalesSummary.couponDiscountsInr
                  )}
                </span>
              </div>
              <div className="flex justify-between font-bold border-t border-[#E2E8F0] pt-2.5 text-[#111827]">
                <span>Net Product Sales</span>
                <span className="font-mono tabular-nums">
                  {formatInr(data.productSalesSummary.netProductSalesInr)}
                </span>
              </div>

              <div className="pt-3 border-t border-[#F1F5F9] space-y-1.5">
                <p className="font-mono text-[10px] uppercase text-[#0A84FF] font-semibold">
                  Customer Charges Collected (Separate from Business Expenses)
                </p>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Delivery Fees Collected</span>
                  <span className="font-mono text-[#111827] tabular-nums">
                    {formatInr(data.overview.deliveryFeesCollectedInr)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Packaging Fees Collected</span>
                  <span className="font-mono text-[#111827] tabular-nums">
                    {formatInr(data.overview.packagingFeesCollectedInr)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Other Customer Charges</span>
                  <span className="font-mono text-[#111827] tabular-nums">
                    {formatInr(data.overview.otherCustomerChargesInr)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Section C: GST Summary */}
        <section data-testid="gst-breakdown-section" className="min-w-0 admin-card overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('C')}
            className="w-full px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#0A84FF] block">
                Section C · Non-Filing Reconciliation
              </span>
              <span className="font-bold text-sm text-[#111827]">
                GST Collected &amp; Credit Note Overview
              </span>
            </div>
            {expandedSections.C ? (
              <ChevronUp className="w-4 h-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B]" />
            )}
          </button>

          {expandedSections.C && (
            <div className="p-5 space-y-3 text-xs">
              {data.sectionStatus?.gst && data.sectionStatus.gst.status !== 'ok' ? (
                <div
                  data-testid={`gst-section-${data.sectionStatus.gst.status}`}
                  className="p-4 rounded-[8px] border border-[#DC2626]/30 bg-[#DC2626]/5 space-y-1"
                >
                  <strong className="font-mono text-xs text-[#B91C1C] uppercase block">
                    {data.sectionStatus.gst.status === 'restricted'
                      ? 'GST BREAKDOWN RESTRICTED (403)'
                      : `GST SUMMARY UNAVAILABLE (HTTP ${data.sectionStatus.gst.httpStatus ?? 500})`}
                  </strong>
                  <p className="text-[#475569]">
                    {data.sectionStatus.gst.message || data.gstSummary.statusBanner}
                  </p>
                </div>
              ) : !gstComp.available ? (
                <div className="p-4 rounded-[8px] border border-[#D97706]/35 bg-[#D97706]/8 space-y-1">
                  <strong className="font-mono text-xs text-[#B45309] uppercase block">
                    GST DATA PENDING BACKEND
                  </strong>
                  <p className="text-[#475569]">{data.gstSummary.statusBanner}</p>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-[#64748B]">{data.gstSummary.statusBanner}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px]">
                      <span className="font-mono text-[10px] uppercase block text-[#64748B]">
                        Taxable Sales
                      </span>
                      <strong className="font-mono text-sm text-[#111827] tabular-nums">
                        {gstComp.taxableValueInr !== null ? formatInr(gstComp.taxableValueInr) : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px]">
                      <span className="font-mono text-[10px] uppercase block text-[#64748B]">
                        CGST ({gstComp.cgstSharePct}%)
                      </span>
                      <strong className="font-mono text-sm text-[#0A84FF] tabular-nums">
                        {gstComp.cgstInr !== null ? formatInr(gstComp.cgstInr) : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px]">
                      <span className="font-mono text-[10px] uppercase block text-[#64748B]">
                        SGST ({gstComp.sgstSharePct}%)
                      </span>
                      <strong className="font-mono text-sm text-[#16A34A] tabular-nums">
                        {gstComp.sgstInr !== null ? formatInr(gstComp.sgstInr) : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px]">
                      <span className="font-mono text-[10px] uppercase block text-[#64748B]">
                        IGST ({gstComp.igstSharePct}%)
                      </span>
                      <strong className="font-mono text-sm text-[#111827] tabular-nums">
                        {gstComp.igstInr !== null ? formatInr(gstComp.igstInr) : '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <span className="text-[#475569]">Total GST Collected (Never counted as profit)</span>
                      <span className="font-mono font-semibold text-[#111827] tabular-nums">
                        {gstComp.totalGstCollectedInr !== null
                          ? formatInr(gstComp.totalGstCollectedInr)
                          : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#475569]">GST Reversed via Credit Notes / Refunds</span>
                      <span className="font-mono text-[#DC2626] tabular-nums">
                        {gstComp.creditNotesTaxReversalInr !== null
                          ? `-${formatInr(gstComp.creditNotesTaxReversalInr)}`
                          : 'Unavailable'}
                      </span>
                    </div>
                    {gstComp.netGstLiabilityEstimateInr !== null && (
                      <div className="flex justify-between font-bold border-t border-[#E2E8F0] pt-2 text-[#111827]">
                        <span>Backend Net GST Reconciliation Estimate (Non-filing)</span>
                        <span className="font-mono text-[#0A84FF] tabular-nums">
                          {formatInr(gstComp.netGstLiabilityEstimateInr)}
                        </span>
                      </div>
                    )}
                  </div>

                  {data.gstSummary.periodBreakdown.length > 0 && (
                    <div className="pt-2 border-t border-[#F1F5F9] overflow-x-auto">
                      <table className="w-full text-left text-[11px] font-mono">
                        <thead>
                          <tr className="text-[10px] uppercase text-[#64748B] border-b border-[#E2E8F0]">
                            <th className="py-1.5 pr-2">Period</th>
                            <th className="py-1.5 px-2 text-right">Taxable</th>
                            <th className="py-1.5 px-2 text-right">CGST</th>
                            <th className="py-1.5 px-2 text-right">SGST</th>
                            <th className="py-1.5 px-2 text-right">IGST</th>
                            <th className="py-1.5 pl-2 text-right">Total GST</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                          {data.gstSummary.periodBreakdown.map((g) => (
                            <tr key={g.periodLabel}>
                              <td className="py-1.5 pr-2 font-sans font-medium text-[#111827]">
                                {g.periodLabel}
                              </td>
                              <td className="py-1.5 px-2 text-right">{formatInr(g.taxableValueInr)}</td>
                              <td className="py-1.5 px-2 text-right">{formatInr(g.cgstInr)}</td>
                              <td className="py-1.5 px-2 text-right">{formatInr(g.sgstInr)}</td>
                              <td className="py-1.5 px-2 text-right">{formatInr(g.igstInr)}</td>
                              <td className="py-1.5 pl-2 text-right font-bold text-[#111827]">
                                {formatInr(g.totalGstInr)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Section D & Section E */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        <section className="min-w-0 lg:col-span-7 admin-card overflow-hidden">
          <button
            type="button"
            onClick={() => onToggleSection('D')}
            className="w-full px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#0A84FF] block">
                Section D · OWNER Ledger
              </span>
              <span className="font-bold text-sm text-[#111827]">
                Actual Business Expenses (Isolated from Customer Fees)
              </span>
            </div>
            {expandedSections.D ? (
              <ChevronUp className="w-4 h-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B]" />
            )}
          </button>

          {expandedSections.D && (
            <div className="p-5">
              {!canSeeFinancialDetails ||
              data.sectionStatus?.expenses?.status === 'restricted' ? (
                <div
                  data-testid="expenses-restricted-notice"
                  className="p-4 rounded-[8px] border border-[#D97706]/35 bg-[#D97706]/8 text-xs text-[#92400E]"
                >
                  COGS, Shiprocket courier bills, gateway MDR, and operating expense ledgers are restricted strictly to <strong>OWNER</strong> (`analytics:financial_details`).
                </div>
              ) : data.sectionStatus?.expenses?.status === 'unavailable' ? (
                <div
                  data-testid="expenses-unavailable-notice"
                  className="p-4 rounded-[8px] border border-[#DC2626]/30 bg-[#DC2626]/6 text-xs text-[#B91C1C]"
                >
                  {data.sectionStatus.expenses.message ||
                    'Business expenses endpoint returned an error; remaining metrics loaded safely.'}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] font-mono text-[10px] uppercase text-[#64748B]">
                          <th className="py-2 pr-3">Expense Category</th>
                          <th className="py-2 px-3">Source</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 pl-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {data.expenses.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-5 text-center text-[#64748B] font-mono">
                              No business expense entries recorded for this period.
                            </td>
                          </tr>
                        ) : (
                          data.expenses.map((exp) => (
                            <tr key={exp.id} className="hover:bg-[#F8FAFC]">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-[#111827]">{exp.category}</p>
                                <p className="text-[11px] text-[#64748B]">{exp.explanation}</p>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[10px] text-[#475569]">
                                {exp.source}
                              </td>
                              <td className="py-2.5 px-3">
                                <StatusBadge
                                  label={exp.recordingStatus}
                                  tone={exp.recordingStatus === 'Recorded' ? 'success' : 'warning'}
                                />
                              </td>
                              <td className="py-2.5 pl-3 text-right font-mono font-bold text-[#111827] tabular-nums">
                                {exp.amountInr !== null ? formatInr(exp.amountInr) : 'Pending'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {!isDevPreview && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const amountNum = Number(expAmount);
                        if (
                          !expDescription.trim() ||
                          !Number.isFinite(amountNum) ||
                          amountNum <= 0
                        ) {
                          onToast('Enter a valid expense description and positive INR amount.');
                          return;
                        }
                        setExpSaving(true);
                        try {
                          await recordAdminFinanceExpense({
                            category: expCategory,
                            description: expDescription.trim(),
                            amountInr: amountNum,
                            incurredDateIst: endDateIst,
                          });
                          setExpDescription('');
                          setExpAmount('');
                          onToast('Recorded expense entry on backend (/admin/finance/expenses).');
                        } catch (err) {
                          onToast(
                            err instanceof Error ? err.message : 'Failed to save expense entry.'
                          );
                        } finally {
                          setExpSaving(false);
                        }
                      }}
                      className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2 text-xs"
                    >
                      <select
                        aria-label="Expense Category"
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] bg-white text-xs"
                      >
                        <option value="Courier / Packaging">Courier / Packaging</option>
                        <option value="Gateway / MDR Fees">Gateway / MDR Fees</option>
                        <option value="Marketing & Editorial">Marketing &amp; Editorial</option>
                        <option value="Operating Expense">Operating Expense</option>
                      </select>
                      <input
                        type="text"
                        value={expDescription}
                        onChange={(e) => setExpDescription(e.target.value)}
                        placeholder="Expense note..."
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] text-xs"
                      />
                      <input
                        type="number"
                        min={1}
                        value={expAmount}
                        onChange={(e) => setExpAmount(e.target.value)}
                        placeholder="Amount ₹"
                        className="w-28 px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] text-xs font-mono"
                      />
                      <button
                        type="submit"
                        disabled={expSaving}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0A84FF] hover:bg-[#006FE0] disabled:opacity-60 text-white rounded-[6px] text-xs font-semibold cursor-pointer"
                      >
                        {expSaving && <Loader2 className="w-3 h-3 animate-spin" />}
                        {expSaving ? 'Saving...' : 'Record Expense'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section E: Profit Calculation Waterfall */}
        <section
          data-testid="profit-waterfall-section"
          className="min-w-0 lg:col-span-5 admin-card overflow-hidden"
        >
          <button
            type="button"
            onClick={() => onToggleSection('E')}
            className="w-full px-5 py-3.5 bg-[#101820] text-white flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#0A84FF] block">
                Section E · Margin Waterfall
              </span>
              <span className="font-bold text-sm">Profit Calculation Waterfall</span>
            </div>
            {expandedSections.E ? (
              <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
            )}
          </button>

          {expandedSections.E && (
            <div className="p-5 space-y-3 text-xs">
              {!canSeeFinancialDetails ||
              data.sectionStatus?.profit?.status === 'restricted' ? (
                <div
                  data-testid="profit-restricted-notice"
                  className="p-4 rounded-[8px] border border-[#D97706]/35 bg-[#D97706]/8 text-[#92400E]"
                >
                  Gross Profit and Operating Profit are visible to <strong>OWNER</strong> accounts only.
                </div>
              ) : data.sectionStatus?.profit?.status === 'unavailable' ? (
                <div
                  data-testid="profit-unavailable-notice"
                  className="p-4 rounded-[8px] border border-[#DC2626]/30 bg-[#DC2626]/6 space-y-1"
                >
                  <strong className="font-mono text-xs text-[#B91C1C] uppercase block">
                    PROFIT TELEMETRY UNAVAILABLE
                  </strong>
                  <p className="text-[#475569]">
                    {data.sectionStatus.profit.message ||
                      'Profit waterfall endpoint failed without crashing remaining finance views.'}
                  </p>
                </div>
              ) : !data.profitWaterfall.calculable ? (
                <div
                  role="status"
                  data-testid="insufficient-profit-alert"
                  className="p-4 rounded-[8px] border border-[#D97706]/35 bg-[#D97706]/8 space-y-1.5"
                >
                  <strong className="font-mono text-xs text-[#B45309] uppercase block">
                    INSUFFICIENT DATA TO CALCULATE
                  </strong>
                  <p className="text-[#475569]">
                    {data.profitWaterfall.reasonIfUnavailable ||
                      'Missing COGS or operating expense records prevent profit estimation.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Net Sales (Product Sales - Discounts - Returns)</span>
                    <strong className="font-mono text-[#111827] tabular-nums">
                      {formatInr(data.profitWaterfall.netSalesInr)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Less: Cost of Goods Sold (COGS)</span>
                    <span className="font-mono text-[#DC2626] tabular-nums">
                      -{formatInr(data.profitWaterfall.cogsInr ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-[#E2E8F0] pt-2 text-[#111827]">
                    <span>Estimated Gross Profit</span>
                    <span className="font-mono text-[#16A34A] tabular-nums">
                      {formatInr(data.profitWaterfall.grossProfitInr ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Plus: Delivery &amp; Packaging Collections</span>
                    <span className="font-mono text-[#111827] tabular-nums">
                      +{formatInr(data.profitWaterfall.operatingCollectionsInr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Less: Recorded Business OpEx</span>
                    <span className="font-mono text-[#D97706] tabular-nums">
                      -{formatInr(data.profitWaterfall.recordedOperatingExpensesInr ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-[#E2E8F0] pt-2.5 text-sm text-[#111827]">
                    <span>Estimated Operating Profit</span>
                    <span
                      className={`font-mono tabular-nums ${
                        (data.profitWaterfall.estimatedOperatingProfitInr ?? 0) >= 0
                          ? 'text-[#16A34A]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {formatInr(data.profitWaterfall.estimatedOperatingProfitInr ?? 0)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
