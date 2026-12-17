const split = [
  ['Direct referrals', '30%'],
  ['Infinity allocation', '20%'],
  ['Unilevel · five levels', '10% (5 × 2%)'],
  ['Just 4 You weekly reward', '5%'],
  ['Company share', '35%'],
];

export function CompanyBusinessStatusPanel() {
  return (
    <section className="mt-8 space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Company account</p>
        <h2 className="mt-1 text-2xl font-semibold text-ink">Business overview</h2>
        <p className="mt-1 text-sm text-ink-2">The agreed membership allocation and the current financial activation status.</p>
      </div>
      <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[.04] p-4 sm:p-5">
        <p className="text-sm font-semibold text-ink">Financial posting is not active yet</p>
        <p className="mt-2 text-sm leading-6 text-ink-2">The private Appwrite ledger, payment-order, audit and commission tables are provisioned. On-chain USDT TRC20 verification still needs a live provider check; commission posting and withdrawals remain disabled until the server-side allocation, qualification and payout controls are implemented and tested. Payment screenshots are not proof of payment.</p>
      </div>
      <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
        <h3 className="font-semibold text-ink">Agreed membership allocation</h3>
        <div className="mt-3 divide-y divide-line/10">
          {split.map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="text-sm text-ink-2">{label}</span>
              <span className="text-sm font-semibold tabular-nums text-ink">{value}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-3">Total allocation: 100%. Unqualified amounts are not silently reassigned. Infinity remains reserved until its 2-by-2 placement and qualification rules are verified.</p>
      </div>
      <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
        <h3 className="font-semibold text-ink">Activation requirements</h3>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-ink-2">
          <li>• Company receiving address is managed in the Company Account.</li>
          <li>• Membership deposits require independent TRON verification against the canonical USDT contract and exact amount.</li>
          <li>• Commission posting must use the immutable Appwrite ledger and idempotent event records.</li>
          <li>• Withdrawals require company review and a separate secure payout process.</li>
        </ul>
      </div>
    </section>
  );
}
