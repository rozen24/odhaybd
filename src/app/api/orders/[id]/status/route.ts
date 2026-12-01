import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/guards";
import { orderInclude, toOrder } from "@/lib/mappers";
import { fail, handle, ok, readJson, str } from "@/lib/api-route";

const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "RETURNED"] as const;
type Status = (typeof STATUSES)[number];
const isOpen = (s: string) => s !== "CANCELLED" && s !== "DELIVERED" && s !== "RETURNED";

class OrderStatusError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const PUT = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const auth = await requireRole("ADMIN");
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await readJson(request);
  const next = str(body.status, 30).toUpperCase() as Status;
  const note = str(body.note, 300) || null;
  if (!STATUSES.includes(next)) return fail("Invalid status", 400);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id }, include: orderInclude });
      if (!order) throw new OrderStatusError("Order not found", 404);
      if (order.status === next) return order;
      if (order.status === "CANCELLED" || order.status === "RETURNED") {
        throw new OrderStatusError("This order is already closed", 409);
      }
      if (order.status === "DELIVERED" && next !== "RETURNED") {
        throw new OrderStatusError("Delivered orders can only be marked as returned", 409);
      }
      if (next === "RETURNED" && order.status !== "DELIVERED") {
        throw new OrderStatusError("Only delivered orders can be marked as returned", 409);
      }

      const changed = await tx.order.updateMany({
        where: { id, status: order.status },
        data: { status: next },
      });
      if (changed.count !== 1) {
        throw new OrderStatusError("The order status changed. Refresh and try again.", 409);
      }

      // Cancelling frees reserved stock; delivering turns the reservation into a real sale.
      if (isOpen(order.status) && (next === "CANCELLED" || next === "DELIVERED")) {
        for (const item of order.items) {
          if (item.variantId) {
            if (next === "CANCELLED") {
              await tx.$executeRaw`UPDATE "Inventory" SET "reserved" = GREATEST("reserved" - ${item.quantity}::int, 0)
                WHERE "variantId" = ${item.variantId}::uuid`;
            } else {
              await tx.$executeRaw`UPDATE "Inventory"
                SET "reserved" = GREATEST("reserved" - ${item.quantity}::int, 0),
                    "quantity" = GREATEST("quantity" - ${item.quantity}::int, 0)
                WHERE "variantId" = ${item.variantId}::uuid`;
            }
          } else if (next === "CANCELLED") {
            await tx.$executeRaw`UPDATE "Inventory" SET "reserved" = GREATEST("reserved" - ${item.quantity}::int, 0)
              WHERE "productId" = ${item.productId}::uuid`;
          } else {
            await tx.$executeRaw`UPDATE "Inventory"
              SET "reserved" = GREATEST("reserved" - ${item.quantity}::int, 0),
                  "quantity" = GREATEST("quantity" - ${item.quantity}::int, 0)
              WHERE "productId" = ${item.productId}::uuid`;
          }
        }
      }

      const now = new Date();
      if (order.userId && next === "DELIVERED" && order.rewardPointsEarned > 0) {
        await tx.user.update({
          where: { id: order.userId },
          data: {
            rewardPoints: { increment: order.rewardPointsEarned },
            rewardPointsLastActivityAt: now,
          },
        });
      } else if (order.userId && next === "CANCELLED" && order.rewardPointsRedeemed > 0) {
        await tx.user.update({
          where: { id: order.userId },
          data: {
            rewardPoints: { increment: order.rewardPointsRedeemed },
            rewardPointsLastActivityAt: now,
          },
        });
      } else if (order.userId && next === "RETURNED") {
        const pointAdjustment = order.rewardPointsRedeemed - order.rewardPointsEarned;
        if (pointAdjustment !== 0) {
          await tx.user.update({
            where: { id: order.userId },
            data: {
              rewardPoints: { increment: pointAdjustment },
              rewardPointsLastActivityAt: now,
            },
          });
        }
      }

      const markPaid = next === "DELIVERED" && order.paymentMethod === "COD" && !!order.payment;
      const result = await tx.order.update({
        where: { id },
        data: {
          timeline: { create: { status: next, note } },
          ...(markPaid ? { payment: { update: { status: "PAID" } } } : {}),
        },
        include: orderInclude,
      });
      if (order.userId) {
        await tx.notification.create({
          data: {
            userId: order.userId,
            title: "Order update",
            body: `Order #${id.slice(-8).toUpperCase()} is now ${next.toLowerCase().replace(/_/g, " ")}.`,
          },
        });
      }
      return result;
    });
    return ok(toOrder(updated));
  } catch (error) {
    if (error instanceof OrderStatusError) return fail(error.message, error.status);
    throw error;
  }
});
