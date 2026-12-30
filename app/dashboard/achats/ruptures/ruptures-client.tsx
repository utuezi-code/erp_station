"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValueLabel } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle, Plus, Fuel } from "lucide-react";
import { declarerRupture, resoudreRupture } from "./actions";

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

interface Station { id: string; name: string }
interface FuelItem { id: string; name: string; code: string }
interface Rupture {
  id: string; active: boolean; message: string | null; createdAt: string; resolvedAt: string | null;
  station: { name: string }; fuel: { name: string; code: string };
  createdBy: { name: string | null }; resolvedBy: { name: string | null } | null;
}

export function RupturesClient({
  stations, fuels, ruptures, defaultStationId,
}: {
  stations: Station[];
  fuels: FuelItem[];
  ruptures: Rupture[];
  defaultStationId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stationId, setStationId] = useState(defaultStationId ?? "");
  const [fuelId, setFuelId] = useState("");

  async function handleDeclarer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("stationId", stationId);
    fd.set("fuelId", fuelId);
    setSaving(true);
    try {
      await declarerRupture(fd);
      toast.success("Rupture signalée — le service commercial est informé.");
      setOpen(false);
      setFuelId("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleResoudre(id: string, fuelName: string) {
    if (!confirm(`Marquer la rupture de "${fuelName}" comme résolue ?`)) return;
    try {
      await resoudreRupture(id);
      toast.success("Rupture résolue — le commercial peut de nouveau traiter les commandes.");
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  const actives = ruptures.filter((r) => r.active);
  const resolues = ruptures.filter((r) => !r.active);

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Fuel className="w-4 h-4 text-red-500" />
          <span className="text-sm font-semibold text-slate-800">Ruptures de stock carburant</span>
          {actives.length > 0 && (
            <Badge className="bg-red-100 text-red-700 text-[10px]">{actives.length} active{actives.length > 1 ? "s" : ""}</Badge>
          )}
        </div>
        <Button size="sm" onClick={() => setOpen(true)} className="bg-red-600 hover:bg-red-700 text-white">
          <Plus className="w-4 h-4 mr-1" /> Signaler une rupture
        </Button>
      </div>

      <div className="divide-y divide-slate-50">
        {actives.length === 0 && resolues.length === 0 && (
          <div className="text-center py-8">
            <CheckCircle className="w-8 h-8 text-green-300 mx-auto mb-2" />
            <p className="text-sm text-slate-400">Aucune rupture signalée</p>
          </div>
        )}

        {actives.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-5 py-3 bg-red-50">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-red-800">{r.fuel.name}</span>
                <span className="text-xs text-red-600">— {r.station.name}</span>
                <Badge className="bg-red-200 text-red-800 text-[10px]">En rupture</Badge>
              </div>
              {r.message && <p className="text-xs text-red-600 mt-0.5">{r.message}</p>}
              <p className="text-xs text-slate-400 mt-0.5">Signalé le {fmtDate(r.createdAt)} par {r.createdBy.name ?? "—"}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="border-green-400 text-green-700 hover:bg-green-50 shrink-0"
              onClick={() => handleResoudre(r.id, r.fuel.name)}
            >
              <CheckCircle className="w-3.5 h-3.5 mr-1" /> Stock rétabli
            </Button>
          </div>
        ))}

        {resolues.slice(0, 5).map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-5 py-3 opacity-60">
            <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-600">
                <span className="font-medium">{r.fuel.name}</span> — {r.station.name}
                {r.message && <span className="text-slate-400"> · {r.message}</span>}
              </p>
              <p className="text-xs text-slate-400">
                Résolu le {fmtDate(r.resolvedAt!)}
                {r.resolvedBy && ` par ${r.resolvedBy.name}`}
              </p>
            </div>
            <Badge variant="outline" className="text-[10px] text-green-600 shrink-0">Résolu</Badge>
          </div>
        ))}
      </div>

      {/* Dialog déclaration */}
      <Dialog open={open} onOpenChange={(o) => { if (!o) { setOpen(false); setFuelId(""); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" /> Signaler une rupture de stock
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDeclarer} className="space-y-4 mt-1">
            {stations.length > 1 && (
              <div className="space-y-1.5">
                <label className="text-xs text-slate-500">Station</label>
                <Select value={stationId} onValueChange={(v) => setStationId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValueLabel label={stations.find(s => s.id === stationId)?.name} placeholder="Choisir une station" />
                  </SelectTrigger>
                  <SelectContent>
                    {stations.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500">Carburant en rupture *</label>
              <Select value={fuelId} onValueChange={(v) => setFuelId(v ?? "")}>
                <SelectTrigger>
                  <SelectValueLabel label={fuels.find(f => f.id === fuelId)?.name} placeholder="Choisir le carburant" />
                </SelectTrigger>
                <SelectContent>
                  {fuels.map((f) => <SelectItem key={f.id} value={f.id}>{f.name} ({f.code})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-500">Remarque (optionnel)</label>
              <Input name="message" placeholder="ex: Citerne vide depuis ce matin" />
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
              Le service commercial recevra une alerte rouge et verra une bannière sur ses pages de suivi.
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={saving || !stationId || !fuelId} className="bg-red-600 hover:bg-red-700">
                <AlertTriangle className="w-4 h-4 mr-1" />{saving ? "..." : "Signaler la rupture"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
