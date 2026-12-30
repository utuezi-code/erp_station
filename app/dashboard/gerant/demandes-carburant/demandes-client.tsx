"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValueLabel } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Clock, CheckCircle, XCircle, Fuel } from "lucide-react";
import { creerDemandeCarburant } from "./actions";

function fmt(n: any) { return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: 0 }); }
function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const STATUS_CONFIG = {
  EN_ATTENTE: { label: "En attente", color: "bg-amber-100 text-amber-700", icon: Clock },
  APPROUVEE:  { label: "Approuvée — MD émise", color: "bg-green-100 text-green-700", icon: CheckCircle },
  REFUSEE:    { label: "Refusée", color: "bg-red-100 text-red-700", icon: XCircle },
};

interface FuelItem { id: string; name: string; code: string }
interface Demande {
  id: string; number: string; status: string; quantity: number; message: string | null;
  createdAt: string; respondedAt: string | null; refusRaison: string | null;
  fuel: { name: string; code: string };
  miseADispo: { number: string } | null;
  respondedBy: { name: string | null } | null;
}

export function DemandesCarburantClient({ fuels, demandes }: { fuels: FuelItem[]; demandes: Demande[] }) {
  const [saving, setSaving] = useState(false);
  const [fuelId, setFuelId] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!fuelId) { toast.error("Choisir un carburant."); return; }
    const fd = new FormData(e.currentTarget);
    fd.set("fuelId", fuelId);
    setSaving(true);
    try {
      await creerDemandeCarburant(fd);
      toast.success("Demande envoyée au service commercial.");
      (e.target as HTMLFormElement).reset();
      setFuelId("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const enAttente = demandes.filter((d) => d.status === "EN_ATTENTE");

  return (
    <div className="space-y-6">
      {/* Formulaire nouvelle demande */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Fuel className="w-4 h-4 text-blue-500" /> Nouvelle demande de carburant
        </h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-slate-500 mb-1 block">Carburant *</Label>
              <Select value={fuelId} onValueChange={(v) => setFuelId(v ?? "")}>
                <SelectTrigger>
                  <SelectValueLabel label={fuels.find(f => f.id === fuelId)?.name} placeholder="Choisir..." />
                </SelectTrigger>
                <SelectContent>
                  {fuels.map((f) => <SelectItem key={f.id} value={f.id}>{f.name} ({f.code})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-slate-500 mb-1 block">Quantité demandée (L) *</Label>
              <Input name="quantity" type="number" min="100" step="100" placeholder="ex: 10000" required />
            </div>
          </div>
          <div>
            <Label className="text-xs text-slate-500 mb-1 block">Message / justification</Label>
            <Textarea name="message" rows={2} placeholder="ex: Stock critique, prévoir livraison urgente..." />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !fuelId} className="bg-[#0369A1] hover:bg-blue-700">
              <Plus className="w-4 h-4 mr-1" />{saving ? "Envoi..." : "Envoyer la demande"}
            </Button>
          </div>
        </form>
      </div>

      {/* Demandes en attente */}
      {enAttente.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-amber-700 mb-2">
            {enAttente.length} demande{enAttente.length > 1 ? "s" : ""} en attente de traitement
          </p>
          <div className="space-y-2">
            {enAttente.map((d) => (
              <div key={d.id} className="flex items-center justify-between bg-white rounded-xl px-4 py-2.5 border border-amber-100">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{d.number} — {d.fuel.name}</p>
                  <p className="text-xs text-slate-400">{fmt(d.quantity)} L · {fmtDate(d.createdAt)}</p>
                </div>
                <Badge className="bg-amber-100 text-amber-700 text-[10px]">
                  <Clock className="w-3 h-3 mr-1" /> En attente
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Historique */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-50">
          <p className="text-sm font-semibold text-slate-800">Historique des demandes</p>
        </div>
        {demandes.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">Aucune demande enregistrée.</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {demandes.map((d) => {
              const cfg = STATUS_CONFIG[d.status as keyof typeof STATUS_CONFIG];
              const Icon = cfg?.icon ?? Clock;
              return (
                <div key={d.id} className="px-5 py-3 flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-800">{d.number}</span>
                      <span className="text-xs text-slate-500">{d.fuel.name}</span>
                      <Badge className={`${cfg?.color} text-[10px]`}>
                        <Icon className="w-3 h-3 mr-1" />{cfg?.label}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {fmt(d.quantity)} L · demandé le {fmtDate(d.createdAt)}
                    </p>
                    {d.message && <p className="text-xs text-slate-500 mt-0.5 italic">"{d.message}"</p>}
                    {d.status === "APPROUVEE" && d.miseADispo && (
                      <p className="text-xs text-green-600 mt-0.5">
                        → MD créée : <strong>{d.miseADispo.number}</strong>
                        {d.respondedBy && ` par ${d.respondedBy.name}`}
                      </p>
                    )}
                    {d.status === "REFUSEE" && (
                      <p className="text-xs text-red-500 mt-0.5">
                        Motif : {d.refusRaison || "Non précisé"}
                        {d.respondedBy && ` — ${d.respondedBy.name}`}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
