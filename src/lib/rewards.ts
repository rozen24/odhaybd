import type { Book } from "@/types";

export const REWARD_POINTS_PER_BDT_DIVISOR = 50;
export const REWARD_REDEMPTION_RATE = 0.3;
export const MIN_REWARD_REDEMPTION = 50;
export const REWARD_INACTIVITY_DAYS = 365;

export function calculateEarnedRewardPoints(eligibleSpend: number): number {
  const spendInPaisa = Math.round(Math.max(0, eligibleSpend) * 100);
  return Math.floor(spendInPaisa / (REWARD_POINTS_PER_BDT_DIVISOR * 100));
}

export function maximumRedeemableRewardPoints(balance: number, subtotal: number): number {
  const subtotalInPaisa = Math.round(Math.max(0, subtotal) * 100);
  const redemptionCap = Math.floor(subtotalInPaisa * REWARD_REDEMPTION_RATE / 100);
  return Math.min(Math.max(0, balance), redemptionCap);
}

export function isRewardRedemptionEligible(book: Book, variantId?: string): boolean {
  const variant = book.variants?.find((candidate) => candidate.id === variantId);
  const currentPrice = variant?.flashPrice ?? variant?.price ?? book.flashSale?.price ?? book.price;
  const regularPrice = variant?.oldPrice || book.oldPrice || currentPrice;
  const hasFlashSale = !!book.flashSale || !!variant?.flashPrice;
  const isDeeplyDiscounted = regularPrice > 0 && (regularPrice - currentPrice) / regularPrice >= 0.3;

  return !hasFlashSale && !isDeeplyDiscounted && !book.rewardRedemptionBlocked;
}
