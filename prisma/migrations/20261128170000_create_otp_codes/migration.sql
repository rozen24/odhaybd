CREATE TABLE "public"."otp_codes" (
  "id" BIGSERIAL PRIMARY KEY,
  "phone" VARCHAR(15) NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "ip" TEXT NOT NULL DEFAULT 'unknown',
  "attempts" SMALLINT NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "consumed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX "otp_codes_phone_created_idx" ON "public"."otp_codes" ("phone", "created_at" DESC);
CREATE INDEX "otp_codes_ip_created_idx" ON "public"."otp_codes" ("ip", "created_at" DESC);
CREATE INDEX "otp_codes_created_idx" ON "public"."otp_codes" ("created_at");
