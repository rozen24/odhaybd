import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { requireRole } from "@/lib/guards";
import { evaluateCoupon } from "@/lib/coupons";
import { getShippingRules } from "@/lib/settings";
import { OUTSIDE_SHIPPING } from "@/lib/constants";
import { orderInclude, toOrder } from "@/lib/mappers";
import { prismaRepositories } from "@/services/prisma-repositories";
import { fail, handle, isUuid, ok, readJson, str } from "@/lib/api-route";
import {
  calculateEarnedRewardPoints,
  isRewardRedemptionEligible,
  maximumRedeemableRewardPoints,
  MIN_REWARD_REDEMPTION,
} from "@/lib/rewards";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import {
  OTP_VERIFIED_COOKIE,
  normalizeOtpPhone,
  safeEqualHex,
  verifyOtpToken,
} from "@/lib/otp";

class OrderError extends Error {}

const METHODS = {
  cod: "COD", bkash: "BKASH", nagad: "NAGAD", rocket: "ROCKET", sslcommerz: "SSLCOMMERZ", stripe: "STRIPE",
} as const;

// Admin: all orders, newest first.
export const GET = handle(async () => {
  const auth = await requireRole("ADMIN");
  if (auth.error) return auth.error;
  const orders = await prisma.order.findMany({ include: orderInclude, orderBy: { createdAt: "desc" }, take: 200 });
  return ok(orders.map(toOrder));
});

// Place an order. Prices, shipping, coupon discount and totals are all computed
// here from the database. Anything the browser sends for those is ignored.
export const POST = handle(async (request: Request) => {
  const user = await getSessionUser();
  if (!user) return fail("Please sign in before placing your order", 401);
  const body = await readJson(request);

  // 1. Validate and merge cart lines
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return fail("Your cart is empty", 400);
  }
  const wanted = new Map<string, { bookId: string; variantId?: string; quantity: number }>();
  for (const raw of body.items as Record<string, unknown>[]) {
    const bookId = str(raw?.bookId, 40);
    const variantId = raw?.variantId === undefined ? undefined : str(raw.variantId, 40);
    const qty = Number(raw?.quantity);
    if (!isUuid(bookId) || (variantId && !isUuid(variantId)) || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      return fail("Some items in your cart are invalid. Please refresh your cart.", 400);
    }
    const key = `${bookId}:${variantId ?? ""}`;
    const current = wanted.get(key);
    wanted.set(key, { bookId, variantId, quantity: (current?.quantity ?? 0) + qty });
  }

  const methodKey = str(body.paymentMethod, 20).toLowerCase() as keyof typeof METHODS;
  const paymentMethod = METHODS[methodKey];
  if (!paymentMethod) return fail("Please choose a payment method", 400);

  const a = (body.address ?? {}) as Record<string, unknown>;
  const address = {
    fullName: str(a.fullName, 100),
    phone: str(a.phone, 30),
    district: str(a.district, 60),
    area: str(a.area, 100),
    street: str(a.street, 200),
  };
  if (!address.fullName || !address.phone || !address.district || !address.area || !address.street) {
    return fail("Please fill in all delivery details", 400);
  }
  const normalizedAddressPhone = normalizeOtpPhone(address.phone);
  if (!/^01[3-9]\d{8}$/.test(normalizedAddressPhone)) {
    return fail("Please enter a valid mobile number", 400);
  }
  const otpToken = str(body.otpToken, 2000);
  const otpPayload = verifyOtpToken(otpToken);
  const jar = await cookies();
  const verifiedCookie = jar.get(OTP_VERIFIED_COOKIE)?.value;
  const tokenHash = otpToken ? createHash("sha256").update(otpToken).digest("hex") : "";
  if (
    !otpPayload ||
    otpPayload.phone !== normalizedAddressPhone ||
    !verifiedCookie ||
    !safeEqualHex(tokenHash, verifiedCookie)
  ) {
    return fail("Please verify your mobile number before placing the order", 403);
  }

  // 2. Price everything from the database
  const books = await prismaRepositories.books.getMany([...new Set([...wanted.values()].map((item) => item.bookId))]);
  const byId = new Map(books.map((b) => [b.id, b]));
  const lines = [...wanted.values()].map((item) => {
    const book = byId.get(item.bookId);
    const variant = book?.variants?.find((candidate) => candidate.id === item.variantId);
    return { book, variant, variantId: item.variantId, qty: item.quantity };
  });
  if (lines.some((l) => !l.book || l.book.status !== "published")) {
    return fail("Some books in your cart are no longer available", 409);
  }
  if (lines.some((l) => l.variantId && !l.variant)) return fail("A selected product type is no longer available", 409);
  const priced = lines.map((l) => ({
    book: l.book!,
    variant: l.variant,
    qty: l.qty,
    price: l.variant?.flashPrice ?? l.variant?.price ?? l.book!.flashSale?.price ?? l.book!.price,
  }));
  const subtotal = priced.reduce((s, l) => s + l.price * l.qty, 0);

  const { freeShippingThreshold, shippingFee } = await getShippingRules();
  const shipping =
  subtotal >= freeShippingThreshold ? 0 : address.district === "Dhaka" ? shippingFee : OUTSIDE_SHIPPING;
  let couponDiscount = 0;
  let couponCode: string | null = null;
  const couponInput = str(body.couponCode, 60);
  if (couponInput) {
    const result = await evaluateCoupon(couponInput, subtotal);
    if (!result.ok) return fail(result.message, 400);
    couponDiscount = result.discount;
    couponCode = result.code ?? null;
  }
  const rewardPointsRedeemed = body.rewardPointsRedeemed === undefined ? 0 : Number(body.rewardPointsRedeemed);
  if (!Number.isSafeInteger(rewardPointsRedeemed) || rewardPointsRedeemed < 0) {
    return fail("The reward points amount is invalid", 400);
  }
  if (rewardPointsRedeemed > 0) {
    if (rewardPointsRedeemed < MIN_REWARD_REDEMPTION) {
      return fail(`At least ${MIN_REWARD_REDEMPTION} points are required to redeem rewards`, 400);
    }
    if (rewardPointsRedeemed > user.rewardPoints) {
      return fail("You do not have enough reward points", 400);
    }
    if (rewardPointsRedeemed > maximumRedeemableRewardPoints(user.rewardPoints, subtotal)) {
      return fail("Reward redemption cannot exceed 30% of the item subtotal", 400);
    }
    if (priced.some((line) => !isRewardRedemptionEligible(line.book, line.variant?.id))) {
      return fail("Reward points cannot be redeemed on flash-sale items or items discounted by 30% or more", 400);
    }
  }
  const discount = couponDiscount + rewardPointsRedeemed;
  const total = Math.max(0, subtotal - discount) + shipping;
  const rewardPointsEarned = calculateEarnedRewardPoints(subtotal - couponDiscount - rewardPointsRedeemed);

  // 3. Reserve stock and create the order in one transaction
  try {
    const order = await prisma.$transaction(async (tx) => {
      for (const l of priced) {
        const updated = l.variant
          ? await tx.$executeRaw`
            UPDATE "Inventory" SET "reserved" = "reserved" + ${l.qty}::int
            WHERE "variantId" = ${l.variant.id}::uuid AND "quantity" - "reserved" >= ${l.qty}::int`
          : await tx.$executeRaw`
            UPDATE "Inventory" SET "reserved" = "reserved" + ${l.qty}::int
            WHERE "productId" = ${l.book.id}::uuid AND "quantity" - "reserved" >= ${l.qty}::int`;
        if (updated === 0) throw new OrderError(`"${l.book.title}" does not have enough stock`);
      }
      if (rewardPointsRedeemed > 0) {
        const debited = await tx.user.updateMany({
          where: { id: user.id, rewardPoints: { gte: rewardPointsRedeemed } },
          data: {
            rewardPoints: { decrement: rewardPointsRedeemed },
            rewardPointsLastActivityAt: new Date(),
          },
        });
        if (debited.count !== 1) throw new OrderError("Your reward points changed. Please refresh checkout and try again.");
      }
      const created = await tx.order.create({
        data: {
          userId: user.id,
          status: "PENDING",
          subtotal,
          shipping,
          discount,
          rewardPointsRedeemed,
          rewardPointsEarned,
          total,
          couponCode,
          paymentMethod,
          shippingAddress: address,
          items: {
            create: priced.map((l) => ({
              productId: l.book.id,
              variantId: l.variant?.id || null,
              variantName: l.variant?.name || null,
              title: l.book.title,
              coverUrl: l.book.coverUrl || null,
              price: l.price,
              quantity: l.qty,
            })),
          },
          payment: { create: { amount: total } },
          timeline: { create: [{ status: "PENDING", note: "Order placed" }] },
        },
        include: orderInclude,
      });
      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Order placed",
          body: `We received your order #${created.id.slice(-8).toUpperCase()}.`,
        },
      });
      return created;
    });
    jar.delete({ name: OTP_VERIFIED_COOKIE, path: process.env.NEXT_PUBLIC_BASE_PATH || "/" });
    return ok(toOrder(order), { status: 201 });
  } catch (err) {
    if (err instanceof OrderError) return fail(err.message, 409);
    throw err;
  }
});
