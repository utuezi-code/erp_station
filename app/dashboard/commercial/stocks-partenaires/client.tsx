"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Building2, Layers, ArrowDownToLine, BarChart3, CheckCircle, PackageCheck, Pencil, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { createDepot, updateDepot, createEntry, deleteEntry, createWithdrawal, confirmerRetrait, marquerLivre, createReading } from "./actions";

interface Fuel { id: string; name: string; code: string }
interface Station { id: string; name: string; code: string }
interface Depot {
  id: string; name: string; code: string; contact: string | null; address: string | null; note: string | null; active: boolean;
  entries: { fuelId: string; quantity: number; date: string }[];
  withdrawals: {
    id: string; number: string; date: string; loadingDate: string | null; truckRef: string | null; driverName: string | null;
    blNumber: string | null; note: string | null; status: string;
    items: { fuelId: string; quantity: number; stationId: string | null; unitPrice: number | null }[];
  }[];
  readings: { id: string; fuelId: string; stockQty: number; date: string; note: string | null }[];
}

function fmt(n: number) { return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n); }
function fmtDate(iso: string) { return new Date(iso).toLocaleDateString("fr-FR"); }

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  EN_COURS: { label: "En cours", cls: "bg-yellow-100 text-yellow-700" },
  LIVRE: { label: "Livré", cls: "bg-blue-100 text-blue-700" },
  CONFIRME: { label: "Confirmé", cls: "bg-green-100 text-green-700" },
};

export function StocksPartenairesClient({ depots: initialDepots, fuels, stations }: { depots: Depot[]; fuels: Fuel[]; stations: Station[] }) {
  const [tab, setTab] = useState<"depots" | "entrees" | "retraits" | "releves">("depots");
  const [depots, setDepots] = useState(initialDepots);
  const [loading, setLoading] = useState(false);

  // Depot form
  const [depotForm, setDepotForm] = useState(false);
  const [editingDepot, setEditingDepot] = useState<Depot | null>(null);
  const [selectedDepotId, setSelectedDepotId] = useState<string>(initialDepots[0]?.id ?? "");

  // Entry form
  const [entryForm, setEntryForm] = useState(false);

  // Withdrawal form
  const [wdForm, setWdForm] = useState(false);
  const [wdItems, setWdItems] = useState([{ fuelId: "", stationId: "", quantity: 0, unitPrice: 0 }]);

  // Reading form
  const [rdForm, setRdForm] = useState(false);
  const [rdReadings, setRdReadings] = useState<{ fuelId: string; stockQty: number }[]>([]);

  // Expanded withdrawal rows
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const selectedDepot = depots.find((d) => d.id === selectedDepotId);

  // Compute stock par carburant pour le dépôt sélectionné
  function computeStock(depot: Depot) {
    const stock: Record<string, number> = {};
    for (const e of depot.entries) stock[e.fuelId] = (stock[e.fuelId] ?? 0) + Number(e.quantity);
    for (const w of depot.withdrawals) {
      if (w.status === "CONFIRME") {
        for (const i of w.items) stock[i.fuelId] = (stock[i.fuelId] ?? 0) - Number(i.quantity);
      }
    }
    return stock;
  }

  async function handleDepotSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    try {
      if (editingDepot) {
        await updateDepot(editingDepot.id, {
          name: String(fd.get("name")), contact: String(fd.get("contact") || ""), address: String(fd.get("address") || ""),
          note: String(fd.get("note") || ""), active: fd.get("active") === "true",
        });
      } else {
        await createDepot({ name: String(fd.get("name")), code: String(fd.get("code")), contact: String(fd.get("contact") || ""), address: String(fd.get("address") || ""), note: String(fd.get("note") || "") });
      }
      toast.success(editingDepot ? "Dépôt mis à jour." : "Dépôt créé.");
      setDepotForm(false); setEditingDepot(null);
      window.location.reload();
    } catch (err: any) { toast.error(err.message); } finally { setLoading(false); }
  }

  async function handleEntrySubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    try {
      await createEntry({ depotId: selectedDepotId, fuelId: String(fd.get("fuelId")), date: String(fd.get("date")), quantity: Number(fd.get("quantity")), unitPrice: fd.get("unitPrice") ? Number(fd.get("unitPrice")) : undefined, reference: String(fd.get("reference") || ""), note: String(fd.get("note") || "") });
      toast.success("Entrée enregistrée."); setEntryForm(false); window.location.reload();
    } catch (err: any) { toast.error(err.message); } finally { setLoading(false); }
  }

  async function handleWdSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    try {
      await createWithdrawal({
        depotId: selectedDepotId, date: String(fd.get("date")), loadingDate: String(fd.get("loadingDate") || ""),
        truckRef: String(fd.get("truckRef") || ""), driverName: String(fd.get("driverName") || ""),
        blNumber: String(fd.get("blNumber") || ""), note: String(fd.get("note") || ""),
        items: wdItems.filter((i) => i.fuelId && i.quantity > 0).map((i) => ({ fuelId: i.fuelId, stationId: i.stationId || undefined, quantity: i.quantity, unitPrice: i.unitPrice || undefined })),
      });
      toast.success("Retrait créé."); setWdForm(false); setWdItems([{ fuelId: "", stationId: "", quantity: 0, unitPrice: 0 }]); window.location.reload();
    } catch (err: any) { toast.error(err.message); } finally { setLoading(false); }
  }

  async function handleRdSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    try {
      await createReading({ depotId: selectedDepotId, date: String(fd.get("date")), readings: rdReadings.filter((r) => r.fuelId && r.stockQty >= 0), note: String(fd.get("note") || "") });
      toast.success("Relevé enregistré."); setRdForm(false); window.location.reload();
    } catch (err: any) { toast.error(err.message); } finally { setLoading(false); }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold">Stocks Partenaires</h1>
          <p className="text-sm text-gray-500">Gérez les stocks détenus chez vos dépôts et partenaires</p>
        </div>
        <button onClick={() => { setEditingDepot(null); setDepotForm(true); }} className="flex items-center gap-2 px-3 py-1.5 bg-[#0369A1] text-white rounded-lg text-sm hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Nouveau dépôt
        </button>
      </div>

      {/* Dépôt selector */}
      {depots.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {depots.map((d) => (
            <button key={d.id} onClick={() => setSelectedDepotId(d.id)}
              className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${selectedDepotId === d.id ? "bg-[#0369A1] text-white border-blue-600" : "bg-white border-gray-200 hover:border-blue-300"}`}>
              <Building2 className="w-3.5 h-3.5 inline mr-1" />{d.name}
              {!d.active && <span className="ml-1 text-xs opacity-60">(inactif)</span>}
            </button>
          ))}
        </div>
      )}

      {/* Tabs */}
      {selectedDepot && (
        <>
          <div className="flex border-b border-gray-200 gap-1">
            {([["depots", Building2, "Dépôt"], ["entrees", ArrowDownToLine, "Entrées"], ["retraits", Layers, "Retraits"], ["releves", BarChart3, "Relevés"]] as const).map(([key, Icon, label]) => (
              <button key={key} onClick={() => setTab(key as any)}
                className={`flex items-center gap-1.5 px-4 py-2 text-sm border-b-2 transition-colors ${tab === key ? "border-blue-600 text-blue-700 font-medium" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
                <Icon className="w-4 h-4" />{label}
              </button>
            ))}
          </div>

          {/* ── Tab: Dépôt info + stocks ── */}
          {tab === "depots" && (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white border rounded-xl p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <h2 className="font-semibold text-gray-800">{selectedDepot.name}</h2>
                  <button onClick={() => { setEditingDepot(selectedDepot); setDepotForm(true); }} className="p-1.5 hover:bg-gray-100 rounded"><Pencil className="w-4 h-4 text-gray-500" /></button>
                </div>
                <p className="text-xs text-gray-500">Code : <code className="bg-gray-100 px-1 rounded">{selectedDepot.code}</code></p>
                {selectedDepot.contact && <p className="text-sm text-gray-600">Contact : {selectedDepot.contact}</p>}
                {selectedDepot.address && <p className="text-sm text-gray-600">Adresse : {selectedDepot.address}</p>}
                {selectedDepot.note && <p className="text-sm text-gray-500 italic">{selectedDepot.note}</p>}
              </div>
              <div className="bg-white border rounded-xl p-4">
                <p className="text-xs font-semibold uppercase text-gray-500 mb-3">Stock actuel (entrées − retraits confirmés)</p>
                {fuels.map((f) => {
                  const stock = computeStock(selectedDepot)[f.id] ?? 0;
                  return (
                    <div key={f.id} className="flex justify-between items-center py-1.5 border-b last:border-0">
                      <span className="text-sm font-medium">{f.name}</span>
                      <span className={`text-sm font-bold tabular-nums ${stock < 0 ? "text-red-600" : "text-gray-800"}`}>{fmt(stock)} L</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Tab: Entrées ── */}
          {tab === "entrees" && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button onClick={() => setEntryForm(true)} className="flex items-center gap-2 px-3 py-1.5 bg-[#0369A1] text-white rounded-lg text-sm hover:bg-blue-700">
                  <Plus className="w-4 h-4" /> Nouvelle entrée
                </button>
              </div>
              {entryForm && (
                <form onSubmit={handleEntrySubmit} className="bg-blue-50 border border-blue-200 rounded-xl p-4 grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="col-span-full text-sm font-semibold text-blue-700 mb-1">Nouvelle entrée de stock</div>
                  <div className="space-y-1"><label className="text-xs text-gray-600">Date</label><input type="date" name="date" defaultValue={today} required className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  <div className="space-y-1"><label className="text-xs text-gray-600">Carburant</label>
                    <select name="fuelId" required className="w-full border rounded px-2 py-1.5 text-sm">
                      <option value="">Choisir...</option>
                      {fuels.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1"><label className="text-xs text-gray-600">Quantité (L)</label><input type="number" name="quantity" min="0.001" step="0.001" required className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  <div className="space-y-1"><label className="text-xs text-gray-600">PU (FCFA)</label><input type="number" name="unitPrice" min="0" step="0.01" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  <div className="space-y-1"><label className="text-xs text-gray-600">Référence</label><input type="text" name="reference" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  <div className="space-y-1 col-span-full"><label className="text-xs text-gray-600">Note</label><input type="text" name="note" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  <div className="col-span-full flex gap-2 justify-end">
                    <button type="button" onClick={() => setEntryForm(false)} className="px-3 py-1.5 border rounded text-sm">Annuler</button>
                    <button type="submit" disabled={loading} className="px-3 py-1.5 bg-[#0369A1] text-white rounded text-sm">{loading ? "..." : "Enregistrer"}</button>
                  </div>
                </form>
              )}
              <div className="bg-white border rounded-xl overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                    <tr>
                      <th className="px-4 py-2 text-left">Date</th>
                      <th className="px-4 py-2 text-left">Carburant</th>
                      <th className="px-4 py-2 text-right">Qté (L)</th>
                      <th className="px-4 py-2 text-right">PU</th>
                      <th className="px-4 py-2 text-left">Référence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDepot.entries.length === 0 && (
                      <tr><td colSpan={5} className="text-center py-8 text-gray-400 text-sm">Aucune entrée enregistrée</td></tr>
                    )}
                    {[...selectedDepot.entries].sort((a, b) => b.date.localeCompare(a.date)).map((e, i) => {
                      const fuel = fuels.find((f) => f.id === e.fuelId);
                      return (
                        <tr key={i} className="border-t hover:bg-gray-50">
                          <td className="px-4 py-2">{fmtDate(e.date)}</td>
                          <td className="px-4 py-2"><span className="bg-orange-100 text-orange-700 text-xs px-1.5 rounded">{fuel?.code ?? "?"}</span> {fuel?.name}</td>
                          <td className="px-4 py-2 text-right font-mono">{fmt(Number(e.quantity))}</td>
                          <td className="px-4 py-2 text-right">—</td>
                          <td className="px-4 py-2 text-gray-500">—</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Tab: Retraits ── */}
          {tab === "retraits" && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button onClick={() => { setWdItems([{ fuelId: "", stationId: "", quantity: 0, unitPrice: 0 }]); setWdForm(true); }} className="flex items-center gap-2 px-3 py-1.5 bg-[#0369A1] text-white rounded-lg text-sm hover:bg-blue-700">
                  <Plus className="w-4 h-4" /> Nouveau retrait
                </button>
              </div>
              {wdForm && (
                <form onSubmit={handleWdSubmit} className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3">
                  <p className="text-sm font-semibold text-orange-700">Nouveau retrait</p>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="space-y-1"><label className="text-xs text-gray-600">Date BL</label><input type="date" name="date" defaultValue={today} required className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">Date chargement</label><input type="date" name="loadingDate" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">N° BL partenaire</label><input type="text" name="blNumber" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">Camion</label><input type="text" name="truckRef" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">Chauffeur</label><input type="text" name="driverName" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">Note</label><input type="text" name="note" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-gray-600">Produits retirés</p>
                    {wdItems.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
                        <select value={item.fuelId} onChange={(e) => setWdItems((prev) => prev.map((x, i) => i === idx ? { ...x, fuelId: e.target.value } : x))} className="border rounded px-2 py-1.5 text-sm">
                          <option value="">Carburant...</option>
                          {fuels.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                        <select value={item.stationId} onChange={(e) => setWdItems((prev) => prev.map((x, i) => i === idx ? { ...x, stationId: e.target.value } : x))} className="border rounded px-2 py-1.5 text-sm">
                          <option value="">Station (optionnel)</option>
                          {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <input type="number" placeholder="Quantité (L)" value={item.quantity || ""} onChange={(e) => setWdItems((prev) => prev.map((x, i) => i === idx ? { ...x, quantity: Number(e.target.value) } : x))} min="0.001" step="0.001" className="border rounded px-2 py-1.5 text-sm" />
                        <div className="flex gap-1">
                          <input type="number" placeholder="PU" value={item.unitPrice || ""} onChange={(e) => setWdItems((prev) => prev.map((x, i) => i === idx ? { ...x, unitPrice: Number(e.target.value) } : x))} min="0" step="0.01" className="border rounded px-2 py-1.5 text-sm flex-1" />
                          {wdItems.length > 1 && <button type="button" onClick={() => setWdItems((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 text-red-500 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      </div>
                    ))}
                    <button type="button" onClick={() => setWdItems((prev) => [...prev, { fuelId: "", stationId: "", quantity: 0, unitPrice: 0 }])} className="text-sm text-blue-600 hover:underline flex items-center gap-1"><Plus className="w-3.5 h-3.5" />Ajouter une ligne</button>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setWdForm(false)} className="px-3 py-1.5 border rounded text-sm">Annuler</button>
                    <button type="submit" disabled={loading} className="px-3 py-1.5 bg-[#0369A1] text-white rounded text-sm">{loading ? "..." : "Créer le retrait"}</button>
                  </div>
                </form>
              )}
              <div className="bg-white border rounded-xl overflow-hidden">
                {selectedDepot.withdrawals.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">Aucun retrait enregistré</p>}
                {selectedDepot.withdrawals.map((w) => {
                  const st = STATUS_LABEL[w.status] ?? { label: w.status, cls: "bg-gray-100 text-gray-600" };
                  const isExpanded = expanded.has(w.id);
                  return (
                    <div key={w.id} className="border-b last:border-0">
                      <div className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                        <button onClick={() => setExpanded((prev) => { const s = new Set(prev); s.has(w.id) ? s.delete(w.id) : s.add(w.id); return s; })} className="text-gray-400">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{w.number}</p>
                          <p className="text-xs text-gray-500">{fmtDate(w.date)}{w.truckRef ? ` · ${w.truckRef}` : ""}{w.blNumber ? ` · BL ${w.blNumber}` : ""}</p>
                        </div>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                        <div className="flex gap-1">
                          {w.status === "EN_COURS" && (
                            <button onClick={async () => { try { await marquerLivre(w.id); toast.success("Marqué livré."); window.location.reload(); } catch (e: any) { toast.error(e.message); } }}
                              className="flex items-center gap-1 px-2 py-1 text-xs border border-blue-300 text-blue-600 rounded hover:bg-blue-50">
                              <PackageCheck className="w-3.5 h-3.5" />Livré
                            </button>
                          )}
                          {(w.status === "EN_COURS" || w.status === "LIVRE") && (
                            <button onClick={async () => { try { await confirmerRetrait(w.id); toast.success("Retrait confirmé, livraisons créées."); window.location.reload(); } catch (e: any) { toast.error(e.message); } }}
                              className="flex items-center gap-1 px-2 py-1 text-xs border border-green-300 text-green-700 rounded hover:bg-green-50">
                              <CheckCircle className="w-3.5 h-3.5" />Confirmer
                            </button>
                          )}
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="bg-gray-50 px-8 pb-3 pt-1">
                          <table className="text-xs w-full">
                            <thead><tr className="text-gray-400"><th className="text-left pb-1">Carburant</th><th className="text-left pb-1">Station</th><th className="text-right pb-1">Qté (L)</th><th className="text-right pb-1">PU</th></tr></thead>
                            <tbody>
                              {w.items.map((item, i) => {
                                const fuel = fuels.find((f) => f.id === item.fuelId);
                                const station = stations.find((s) => s.id === item.stationId);
                                return (
                                  <tr key={i} className="border-t border-gray-200">
                                    <td className="py-1">{fuel?.name ?? "?"}</td>
                                    <td className="py-1 text-gray-500">{station?.name ?? "—"}</td>
                                    <td className="py-1 text-right font-mono">{fmt(Number(item.quantity))}</td>
                                    <td className="py-1 text-right">{item.unitPrice ? fmt(Number(item.unitPrice)) : "—"}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {w.note && <p className="text-xs text-gray-500 mt-2 italic">{w.note}</p>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Tab: Relevés ── */}
          {tab === "releves" && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button onClick={() => { setRdReadings(fuels.map((f) => ({ fuelId: f.id, stockQty: 0 }))); setRdForm(true); }} className="flex items-center gap-2 px-3 py-1.5 bg-[#0369A1] text-white rounded-lg text-sm hover:bg-blue-700">
                  <Plus className="w-4 h-4" /> Nouveau relevé
                </button>
              </div>
              {rdForm && (
                <form onSubmit={handleRdSubmit} className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-3">
                  <p className="text-sm font-semibold text-green-700">Relevé de stock partenaire</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><label className="text-xs text-gray-600">Date du relevé</label><input type="date" name="date" defaultValue={today} required className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                    <div className="space-y-1"><label className="text-xs text-gray-600">Note</label><input type="text" name="note" className="w-full border rounded px-2 py-1.5 text-sm" /></div>
                  </div>
                  <div className="space-y-2">
                    {rdReadings.map((r, idx) => {
                      const fuel = fuels.find((f) => f.id === r.fuelId);
                      return (
                        <div key={idx} className="flex items-center gap-3">
                          <span className="text-sm font-medium w-28">{fuel?.name}</span>
                          <input type="number" value={r.stockQty || ""} onChange={(e) => setRdReadings((prev) => prev.map((x, i) => i === idx ? { ...x, stockQty: Number(e.target.value) } : x))} min="0" step="0.001" placeholder="Quantité (L)" className="border rounded px-2 py-1.5 text-sm w-40" />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setRdForm(false)} className="px-3 py-1.5 border rounded text-sm">Annuler</button>
                    <button type="submit" disabled={loading} className="px-3 py-1.5 bg-[#0369A1] text-white rounded text-sm">{loading ? "..." : "Enregistrer"}</button>
                  </div>
                </form>
              )}
              <div className="bg-white border rounded-xl overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                    <tr><th className="px-4 py-2 text-left">Date</th><th className="px-4 py-2 text-left">Carburant</th><th className="px-4 py-2 text-right">Stock (L)</th><th className="px-4 py-2 text-left">Note</th></tr>
                  </thead>
                  <tbody>
                    {selectedDepot.readings.length === 0 && <tr><td colSpan={4} className="text-center py-8 text-gray-400 text-sm">Aucun relevé</td></tr>}
                    {selectedDepot.readings.map((r, i) => {
                      const fuel = fuels.find((f) => f.id === r.fuelId);
                      return (
                        <tr key={i} className="border-t hover:bg-gray-50">
                          <td className="px-4 py-2">{fmtDate(r.date)}</td>
                          <td className="px-4 py-2">{fuel?.name ?? "?"}</td>
                          <td className="px-4 py-2 text-right font-mono font-medium">{fmt(Number(r.stockQty))}</td>
                          <td className="px-4 py-2 text-gray-500 text-xs">{r.note ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {depots.length === 0 && !depotForm && (
        <div className="text-center py-16 text-gray-400">
          <Building2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucun dépôt partenaire. Créez-en un pour commencer.</p>
        </div>
      )}

      {/* Modal dépôt */}
      {depotForm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleDepotSubmit} className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h2 className="font-semibold text-lg">{editingDepot ? "Modifier le dépôt" : "Nouveau dépôt partenaire"}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><label className="text-xs text-gray-600">Nom *</label><input name="name" defaultValue={editingDepot?.name} required className="w-full border rounded px-3 py-2 text-sm" /></div>
              {!editingDepot && <div className="space-y-1"><label className="text-xs text-gray-600">Code *</label><input name="code" required placeholder="EX: ORYX-01" className="w-full border rounded px-3 py-2 text-sm" /></div>}
            </div>
            <div className="space-y-1"><label className="text-xs text-gray-600">Contact</label><input name="contact" defaultValue={editingDepot?.contact ?? ""} className="w-full border rounded px-3 py-2 text-sm" /></div>
            <div className="space-y-1"><label className="text-xs text-gray-600">Adresse</label><input name="address" defaultValue={editingDepot?.address ?? ""} className="w-full border rounded px-3 py-2 text-sm" /></div>
            <div className="space-y-1"><label className="text-xs text-gray-600">Note</label><textarea name="note" defaultValue={editingDepot?.note ?? ""} rows={2} className="w-full border rounded px-3 py-2 text-sm" /></div>
            {editingDepot && (
              <div className="space-y-1">
                <label className="text-xs text-gray-600">Statut</label>
                <select name="active" defaultValue={editingDepot.active ? "true" : "false"} className="w-full border rounded px-3 py-2 text-sm">
                  <option value="true">Actif</option>
                  <option value="false">Inactif</option>
                </select>
              </div>
            )}
            <div className="flex gap-2 justify-end pt-2">
              <button type="button" onClick={() => { setDepotForm(false); setEditingDepot(null); }} className="px-4 py-2 border rounded text-sm">Annuler</button>
              <button type="submit" disabled={loading} className="px-4 py-2 bg-[#0369A1] text-white rounded text-sm">{loading ? "..." : "Enregistrer"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
