"use server";

import { db } from "@/lib/db";
import { requireRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const schema = z.object({
  stationId: z.string(),
  fuelId: z.string(),
  date: z.string(),
  quantity: z.coerce.number().positive(),
  blNumber: z.string().optional(),
  truckNumber: z.string().optional(),
  depot: z.string().optional(),
  miseADispoId: z.string().min(1, "Une mise à disposition est obligatoire pour enregistrer une livraison."),
});

export async function saveLivraison(formData: FormData) {
  const session = await requireRole(["ADMIN", "GERANT", "DIRECTION_GENERALE"]);
  const userRole = (session.user as any).role as string;
  const userStationId = (session.user as any).stationId as string | null;

  const data = schema.parse({
    stationId: formData.get("stationId"),
    fuelId: formData.get("fuelId"),
    date: formData.get("date"),
    quantity: formData.get("quantity"),
    blNumber: formData.get("blNumber") || undefined,
    truckNumber: formData.get("truckNumber") || undefined,
    depot: formData.get("depot") || undefined,
    miseADispoId: formData.get("miseADispoId") as string,
  });

  if (userRole === "GERANT" && data.stationId !== userStationId) {
    throw new Error("Accès refusé : vous ne pouvez saisir des livraisons que pour votre propre station.");
  }

  const deliveryDate = new Date(data.date);

  await db.fuelDelivery.create({
    data: {
      stationId: data.stationId,
      fuelId: data.fuelId,
      date: deliveryDate,
      quantity: data.quantity,
      blNumber: data.blNumber,
      truckNumber: data.truckNumber,
      depot: data.depot,
      miseADispoId: data.miseADispoId,
    },
  });

  // Synchroniser le stock de cuve : trouver la cuve du carburant livré
  const tank = await db.tank.findFirst({
    where: { stationId: data.stationId, fuelId: data.fuelId, active: true },
  });

  if (tank) {
    const existing = await db.tankMovement.findUnique({
      where: { tankId_date: { tankId: tank.id, date: deliveryDate } },
    });

    if (existing) {
      // Ajouter la quantité livrée au champ delivery existant
      const newDelivery = Number(existing.delivery) + data.quantity;
      const newTheoretical = Number(existing.openingStock) + newDelivery + Number(existing.transfer);
      // Recalculer en soustrayant les ventes du jour
      const salesVolume = await db.dailyIndex.aggregate({
        where: { stationId: data.stationId, date: deliveryDate, nozzle: { fuelId: data.fuelId } },
        _sum: { volumeSold: true },
      });
      const sold = Number(salesVolume._sum.volumeSold || 0);
      const theoreticalStock = newTheoretical - sold;
      const gap = existing.physicalStock !== null ? Number(existing.physicalStock) - theoreticalStock : undefined;
      await db.tankMovement.update({
        where: { tankId_date: { tankId: tank.id, date: deliveryDate } },
        data: {
          delivery: newDelivery,
          theoreticalStock,
          ...(gap !== undefined ? { gap } : {}),
        },
      });
    } else {
      // Pas encore de mouvement ce jour → créer avec openingStock = 0
      // Le gérant devra corriger l'openingStock via la page stocks
      await db.tankMovement.create({
        data: {
          tankId: tank.id,
          stationId: data.stationId,
          fuelId: data.fuelId,
          date: deliveryDate,
          openingStock: 0,
          delivery: data.quantity,
          transfer: 0,
          theoreticalStock: data.quantity,
        },
      });
    }
    revalidatePath("/dashboard/gerant/stocks");
  }

  // Passer la MD à LIVREE (obligatoire)
  await db.miseADisposition.update({
    where: { id: data.miseADispoId },
    data: { status: "LIVREE" },
  });
  revalidatePath("/dashboard/approvisionnement/mises-a-disposition");

  revalidatePath("/dashboard/gerant/livraisons");
  return { success: true };
}
