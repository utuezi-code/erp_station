"use server";

import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { DemandesCarburantClient } from "./demandes-client";

export default async function DemandesCarburantPage() {
  const session = await requireRole(["GERANT", "ADMIN"]);
  const stationId = (session.user as any).stationId as string;
  if (!stationId) return <p className="text-gray-500">Aucune station assignée.</p>;

  const [fuels, demandes] = await Promise.all([
    db.fuel.findMany({ where: { active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    db.demandeCarburant.findMany({
      where: { stationId },
      include: {
        fuel: { select: { name: true, code: true } },
        miseADispo: { select: { number: true } },
        respondedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Demandes de carburant</h1>
        <p className="text-gray-500 mt-1">Demandez du carburant au service commercial — suivi en temps réel.</p>
      </div>
      <DemandesCarburantClient fuels={serialize(fuels)} demandes={serialize(demandes)} />
    </div>
  );
}
