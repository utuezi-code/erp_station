import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import Link from "next/link";
import { CheckCircle, Clock, XCircle, TrendingUp, TrendingDown, ArrowRight, Scale } from "lucide-react";

function fmt(n: { toNumber?: () => number } | number | null | undefined) {
  const num = n == null ? 0 : typeof n === "object" && typeof n.toNumber === "function" ? n.toNumber() : Number(n);
  return num.toLocaleString("fr-CI", { maximumFractionDigits: 0 });
}

export default async function DirectionFinancierePage() {
  await requireRole(["ADMIN", "DIRECTION_FINANCIERE", "DIRECTION_GENERALE"]);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const [versementsMonth, versementsPending, versementsValidated, dailyMonth, stations, recentPending, disponibleBancaire, sirCostsMonth, invoicesPending, fraisMonth, invoicesPaidMonth] = await Promise.all([
    db.versement.aggregate({
      where: { date: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { amount: true },
      _count: true,
    }),
    db.versement.aggregate({
      where: { status: "EN_ATTENTE" },
      _sum: { amount: true },
      _count: true,
    }),
    db.versement.aggregate({
      where: { status: "VALIDE", date: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { amount: true },
      _count: true,
    }),
    db.dailyIndex.aggregate({
      where: { date: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { revenue: true },
    }),
    db.station.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true },
    }),
    db.versement.findMany({
      where: { status: "EN_ATTENTE" },
      orderBy: { date: "desc" },
      take: 10,
      include: {
        station: { select: { name: true } },
        user: { select: { name: true } },
      },
    }),
    db.versement.aggregate({
      where: { status: "VALIDE" },
      _sum: { amount: true },
    }),
    db.sIRPurchase.aggregate({
      where: { purchaseDate: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { totalAmount: true },
      _count: true,
    }),
    db.supplierInvoice.aggregate({
      where: { paid: false },
      _sum: { amountTTC: true },
      _count: true,
    }),
    db.fraisJournalier.groupBy({
      by: ["type"],
      where: { date: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { montant: true },
    }),
    db.supplierInvoice.aggregate({
      where: { paid: true, paidAt: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { amountTTC: true },
      _count: true,
    }),
  ]);

  // Per-station summary
  const stationIds = stations.map((s) => s.id);
  const [stationCA, stationVersements, stationIndexDetail] = await Promise.all([
    db.dailyIndex.groupBy({
      by: ["stationId"],
      where: { date: { gte: startOfMonth, lte: endOfMonth } },
      _sum: { revenue: true },
    }),
    db.versement.groupBy({
      by: ["stationId"],
      where: { date: { gte: startOfMonth, lte: endOfMonth }, status: "VALIDE" },
      _sum: { amount: true },
    }),
    db.dailyIndex.findMany({
      where: { date: { gte: startOfMonth, lte: endOfMonth } },
      select: {
        stationId: true,
        volumeSold: true,
        revenue: true,
        nozzle: { select: { fuel: { select: { name: true, code: true } } } },
      },
    }),
  ]);

  const caByStation = Object.fromEntries(stationCA.map((r) => [r.stationId, Number(r._sum.revenue || 0)]));
  const versementsByStation = Object.fromEntries(stationVersements.map((r) => [r.stationId, Number(r._sum.amount || 0)]));

  // Per-station per-fuel volumes + CA
  type FuelAgg = { name: string; code: string; volume: number; ca: number };
  const stationFuelMap: Record<string, Record<string, FuelAgg>> = {};
  for (const row of stationIndexDetail) {
    const sid = row.stationId;
    const fuel = row.nozzle?.fuel;
    if (!fuel) continue;
    if (!stationFuelMap[sid]) stationFuelMap[sid] = {};
    if (!stationFuelMap[sid][fuel.code]) stationFuelMap[sid][fuel.code] = { name: fuel.name, code: fuel.code, volume: 0, ca: 0 };
    stationFuelMap[sid][fuel.code].volume += Number(row.volumeSold || 0);
    stationFuelMap[sid][fuel.code].ca += Number(row.revenue || 0);
  }
  // Collect all fuel codes for column headers
  const allFuelCodes = Array.from(new Set(stationIndexDetail.map((r) => r.nozzle?.fuel?.code).filter(Boolean))) as string[];
  const fuelMeta: Record<string, string> = {};
  for (const row of stationIndexDetail) {
    const f = row.nozzle?.fuel;
    if (f) fuelMeta[f.code] = f.name;
  }

  const totalCA = Number(dailyMonth._sum.revenue || 0);
  const totalVersements = Number(versementsMonth._sum.amount || 0);
  const ecart = totalCA - Number(versementsValidated._sum.amount || 0);
  const totalSIR = Number(sirCostsMonth._sum.totalAmount || 0);
  const totalFacturesImpayees = Number(invoicesPending._sum.amountTTC || 0);

  const FRAIS_LABELS: Record<string, string> = {
    CONTRE_PLEIN: "Contre-plein", SALAIRE: "Salaires", EAU: "Eau",
    ELECTRICITE: "Électricité", SECURITE: "Sécurité", MAINTENANCE: "Maintenance",
    TRANSPORT: "Transport", TAXE: "Taxes", COMMISSION: "Commissions",
    CONSOMMATION_CITERNE: "Consommation citernes",
    CONTROLE_MINES: "Contrôle Min. des Mines",
    CONTROLE_COMMERCE: "Contrôle Min. du Commerce",
    AUTRE: "Autres",
  };
  const totalFrais = fraisMonth.reduce((s, r) => s + Number(r._sum.montant || 0), 0);
  const totalFacturesPaiesMois = Number(invoicesPaidMonth._sum.amountTTC || 0);
  const totalDepenses = totalFrais + totalFacturesPaiesMois;
  const resultatNet = totalCA - totalSIR - totalDepenses;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Direction Financière</h1>
          <p className="text-gray-500 mt-1">Tableau de bord — {now.toLocaleDateString("fr-CI", { month: "long", year: "numeric" })}</p>
        </div>
        <Link href="/dashboard/direction-financiere/versements" className="flex items-center gap-2 text-sm text-orange-600 hover:text-orange-700 font-medium">
          Tous les versements <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-blue-500" />
            <p className="text-xs font-medium text-gray-500">Total versements du mois</p>
          </div>
          <p className="text-2xl font-bold text-gray-900">{fmt(totalVersements)}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA — {versementsMonth._count} versement(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4 text-amber-500" />
            <p className="text-xs font-medium text-gray-500">En attente de validation</p>
          </div>
          <p className="text-2xl font-bold text-amber-600">{fmt(Number(versementsPending._sum.amount || 0))}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA — {versementsPending._count} versement(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-green-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle className="w-4 h-4 text-green-500" />
            <p className="text-xs font-medium text-gray-500">Versements validés (mois)</p>
          </div>
          <p className="text-2xl font-bold text-green-600">{fmt(Number(versementsValidated._sum.amount || 0))}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA — {versementsValidated._count} versement(s)</p>
        </div>

        <div className={`bg-white rounded-2xl border shadow-sm p-5 ${ecart > 0 ? "border-red-200" : "border-gray-100"}`}>
          <div className="flex items-center gap-2 mb-2">
            <XCircle className={`w-4 h-4 ${ecart > 0 ? "text-red-500" : "text-gray-400"}`} />
            <p className="text-xs font-medium text-gray-500">Écart CA — versements</p>
          </div>
          <p className={`text-2xl font-bold ${ecart > 0 ? "text-red-600" : "text-gray-900"}`}>{fmt(ecart)}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA</p>
        </div>
      </div>

      {/* Disponible bancaire */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
            <CheckCircle className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <p className="text-xs font-medium text-blue-600 uppercase tracking-wide">Disponible bancaire (total historique validé)</p>
            <p className="text-3xl font-bold text-blue-800">{fmt(Number(disponibleBancaire._sum.amount || 0))} FCFA</p>
            <p className="text-xs text-blue-500 mt-0.5">Cumul de tous les versements validés toutes périodes confondues</p>
          </div>
        </div>
      </div>

      {/* P&L mensuel */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-green-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-green-500" />
            <p className="text-xs font-medium text-gray-500">Chiffre d'affaires (mois)</p>
          </div>
          <p className="text-2xl font-bold text-green-700 tabular-nums">{fmt(totalCA)}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA — ventes carburant</p>
        </div>
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="w-4 h-4 text-red-500" />
            <p className="text-xs font-medium text-gray-500">Achats SIR (mois)</p>
          </div>
          <p className="text-2xl font-bold text-red-600 tabular-nums">{fmt(totalSIR)}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA — {sirCostsMonth._count} achat(s) + {invoicesPending._count} facture(s) impayée(s) : {fmt(totalFacturesImpayees)} FCFA</p>
        </div>
        <div className={`bg-white rounded-2xl border shadow-sm p-5 ${resultatNet >= 0 ? "border-blue-200" : "border-red-300"}`}>
          <div className="flex items-center gap-2 mb-2">
            <Scale className={`w-4 h-4 ${resultatNet >= 0 ? "text-blue-500" : "text-red-500"}`} />
            <p className="text-xs font-medium text-gray-500">Résultat net (CA − SIR − dépenses)</p>
          </div>
          <p className={`text-2xl font-bold tabular-nums ${resultatNet >= 0 ? "text-blue-700" : "text-red-600"}`}>{fmt(resultatNet)}</p>
          <p className="text-xs text-gray-400 mt-1">FCFA</p>
        </div>
      </div>

      {/* Dépenses du mois */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm mb-6 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-red-500" />
            <h2 className="text-sm font-semibold text-gray-900">Dépenses du mois</h2>
          </div>
          <div className="text-right">
            <span className="text-sm font-bold text-red-600">{fmt(totalDepenses)} FCFA</span>
            <span className="text-xs text-gray-400 ml-2">{now.toLocaleDateString("fr-CI", { month: "long", year: "numeric" })}</span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-50">
          {/* Dépenses journalières par type */}
          <div className="p-5">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Dépenses des stations</p>
            {fraisMonth.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">Aucune dépense enregistrée ce mois.</p>
            ) : (
              <div className="space-y-2">
                {fraisMonth.map((r) => (
                  <div key={r.type} className="flex items-center justify-between py-1.5 px-3 bg-gray-50 rounded-lg">
                    <span className="text-xs text-gray-700">{FRAIS_LABELS[r.type] ?? r.type}</span>
                    <span className="text-xs font-bold text-red-600 tabular-nums">{fmt(Number(r._sum.montant || 0))} FCFA</span>
                  </div>
                ))}
                <div className="flex items-center justify-between py-1.5 px-3 bg-red-50 rounded-lg border border-red-100">
                  <span className="text-xs font-semibold text-red-700">Sous-total dépenses</span>
                  <span className="text-xs font-bold text-red-700 tabular-nums">{fmt(totalFrais)} FCFA</span>
                </div>
              </div>
            )}
          </div>
          {/* Factures fournisseurs payées */}
          <div className="p-5">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Factures fournisseurs payées</p>
            {invoicesPaidMonth._count === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">Aucune facture réglée ce mois.</p>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between py-1.5 px-3 bg-gray-50 rounded-lg">
                  <span className="text-xs text-gray-700">{invoicesPaidMonth._count} facture(s) réglée(s)</span>
                  <span className="text-xs font-bold text-red-600 tabular-nums">{fmt(totalFacturesPaiesMois)} FCFA</span>
                </div>
                <div className="flex items-center justify-between py-1.5 px-3 bg-amber-50 rounded-lg border border-amber-100">
                  <span className="text-xs text-amber-700">Factures impayées ({invoicesPending._count})</span>
                  <span className="text-xs font-bold text-amber-700 tabular-nums">{fmt(totalFacturesImpayees)} FCFA</span>
                </div>
                <div className="flex items-center justify-between py-1.5 px-3 bg-red-50 rounded-lg border border-red-100">
                  <span className="text-xs font-semibold text-red-700">Sous-total factures</span>
                  <span className="text-xs font-bold text-red-700 tabular-nums">{fmt(totalFacturesPaiesMois)} FCFA</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Volumes vendus & CA par station */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm mb-6 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">Volumes vendus &amp; CA par station</h2>
          <span className="text-xs text-gray-400">{now.toLocaleDateString("fr-CI", { month: "long", year: "numeric" })}</span>
        </div>
        {allFuelCodes.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-8">Aucun index saisi pour ce mois.</p>
        )}
        {allFuelCodes.length > 0 && <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 text-gray-500 uppercase tracking-wide text-[10px]">
                <th className="px-4 py-2.5 text-left font-semibold">Station</th>
                {allFuelCodes.map((code) => (
                  <th key={code} colSpan={2} className="px-4 py-2.5 text-center font-semibold border-l border-gray-100">{fuelMeta[code]}</th>
                ))}
                <th className="px-4 py-2.5 text-right font-semibold border-l border-gray-100">Vol. total (L)</th>
                <th className="px-4 py-2.5 text-right font-semibold">CA total (FCFA)</th>
              </tr>
              <tr className="bg-gray-50/50 text-[10px] text-gray-400">
                <th className="px-4 pb-2"></th>
                {allFuelCodes.map((code) => (
                  <>
                    <th key={`${code}-vol`} className="px-4 pb-2 text-center border-l border-gray-100 font-normal">Volume (L)</th>
                    <th key={`${code}-ca`} className="px-4 pb-2 text-center font-normal">CA (FCFA)</th>
                  </>
                ))}
                <th className="px-4 pb-2 border-l border-gray-100"></th>
                <th className="px-4 pb-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {stations.map((station, i) => {
                const fuels = stationFuelMap[station.id] || {};
                const totalVol = Object.values(fuels).reduce((s, f) => s + f.volume, 0);
                const totalCa = Object.values(fuels).reduce((s, f) => s + f.ca, 0);
                return (
                  <tr key={station.id} className={i % 2 === 0 ? "bg-white" : "bg-gray-50/30"}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 whitespace-nowrap">{station.name}</td>
                    {allFuelCodes.map((code) => {
                      const f = fuels[code];
                      return (
                        <>
                          <td key={`${code}-vol`} className="px-4 py-2.5 text-right tabular-nums text-gray-700 border-l border-gray-100">{f ? fmt(f.volume) : "—"}</td>
                          <td key={`${code}-ca`} className="px-4 py-2.5 text-right tabular-nums text-blue-700 font-medium">{f ? fmt(f.ca) : "—"}</td>
                        </>
                      );
                    })}
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold text-gray-900 border-l border-gray-100">{fmt(totalVol)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold text-blue-700">{fmt(totalCa)}</td>
                  </tr>
                );
              })}
              {stations.length > 0 && (() => {
                const grandVol = stations.reduce((s, st) => {
                  const fuels = stationFuelMap[st.id] || {};
                  return s + Object.values(fuels).reduce((x, f) => x + f.volume, 0);
                }, 0);
                const grandCa = Number(dailyMonth._sum.revenue || 0);
                return (
                  <tr className="bg-slate-700 text-white font-bold text-[11px]">
                    <td className="px-4 py-3">TOTAL</td>
                    {allFuelCodes.map((code) => {
                      const vol = stations.reduce((s, st) => s + (stationFuelMap[st.id]?.[code]?.volume || 0), 0);
                      const ca = stations.reduce((s, st) => s + (stationFuelMap[st.id]?.[code]?.ca || 0), 0);
                      return (
                        <>
                          <td key={`${code}-vol`} className="px-4 py-3 text-right tabular-nums border-l border-slate-600">{fmt(vol)}</td>
                          <td key={`${code}-ca`} className="px-4 py-3 text-right tabular-nums text-blue-200">{fmt(ca)}</td>
                        </>
                      );
                    })}
                    <td className="px-4 py-3 text-right tabular-nums border-l border-slate-600">{fmt(grandVol)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-200">{fmt(grandCa)}</td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>}
      </div>

      {/* Recent pending */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Versements en attente de validation</h2>
          {recentPending.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Aucun versement en attente.</p>
          ) : (
            <div className="space-y-2">
              {recentPending.map((v) => (
                <div key={v.id} className="flex items-center justify-between py-2.5 px-3 rounded-xl hover:bg-gray-50 transition-colors">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{(v as any).station?.name}</p>
                    <p className="text-xs text-gray-400">
                      {new Date(v.date).toLocaleDateString("fr-CI")} • {(v as any).user?.name}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-gray-900">{fmt(Number(v.amount))} FCFA</p>
                    <Link
                      href="/dashboard/direction-financiere/versements"
                      className="text-xs text-orange-500 hover:text-orange-600"
                    >
                      Valider →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Station summary */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Résumé par station (mois en cours)</h2>
          {stations.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Aucune station active.</p>
          ) : (
            <div className="space-y-3">
              {stations.map((station) => {
                const ca = caByStation[station.id] || 0;
                const versement = versementsByStation[station.id] || 0;
                const stEcart = ca - versement;
                const taux = ca > 0 ? Math.round((versement / ca) * 100) : 0;
                return (
                  <div key={station.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-gray-700">{station.name}</p>
                      <p className="text-xs text-gray-400">{taux}% versé</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="bg-blue-50 rounded-lg px-2 py-1">
                        <p className="text-blue-500 font-medium text-[10px]">CA</p>
                        <p className="font-bold text-blue-700">{fmt(ca)}</p>
                      </div>
                      <div className="bg-green-50 rounded-lg px-2 py-1">
                        <p className="text-green-500 font-medium text-[10px]">Versements</p>
                        <p className="font-bold text-green-700">{fmt(versement)}</p>
                      </div>
                      <div className={`rounded-lg px-2 py-1 ${stEcart > 0 ? "bg-red-50" : "bg-gray-50"}`}>
                        <p className={`font-medium text-[10px] ${stEcart > 0 ? "text-red-500" : "text-gray-400"}`}>Écart</p>
                        <p className={`font-bold ${stEcart > 0 ? "text-red-700" : "text-gray-600"}`}>{fmt(stEcart)}</p>
                      </div>
                    </div>
                    <div className="w-full bg-gray-100 rounded-full h-1.5">
                      <div
                        className="bg-green-500 h-1.5 rounded-full transition-all"
                        style={{ width: `${Math.min(taux, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
