"use server";

import { db } from "@/lib/db";
import { requireRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const REVALIDATE_PATHS = [
  "/dashboard/achats",
  "/dashboard/commercial/adv",
  "/dashboard/commercial/sir-orders",
];

export async function declarerRupture(formData: FormData) {
  const session = await requireRole(["ADMIN", "RESPONSABLE_SERVICE", "GERANT"]);
  const userId = (session.user as any).id as string;

  const data = z.object({
    stationId: z.string().min(1),
    fuelId: z.string().min(1),
    message: z.string().optional(),
  }).parse({
    stationId: formData.get("stationId"),
    fuelId: formData.get("fuelId"),
    message: formData.get("message") || undefined,
  });

  // Vérifier s'il y en a déjà une active pour ce carburant/station
  const existing = await db.ruptureStock.findFirst({
    where: { stationId: data.stationId, fuelId: data.fuelId, active: true },
  });
  if (existing) throw new Error("Une rupture est déjà signalée pour ce carburant dans cette station.");

  const fuel = await db.fuel.findUnique({ where: { id: data.fuelId }, select: { name: true } });
  const station = await db.station.findUnique({ where: { id: data.stationId }, select: { name: true } });

  await db.ruptureStock.create({
    data: { ...data, createdById: userId },
  });

  // Créer une alerte visible dans le tableau des alertes
  await db.alert.create({
    data: {
      stationId: data.stationId,
      type: "RUPTURE_STOCK",
      level: "RED",
      message: `Rupture de stock — ${fuel?.name ?? "Carburant"} · Station ${station?.name ?? ""}${data.message ? ` : ${data.message}` : ""}`,
    },
  });

  REVALIDATE_PATHS.forEach((p) => revalidatePath(p));
  return { success: true };
}

export async function resoudreRupture(id: string) {
  const session = await requireRole(["ADMIN", "RESPONSABLE_SERVICE", "GERANT", "DIRECTION_COMMERCIALE"]);
  const userId = (session.user as any).id as string;

  await db.ruptureStock.update({
    where: { id },
    data: { active: false, resolvedAt: new Date(), resolvedById: userId },
  });

  REVALIDATE_PATHS.forEach((p) => revalidatePath(p));
  return { success: true };
}
