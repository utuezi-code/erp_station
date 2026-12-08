"use server";

import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { StocksPartenairesClient } from "./client";

export default async function StocksPartenairesPage() {
  await requireRole(["DIRECTION_COMMERCIALE", "ADMIN"]);

  const [depots, fuels, stations] = await Promise.all([
    db.partnerDepot.findMany({
      orderBy: { name: "asc" },
      include: {
        entries: { select: { fuelId: true, quantity: true, date: true } },
        withdrawals: {
          include: { items: { select: { fuelId: true, quantity: true } } },
          orderBy: { date: "desc" },
          take: 100,
        },
        readings: { orderBy: { date: "desc" }, take: 50 },
      },
    }),
    db.fuel.findMany({ where: { active: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    db.station.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <StocksPartenairesClient
      depots={serialize(depots)}
      fuels={serialize(fuels)}
      stations={serialize(stations)}
    />
  );
}
