"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValueLabel } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Plus, CheckCircle, Trash2, Clock, ChevronDown, ChevronUp,
  User, Users, AlertTriangle, Phone, CreditCard, Pencil, Ban,
} from "lucide-react";
import {
  createVenteCredit, encaisserVenteCredit, deleteVenteCredit,
  createClientPompiste, updateClientPompiste, toggleClientPompiste,
} from "./actions";

function fmt(n: any) {
  return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: 0 });
}
function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", year: "numeric" });
}

interface Pompiste { id: string; name: string }
interface Client {
  id: string; nom: string; telephone: string | null;
  plafond: number; active: boolean; note: string | null;
}
interface Vente {
  id: string; date: string; clientNom: string; clientId: string | null;
  montant: number; volume: number | null; description: string | null;
  paid: boolean; paidAt: string | null; paidAmount: number | null;
  pompiste: { name: string };
}

export function CreditsClient({ stationId, pompistes, ventes, clients }: {
  stationId: string;
  pompistes: Pompiste[];
  ventes: Vente[];
  clients: Client[];
}) {
  // ── Onglet principal ──────────────────────────────────────────────────────
  const [tab, setTab] = useState<"credits" | "clients">("credits");

  // ── Formulaire nouvelle vente ─────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [pompisteId, setPompisteId] = useState("");
  const [clientId, setClientId] = useState("");

  // ── Vue crédits ───────────────────────────────────────────────────────────
  const [filterStatus, setFilterStatus] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [viewMode, setViewMode] = useState<"CLIENT" | "LISTE">("CLIENT");
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>({});

  // ── Encaissement individuel ───────────────────────────────────────────────
  const [encaisserVente, setEncaisserVente] = useState<Vente | null>(null);
  const [paidAmount, setPaidAmount] = useState("");
  const [paying, setPaying] = useState(false);

  // ── Versement global client ───────────────────────────────────────────────
  const [versementClient, setVersementClient] = useState<Client | null>(null);
  const [versementAmount, setVersementAmount] = useState("");
  const [versementPaying, setVersementPaying] = useState(false);

  // ── Gestion clients ───────────────────────────────────────────────────────
  const [clientForm, setClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [savingClient, setSavingClient] = useState(false);

  // ── Données calculées ─────────────────────────────────────────────────────
  const clientStats = useMemo(() => {
    const map: Record<string, { pending: number; paid: number; count: number; countPaid: number }> = {};
    for (const v of ventes) {
      const key = v.clientId ?? v.clientNom;
      if (!map[key]) map[key] = { pending: 0, paid: 0, count: 0, countPaid: 0 };
      if (v.paid) {
        map[key].paid += Number(v.paidAmount ?? v.montant);
        map[key].countPaid++;
      } else {
        map[key].pending += Number(v.montant);
        map[key].count++;
      }
    }
    return map;
  }, [ventes]);

  const clientsWithStats = useMemo(() =>
    clients.map((c) => {
      const s = clientStats[c.id] ?? { pending: 0, paid: 0, count: 0, countPaid: 0 };
      return { ...c, ...s };
    }).sort((a, b) => b.pending - a.pending),
  [clients, clientStats]);

  const selectedClient = clients.find((c) => c.id === clientId);
  const selectedClientSolde = clientId ? (clientStats[clientId]?.pending ?? 0) : 0;
  const plafond = Number(selectedClient?.plafond ?? 0);
  const plafondAtteint = plafond > 0 && selectedClientSolde >= plafond;

  const totalPending = ventes.filter((v) => !v.paid).reduce((s, v) => s + Number(v.montant), 0);
  const totalPaid = ventes.filter((v) => v.paid).reduce((s, v) => s + Number(v.paidAmount ?? v.montant), 0);

  const displayedVentes = ventes.filter((v) =>
    filterStatus === "ALL" ? true : filterStatus === "PAID" ? v.paid : !v.paid
  );

  // ── Handlers ──────────────────────────────────────────────────────────────
  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("stationId", stationId);
    fd.set("pompisteId", pompisteId);
    fd.set("clientId", clientId);
    setSaving(true);
    try {
      await createVenteCredit(fd);
      toast.success("Vente à crédit enregistrée.");
      (e.target as HTMLFormElement).reset();
      setClientId("");
      setPompisteId("");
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

  async function handleVersementClient() {
    if (!versementClient) return;
    let remaining = parseFloat(versementAmount);
    if (isNaN(remaining) || remaining <= 0) { toast.error("Montant invalide."); return; }

    const pending = ventes
      .filter((v) => v.clientId === versementClient.id && !v.paid)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (pending.length === 0) { toast.error("Aucun crédit en attente pour ce client."); return; }

    setVersementPaying(true);
    try {
      for (const v of pending) {
        if (remaining <= 0) break;
        const toPay = Math.min(remaining, Number(v.montant));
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

  async function handleClientSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("stationId", stationId);
    setSavingClient(true);
    try {
      if (editingClient) {
        await updateClientPompiste(editingClient.id, fd);
        toast.success("Client mis à jour.");
      } else {
        await createClientPompiste(fd);
        toast.success("Client créé.");
      }
      setClientForm(false);
      setEditingClient(null);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingClient(false);
    }
  }

  async function handleToggle(c: Client) {
    if (!confirm(`${c.active ? "Désactiver" : "Réactiver"} le client ${c.nom} ?`)) return;
    try {
      await toggleClientPompiste(c.id);
      toast.success(c.active ? "Client désactivé." : "Client réactivé.");
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="w-4 h-4 text-orange-500" />
            <p className="text-xs font-medium text-orange-700">En attente</p>
          </div>
          <p className="text-2xl font-bold text-orange-700 tabular-nums">{fmt(totalPending)} FCFA</p>
          <p className="text-xs text-orange-500 mt-0.5">
            {ventes.filter((v) => !v.paid).length} vente(s) · {clientsWithStats.filter((c) => c.pending > 0).length} client(s)
          </p>
        </div>
        <div className="bg-green-50 border border-green-200 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle className="w-4 h-4 text-green-500" />
            <p className="text-xs font-medium text-green-700">Encaissé</p>
          </div>
          <p className="text-2xl font-bold text-green-700 tabular-nums">{fmt(totalPaid)} FCFA</p>
          <p className="text-xs text-green-500 mt-0.5">{ventes.filter((v) => v.paid).length} vente(s) réglée(s)</p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 col-span-2 md:col-span-1">
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-4 h-4 text-blue-500" />
            <p className="text-xs font-medium text-blue-700">Clients enregistrés</p>
          </div>
          <p className="text-2xl font-bold text-blue-700 tabular-nums">{clients.filter((c) => c.active).length}</p>
          <p className="text-xs text-blue-500 mt-0.5">
            {clientsWithStats.filter((c) => c.active && c.plafond > 0 && c.pending >= c.plafond * 0.9).length} proche(s) du plafond
          </p>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 mb-5 border-b border-slate-200">
        {([
          { key: "credits", label: "Crédits", icon: CreditCard },
          { key: "clients", label: "Clients", icon: Users },
        ] as const).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === key
                ? "border-[#0369A1] text-[#0369A1]"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* ══════════════════ ONGLET CRÉDITS ══════════════════ */}
      {tab === "credits" && (
        <>
          {/* Formulaire nouvelle vente */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-5">
            <h2 className="text-sm font-semibold text-slate-800 mb-4">Enregistrer une vente à crédit</h2>
            {clients.filter((c) => c.active).length === 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center gap-3 text-sm text-amber-700">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-500" />
                <div>
                  Aucun client enregistré.{" "}
                  <button onClick={() => setTab("clients")} className="underline font-medium">
                    Créer un client
                  </button>{" "}
                  avant d'enregistrer une vente à crédit.
                </div>
              </div>
            ) : (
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
                      {selectedClient && selectedClientSolde > 0 && (
                        <span className={`ml-2 font-semibold ${plafondAtteint ? "text-red-600" : "text-orange-600"}`}>
                          — solde : {fmt(selectedClientSolde)} FCFA
                          {plafond > 0 && ` / ${fmt(plafond)}`}
                        </span>
                      )}
                    </label>
                    <Select value={clientId} onValueChange={(v) => setClientId(v ?? "")}>
                      <SelectTrigger className={plafondAtteint ? "border-red-400" : ""}>
                        <SelectValueLabel
                          label={clients.find(c => c.id === clientId)?.nom}
                          placeholder="Choisir un client"
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {clients.filter((c) => c.active).map((c) => {
                          const stats = clientStats[c.id];
                          const solde = stats?.pending ?? 0;
                          const over = Number(c.plafond) > 0 && solde >= Number(c.plafond);
                          return (
                            <SelectItem key={c.id} value={c.id}>
                              <span className="flex items-center gap-2">
                                {c.nom}
                                {over && <span className="text-red-500 text-[10px]">PLAFOND</span>}
                                {!over && solde > 0 && <span className="text-orange-500 text-[10px]">{fmt(solde)} dû</span>}
                              </span>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                    {plafondAtteint && (
                      <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Plafond atteint — le client doit régler avant de prendre du crédit.
                      </p>
                    )}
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
                  <Button
                    type="submit"
                    disabled={saving || !pompisteId || !clientId || plafondAtteint}
                    className="bg-[#0369A1] hover:bg-blue-700"
                  >
                    <Plus className="w-4 h-4 mr-1" />{saving ? "..." : "Enregistrer"}
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* Liste des crédits */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-50 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">Crédits clients</span>
                <div className="flex border border-slate-200 rounded-lg overflow-hidden">
                  {(["CLIENT", "LISTE"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setViewMode(m)}
                      className={`text-xs px-3 py-1 font-medium transition-colors ${viewMode === m ? "bg-[#0369A1] text-white" : "text-slate-500 hover:bg-slate-50"}`}
                    >
                      {m === "CLIENT" ? "Par client" : "Liste"}
                    </button>
                  ))}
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
                {clientsWithStats.filter((c) => c.count > 0 || c.countPaid > 0).length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-8">Aucune vente à crédit enregistrée.</p>
                )}
                {clientsWithStats
                  .filter((c) => c.count > 0 || c.countPaid > 0)
                  .map((c) => {
                    const expanded = expandedClients[c.id];
                    const clientVentes = ventes.filter((v) => v.clientId === c.id);
                    const over = c.plafond > 0 && c.pending >= c.plafond;
                    return (
                      <div key={c.id}>
                        <div
                          className="flex items-center px-5 py-3 gap-3 cursor-pointer hover:bg-slate-50 transition-colors"
                          onClick={() => setExpandedClients((p) => ({ ...p, [c.id]: !p[c.id] }))}
                        >
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${over ? "bg-red-100" : "bg-slate-100"}`}>
                            <User className={`w-4 h-4 ${over ? "text-red-400" : "text-slate-400"}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-slate-800">{c.nom}</p>
                              {over && <Badge className="bg-red-100 text-red-700 text-[10px]">Plafond atteint</Badge>}
                              {!c.active && <Badge variant="outline" className="text-[10px] text-slate-400">Inactif</Badge>}
                            </div>
                            <p className="text-xs text-slate-400">{c.count} en attente · {c.countPaid} réglée(s)</p>
                          </div>
                          <div className="text-right shrink-0">
                            {c.pending > 0 && (
                              <p className={`text-sm font-bold tabular-nums ${over ? "text-red-600" : "text-orange-600"}`}>
                                {fmt(c.pending)} FCFA dû
                              </p>
                            )}
                            {c.plafond > 0 && (
                              <p className="text-xs text-slate-400">/ {fmt(c.plafond)} plafond</p>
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
                                setVersementClient(c);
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
                            {clientVentes.map((v) => (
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
                {displayedVentes.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-8">Aucune vente à crédit.</p>
                ) : (
                  <div className="divide-y divide-slate-50">
                    {displayedVentes.map((v) => (
                      <div key={v.id} className="flex items-start justify-between px-5 py-3 gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-800">{v.clientNom}</span>
                            <Badge variant="outline" className="text-[10px]">{v.pompiste.name}</Badge>
                            <span className="text-xs text-slate-400">{fmtDate(v.date)}</span>
                            {v.paid
                              ? <Badge className="bg-green-100 text-green-700 text-[10px]">Réglé le {fmtDate(v.paidAt)}</Badge>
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
              </>
            )}
          </div>
        </>
      )}

      {/* ══════════════════ ONGLET CLIENTS ══════════════════ */}
      {tab === "clients" && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">Clients enregistrés</span>
            <Button
              size="sm"
              className="bg-[#0369A1] hover:bg-blue-700"
              onClick={() => { setEditingClient(null); setClientForm(true); }}
            >
              <Plus className="w-4 h-4 mr-1" /> Nouveau client
            </Button>
          </div>

          {clients.length === 0 ? (
            <div className="text-center py-12">
              <Users className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm text-slate-400">Aucun client enregistré.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => { setEditingClient(null); setClientForm(true); }}
              >
                <Plus className="w-4 h-4 mr-1" /> Créer le premier client
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {clientsWithStats.map((c) => {
                const over = c.plafond > 0 && c.pending >= c.plafond;
                const pct = c.plafond > 0 ? Math.min(100, Math.round((c.pending / c.plafond) * 100)) : 0;
                return (
                  <div key={c.id} className={`px-5 py-4 flex items-center gap-4 ${!c.active ? "opacity-50" : ""}`}>
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${over ? "bg-red-100" : "bg-slate-100"}`}>
                      <User className={`w-5 h-5 ${over ? "text-red-500" : "text-slate-400"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-800">{c.nom}</p>
                        {!c.active && <Badge variant="outline" className="text-[10px] text-slate-400">Inactif</Badge>}
                        {over && <Badge className="bg-red-100 text-red-700 text-[10px]">Plafond atteint</Badge>}
                      </div>
                      {c.telephone && (
                        <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" /> {c.telephone}
                        </p>
                      )}
                      {c.plafond > 0 && (
                        <div className="mt-1.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                            <span>{fmt(c.pending)} FCFA utilisé</span>
                            <span>Plafond : {fmt(c.plafond)} FCFA ({pct}%)</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden w-48">
                            <div
                              className={`h-full rounded-full transition-all ${over ? "bg-red-500" : pct > 70 ? "bg-orange-400" : "bg-blue-500"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {c.pending > 0 && (
                        <p className={`text-sm font-bold tabular-nums ${over ? "text-red-600" : "text-orange-600"}`}>
                          {fmt(c.pending)} FCFA dû
                        </p>
                      )}
                      {c.count === 0 && c.countPaid === 0 && (
                        <p className="text-xs text-slate-400">Aucune vente</p>
                      )}
                      {c.note && <p className="text-xs text-slate-400 mt-0.5 max-w-32 truncate">{c.note}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 hover:text-slate-700"
                        onClick={() => { setEditingClient(c); setClientForm(true); }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={c.active ? "text-red-400 hover:text-red-600" : "text-green-500 hover:text-green-700"}
                        onClick={() => handleToggle(c)}
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Dialog encaisser vente individuelle ───────────────────────────── */}
      <Dialog open={!!encaisserVente} onOpenChange={(o) => { if (!o) { setEncaisserVente(null); setPaidAmount(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Encaisser le paiement</DialogTitle></DialogHeader>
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

      {/* ── Dialog versement global client ────────────────────────────────── */}
      <Dialog open={!!versementClient} onOpenChange={(o) => { if (!o) { setVersementClient(null); setVersementAmount(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Versement client</DialogTitle></DialogHeader>
          {versementClient && (
            <div className="space-y-4">
              <div className="bg-orange-50 border border-orange-100 rounded-lg p-3 text-sm">
                <p><span className="text-slate-500">Client :</span> <strong>{versementClient.nom}</strong></p>
                <p><span className="text-slate-500">Solde dû :</span> <strong className="text-orange-600">
                  {fmt(clientStats[versementClient.id]?.pending ?? 0)} FCFA
                </strong></p>
                {versementClient.plafond > 0 && (
                  <p><span className="text-slate-500">Plafond :</span> {fmt(versementClient.plafond)} FCFA</p>
                )}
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

      {/* ── Dialog créer / modifier client ────────────────────────────────── */}
      <Dialog open={clientForm} onOpenChange={(o) => { if (!o) { setClientForm(false); setEditingClient(null); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingClient ? "Modifier le client" : "Nouveau client crédit"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleClientSubmit} className="space-y-4 mt-1">
            <div className="space-y-2">
              <Label>Nom complet *</Label>
              <Input name="nom" defaultValue={editingClient?.nom} placeholder="ex: Kouassi Jean" required />
            </div>
            <div className="space-y-2">
              <Label>Téléphone</Label>
              <Input name="telephone" defaultValue={editingClient?.telephone ?? ""} placeholder="07 XX XX XX XX" />
            </div>
            <div className="space-y-2">
              <Label>
                Plafond de crédit (FCFA)
                <span className="ml-1 text-xs text-slate-400">— 0 = pas de limite</span>
              </Label>
              <Input
                name="plafond"
                type="number"
                min="0"
                step="1000"
                defaultValue={editingClient?.plafond ?? 0}
                placeholder="50000"
              />
            </div>
            <div className="space-y-2">
              <Label>Note interne</Label>
              <Textarea name="note" defaultValue={editingClient?.note ?? ""} rows={2} placeholder="Observations..." />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => { setClientForm(false); setEditingClient(null); }}>
                Annuler
              </Button>
              <Button type="submit" disabled={savingClient} className="bg-[#0369A1] hover:bg-blue-700">
                {savingClient ? "..." : editingClient ? "Enregistrer" : "Créer le client"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
