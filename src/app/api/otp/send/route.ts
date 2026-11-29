import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { fail, handle, ok, readJson, str } from "@/lib/api-route";
import {
  OTP_TTL_MINUTES,
  generateOtpCode,
  hashOtpCode,
  isValidOtpPhone,
  normalizeOtpPhone,
} from "@/lib/otp";
import { sendSms } from "@/lib/sms";

export const runtime = "nodejs";

const COOLDOWN_SECONDS = 60;
const MAX_PER_PHONE_PER_HOUR = 3;
const MAX_PER_IP_PER_HOUR = 10;

function dailyCap(): number {
  const configured = Number(process.env.OTP_DAILY_CAP ?? 30);
  if (!Number.isInteger(configured) || configured < 1) {
    throw new Error("OTP_DAILY_CAP must be a positive integer");
  }
  return configured;
}

async function rollback(client: PoolClient) {
  await client.query("ROLLBACK");
}

export const POST = handle(async (request: Request) => {
  const body = await readJson(request);
  const phone = normalizeOtpPhone(str(body.phone, 30));
  if (!isValidOtpPhone(phone)) return fail("Enter a valid mobile number (01XXXXXXXXX).", 400);

  const ip = str(
    request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown",
    200,
  );
  const code = generateOtpCode();
  const codeHash = hashOtpCode(phone, code);
  const client = await pool.connect();
  let otpId: string;

  try {
    await client.query("BEGIN");
    // Serialize sends so concurrent requests cannot bypass cooldowns or the daily cap.
    await client.query("SELECT pg_advisory_xact_lock(803210, 1)");
    await client.query(`DELETE FROM otp_codes WHERE created_at < now() - interval '7 days'`);
    const { rows: [limits] } = await client.query<{
      last_sent: Date | null;
      phone_hour: number;
      ip_hour: number;
      day_total: number;
    }>(
      `SELECT
         (SELECT created_at FROM otp_codes WHERE phone = $1 ORDER BY created_at DESC LIMIT 1) AS last_sent,
         (SELECT count(*)::int FROM otp_codes WHERE phone = $1 AND created_at > now() - interval '1 hour') AS phone_hour,
         (SELECT count(*)::int FROM otp_codes WHERE ip = $2 AND created_at > now() - interval '1 hour') AS ip_hour,
         (SELECT count(*)::int FROM otp_codes WHERE created_at > now() - interval '1 day') AS day_total`,
      [phone, ip],
    );

    if (limits.last_sent) {
      const elapsed = Math.floor((Date.now() - limits.last_sent.getTime()) / 1000);
      if (elapsed < COOLDOWN_SECONDS) {
        await rollback(client);
        const retryAfter = COOLDOWN_SECONDS - elapsed;
        return NextResponse.json(
          { ok: false, message: "Please wait before requesting another code.", retryAfter },
          { status: 429 },
        );
      }
    }
    if (limits.phone_hour >= MAX_PER_PHONE_PER_HOUR || limits.ip_hour >= MAX_PER_IP_PER_HOUR) {
      await rollback(client);
      return fail("Too many OTP requests. Please try again later.", 429);
    }
    if (limits.day_total >= dailyCap()) {
      await rollback(client);
      return fail("OTP service is busy right now. Please try again later.", 503);
    }

    await client.query(
      `UPDATE otp_codes SET consumed_at = now() WHERE phone = $1 AND consumed_at IS NULL`,
      [phone],
    );
    const { rows: [created] } = await client.query<{ id: string }>(
      `INSERT INTO otp_codes (phone, code_hash, ip, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(mins => $4))
       RETURNING id`,
      [phone, codeHash, ip, OTP_TTL_MINUTES],
    );
    otpId = created.id;
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const storeName = process.env.STORE_NAME?.trim() || "Pustok BD";
  const message = `${storeName} verification code: ${code}. Valid for ${OTP_TTL_MINUTES} minutes. Do not share this code.`;
  try {
    await sendSms(phone, message);
  } catch (error) {
    console.error("OTP SMS delivery failed:", error instanceof Error ? error.message : "Unknown SMS provider error");
    await pool.query(`DELETE FROM otp_codes WHERE id = $1`, [otpId]);
    return fail("Could not send the SMS. Please try again.", 502);
  }

  return ok({
    ok: true,
    message: "OTP sent to your mobile number.",
    ...(process.env.NODE_ENV !== "production" && (process.env.SMS_PROVIDER ?? "dev") === "dev"
      ? { devCode: code }
      : {}),
  });
});
