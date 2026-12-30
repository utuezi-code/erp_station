"use server";

import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { DemandesApproClient } from "./demandes-appro-client";

export default async function DemandesCarburantApproPage() {
  await requireRole(["ADMIN", "RESPONSABLE_SERVICE", "DIRECTION_COMMERCIALE", "DIRECTION_FINANCIERE", "DIRECTION_GENERALE"]);

  const demandes = await db.demandeCarburant.findMany({
    include: {
      fuel: { select: { name: true, code: true } },
      station: { select: { name: true } },
      miseADispo: { select: { number: true } },
      createdBy: { select: { name: true } },
      respondedBy: { select: { name: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Demandes de carburant</h1>
        <p className="text-gray-500 mt-1">Traitez les demandes des gérants — approbation crée automatiquement une mise à disposition.</p>
      </div>
      <DemandesApproClient demandes={serialize(demandes)} />
    </div>
  );
}
