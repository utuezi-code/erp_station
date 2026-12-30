"use server";

import { db } from "@/lib/db";
import { requireRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const REVALIDATE = [
  "/dashboard/gerant/demandes-carburant",
  "/dashboard/approvisionnement/demandes-carburant",
];

// ── Gérant : créer une demande ────────────────────────────────────────────────

export async function creerDemandeCarburant(formData: FormData) {
  const session = await requireRole(["GERANT", "ADMIN"]);
  const userId = (session.user as any).id as string;
  const stationId = (session.user as any).stationId as string;
  if (!stationId) throw new Error("Aucune station assignée.");

  const data = z.object({
    fuelId: z.string().min(1, "Choisir un carburant"),
    quantity: z.coerce.number().positive("Quantité invalide"),
    message: z.string().optional(),
  }).parse({
    fuelId: formData.get("fuelId"),
    quantity: formData.get("quantity"),
    message: formData.get("message") || undefined,
  });

  const count = await db.demandeCarburant.count();
  const number = `DC-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

  await db.demandeCarburant.create({
    data: { number, stationId, fuelId: data.fuelId, quantity: data.quantity, message: data.message, createdById: userId },
  });

  REVALIDATE.forEach((p) => revalidatePath(p));
  return { success: true };
}

// ── Commercial/Appro : approuver → crée la MD automatiquement ─────────────────

export async function approuverDemande(id: string, unitPrice: number) {
  const session = await requireRole(["ADMIN", "RESPONSABLE_SERVICE", "DIRECTION_COMMERCIALE", "DIRECTION_FINANCIERE", "DIRECTION_GENERALE"]);
  const userId = (session.user as any).id as string;

  const demande = await db.demandeCarburant.findUniqueOrThrow({
    where: { id },
    include: { fuel: true, station: true },
  });
  if (demande.status !== "EN_ATTENTE") throw new Error("Cette demande a déjà été traitée.");

  const qty = Number(demande.quantity);

  // Vérifier stock GESTOCI
  const stockAgg = await db.gESTOCIMovement.groupBy({
    by: ["type"],
    where: { fuelId: demande.fuelId },
    _sum: { quantity: true },
  });
  const entrees = Number(stockAgg.find((s) => s.type === "ENTREE")?._sum.quantity || 0);
  const sorties = Number(stockAgg.find((s) => s.type === "SORTIE")?._sum.quantity || 0);
  const disponible = entrees - sorties;
  if (qty > disponible) {
    throw new Error(`Stock GESTOCI insuffisant — ${disponible.toLocaleString("fr-CI")} L disponibles, ${qty.toLocaleString("fr-CI")} L demandés.`);
  }

  const mdCount = await db.miseADisposition.count();
  const mdNumber = `MD-${new Date().getFullYear()}-${String(mdCount + 1).padStart(4, "0")}`;
  const totalAmount = qty * unitPrice;
  const today = new Date();

  const md = await db.miseADisposition.create({
    data: {
      number: mdNumber,
      date: today,
      stationId: demande.stationId,
      fuelId: demande.fuelId,
      quantity: qty,
      unitPrice,
      totalAmount,
      status: "EMISE",
      note: `Demande carburant ${demande.number}`,
    },
  });

  // Sortie GESTOCI
  await db.gESTOCIMovement.create({
    data: {
      date: today,
      fuelId: demande.fuelId,
      type: "SORTIE",
      quantity: qty,
      reference: mdNumber,
      miseADispoId: md.id,
    },
  });

  // Marquer la demande approuvée
  await db.demandeCarburant.update({
    where: { id },
    data: { status: "APPROUVEE", respondedAt: new Date(), respondedById: userId, miseADispoId: md.id },
  });

  // Alerte pour le gérant
  await db.alert.create({
    data: {
      stationId: demande.stationId,
      type: "DEMANDE_CARBURANT_APPROUVEE",
      level: "INFO",
      message: `Demande ${demande.number} approuvée — ${qty.toLocaleString("fr-CI")} L de ${demande.fuel.name}. MD ${mdNumber} émise, livraison en cours.`,
    },
  });

  REVALIDATE.forEach((p) => revalidatePath(p));
  revalidatePath("/dashboard/approvisionnement/mises-a-disposition");
  revalidatePath("/dashboard/gerant/livraisons");
  revalidatePath("/dashboard/alertes");
  return { success: true, mdNumber };
}

// ── Commercial/Appro : refuser ────────────────────────────────────────────────

export async function refuserDemande(id: string, raison: string) {
  const session = await requireRole(["ADMIN", "RESPONSABLE_SERVICE", "DIRECTION_COMMERCIALE", "DIRECTION_FINANCIERE", "DIRECTION_GENERALE"]);
  const userId = (session.user as any).id as string;

  const demande = await db.demandeCarburant.findUniqueOrThrow({ where: { id } });
  if (demande.status !== "EN_ATTENTE") throw new Error("Cette demande a déjà été traitée.");

  await db.demandeCarburant.update({
    where: { id },
    data: { status: "REFUSEE", respondedAt: new Date(), respondedById: userId, refusRaison: raison || null },
  });

  // Alerte pour le gérant
  await db.alert.create({
    data: {
      stationId: demande.stationId,
      type: "DEMANDE_CARBURANT_REFUSEE",
      level: "ORANGE",
      message: `Demande ${demande.number} refusée${raison ? ` — Motif : ${raison}` : ""}.`,
    },
  });

  REVALIDATE.forEach((p) => revalidatePath(p));
  revalidatePath("/dashboard/alertes");
  return { success: true };
}
