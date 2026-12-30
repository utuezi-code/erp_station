"use client";

import { useState, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Truck, Plus, Trash2, BarChart2, ClipboardList, AlertTriangle, ArrowDownCircle, ArrowUpCircle, Upload, CheckCircle, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { createWithdrawal, recordStockReading, confirmerBL, marquerLivre, addPartenaireEntry } from "./actions";
import { useRouter } from "next/navigation";

function fmt(n: any, dec = 0) { return Number(n || 0).toLocaleString("fr-CI", { maximumFractionDigits: dec, minimumFractionDigits: dec }); }
function fmtDate(d: string | null) { return d ? new Date(d).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"; }

// ─── Types ───────────────────────────────────────────────────────────────────

interface StockLine {
  fuel: { id: string; name: string; code: string };
  enteredM15: number;
  withdrawnM15: number;
  balance: number;
}

interface GESTOCIEntry {
  id: string;
  date: string;
  quantityM15: number;
  fuelId: string;
  note: string | null;
  fuel: { id: string; name: string; code: string };
  deliveryOrder: { reference: string | null; sirOrder: { number: string } } | null;
}

interface WithdrawalItem {
  id: string;
  fuelId: string;
  quantityM15: number;
  quantityReel: number;
  correctionFactor: number | null;
  unitPrice: number;
  fuel: { id: string; name: string; code: string };
  station: { id: string; name: string };
}

interface Withdrawal {
  id: string;
  number: string;
  date: string;
  loadingDate: string | null;
  blNumber: string | null;
  bepNumber: string | null;
  truckRef: string | null;
  citerneRef: string | null;
  driverName: string | null;
  destination: string | null;
  status: string;
  note: string | null;
  user: { name: string };
  items: WithdrawalItem[];
}

interface StockReading {
  id: string;
  date: string;
  stockM15: number;
  fuelId: string;
  fuel: { id: string; name: string; code: string };
  note: string | null;
  user: { name: string };
}

// ─── Timeline event for the journal ──────────────────────────────────────────

type JournalEvent =
  | { kind: "entry"; date: string; entry: GESTOCIEntry }
  | { kind: "bl"; date: string; withdrawal: Withdrawal }
  | { kind: "reading"; date: string; reading: StockReading };

// ─── Main Component ───────────────────────────────────────────────────────────

export function GESTOCIStockClient({
  stockByFuel,
  entries,
  withdrawals,
  stockReadings,
  stations,
  fuels,
  role,
}: {
  stockByFuel: StockLine[];
  entries: GESTOCIEntry[];
  withdrawals: Withdrawal[];
  stockReadings: StockReading[];
  stations: { id: string; name: string }[];
  fuels: { id: string; name: string; code: string }[];
  role: string;
}) {
  const router = useRouter();
  const isDC = role === "DIRECTION_COMMERCIALE" || role === "ADMIN";
  const isAdmin = role === "ADMIN";
  const [importing, setImporting] = useState(false);

  const [showNewBL, setShowNewBL] = useState(false);
  const [showReading, setShowReading] = useState(false);
  const [showPartenaire, setShowPartenaire] = useState(false);
  const [loading, setLoading] = useState(false);

  // Partenaire entry form state
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [pNom, setPNom] = useState("");
  const [pBL, setPBL] = useState("");
  const [pLines, setPLines] = useState<Array<{ fuelId: string; quantityM15: string }>>([{ fuelId: "", quantityM15: "" }]);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // BL form state
  const [blDate, setBlDate] = useState(new Date().toISOString().slice(0, 10));
  const [blLoadingDate, setBlLoadingDate] = useState("");
  const [blNumber, setBlNumber] = useState("");
  const [bepNumber, setBepNumber] = useState("");
  const [truckRef, setTruckRef] = useState("");
  const [citerneRef, setCiterneRef] = useState("");
  const [driverName, setDriverName] = useState("");
  const [destination, setDestination] = useState("");
  const [blNote, setBlNote] = useState("");
  const [lines, setLines] = useState<{
    fuelId: string; stationId: string;
    quantityReel: string; correctionFactor: string; quantityM15: string; unitPrice: string;
  }[]>([{ fuelId: "", stationId: "", quantityReel: "", correctionFactor: "", quantityM15: "", unitPrice: "" }]);

  // Stock reading form state
  const [readDate, setReadDate] = useState(new Date().toISOString().slice(0, 10));
  const [readNote, setReadNote] = useState("");
  const [readLines, setReadLines] = useState<{ fuelId: string; stockM15: string }[]>(
    fuels.map((f) => ({ fuelId: f.id, stockM15: "" }))
  );

  // Auto-compute M15 from reel × factor
  function updateLine(idx: number, field: string, val: string) {
    const n = [...lines];
    n[idx] = { ...n[idx], [field]: val };
    if (field === "quantityReel" || field === "correctionFactor") {
      const reel = Number(field === "quantityReel" ? val : n[idx].quantityReel) || 0;
      const factor = Number(field === "correctionFactor" ? val : n[idx].correctionFactor) || 0;
      if (reel > 0 && factor > 0) {
        n[idx].quantityM15 = (reel * factor).toFixed(0);
      }
    }
    setLines(n);
  }

  function addLine() { setLines([...lines, { fuelId: "", stationId: "", quantityReel: "", correctionFactor: "", quantityM15: "", unitPrice: "" }]); }
  function removeLine(idx: number) { if (lines.length > 1) setLines(lines.filter((_, i) => i !== idx)); }

  async function runImport() {
    if (!confirm("Importer les 418 BLs + 61 achats + 6 relevés historiques 2026 depuis le fichier Excel ? Cette action ne peut pas être annulée.")) return;
    setImporting(true);
    try {
      const res = await fetch("/api/admin/import-gestoci", { method: "POST" });
      const json = await res.json();
      if (json.success) {
        toast.success(`Import réussi : ${json.stats.purchases} achats, ${json.stats.bls} BLs (${json.stats.blItems} lignes), ${json.stats.readings} relevés.`);
        if (json.stats.errors?.length > 0) toast.warning(`${json.stats.errors.length} erreurs : ${json.stats.errors.slice(0,3).join(", ")}`);
        router.refresh();
      } else {
        toast.error(json.error || "Erreur lors de l'import.");
      }
    } catch {
      toast.error("Erreur réseau lors de l'import.");
    } finally {
      setImporting(false);
    }
  }

  async function submitBL() {
    const validLines = lines.filter((l) => l.fuelId && l.stationId && Number(l.quantityM15) > 0);
    if (validLines.length === 0) { toast.error("Au moins une ligne complète requise."); return; }
    setLoading(true);
    const r = await createWithdrawal({
      date: blDate,
      loadingDate: blLoadingDate || undefined,
      blNumber: blNumber || undefined,
      bepNumber: bepNumber || undefined,
      truckRef: truckRef || undefined,
      citerneRef: citerneRef || undefined,
      driverName: driverName || undefined,
      destination: destination || undefined,
      note: blNote || undefined,
      items: validLines.map((l) => ({
        fuelId: l.fuelId,
        stationId: l.stationId,
        quantityM15: Number(l.quantityM15),
        quantityReel: Number(l.quantityReel) || Number(l.quantityM15),
        correctionFactor: Number(l.correctionFactor) || undefined,
        unitPrice: Number(l.unitPrice) || 0,
      })),
    });
    setLoading(false);
    if (r.success) {
      toast.success("BL IVORY enregistré.");
      setShowNewBL(false);
      resetBL();
      router.refresh();
    } else {
      toast.error("Erreur lors de l'enregistrement.");
    }
  }

  function resetBL() {
    setBlDate(new Date().toISOString().slice(0, 10));
    setBlLoadingDate(""); setBlNumber(""); setBepNumber(""); setTruckRef("");
    setCiterneRef(""); setDriverName(""); setDestination(""); setBlNote("");
    setLines([{ fuelId: "", stationId: "", quantityReel: "", correctionFactor: "", quantityM15: "", unitPrice: "" }]);
  }

  async function submitReading() {
    const valid = readLines.filter((l) => l.fuelId && Number(l.stockM15) >= 0 && l.stockM15 !== "");
    if (valid.length === 0) { toast.error("Saisissez au moins un stock."); return; }
    setLoading(true);
    const r = await recordStockReading({
      date: readDate,
      readings: valid.map((l) => ({ fuelId: l.fuelId, stockM15: Number(l.stockM15) })),
      note: readNote || undefined,
    });
    setLoading(false);
    if (r.success) {
      toast.success("Relevé GESTOCI enregistré.");
      setShowReading(false);
      setReadNote(""); setReadDate(new Date().toISOString().slice(0, 10));
      setReadLines(fuels.map((f) => ({ fuelId: f.id, stockM15: "" })));
      router.refresh();
    } else {
      toast.error("Erreur.");
    }
  }

  // ─── Build journal events sorted by date ──────────────────────────────────
  const journalEvents = useMemo<JournalEvent[]>(() => {
    const evts: JournalEvent[] = [
      ...entries.map((e) => ({ kind: "entry" as const, date: e.date, entry: e })),
      ...withdrawals.map((w) => ({ kind: "bl" as const, date: w.loadingDate || w.date, withdrawal: w })),
      ...stockReadings.map((r) => ({ kind: "reading" as const, date: r.date, reading: r })),
    ];
    return evts.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [entries, withdrawals, stockReadings]);

  // Running theoretical stock per fuel
  const journalWithBalance = useMemo(() => {
    const balance: Record<string, number> = {};
    return journalEvents.map((evt) => {
      const snap = { ...balance };
      if (evt.kind === "entry") {
        balance[evt.entry.fuelId] = (balance[evt.entry.fuelId] || 0) + Number(evt.entry.quantityM15);
      } else if (evt.kind === "bl") {
        for (const item of evt.withdrawal.items) {
          balance[item.fuelId] = (balance[item.fuelId] || 0) - Number(item.quantityM15);
        }
      }
      return { evt, balanceBefore: snap, balanceAfter: { ...balance } };
    });
  }, [journalEvents]);

  // Latest GESTOCI reading per fuel (for ecart display)
  const latestReading = useMemo<Record<string, StockReading>>(() => {
    const map: Record<string, StockReading> = {};
    for (const r of stockReadings) map[r.fuelId] = r;
    return map;
  }, [stockReadings]);

  return (
    <>
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-400">Module Commercial</p>
          <h1 className="text-2xl font-bold text-gray-900">Suivi stock GESTOCI — IVORY ENERGIES CI 2026</h1>
          <p className="text-gray-500 mt-1 text-sm">Contrôle des stocks à 15°C (M15)</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href="/dashboard/commercial/gestoci/suivi" className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="3"/></svg>
            Tableau de suivi
          </a>
          {isAdmin && (
            <Button variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50" disabled={importing} onClick={runImport}>
              <Upload className="w-4 h-4 mr-2" /> {importing ? "Import en cours…" : "Importer Excel 2026"}
            </Button>
          )}
          {isDC && (
            <>
              <Button variant="outline" onClick={() => setShowReading(true)}>
                <ClipboardList className="w-4 h-4 mr-2" /> Relevé GESTOCI
              </Button>
              <Button variant="outline" className="border-blue-300 text-blue-700" onClick={() => setShowPartenaire(true)}>
                <PackageCheck className="w-4 h-4 mr-2" /> Approvisionnement partenaire
              </Button>
              <Button className="bg-[#0369A1] hover:bg-blue-700" onClick={() => setShowNewBL(true)}>
                <Truck className="w-4 h-4 mr-2" /> Saisir BL IVORY
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Stock cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {stockByFuel.length === 0 && (
          <div className="col-span-4 p-8 bg-gray-50 rounded-xl text-center text-gray-500 text-sm">
            Aucun stock enregistré. Enregistrez d'abord une livraison SIR pour créer les entrées GESTOCI.
          </div>
        )}
        {stockByFuel.map((s) => {
          const lr = latestReading[s.fuel.id];
          const ecart = lr ? s.balance - Number(lr.stockM15) : null;
          return (
            <Card key={s.fuel.id} className={s.balance <= 0 ? "border-red-300" : s.balance < 20000 ? "border-amber-300" : ""}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center justify-between">
                  <span>{s.fuel.name}</span>
                  <span className="text-xs font-normal text-gray-400 bg-gray-100 px-2 py-0.5 rounded">{s.fuel.code}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Entrées SIR</span>
                  <span className="text-green-600 font-medium">+{fmt(s.enteredM15)} L</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500">
                  <span>BL édités</span>
                  <span className="text-red-500 font-medium">−{fmt(s.withdrawnM15)} L</span>
                </div>
                <div className="flex justify-between pt-1 border-t mt-1">
                  <span className="font-semibold text-xs">Stock théorique M15</span>
                  <span className={`font-bold text-sm ${s.balance <= 0 ? "text-red-600" : s.balance < 20000 ? "text-amber-600" : "text-gray-900"}`}>
                    {fmt(s.balance)} L
                  </span>
                </div>
                {lr && (
                  <div className="flex justify-between text-xs border-t pt-1">
                    <span className="text-gray-400">Relevé GESTOCI</span>
                    <span className="text-blue-600">{fmt(Number(lr.stockM15))} L</span>
                  </div>
                )}
                {ecart !== null && (
                  <div className={`flex justify-between text-xs font-medium ${Math.abs(ecart) > 1000 ? "text-red-600" : "text-gray-500"}`}>
                    <span>Écart</span>
                    <span>{ecart > 0 ? "+" : ""}{fmt(ecart)} L</span>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Journal */}
      <Tabs defaultValue="journal">
        <TabsList className="mb-4">
          <TabsTrigger value="journal"><BarChart2 className="w-4 h-4 mr-1.5" />Journal de bord</TabsTrigger>
          <TabsTrigger value="readings"><ClipboardList className="w-4 h-4 mr-1.5" />Relevés GESTOCI</TabsTrigger>
        </TabsList>

        <TabsContent value="journal">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="text-xs bg-gray-50">
                    <TableHead className="w-28">Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Référence</TableHead>
                    <TableHead>Produit(s)</TableHead>
                    <TableHead>Destination / Détail</TableHead>
                    <TableHead className="text-right">Entrée (L M15)</TableHead>
                    <TableHead className="text-right">Sortie (L M15)</TableHead>
                    <TableHead className="text-right">Stock SUPER</TableHead>
                    <TableHead className="text-right">Stock GASOIL</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {journalWithBalance.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center text-gray-400 py-12 text-sm">
                        Aucun mouvement enregistré.
                      </TableCell>
                    </TableRow>
                  )}
                  {journalWithBalance.map(({ evt, balanceAfter }, i) => {
                    if (evt.kind === "entry") {
                      const e = evt.entry;
                      const isPartenaire = e.note?.startsWith("Approvisionnement partenaire");
                      const isSIR = !!e.deliveryOrder;
                      return (
                        <TableRow key={e.id} className="bg-green-50/40 hover:bg-green-50">
                          <TableCell className="text-xs font-medium">{fmtDate(e.date)}</TableCell>
                          <TableCell>
                            {isPartenaire ? (
                              <Badge className="bg-blue-100 text-blue-700 border-0 text-xs">
                                <ArrowDownCircle className="w-3 h-3 mr-1" />Partenaire
                              </Badge>
                            ) : isSIR ? (
                              <Badge className="bg-green-100 text-green-700 border-0 text-xs">
                                <ArrowDownCircle className="w-3 h-3 mr-1" />SIR
                              </Badge>
                            ) : (
                              <Badge className="bg-gray-100 text-gray-600 border-0 text-xs">
                                <ArrowDownCircle className="w-3 h-3 mr-1" />Manuel
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-mono text-gray-600">
                            {e.deliveryOrder?.sirOrder?.number || "—"}
                          </TableCell>
                          <TableCell className="text-xs font-medium">{e.fuel.code}</TableCell>
                          <TableCell className="text-xs text-gray-500">
                            {isPartenaire ? e.note : `BL livraison ${e.deliveryOrder?.reference || ""}`}
                          </TableCell>
                          <TableCell className="text-right text-xs font-semibold text-green-700">
                            +{fmt(e.quantityM15)}
                          </TableCell>
                          <TableCell className="text-right text-xs text-gray-300">—</TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {stockByFuel.find(s => s.fuel.code === "SPE" || s.fuel.name.toLowerCase().includes("super"))
                              ? fmt(balanceAfter[stockByFuel.find(s => s.fuel.name.toLowerCase().includes("super"))?.fuel.id || ""] || 0)
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {stockByFuel.find(s => s.fuel.name.toLowerCase().includes("gasoil") || s.fuel.code === "GO")
                              ? fmt(balanceAfter[stockByFuel.find(s => s.fuel.name.toLowerCase().includes("gasoil"))?.fuel.id || ""] || 0)
                              : "—"}
                          </TableCell>
                        </TableRow>
                      );
                    }

                    if (evt.kind === "bl") {
                      const w = evt.withdrawal;
                      const totalM15 = w.items.reduce((s, i) => s + Number(i.quantityM15), 0);
                      return (
                        <TableRow key={w.id} className="hover:bg-gray-50">
                          <TableCell className="text-xs font-medium">{fmtDate(w.loadingDate || w.date)}</TableCell>
                          <TableCell>
                            <Badge className="bg-blue-50 text-blue-700 border-0 text-xs">
                              <ArrowUpCircle className="w-3 h-3 mr-1" />BL Ivory
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-mono text-gray-700">{w.blNumber ? `N° ${w.blNumber}` : w.number}</div>
                            {w.bepNumber && <div className="text-gray-400">BEP {w.bepNumber}</div>}
                            <div className="mt-1 flex items-center gap-1 flex-wrap">
                              {w.status === "EN_COURS" && (
                                <Badge className="bg-orange-100 text-orange-700 text-[10px] border-0">En cours</Badge>
                              )}
                              {w.status === "LIVRE" && (
                                <Badge className="bg-blue-100 text-blue-700 text-[10px] border-0">Livré</Badge>
                              )}
                              {w.status === "CONFIRME" && (
                                <Badge className="bg-green-100 text-green-700 text-[10px] border-0"><CheckCircle className="w-2.5 h-2.5 mr-0.5" />Confirmé</Badge>
                              )}
                              {isDC && w.status === "EN_COURS" && (
                                <button
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-50"
                                  disabled={actionLoading === w.id}
                                  onClick={async (e) => { e.stopPropagation(); setActionLoading(w.id); try { await marquerLivre(w.id); toast.success("BL marqué livré."); router.refresh(); } catch(err: any) { toast.error(err.message); } finally { setActionLoading(null); } }}
                                >
                                  Marquer livré
                                </button>
                              )}
                              {isDC && (w.status === "EN_COURS" || w.status === "LIVRE") && (
                                <button
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-green-50 text-green-700 hover:bg-green-100 font-semibold disabled:opacity-50"
                                  disabled={actionLoading === w.id}
                                  onClick={async (e) => { e.stopPropagation(); if (!confirm(`Confirmer la livraison BL ${w.blNumber ?? w.number} ? Un dépôtage sera créé pour chaque station.`)) return; setActionLoading(w.id); try { await confirmerBL(w.id); toast.success("BL confirmé — dépotages créés."); router.refresh(); } catch(err: any) { toast.error(err.message); } finally { setActionLoading(null); } }}
                                >
                                  <PackageCheck className="w-2.5 h-2.5 inline mr-0.5" />Confirmer livraison
                                </button>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {w.items.map((item, idx) => (
                              <div key={idx} className="text-gray-700">
                                <span className="font-medium">{item.fuel.code}</span>
                                {item.correctionFactor && (
                                  <span className="text-gray-400 ml-1">×{item.correctionFactor}</span>
                                )}
                              </div>
                            ))}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium text-gray-800">{w.destination || "—"}</div>
                            <div className="text-gray-400">
                              {[w.truckRef, w.citerneRef].filter(Boolean).join(" / ")}
                            </div>
                            {w.items.map((item, idx) => (
                              <div key={idx} className="text-gray-500">
                                → {item.station.name} : {fmt(item.quantityReel)} L amb. / {fmt(item.quantityM15)} L M15
                                {item.correctionFactor && Number(item.correctionFactor) > 0 && (
                                  <span className={`ml-1 ${Math.abs(Number(item.quantityM15) - Number(item.quantityReel) * Number(item.correctionFactor)) > 10 ? "text-amber-600" : "text-gray-400"}`}>
                                    (th. {fmt(Number(item.quantityReel) * Number(item.correctionFactor))})
                                  </span>
                                )}
                              </div>
                            ))}
                          </TableCell>
                          <TableCell className="text-right text-xs text-gray-300">—</TableCell>
                          <TableCell className="text-right text-xs font-semibold text-red-600">
                            −{fmt(totalM15)}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {(() => {
                              const sf = stockByFuel.find(s => s.fuel.name.toLowerCase().includes("super"));
                              return sf ? fmt(balanceAfter[sf.fuel.id] || 0) : "—";
                            })()}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {(() => {
                              const gf = stockByFuel.find(s => s.fuel.name.toLowerCase().includes("gasoil"));
                              return gf ? fmt(balanceAfter[gf.fuel.id] || 0) : "—";
                            })()}
                          </TableCell>
                        </TableRow>
                      );
                    }

                    if (evt.kind === "reading") {
                      const r = evt.reading;
                      return (
                        <TableRow key={r.id} className="bg-purple-50/40">
                          <TableCell className="text-xs font-medium">{fmtDate(r.date)}</TableCell>
                          <TableCell>
                            <Badge className="bg-purple-100 text-purple-700 border-0 text-xs">
                              <ClipboardList className="w-3 h-3 mr-1" />Relevé GESTOCI
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-400">—</TableCell>
                          <TableCell className="text-xs font-medium">{r.fuel.code}</TableCell>
                          <TableCell className="text-xs text-gray-500">
                            Communiqué par GESTOCI — {fmt(Number(r.stockM15))} L M15
                            {r.note && <span className="ml-1 text-gray-400">· {r.note}</span>}
                          </TableCell>
                          <TableCell colSpan={2} className="text-center text-xs text-purple-600 font-medium">
                            Stock officiel : {fmt(Number(r.stockM15))} L
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {(() => {
                              const sf = stockByFuel.find(s => s.fuel.name.toLowerCase().includes("super"));
                              return sf ? fmt(balanceAfter[sf.fuel.id] || 0) : "—";
                            })()}
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono">
                            {(() => {
                              const gf = stockByFuel.find(s => s.fuel.name.toLowerCase().includes("gasoil"));
                              return gf ? fmt(balanceAfter[gf.fuel.id] || 0) : "—";
                            })()}
                          </TableCell>
                        </TableRow>
                      );
                    }

                    return null;
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="readings">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Relevés officiels communiqués par la GESTOCI</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Produit</TableHead>
                    <TableHead className="text-right">Stock GESTOCI (L M15)</TableHead>
                    <TableHead className="text-right">Stock théorique (L M15)</TableHead>
                    <TableHead className="text-right">Écart</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead>Par</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...stockReadings].reverse().map((r) => {
                    const sf = stockByFuel.find((s) => s.fuel.id === r.fuelId);
                    const theorique = sf?.balance ?? null;
                    const ecart = theorique !== null ? theorique - Number(r.stockM15) : null;
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="text-sm">{fmtDate(r.date)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">{r.fuel.code}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-purple-700">
                          {fmt(Number(r.stockM15))}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {theorique !== null ? fmt(theorique) : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          {ecart !== null ? (
                            <span className={`text-sm font-semibold ${Math.abs(ecart) > 1000 ? "text-red-600" : Math.abs(ecart) > 200 ? "text-amber-600" : "text-green-600"}`}>
                              {ecart > 0 ? "+" : ""}{fmt(ecart)}
                              {Math.abs(ecart) > 1000 && <AlertTriangle className="w-3 h-3 inline ml-1" />}
                            </span>
                          ) : "—"}
                        </TableCell>
                        <TableCell className="text-sm text-gray-500">{r.note || "—"}</TableCell>
                        <TableCell className="text-sm text-gray-400">{r.user.name}</TableCell>
                      </TableRow>
                    );
                  })}
                  {stockReadings.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-gray-400 py-8 text-sm">
                        Aucun relevé enregistré. Cliquez sur "Relevé GESTOCI" pour en saisir un.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ─── Modal : Saisir BL IVORY ─────────────────────────────────────────── */}
      <Dialog open={showNewBL} onOpenChange={(v) => { if (!v) { setShowNewBL(false); resetBL(); } }}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Saisir un BL IVORY — Retrait GESTOCI</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">

            {/* ── Dates ─────────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-gray-600">Date d'émission BL *</Label>
                <Input type="date" value={blDate} onChange={(e) => setBlDate(e.target.value)} className="h-10" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-gray-600">Date de chargement</Label>
                <Input type="date" value={blLoadingDate} onChange={(e) => setBlLoadingDate(e.target.value)} className="h-10" />
              </div>
            </div>

            {/* ── Références ────────────────────────────────────────────────── */}
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Références du BL</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">N° BL IVORY</Label>
                  <Input value={blNumber} onChange={(e) => setBlNumber(e.target.value)} placeholder="ex: 393" className="h-10 bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">N° BEP</Label>
                  <Input value={bepNumber} onChange={(e) => setBepNumber(e.target.value)} placeholder="ex: 1037" className="h-10 bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">Destination / Client</Label>
                  <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="ex: SARHALA" className="h-10 bg-white" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">N° Tracteur</Label>
                  <Input value={truckRef} onChange={(e) => setTruckRef(e.target.value)} placeholder="ex: 46991WWCI01" className="h-10 bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">N° Citerne</Label>
                  <Input value={citerneRef} onChange={(e) => setCiterneRef(e.target.value)} placeholder="ex: AA 498 SG 02" className="h-10 bg-white" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-gray-600">Chauffeur</Label>
                  <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} className="h-10 bg-white" />
                </div>
              </div>
            </div>

            {/* ── Lignes de chargement ──────────────────────────────────────── */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Lignes de chargement</p>
                <Button variant="outline" size="sm" onClick={addLine} className="h-8 text-xs">
                  <Plus className="w-3 h-3 mr-1" /> Ajouter une ligne
                </Button>
              </div>

              <div className="space-y-3">
                {lines.map((l, idx) => {
                  const reelVal = Number(l.quantityReel) || 0;
                  const factorVal = Number(l.correctionFactor) || 0;
                  const m15Computed = reelVal > 0 && factorVal > 0 ? reelVal * factorVal : null;
                  const m15Display = Number(l.quantityM15) || 0;
                  const puVal = Number(l.unitPrice) || 0;
                  const lineTotal = m15Display * puVal;

                  return (
                    <div key={idx} className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                      {/* Header de la ligne */}
                      <div className="flex items-center justify-between px-4 py-2 bg-[#0369A1]/5 border-b border-gray-100">
                        <span className="text-xs font-semibold text-[#0369A1]">Ligne {idx + 1}</span>
                        {lineTotal > 0 && (
                          <span className="text-xs font-bold text-gray-700 tabular-nums">
                            {fmt(lineTotal)} FCFA
                          </span>
                        )}
                        {lines.length > 1 && (
                          <button onClick={() => removeLine(idx)} className="ml-3 text-red-400 hover:text-red-600 transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="p-4 space-y-3">
                        {/* Produit + Station */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Produit *</Label>
                            <Select value={l.fuelId} onValueChange={(v) => updateLine(idx, "fuelId", v ?? "")} itemToStringLabel={(v: string) => { const f = fuels.find(f => f.id === v); return f ? `${f.name} (${f.code})` : v; }}>
                              <SelectTrigger className="h-10"><SelectValue placeholder="Sélectionner..." /></SelectTrigger>
                              <SelectContent>{fuels.map((f) => <SelectItem key={f.id} value={f.id}>{f.name} ({f.code})</SelectItem>)}</SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Station *</Label>
                            <Select value={l.stationId} onValueChange={(v) => updateLine(idx, "stationId", v ?? "")} itemToStringLabel={(v: string) => stations.find(s => s.id === v)?.name ?? v}>
                              <SelectTrigger className="h-10"><SelectValue placeholder="Sélectionner..." /></SelectTrigger>
                              <SelectContent>{stations.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* Quantités + Facteur */}
                        <div className="grid grid-cols-3 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Qté ambiante (L)</Label>
                            <Input className="h-10 text-right font-mono" type="number" placeholder="0" value={l.quantityReel}
                              onChange={(e) => updateLine(idx, "quantityReel", e.target.value)} />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Facteur corr.</Label>
                            <Input className="h-10 text-right font-mono" type="number" step="0.000001" placeholder="0.981300" value={l.correctionFactor}
                              onChange={(e) => updateLine(idx, "correctionFactor", e.target.value)} />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                              Qté M15 (BL) *
                              {m15Computed !== null && Math.abs(m15Computed - m15Display) > 1 && (
                                <span className="text-orange-500 text-[10px]">≈ {fmt(m15Computed)} L</span>
                              )}
                            </Label>
                            <div className="relative">
                              <Input
                                className="h-10 text-right font-mono pr-8 bg-blue-50 border-blue-200 font-semibold text-blue-800 focus:bg-white focus:border-blue-400"
                                type="number" placeholder="calculé auto"
                                value={l.quantityM15}
                                onChange={(e) => updateLine(idx, "quantityM15", e.target.value)}
                              />
                              {m15Computed !== null && Math.abs(m15Computed - Number(l.quantityM15 || 0)) < 1 && (
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-blue-400 text-xs">✓</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Prix unitaire + total calculé */}
                        <div className="grid grid-cols-2 gap-3 items-end">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">P.U. (FCFA/L)</Label>
                            <Input className="h-10 text-right font-mono" type="number" placeholder="0" value={l.unitPrice}
                              onChange={(e) => updateLine(idx, "unitPrice", e.target.value)} />
                          </div>
                          {lineTotal > 0 && (
                            <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-2.5 text-right">
                              <p className="text-[10px] text-gray-400 uppercase tracking-wide">Montant ligne</p>
                              <p className="text-sm font-bold text-gray-800 tabular-nums">{fmt(lineTotal)} FCFA</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total général */}
              {lines.some((l) => Number(l.quantityM15) > 0 && Number(l.unitPrice) > 0) && (
                <div className="mt-3 rounded-xl bg-[#0369A1] text-white px-5 py-3 flex justify-between items-center">
                  <div>
                    <p className="text-xs opacity-75 uppercase tracking-wide">Total M15</p>
                    <p className="text-lg font-bold tabular-nums">
                      {fmt(lines.reduce((s, l) => s + (Number(l.quantityM15) || 0), 0))} L
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs opacity-75 uppercase tracking-wide">Montant total</p>
                    <p className="text-lg font-bold tabular-nums">
                      {fmt(lines.reduce((s, l) => s + (Number(l.quantityM15) || 0) * (Number(l.unitPrice) || 0), 0))} FCFA
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-gray-600">Note</Label>
              <Textarea rows={2} value={blNote} onChange={(e) => setBlNote(e.target.value)} placeholder="Observations..." />
            </div>
          </div>

          <DialogFooter className="gap-2 mt-4 pt-4 border-t">
            <Button variant="outline" onClick={() => { setShowNewBL(false); resetBL(); }}>Annuler</Button>
            <Button className="bg-[#0369A1] hover:bg-blue-700" disabled={loading} onClick={submitBL}>
              <Truck className="w-4 h-4 mr-2" /> Enregistrer le BL
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Modal : Relevé GESTOCI ──────────────────────────────────────────── */}
      <Dialog open={showReading} onOpenChange={(v) => { if (!v) setShowReading(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Relevé stock communiqué par GESTOCI</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Date du relevé *</Label>
              <Input type="date" value={readDate} onChange={(e) => setReadDate(e.target.value)} />
            </div>
            <div className="bg-purple-50 border border-purple-100 rounded-lg px-3 py-2 text-xs text-purple-700">
              Saisir les stocks à 15°C tels que communiqués officiellement par la GESTOCI.
            </div>
            {readLines.map((rl, idx) => {
              const fuel = fuels.find((f) => f.id === rl.fuelId);
              if (!fuel) return null;
              return (
                <div key={idx} className="flex items-center gap-3">
                  <Label className="w-24 text-sm font-medium">{fuel.name}</Label>
                  <div className="flex-1">
                    <Input
                      type="number"
                      placeholder={`Stock ${fuel.code} (L M15)`}
                      value={rl.stockM15}
                      onChange={(e) => {
                        const n = [...readLines];
                        n[idx] = { ...n[idx], stockM15: e.target.value };
                        setReadLines(n);
                      }}
                    />
                  </div>
                  <span className="text-xs text-gray-400 w-12">L M15</span>
                </div>
              );
            })}
            <div className="space-y-1">
              <Label>Note</Label>
              <Textarea rows={2} value={readNote} onChange={(e) => setReadNote(e.target.value)} placeholder="Source, observations..." />
            </div>
          </div>
          <DialogFooter className="gap-2 mt-2">
            <Button variant="outline" onClick={() => setShowReading(false)}>Annuler</Button>
            <Button className="bg-purple-700 hover:bg-purple-800" disabled={loading} onClick={submitReading}>
              <ClipboardList className="w-4 h-4 mr-2" /> Enregistrer le relevé
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Approvisionnement partenaire ── */}
      <Dialog open={showPartenaire} onOpenChange={setShowPartenaire}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Approvisionnement partenaire</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" value={pDate} onChange={e => setPDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>N° BL partenaire</Label>
                <Input placeholder="Optionnel" value={pBL} onChange={e => setPBL(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Nom du partenaire <span className="text-red-500">*</span></Label>
              <Input placeholder="Ex: Total Energies, Puma, …" value={pNom} onChange={e => setPNom(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Produits reçus</Label>
              {pLines.map((line, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Select value={line.fuelId} onValueChange={(v: string | null) => { if (v) setPLines(prev => prev.map((l, j) => j===i ? {fuelId:v, quantityM15:l.quantityM15} : l)); }} itemToStringLabel={(v: string) => fuels.find(f => f.id === v)?.name ?? v}>
                    <SelectTrigger className="flex-1"><SelectValue placeholder="Carburant" /></SelectTrigger>
                    <SelectContent>{fuels.map(f => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input className="w-32" type="number" placeholder="Qté M15" value={line.quantityM15}
                    onChange={e => setPLines(prev => prev.map((l, j) => j===i ? {fuelId:l.fuelId, quantityM15:e.target.value} : l))} />
                  <Button variant="ghost" size="icon" disabled={pLines.length===1} onClick={() => setPLines(pLines.filter((_,j)=>j!==i))}>
                    <Trash2 className="w-4 h-4 text-red-400" />
                  </Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => setPLines([...pLines, { fuelId:"", quantityM15:"" }])}>
                <Plus className="w-3 h-3 mr-1" /> Ajouter un produit
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPartenaire(false)}>Annuler</Button>
            <Button className="bg-blue-600 hover:bg-blue-700" disabled={loading} onClick={async () => {
              const validLines = pLines.filter(l => l.fuelId && Number(l.quantityM15) > 0);
              if (!pNom.trim()) { toast.error("Nom du partenaire requis."); return; }
              if (!validLines.length) { toast.error("Au moins une ligne complète requise."); return; }
              setLoading(true);
              const r = await addPartenaireEntry({
                date: pDate, partenaireNom: pNom, blNumber: pBL || undefined,
                items: validLines.map(l => ({ fuelId: l.fuelId, quantityM15: Number(l.quantityM15) })),
              });
              setLoading(false);
              if (r.success) {
                toast.success("Entrée partenaire enregistrée dans le stock GESTOCI.");
                setShowPartenaire(false);
                setPNom(""); setPBL(""); setPDate(new Date().toISOString().slice(0,10));
                setPLines([{ fuelId:"", quantityM15:"" }]);
                router.refresh();
              }
            }}>
              {loading ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
