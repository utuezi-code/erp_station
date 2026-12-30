"use client";

import { AlertTriangle } from "lucide-react";

interface Rupture {
  id: string;
  fuel: { name: string; code: string };
  station: { name: string };
  message: string | null;
  createdAt: string;
}

export function RuptureBanner({ ruptures }: { ruptures: Rupture[] }) {
  if (ruptures.length === 0) return null;

  return (
    <div className="mb-5 bg-red-50 border border-red-300 rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-red-800 mb-1">
            {ruptures.length === 1 ? "Rupture de stock signalée" : `${ruptures.length} ruptures de stock signalées`} par le service achats
          </p>
          <div className="space-y-0.5">
            {ruptures.map((r) => (
              <p key={r.id} className="text-xs text-red-700">
                <span className="font-medium">{r.fuel.name}</span>
                {" "}— {r.station.name}
                {r.message && <span className="text-red-500"> · {r.message}</span>}
                <span className="text-red-400 ml-1">
                  (signalé le {new Date(r.createdAt).toLocaleDateString("fr-CI", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})
                </span>
              </p>
            ))}
          </div>
          <p className="text-xs text-red-500 mt-1.5">Les commandes impliquant ces produits doivent être suspendues jusqu'au rétablissement du stock.</p>
        </div>
      </div>
    </div>
  );
}
