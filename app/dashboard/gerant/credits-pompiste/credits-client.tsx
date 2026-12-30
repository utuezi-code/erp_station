"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValueLabel } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, CheckCircle, Trash2, Clock, ChevronDown, ChevronUp, User } from "lucide-react";
import { createVenteCredit, encaisserVenteCredit, deleteVenteCredit } from "./actions";

function fmt(n: any) {
  return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: 0 });
}
function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", year: "numeric" });
}

interface Pompiste { id: string; name: string }
interface Vente {
  id: string;
  date: string;
  clientNom: string;
  montant: number;
  volume: number | null;
  description: string | null;
  paid: boolean;
  paidAt: string | null;
  paidAmount: number | null;
  pompiste: { name: string };
}

export function CreditsClient({ stationId, pompistes, ventes, clientNoms = [] }: {
  stationId: string;
  pompistes: Pompiste[];
  ventes: Vente[];
  clientNoms?: string[];
}) {
  const [saving, setSaving] = useState(false);
  const [pompisteId, setPompisteId] = useState("");
  const [clientNom, setClientNom] = useState("");
  const [encaisserVente, setEncaisserVente] = useState<Vente | null>(null);
  const [paidAmount, setPaidAmount] = useState("");
  const [paying, setPaying] = useState(false);
  const [filterStatus, setFilterStatus] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [viewMode, setViewMode] = useState<"CLIENT" | "LISTE">("CLIENT");
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>({});

  // Encaissement partiel — dialogue de versement client
  const [versementClient, setVersementClient] = useState<string | null>(null);
  const [versementAmount, setVersementAmount] = useState("");
  const [versementPaying, setVersementPaying] = useState(false);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("stationId", stationId);
    fd.set("pompisteId", pompisteId);
    fd.set("clientNom", clientNom.trim());
    setSaving(true);
    try {
      await createVenteCredit(fd);
      toast.success("Vente à crédit enregistrée.");
      (e.target as HTMLFormElement).reset();
      setClientNom("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleEncaisser() {
    if (!encaisserVente) return;
    const amt = parseFloat(paidAmount);
    if (isNaN(amt) || amt <= 0) { toast.error("Montant invalide."); return; }
    setPaying(true);
    try {
      await encaisserVenteCredit(encaisserVente.id, amt);
      toast.success("Paiement enregistré.");
      setEncaisserVente(null);
      setPaidAmount("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPaying(false);
    }
  }

  // Versement client global : on applique sur les ventes en attente (du plus ancien au plus récent)
  async function handleVersementClient() {
    if (!versementClient) return;
    let remaining = parseFloat(versementAmount);
    if (isNaN(remaining) || remaining <= 0) { toast.error("Montant invalide."); return; }

    const pending = ventes
      .filter((v) => v.clientNom === versementClient && !v.paid)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (pending.length === 0) { toast.error("Aucun crédit en attente pour ce client."); return; }

    setVersementPaying(true);
    try {
      for (const v of pending) {
        if (remaining <= 0) break;
        const due = Number(v.montant);
        const toPay = Math.min(remaining, due);
        await encaisserVenteCredit(v.id, toPay);
        remaining -= toPay;
      }
      toast.success("Versement appliqué — crédit mis à jour.");
      setVersementClient(null);
      setVersementAmount("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setVersementPaying(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Supprimer cette vente à crédit ?")) return;
    try {
      await deleteVenteCredit(id);
      toast.success("Supprimé.");
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  // Données agrégées par client
  const clientStats = useMemo(() => {
    const map: Record<string, { nom: string; pending: number; paid: number; count: number; countPaid: number; ventes: Vente[] }> = {};
    for (const v of ventes) {
      if (!map[v.clientNom]) map[v.clientNom] = { nom: v.clientNom, pending: 0, paid: 0, count: 0, countPaid: 0, ventes: [] };
      map[v.clientNom].ventes.push(v);
      if (v.paid) {
        map[v.clientNom].paid += Number(v.paidAmount ?? v.montant);
        map[v.clientNom].countPaid++;
      } else {
        map[v.clientNom].pending += Number(v.montant);
        map[v.clientNom].count++;
      }
    }
    return Object.values(map).sort((a, b) => b.pending - a.pending);
  }, [ventes]);

  const displayed = ventes.filter((v) =>
    filterStatus === "ALL" ? true : filterStatus === "PAID" ? v.paid : !v.paid
  );
  const totalPending = ventes.filter((v) => !v.paid).reduce((s, v) => s + Number(v.montant), 0);
  const totalPaid = ventes.filter((v) => v.paid).reduce((s, v) => s + Number(v.paidAmount ?? v.montant), 0);

  // Solde du client en cours de saisie
  const currentClientSolde = clientNom.trim()
    ? ventes.filter((v) => v.clientNom === clientNom.trim() && !v.paid).reduce((s, v) => s + Number(v.montant), 0)
    : 0;

  return (
    <div>
      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="w-4 h-4 text-orange-500" />
            <p className="text-xs font-medium text-orange-700">En attente d'encaissement</p>
          </div>
          <p className="text-2xl font-bold text-orange-700 tabular-nums">{fmt(totalPending)} FCFA</p>
          <p className="text-xs text-orange-500 mt-0.5">{ventes.filter((v) => !v.paid).length} vente(s) · {clientStats.filter((c) => c.count > 0).length} client(s)</p>
        </div>
        <div className="bg-green-50 border border-green-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle className="w-4 h-4 text-green-500" />
            <p className="text-xs font-medium text-green-700">Encaissé</p>
          </div>
          <p className="text-2xl font-bold text-green-700 tabular-nums">{fmt(totalPaid)} FCFA</p>
          <p className="text-xs text-green-500 mt-0.5">{ventes.filter((v) => v.paid).length} vente(s) réglée(s)</p>
        </div>
      </div>

      {/* Add form */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4">Enregistrer une vente à crédit</h2>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Date</label>
              <Input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Pompiste</label>
              <Select value={pompisteId} onValueChange={(v) => setPompisteId(v ?? "")}>
                <SelectTrigger>
                  <SelectValueLabel label={pompistes.find(p => p.id === pompisteId)?.name} placeholder="Choisir un pompiste" />
                </SelectTrigger>
                <SelectContent>
                  {pompistes.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">
                Client
                {currentClientSolde > 0 && (
                  <span className="ml-2 text-orange-600 font-semibold">— solde dû : {fmt(currentClientSolde)} FCFA</span>
                )}
              </label>
              <Input
                name="clientNom"
                list="clients-list"
                value={clientNom}
                onChange={(e) => setClientNom(e.target.value)}
                placeholder="Nom du client"
                autoComplete="off"
                required
              />
              <datalist id="clients-list">
                {clientNoms.map((n) => <option key={n} value={n} />)}
              </datalist>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Montant (FCFA)</label>
              <Input name="montant" type="number" min="1" step="1" placeholder="0" required />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Volume (L) — optionnel</label>
              <Input name="volume" type="number" min="0" step="0.01" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Observation</label>
              <Input name="description" placeholder="Remarque..." />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !pompisteId || !clientNom.trim()} className="bg-[#0369A1] hover:bg-blue-700">
              <Plus className="w-4 h-4 mr-1" />{saving ? "..." : "Enregistrer"}
            </Button>
          </div>
        </form>
      </div>

      {/* View toggle + Filter */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-50 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-800">Crédits clients</span>
            <div className="flex border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode("CLIENT")}
                className={`text-xs px-3 py-1 font-medium transition-colors ${viewMode === "CLIENT" ? "bg-[#0369A1] text-white" : "text-slate-500 hover:bg-slate-50"}`}
              >
                Par client
              </button>
              <button
                type="button"
                onClick={() => setViewMode("LISTE")}
                className={`text-xs px-3 py-1 font-medium transition-colors ${viewMode === "LISTE" ? "bg-[#0369A1] text-white" : "text-slate-500 hover:bg-slate-50"}`}
              >
                Liste
              </button>
            </div>
          </div>
          {viewMode === "LISTE" && (
            <Select value={filterStatus} onValueChange={(v) => setFilterStatus((v ?? "ALL") as any)}>
              <SelectTrigger className="w-36 h-7 text-xs">
                <SelectValueLabel label={{ ALL: "Toutes", PENDING: "En attente", PAID: "Réglées" }[filterStatus]} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Toutes</SelectItem>
                <SelectItem value="PENDING">En attente</SelectItem>
                <SelectItem value="PAID">Réglées</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Vue par client */}
        {viewMode === "CLIENT" && (
          <div className="divide-y divide-slate-50">
            {clientStats.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-8">Aucun client enregistré.</p>
            )}
            {clientStats.map((c) => {
              const expanded = expandedClients[c.nom];
              const clientVentes = c.ventes.filter((v) =>
                filterStatus === "ALL" ? true : filterStatus === "PAID" ? v.paid : !v.paid
              );
              return (
                <div key={c.nom}>
                  <div
                    className="flex items-center px-5 py-3 gap-3 cursor-pointer hover:bg-slate-50 transition-colors"
                    onClick={() => setExpandedClients((p) => ({ ...p, [c.nom]: !p[c.nom] }))}
                  >
                    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{c.nom}</p>
                      <p className="text-xs text-slate-400">{c.count} vente(s) en attente · {c.countPaid} réglée(s)</p>
                    </div>
                    <div className="text-right shrink-0">
                      {c.pending > 0 && (
                        <p className="text-sm font-bold text-orange-600 tabular-nums">{fmt(c.pending)} FCFA dû</p>
                      )}
                      {c.paid > 0 && (
                        <p className="text-xs text-green-600 tabular-nums">{fmt(c.paid)} encaissé</p>
                      )}
                    </div>
                    {c.pending > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-green-400 text-green-600 hover:bg-green-50 text-xs shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVersementClient(c.nom);
                          setVersementAmount(String(c.pending));
                        }}
                      >
                        <CheckCircle className="w-3.5 h-3.5 mr-1" /> Versement
                      </Button>
                    )}
                    {expanded ? <ChevronUp className="w-4 h-4 text-slate-300 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />}
                  </div>
                  {expanded && (
                    <div className="bg-slate-50 divide-y divide-slate-100 border-t border-slate-100">
                      {c.ventes.map((v) => (
                        <div key={v.id} className="flex items-center justify-between px-10 py-2.5 gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge variant="outline" className="text-[10px]">{v.pompiste.name}</Badge>
                              <span className="text-xs text-slate-400">{fmtDate(v.date)}</span>
                              {v.paid
                                ? <Badge className="bg-green-100 text-green-700 text-[10px]">Réglé {fmtDate(v.paidAt)}</Badge>
                                : <Badge className="bg-orange-100 text-orange-700 text-[10px]">En attente</Badge>
                              }
                            </div>
                            {v.description && <p className="text-xs text-slate-400 mt-0.5">{v.description}</p>}
                            {v.volume != null && <p className="text-xs text-slate-500 mt-0.5">{fmt(v.volume)} L</p>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right">
                              <p className="text-sm font-bold text-slate-900 tabular-nums">{fmt(v.montant)} FCFA</p>
                              {v.paid && v.paidAmount != null && Number(v.paidAmount) !== Number(v.montant) && (
                                <p className="text-xs text-green-600 tabular-nums">Payé: {fmt(v.paidAmount)}</p>
                              )}
                            </div>
                            {!v.paid && (
                              <Button size="sm" variant="outline"
                                className="border-green-400 text-green-600 hover:bg-green-50 text-xs"
                                onClick={() => { setEncaisserVente(v); setPaidAmount(String(v.montant)); }}
                              >
                                <CheckCircle className="w-3.5 h-3.5 mr-1" /> Encaisser
                              </Button>
                            )}
                            {!v.paid && (
                              <Button variant="ghost" size="sm" onClick={() => handleDelete(v.id)} className="text-red-400 hover:text-red-600 hover:bg-red-50">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Vue liste */}
        {viewMode === "LISTE" && (
          <>
            {displayed.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">Aucune vente à crédit.</p>
            ) : (
              <div className="divide-y divide-slate-50">
                {displayed.map((v) => (
                  <div key={v.id} className="flex items-start justify-between px-5 py-3 gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-800">{v.clientNom}</span>
                        <Badge variant="outline" className="text-[10px]">{v.pompiste.name}</Badge>
                        <span className="text-xs text-slate-400">{fmtDate(v.date)}</span>
                        {v.paid ? (
                          <Badge className="bg-green-100 text-green-700 text-[10px]">Réglé le {fmtDate(v.paidAt)}</Badge>
                        ) : (
                          <Badge className="bg-orange-100 text-orange-700 text-[10px]">En attente</Badge>
                        )}
                      </div>
                      {v.description && <p className="text-xs text-slate-400 mt-0.5">{v.description}</p>}
                      {v.volume != null && <p className="text-xs text-slate-500 mt-0.5">{fmt(v.volume)} L</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900 tabular-nums">{fmt(v.montant)} FCFA</p>
                        {v.paid && v.paidAmount != null && Number(v.paidAmount) !== Number(v.montant) && (
                          <p className="text-xs text-green-600 tabular-nums">Payé: {fmt(v.paidAmount)}</p>
                        )}
                      </div>
                      {!v.paid && (
                        <Button size="sm" variant="outline"
                          className="border-green-400 text-green-600 hover:bg-green-50 text-xs"
                          onClick={() => { setEncaisserVente(v); setPaidAmount(String(v.montant)); }}
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Encaisser
                        </Button>
                      )}
                      {!v.paid && (
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(v.id)} className="text-red-400 hover:text-red-600 hover:bg-red-50">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Dialog encaisser vente individuelle */}
      <Dialog open={!!encaisserVente} onOpenChange={(o) => { if (!o) { setEncaisserVente(null); setPaidAmount(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encaisser le paiement</DialogTitle>
          </DialogHeader>
          {encaisserVente && (
            <div className="space-y-4">
              <div className="bg-slate-50 rounded-lg p-3 text-sm">
                <p><span className="text-slate-500">Client :</span> <strong>{encaisserVente.clientNom}</strong></p>
                <p><span className="text-slate-500">Montant dû :</span> <strong>{fmt(encaisserVente.montant)} FCFA</strong></p>
                <p><span className="text-slate-500">Pompiste :</span> {encaisserVente.pompiste.name}</p>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Montant encaissé (FCFA)</label>
                <Input type="number" min="1" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} autoFocus />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setEncaisserVente(null); setPaidAmount(""); }}>Annuler</Button>
                <Button onClick={handleEncaisser} disabled={paying} className="bg-green-600 hover:bg-green-700">
                  <CheckCircle className="w-4 h-4 mr-1" />{paying ? "..." : "Confirmer"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog versement global client */}
      <Dialog open={!!versementClient} onOpenChange={(o) => { if (!o) { setVersementClient(null); setVersementAmount(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Versement client</DialogTitle>
          </DialogHeader>
          {versementClient && (
            <div className="space-y-4">
              <div className="bg-orange-50 border border-orange-100 rounded-lg p-3 text-sm">
                <p><span className="text-slate-500">Client :</span> <strong>{versementClient}</strong></p>
                <p><span className="text-slate-500">Solde dû :</span> <strong className="text-orange-600">
                  {fmt(ventes.filter((v) => v.clientNom === versementClient && !v.paid).reduce((s, v) => s + Number(v.montant), 0))} FCFA
                </strong></p>
                <p className="text-xs text-slate-400 mt-1">Le versement sera appliqué du crédit le plus ancien au plus récent.</p>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Montant versé (FCFA)</label>
                <Input type="number" min="1" value={versementAmount} onChange={(e) => setVersementAmount(e.target.value)} autoFocus />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setVersementClient(null); setVersementAmount(""); }}>Annuler</Button>
                <Button onClick={handleVersementClient} disabled={versementPaying} className="bg-green-600 hover:bg-green-700">
                  <CheckCircle className="w-4 h-4 mr-1" />{versementPaying ? "..." : "Appliquer le versement"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
