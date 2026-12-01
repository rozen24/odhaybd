ALTER TYPE "public"."OrderStatus" ADD VALUE 'RETURNED';

ALTER TABLE "public"."User"
ADD COLUMN "rewardPointsLastActivityAt" TIMESTAMP(3);

UPDATE "public"."User"
SET "rewardPointsLastActivityAt" = "createdAt"
WHERE "rewardPoints" > 0;

ALTER TABLE "public"."Order"
ADD COLUMN "rewardPointsRedeemed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "rewardPointsEarned" INTEGER NOT NULL DEFAULT 0;
