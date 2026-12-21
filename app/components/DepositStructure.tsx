import { parseDepositLines, planSpan, formatMoney } from '../../lib/deposits';

/**
 * Presentable deposit structure for a detail page.
 *
 * Every project gets the same layout: a card per home type with the total
 * up top, a payment table (Due / Amount / Paid so far) when the source
 * gives day-by-day amounts, and a clean summary line when it only gives a
 * total, a percentage, or a range. Nothing is invented — a table appears
 * only when the instalments sum to the builder-stated total.
 */
export default function DepositStructure({ lines }: { lines: string[] }) {
  const { plans, payee, payeeNote } = parseDepositLines(lines);
  if (plans.length === 0 && !payee) return null;

  return (
    <div className="space-y-4">
      {plans.map((plan, i) => {
        const span = planSpan(plan);
        return (
          <div key={i} className="border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <div className="type-label font-bold text-[#101828]">
                {plan.label || 'Deposit schedule'}
              </div>
              {plan.totalText && (
                <div className="findle-amount type-label font-bold text-[#101828] whitespace-nowrap">
                  {plan.instalments ? `Total ${plan.totalText}` : plan.totalText}
                </div>
              )}
            </div>
            {(span || plan.note) && (
              <div className="type-label mt-1 leading-relaxed">
                {span}
                {span && plan.note ? ' · ' : ''}
                {plan.note && <span className="italic">{plan.note}</span>}
              </div>
            )}
            {plan.instalments ? (
              <table className="w-full mt-3 text-[13px] sm:text-[14px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-[#667085] border-b border-[#E5E7EB]">
                    <th className="py-2 pr-2 font-semibold">Due</th>
                    <th className="py-2 px-2 font-semibold text-right">Amount</th>
                    <th className="py-2 pl-2 font-semibold text-right">Paid so far</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let running = 0;
                    return plan.instalments.map((ins, j) => {
                      running += ins.amount;
                      return (
                        <tr key={j} className="border-b border-[#E5E7EB] last:border-0">
                          <td className="py-2 pr-2 text-[#475467]">{ins.when}</td>
                          <td className="findle-amount py-2 px-2 text-right font-semibold text-[#101828] whitespace-nowrap">
                            {formatMoney(ins.amount)}
                          </td>
                          <td className="findle-amount py-2 pl-2 text-right text-[#667085] whitespace-nowrap">
                            {formatMoney(running)}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            ) : (
              plan.summary && (
                <div className="mt-2 text-[14px] text-[#475467] leading-relaxed">{plan.summary}</div>
              )
            )}
            {!plan.instalments && !plan.summary && plan.note && (
              <div className="mt-2 text-[14px] text-[#475467] leading-relaxed italic">{plan.note}</div>
            )}
          </div>
        );
      })}
      {payee && (
        <div className="text-[13px] text-[#667085] leading-relaxed">
          Cheques payable to: <span className="font-semibold text-[#101828]">{payee}</span>
          {payeeNote ? <span className="italic"> ({payeeNote})</span> : ''}
        </div>
      )}
    </div>
  );
}
