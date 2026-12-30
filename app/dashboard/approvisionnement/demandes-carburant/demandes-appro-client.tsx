"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CheckCircle, XCircle, Clock, ChevronDown, ChevronUp, Fuel } from "lucide-react";
import { approuverDemande, refuserDemande } from "../../gerant/demandes-carburant/actions";

function fmt(n: any) { return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: 0 }); }
function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const STATUS = {
  EN_ATTENTE: { label: "En attente", color: "bg-amber-100 text-amber-700", icon: Clock },
  APPROUVEE:  { label: "Approuvée", color: "bg-green-100 text-green-700", icon: CheckCircle },
  REFUSEE:    { label: "Refusée", color: "bg-red-100 text-red-700", icon: XCircle },
};

interface Demande {
  id: string; number: string; status: string; quantity: number; message: string | null;
  createdAt: string; respondedAt: string | null; refusRaison: string | null;
  fuel: { name: string; code: string };
  station: { name: string };
  miseADispo: { number: string } | null;
  createdBy: { name: string | null };
  respondedBy: { name: string | null } | null;
}

function ApprouverDialog({ demande, onDone }: { demande: Demande; onDone: () => void }) {
  const [unitPrice, setUnitPrice] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!unitPrice || Number(unitPrice) <= 0) { toast.error("Prix unitaire invalide."); return; }
    setSaving(true);
    try {
      const r = await approuverDemande(demande.id, Number(unitPrice));
      toast.success(`MD ${r.mdNumber} créée — livraison en attente chez le gérant.`);
      onDone();
    } catch (err: any) {
      toast.error(err.message);
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="mt-3 p-3 bg-green-50 border border-green-200 rounded-xl space-y-2">
      <p className="text-xs font-semibold text-green-700">Approuver et créer la MD</p>
      <div>
        <Label className="text-xs text-slate-500 mb-1 block">Prix unitaire (FCFA/L) *</Label>
        <Input value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} type="number" min="1" step="1" placeholder="ex: 580" required className="h-8 text-sm" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="bg-green-600 hover:bg-green-700 h-8 text-xs">
          <CheckCircle className="w-3 h-3 mr-1" />{saving ? "Création..." : "Approuver"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} className="h-8 text-xs text-slate-500">Annuler</Button>
      </div>
    </form>
  );
}

function RefuserDialog({ demande, onDone }: { demande: Demande; onDone: () => void }) {
  const [raison, setRaison] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await refuserDemande(demande.id, raison);
      toast.success("Demande refusée.");
      onDone();
    } catch (err: any) {
      toast.error(err.message);
    } finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl space-y-2">
      <p className="text-xs font-semibold text-red-700">Motif du refus</p>
      <Textarea value={raison} onChange={(e) => setRaison(e.target.value)} rows={2} placeholder="ex: Stock insuffisant, réappro en cours..." className="text-sm" />
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="bg-red-600 hover:bg-red-700 h-8 text-xs">
          <XCircle className="w-3 h-3 mr-1" />{saving ? "Envoi..." : "Refuser"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} className="h-8 text-xs text-slate-500">Annuler</Button>
      </div>
    </form>
  );
}

export function DemandesApproClient({ demandes }: { demandes: Demande[] }) {
  const [action, setAction] = useState<{ id: string; type: "approuver" | "refuser" } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const enAttente = demandes.filter((d) => d.status === "EN_ATTENTE");
  const historique = demandes.filter((d) => d.status !== "EN_ATTENTE");
  const displayedHistorique = showAll ? historique : historique.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Demandes en attente */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-50 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <Fuel className="w-4 h-4 text-amber-500" /> Demandes en attente
          </p>
          {enAttente.length > 0 && (
            <Badge className="bg-amber-100 text-amber-700 text-xs">{enAttente.length}</Badge>
          )}
        </div>
        {enAttente.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">Aucune demande en attente.</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {enAttente.map((d) => (
              <div key={d.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-800">{d.number}</span>
                      <Badge className="bg-blue-50 text-blue-700 text-[10px]">{d.station.name}</Badge>
                      <span className="text-xs text-slate-500">{d.fuel.name}</span>
                    </div>
                    <p className="text-base font-semibold text-slate-700 mt-0.5">{fmt(d.quantity)} L</p>
                    {d.message && <p className="text-xs text-slate-400 italic mt-0.5">"{d.message}"</p>}
                    <p className="text-xs text-slate-400 mt-0.5">Par {d.createdBy.name} · {fmtDate(d.createdAt)}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 h-7 text-xs"
                      onClick={() => setAction(action?.id === d.id && action.type === "approuver" ? null : { id: d.id, type: "approuver" })}
                    >
                      <CheckCircle className="w-3 h-3 mr-1" /> Approuver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-red-200 text-red-600 hover:bg-red-50 h-7 text-xs"
                      onClick={() => setAction(action?.id === d.id && action.type === "refuser" ? null : { id: d.id, type: "refuser" })}
                    >
                      <XCircle className="w-3 h-3 mr-1" /> Refuser
                    </Button>
                  </div>
                </div>
                {action?.id === d.id && action.type === "approuver" && (
                  <ApprouverDialog demande={d} onDone={() => setAction(null)} />
                )}
                {action?.id === d.id && action.type === "refuser" && (
                  <RefuserDialog demande={d} onDone={() => setAction(null)} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Historique */}
      {historique.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-50">
            <p className="text-sm font-semibold text-slate-800">Historique</p>
          </div>
          <div className="divide-y divide-slate-50">
            {displayedHistorique.map((d) => {
              const cfg = STATUS[d.status as keyof typeof STATUS];
              const Icon = cfg?.icon ?? Clock;
              return (
                <div key={d.id} className="px-5 py-3 flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-700">{d.number}</span>
                      <Badge className="bg-blue-50 text-blue-700 text-[10px]">{d.station.name}</Badge>
                      <Badge className={`${cfg?.color} text-[10px]`}>
                        <Icon className="w-3 h-3 mr-1" />{cfg?.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{d.fuel.name} · {fmt(d.quantity)} L · {fmtDate(d.createdAt)}</p>
                    {d.status === "APPROUVEE" && d.miseADispo && (
                      <p className="text-xs text-green-600 mt-0.5">→ {d.miseADispo.number}</p>
                    )}
                    {d.status === "REFUSEE" && d.refusRaison && (
                      <p className="text-xs text-red-500 mt-0.5">Motif : {d.refusRaison}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {historique.length > 5 && (
            <button onClick={() => setShowAll(!showAll)} className="w-full py-2.5 text-xs text-slate-400 hover:text-slate-600 flex items-center justify-center gap-1">
              {showAll ? <><ChevronUp className="w-3 h-3" />Réduire</> : <><ChevronDown className="w-3 h-3" />Voir tout ({historique.length})</>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
