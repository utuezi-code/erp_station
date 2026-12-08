"use server";

import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { Role } from "@prisma/client";

const ROLES: Role[] = ["DIRECTION_COMMERCIALE", "ADMIN"];
const PATH = "/dashboard/commercial/stocks-partenaires";

// ── Partenaire / Dépôt ────────────────────────────────────────────────────────

export async function createDepot(data: { name: string; code: string; contact?: string; address?: string; note?: string }) {
  const session = await requireRole(ROLES);
  const user = session.user as any;
  const depot = await db.partnerDepot.create({ data });
  await writeAuditLog({ userId: user.id, entity: "PartnerDepot", entityId: depot.id, action: "CREATE", after: data });
  revalidatePath(PATH);
  return { success: true };
}

export async function updateDepot(id: string, data: { name: string; contact?: string; address?: string; note?: string; active: boolean }) {
  const session = await requireRole(ROLES);
  const user = session.user as any;
  await db.partnerDepot.update({ where: { id }, data });
  await writeAuditLog({ userId: user.id, entity: "PartnerDepot", entityId: id, action: "UPDATE", after: data });
  revalidatePath(PATH);
  return { success: true };
}

// ── Entrée de stock ───────────────────────────────────────────────────────────

export async function createEntry(data: {
  depotId: string;
  fuelId: string;
  date: string;
  quantity: number;
  unitPrice?: number;
  reference?: string;
  note?: string;
}) {
  const session = await requireRole(ROLES);
  const user = session.user as any;
  const entry = await db.partnerStockEntry.create({
    data: {
      depotId: data.depotId,
      fuelId: data.fuelId,
      date: new Date(data.date),
      quantity: data.quantity,
      unitPrice: data.unitPrice ?? null,
      reference: data.reference || null,
      note: data.note || null,
      userId: user.id,
    },
  });
  await writeAuditLog({ userId: user.id, entity: "PartnerStockEntry", entityId: entry.id, action: "CREATE", meta: { depotId: data.depotId, fuelId: data.fuelId, quantity: data.quantity } });
  revalidatePath(PATH);
  return { success: true };
}

export async function deleteEntry(id: string) {
  const session = await requireRole(ROLES);
  const user = session.user as any;
  await db.partnerStockEntry.delete({ where: { id } });
  await writeAuditLog({ userId: user.id, entity: "PartnerStockEntry", entityId: id, action: "DELETE" });
  revalidatePath(PATH);
  return { success: true };
}

// ── Retrait / BL partenaire ───────────────────────────────────────────────────

export async function createWithdrawal(data: {
  depotId: string;
  date: string;
  loadingDate?: string;
  truckRef?: string;
  driverName?: string;
  blNumber?: string;
  note?: string;
  items: { fuelId: string; stationId?: string; quantity: number; unitPrice?: number }[];
}) {
  const session = await requireRole(ROLES);
  const user = session.user as any;

  const count = await db.partnerStockWithdrawal.count();
  const number = `BL/PART/${new Date().getFullYear()}/${String(count + 1).padStart(3, "0")}`;

  const withdrawal = await db.partnerStockWithdrawal.create({
    data: {
      number,
      depotId: data.depotId,
      date: new Date(data.date),
      loadingDate: data.loadingDate ? new Date(data.loadingDate) : null,
      truckRef: data.truckRef || null,
      driverName: data.driverName || null,
      blNumber: data.blNumber || null,
      note: data.note || null,
      userId: user.id,
      items: {
        create: data.items.map((i) => ({
          fuelId: i.fuelId,
          stationId: i.stationId || null,
          quantity: i.quantity,
          unitPrice: i.unitPrice ?? null,
        })),
      },
    },
  });

  await writeAuditLog({ userId: user.id, entity: "PartnerStockWithdrawal", entityId: withdrawal.id, action: "CREATE", meta: { number, depotId: data.depotId } });
  revalidatePath(PATH);
  return { success: true };
}

export async function confirmerRetrait(withdrawalId: string) {
  const session = await requireRole(ROLES);
  const user = session.user as any;

  const withdrawal = await db.partnerStockWithdrawal.findUnique({
    where: { id: withdrawalId },
    include: { items: { include: { fuel: true } } },
  });
  if (!withdrawal) throw new Error("Retrait introuvable.");
  if (withdrawal.status === "CONFIRME") throw new Error("Ce retrait est déjà confirmé.");

  const deliveryDate = withdrawal.loadingDate ?? withdrawal.date;

  await db.$transaction(async (tx) => {
    await tx.partnerStockWithdrawal.update({ where: { id: withdrawalId }, data: { status: "CONFIRME" } });

    for (const item of withdrawal.items) {
      if (!item.stationId) continue;
      const existing = await tx.fuelDelivery.findFirst({
        where: { stationId: item.stationId, fuelId: item.fuelId, blNumber: withdrawal.blNumber ?? withdrawal.number, date: deliveryDate },
      });
      if (existing) continue;
      await tx.fuelDelivery.create({
        data: {
          stationId: item.stationId,
          fuelId: item.fuelId,
          date: deliveryDate,
          quantity: item.quantity,
          blNumber: withdrawal.blNumber ?? withdrawal.number,
          truckNumber: withdrawal.truckRef ?? null,
          note: `Stock partenaire ${withdrawal.number}`,
        },
      });
    }
  });

  await writeAuditLog({ userId: user.id, entity: "PartnerStockWithdrawal", entityId: withdrawalId, action: "UPDATE", meta: { number: withdrawal.number, status: "CONFIRME" } });
  revalidatePath(PATH);
  revalidatePath("/dashboard/gerant/livraisons");
  revalidatePath("/dashboard/gerant/stocks");
  return { success: true };
}

export async function marquerLivre(withdrawalId: string) {
  await requireRole(ROLES);
  const withdrawal = await db.partnerStockWithdrawal.findUnique({ where: { id: withdrawalId } });
  if (!withdrawal) throw new Error("Retrait introuvable.");
  if (withdrawal.status === "CONFIRME") throw new Error("Déjà confirmé.");
  await db.partnerStockWithdrawal.update({ where: { id: withdrawalId }, data: { status: "LIVRE" } });
  revalidatePath(PATH);
  return { success: true };
}

// ── Relevé de stock ───────────────────────────────────────────────────────────

export async function createReading(data: {
  depotId: string;
  date: string;
  readings: { fuelId: string; stockQty: number }[];
  note?: string;
}) {
  const session = await requireRole(ROLES);
  const user = session.user as any;

  await db.$transaction(
    data.readings.map((r) =>
      db.partnerStockReading.create({
        data: { depotId: data.depotId, fuelId: r.fuelId, date: new Date(data.date), stockQty: r.stockQty, note: data.note || null, userId: user.id },
      })
    )
  );

  await writeAuditLog({ userId: user.id, entity: "PartnerStockReading", entityId: data.depotId, action: "CREATE", meta: { date: data.date, count: data.readings.length } });
  revalidatePath(PATH);
  return { success: true };
}
