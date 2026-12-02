import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, Loader2, RefreshCw } from "lucide-react";
import { getCompanyPaymentAddress } from "@/lib/independentApi";

export function CompanyPaymentAddressView() {
  const [address, setAddress] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true); setError(null);
    try { const result = await getCompanyPaymentAddress(); setAddress(result.receivingAddress); setUpdatedAt(result.updatedAt); }
    catch (e) { setError(e instanceof Error ? e.message : "Company payment details are unavailable."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return (
    <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-5">
      <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Company payment details</p>
      <h3 className="mt-1 text-lg font-semibold text-ink">USDT · TRC20</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">The receiving wallet is supplied and maintained by the Company account. Always confirm the membership plan and amount before sending funds.</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-down/30 bg-down/10 p-3 text-sm text-down">{error}</p>}
      {loading ? <div className="mt-5 flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading company payment details</div> :
        address ? <div className="mt-4 rounded-xl border border-line/15 bg-canvas p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Official company receiving address</p>
          <p className="mt-2 break-all font-mono text-sm text-ink">{address}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { void navigator.clipboard.writeText(address).then(() => setCopied(true)); }} className="inline-flex items-center gap-2 rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2"><Copy className="h-3.5 w-3.5" /> Copy address</button>
            {copied && <span className="inline-flex items-center gap-1 text-xs text-up"><CheckCircle2 className="h-3.5 w-3.5" /> Copied</span>}
          </div>
          {updatedAt && <p className="mt-3 text-[11px] text-ink-3">Company last updated: {new Date(updatedAt).toLocaleString()}</p>}
        </div> : <div className="mt-4 rounded-xl border border-warn/20 bg-warn/5 p-4 text-sm text-ink-2">The Company has not published a receiving address yet. Please check again later; do not send payment to an address from an old message.</div>}
      <button type="button" onClick={() => void refresh()} disabled={loading} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-line/15 px-3 py-2 text-xs font-semibold text-ink-2 disabled:opacity-50"><RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /> Refresh company details</button>
      <p className="mt-4 text-xs leading-relaxed text-ink-3">Displaying the wallet does not confirm a transfer or activate membership. Wait for official payment verification and account approval before using member-only features.</p>
    </section>
  );
}
