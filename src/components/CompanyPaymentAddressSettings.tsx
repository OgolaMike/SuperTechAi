import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, Loader2, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { getCompanyPaymentAddress, saveCompanyPaymentAddress } from "@/lib/independentApi";

export function CompanyPaymentAddressSettings() {
  const [address, setAddress] = useState("");
  const [savedAddress, setSavedAddress] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getCompanyPaymentAddress();
      setAddress(result.receivingAddress || "");
      setSavedAddress(result.receivingAddress);
      setUpdatedAt(result.updatedAt || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the company receiving address.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    setSaving(true); setError(null); setNotice(null);
    try {
      const result = await saveCompanyPaymentAddress(address.trim());
      setAddress(result.receivingAddress);
      setSavedAddress(result.receivingAddress);
      setUpdatedAt(result.updatedAt);
      setNotice("Company receiving address saved. Members can now view this address.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the receiving address.");
    } finally {
      setSaving(false);
    }
  };

  const changed = address.trim() !== (savedAddress || "");
  return (
    <section className="mt-6 rounded-2xl border border-accent/25 bg-surface/[.035] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Company-controlled setting</p>
          <h2 className="mt-1 text-lg font-semibold text-ink">USDT TRC20 receiving address</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-2">Set the official company wallet here. Members will see this address when preparing a membership payment. Only an authorized Company account can change it.</p>
        </div>
        <ShieldCheck className="h-5 w-5 text-accent" />
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-down/30 bg-down/10 p-3 text-sm text-down">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl border border-up/30 bg-up/10 p-3 text-sm text-up">{notice}</p>}
      <label className="mt-5 block text-xs font-semibold text-ink-2" htmlFor="company-trc20-address">Official TRON wallet address</label>
      <input id="company-trc20-address" value={address} onChange={event => setAddress(event.target.value)} disabled={loading || saving} placeholder="Enter the company T... wallet address" autoComplete="off" spellCheck={false} className="mt-2 w-full rounded-xl border border-line/20 bg-canvas px-3 py-3 font-mono text-sm text-ink outline-none focus:border-accent/60 disabled:opacity-60" />
      <p className="mt-2 text-xs leading-relaxed text-ink-3">Use a company-controlled TRON address that receives USDT (TRC20). Never enter a seed phrase or private key. Saving this address does not itself verify deposits or activate memberships.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void save()} disabled={loading || saving || !changed || !address.trim()} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-40">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save address
        </button>
        <button type="button" onClick={() => void refresh()} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-4 py-2.5 text-sm text-ink-2 disabled:opacity-50">
          <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} /> Refresh
        </button>
        {savedAddress && <button type="button" onClick={() => { void navigator.clipboard.writeText(savedAddress); setNotice("Saved address copied."); }} className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-4 py-2.5 text-sm text-ink-2"><Copy className="h-4 w-4" /> Copy saved address</button>}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink-3">
        {savedAddress ? <><CheckCircle2 className="h-4 w-4 text-up" /> Address configured</> : <span>No company receiving address configured yet.</span>}
        {updatedAt && <span>· Last updated {new Date(updatedAt).toLocaleString()}</span>}
      </div>
    </section>
  );
}
