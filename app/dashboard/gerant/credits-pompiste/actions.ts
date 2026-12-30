"use server";

import { db } from "@/lib/db";
import { requireRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const REVALIDATE = "/dashboard/gerant/credits-pompiste";

// ── Clients pompiste ──────────────────────────────────────────────────────────

const clientSchema = z.object({
  stationId: z.string(),
  nom: z.string().min(1, "Le nom est requis"),
  telephone: z.string().optional(),
  plafond: z.coerce.number().nonnegative().default(0),
  note: z.string().optional(),
});

export async function createClientPompiste(formData: FormData) {
  const session = await requireRole(["ADMIN", "GERANT"]);
  const userRole = (session.user as any).role as string;
  const userStationId = (session.user as any).stationId as string | null;

  const data = clientSchema.parse({
    stationId: formData.get("stationId"),
    nom: formData.get("nom"),
    telephone: formData.get("telephone") || undefined,
    plafond: formData.get("plafond") || 0,
    note: formData.get("note") || undefined,
  });

  if (userRole === "GERANT" && data.stationId !== userStationId) throw new Error("Accès refusé.");

  // Vérifier nom unique dans la station
  const existing = await db.clientPompiste.findFirst({
    where: { stationId: data.stationId, nom: { equals: data.nom, mode: "insensitive" } },
  });
  if (existing) throw new Error(`Un client nommé "${data.nom}" existe déjà.`);

  await db.clientPompiste.create({ data });
  revalidatePath(REVALIDATE);
  return { success: true };
}

export async function updateClientPompiste(id: string, formData: FormData) {
  await requireRole(["ADMIN", "GERANT"]);

  const data = z.object({
    nom: z.string().min(1),
    telephone: z.string().optional(),
    plafond: z.coerce.number().nonnegative().default(0),
    note: z.string().optional(),
  }).parse({
    nom: formData.get("nom"),
    telephone: formData.get("telephone") || undefined,
    plafond: formData.get("plafond") || 0,
    note: formData.get("note") || undefined,
  });

  await db.clientPompiste.update({ where: { id }, data });
  revalidatePath(REVALIDATE);
  return { success: true };
}

export async function toggleClientPompiste(id: string) {
  await requireRole(["ADMIN", "GERANT"]);
  const c = await db.clientPompiste.findUniqueOrThrow({ where: { id } });
  await db.clientPompiste.update({ where: { id }, data: { active: !c.active } });
  revalidatePath(REVALIDATE);
  return { success: true };
}

// ── Ventes à crédit ──────────────────────────────────────────────────────────

const venteSchema = z.object({
  stationId: z.string(),
  pompisteId: z.string(),
  clientId: z.string().min(1, "Choisir un client"),
  date: z.string(),
  montant: z.coerce.number().positive(),
  volume: z.coerce.number().nonnegative().optional(),
  description: z.string().optional(),
});

export async function createVenteCredit(formData: FormData) {
  const session = await requireRole(["ADMIN", "GERANT"]);
  const userRole = (session.user as any).role as string;
  const userStationId = (session.user as any).stationId as string | null;

  const data = venteSchema.parse({
    stationId: formData.get("stationId"),
    pompisteId: formData.get("pompisteId"),
    clientId: formData.get("clientId"),
    date: formData.get("date"),
    montant: formData.get("montant"),
    volume: formData.get("volume") || undefined,
    description: formData.get("description") || undefined,
  });

  if (userRole === "GERANT" && data.stationId !== userStationId) throw new Error("Accès refusé.");

  // Charger le client et vérifier le plafond
  const client = await db.clientPompiste.findFirst({
    where: { id: data.clientId, stationId: data.stationId, active: true },
  });
  if (!client) throw new Error("Client introuvable ou inactif.");

  const plafond = Number(client.plafond);
  if (plafond > 0) {
    const soldeActuel = await db.venteCreditPompiste.aggregate({
      where: { clientId: data.clientId, paid: false },
      _sum: { montant: true },
    });
    const solde = Number(soldeActuel._sum.montant ?? 0);
    if (solde + data.montant > plafond) {
      throw new Error(
        `Plafond dépassé. Solde actuel : ${solde.toLocaleString("fr-CI")} FCFA / Plafond : ${plafond.toLocaleString("fr-CI")} FCFA.`
      );
    }
  }

  await db.venteCreditPompiste.create({
    data: {
      stationId: data.stationId,
      pompisteId: data.pompisteId,
      clientId: data.clientId,
      date: new Date(data.date),
      clientNom: client.nom,
      montant: data.montant,
      volume: data.volume,
      description: data.description,
    },
  });

  revalidatePath(REVALIDATE);
  return { success: true };
}

export async function encaisserVenteCredit(id: string, paidAmount: number) {
  await requireRole(["ADMIN", "GERANT"]);

  await db.venteCreditPompiste.update({
    where: { id },
    data: { paid: true, paidAt: new Date(), paidAmount },
  });

  revalidatePath(REVALIDATE);
  return { success: true };
}

export async function deleteVenteCredit(id: string) {
  await requireRole(["ADMIN", "GERANT"]);
  await db.venteCreditPompiste.delete({ where: { id } });
  revalidatePath(REVALIDATE);
  return { success: true };
}
