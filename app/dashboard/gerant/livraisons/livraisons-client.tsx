"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Truck, Link as LinkIcon, AlertTriangle } from "lucide-react";
import { saveLivraison } from "./actions";
import { toast } from "sonner";

function fmt(n: any) { return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: 1 }); }

interface MD {
  id: string;
  number: string;
  date: string | Date;
  quantity: number;
  fuel: { id: string; name: string; code: string; unit: string };
}

interface Delivery {
  id: string;
  date: string | Date;
  quantity: number;
  blNumber?: string | null;
  truckNumber?: string | null;
  depot?: string | null;
  fuel: { name: string };
  miseADispo?: { number: string; status: string } | null;
}

interface FormValues {
  date: string;
  quantity: string;
  blNumber: string;
  truckNumber: string;
  depot: string;
}

export function LivraisonsClient({ stationId, deliveries, pendingMDs }: {
  stationId: string;
  deliveries: Delivery[];
  pendingMDs: MD[];
}) {
  const [linkedMD, setLinkedMD] = useState<MD | null>(null);
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [formValues, setFormValues] = useState<FormValues | null>(null);
  const [loading, setLoading] = useState(false);

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormValues({
      date: fd.get("date") as string,
      quantity: fd.get("quantity") as string,
      blNumber: fd.get("blNumber") as string,
      truckNumber: fd.get("truckNumber") as string,
      depot: fd.get("depot") as string,
    });
    setStep("confirm");
  }

  async function handleConfirm() {
    if (!linkedMD || !formValues) return;
    setLoading(true);
    const fd = new FormData();
    fd.set("stationId", stationId);
    fd.set("miseADispoId", linkedMD.id);
    fd.set("fuelId", linkedMD.fuel.id);
    Object.entries(formValues).forEach(([k, v]) => fd.set(k, v));
    try {
      await saveLivraison(fd);
      toast.success(`Livraison confirmée — MD ${linkedMD.number} marquée livrée.`);
      setLinkedMD(null);
      setStep("form");
      setFormValues(null);
    } catch (err: any) {
      toast.error(err.message);
      setStep("form");
    } finally {
      setLoading(false);
    }
  }

  function handleClose() {
    setLinkedMD(null);
    setStep("form");
    setFormValues(null);
  }

  return (
    <>
      {/* MDs en attente */}
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Truck className="w-4 h-4 text-blue-600" />
          <p className="text-sm font-semibold text-gray-800">
            Mises à disposition en attente
            {pendingMDs.length > 0 && (
              <span className="ml-2 bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full font-medium">
                {pendingMDs.length}
              </span>
            )}
          </p>
        </div>

        {pendingMDs.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800">Aucune mise à disposition en attente</p>
              <p className="text-xs text-amber-600 mt-1">
                Une livraison ne peut être enregistrée que si le service approvisionnement a émis une mise à disposition pour votre station. Contactez le service commercial si un camion est attendu.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {pendingMDs.map((md) => (
              <div key={md.id} className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-gray-800">{md.number}</p>
                  <p className="text-xs text-gray-500">
                    {md.fuel.name} · {fmt(md.quantity)} {md.fuel.unit} · émis le {new Date(md.date).toLocaleDateString("fr-CI")}
                  </p>
                </div>
                <button
                  onClick={() => setLinkedMD(md)}
                  className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-1"
                >
                  <LinkIcon className="w-3 h-3" /> Confirmer réception
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Historique */}
      <div className="bg-white rounded-xl border overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-50">
          <p className="text-sm font-semibold text-slate-800">Historique des livraisons</p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Carburant</TableHead>
              <TableHead className="text-right">Quantité (L)</TableHead>
              <TableHead>N° BL</TableHead>
              <TableHead>Camion</TableHead>
              <TableHead>Dépôt</TableHead>
              <TableHead>MD</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {deliveries.map((d) => (
              <TableRow key={d.id}>
                <TableCell>{new Date(d.date).toLocaleDateString("fr-CI")}</TableCell>
                <TableCell>{d.fuel.name}</TableCell>
                <TableCell className="text-right font-medium">{fmt(d.quantity)}</TableCell>
                <TableCell>{d.blNumber || "—"}</TableCell>
                <TableCell>{d.truckNumber || "—"}</TableCell>
                <TableCell>{d.depot || "—"}</TableCell>
                <TableCell>
                  {d.miseADispo ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">
                      {d.miseADispo.number}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {deliveries.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-gray-500 py-6">Aucune livraison enregistrée.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Dialog — Étape 1 : Formulaire */}
      <Dialog open={!!linkedMD && step === "form"} onOpenChange={(v) => { if (!v) handleClose(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Réception — {linkedMD?.number}</DialogTitle>
          </DialogHeader>
          {linkedMD && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 text-sm space-y-1">
                <p><span className="text-slate-500">Carburant :</span> <strong>{linkedMD.fuel.name}</strong></p>
                <p><span className="text-slate-500">Quantité attendue :</span> <strong>{fmt(linkedMD.quantity)} {linkedMD.fuel.unit}</strong></p>
                <p><span className="text-slate-500">Date MD :</span> {new Date(linkedMD.date).toLocaleDateString("fr-CI")}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Date de réception *</Label>
                  <Input name="date" type="date" defaultValue={new Date().toISOString().split("T")[0]} required />
                </div>
                <div className="space-y-2">
                  <Label>Quantité reçue (L) *</Label>
                  <Input name="quantity" type="number" step="0.001" min="1" defaultValue={String(linkedMD.quantity)} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>N° BL</Label><Input name="blNumber" /></div>
                <div className="space-y-2"><Label>N° Camion</Label><Input name="truckNumber" /></div>
              </div>
              <div className="space-y-2">
                <Label>Dépôt</Label>
                <Input name="depot" defaultValue="GESTOCI" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={handleClose}>Annuler</Button>
                <Button type="submit" className="bg-[#0369A1] hover:bg-blue-700">Continuer →</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog — Étape 2 : Confirmation */}
      <Dialog open={!!linkedMD && step === "confirm"} onOpenChange={(v) => { if (!v) handleClose(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmer l'enregistrement</DialogTitle>
          </DialogHeader>
          {linkedMD && formValues && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">Vérifiez les informations avant de valider définitivement :</p>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">MD liée</span>
                  <strong>{linkedMD.number}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Carburant</span>
                  <strong>{linkedMD.fuel.name}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Quantité reçue</span>
                  <strong>{fmt(Number(formValues.quantity))} {linkedMD.fuel.unit}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date de réception</span>
                  <strong>{new Date(formValues.date).toLocaleDateString("fr-CI")}</strong>
                </div>
                {formValues.blNumber && <div className="flex justify-between"><span className="text-slate-500">N° BL</span><strong>{formValues.blNumber}</strong></div>}
                {formValues.truckNumber && <div className="flex justify-between"><span className="text-slate-500">N° Camion</span><strong>{formValues.truckNumber}</strong></div>}
                {formValues.depot && <div className="flex justify-between"><span className="text-slate-500">Dépôt</span><strong>{formValues.depot}</strong></div>}
              </div>
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg">
                Cette action est irréversible. La MD <strong>{linkedMD.number}</strong> sera marquée <strong>Livrée</strong> et le stock de la cuve sera mis à jour.
              </p>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setStep("form")}>← Modifier</Button>
                <Button onClick={handleConfirm} disabled={loading} className="bg-green-600 hover:bg-green-700">
                  {loading ? "Enregistrement..." : "Valider définitivement"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
