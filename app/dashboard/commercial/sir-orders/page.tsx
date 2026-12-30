import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { serialize } from "@/lib/serialize";
import { SIROrdersClient } from "./sir-orders-client";
import { RuptureBanner } from "@/components/rupture-banner";

export default async function SIROrdersPage() {
  const session = await requireRole(["DIRECTION_COMMERCIALE", "DIRECTION_FINANCIERE", "DIRECTION_GENERALE", "ADMIN"]);
  const user = session.user as any;
  const role = user.role as string;

  const orders = await db.sIROrder.findMany({
    include: {
      user: { select: { name: true } },
      items: { include: { fuel: { select: { name: true, code: true } } } },
      offers: true,
      payments: true,
      deliveryOrders: true,
      supplier: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const rupturesActives = await db.ruptureStock.findMany({
    where: { active: true },
    include: { station: { select: { name: true } }, fuel: { select: { name: true, code: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <RuptureBanner ruptures={serialize(rupturesActives)} />
      <SIROrdersClient orders={serialize(orders)} role={role} />
    </div>
  );
}
