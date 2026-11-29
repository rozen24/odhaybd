import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { pool } from "@/lib/db";
import { fail, handle, ok, readJson, str } from "@/lib/api-route";
import {
  OTP_MAX_ATTEMPTS,
  OTP_VERIFIED_COOKIE,
  hashOtpCode,
  isValidOtpPhone,
  normalizeOtpPhone,
  safeEqualHex,
  signOtpToken,
} from "@/lib/otp";

export const runtime = "nodejs";

export const POST = handle(async (request: Request) => {
  const body = await readJson(request);
  const phone = normalizeOtpPhone(str(body.phone, 30));
  const code = str(body.code, 6);
  if (!isValidOtpPhone(phone) || !/^\d{6}$/.test(code)) {
    return fail("Enter a valid mobile number and 6-digit OTP.", 400);
  }

  const client = await pool.connect();
  let result:
    | { kind: "expired" }
    | { kind: "locked" }
    | { kind: "invalid"; attemptsLeft: number }
    | { kind: "verified" };

  try {
    await client.query("BEGIN");
    const { rows: [challenge] } = await client.query<{
      id: string;
      code_hash: string;
      attempts: number;
      expires_at: Date;
    }>(
      `SELECT id, code_hash, attempts, expires_at
       FROM otp_codes
       WHERE phone = $1 AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [phone],
    );

    if (!challenge || challenge.expires_at.getTime() <= Date.now()) {
      if (challenge) {
        await client.query(`UPDATE otp_codes SET consumed_at = now() WHERE id = $1`, [challenge.id]);
      }
      await client.query("COMMIT");
      result = { kind: "expired" };
    } else if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      await client.query("COMMIT");
      result = { kind: "locked" };
    } else {
      const valid = safeEqualHex(hashOtpCode(phone, code), challenge.code_hash.trim());
      await client.query(
        `UPDATE otp_codes
         SET attempts = attempts + 1, consumed_at = CASE WHEN $2 THEN now() ELSE consumed_at END
         WHERE id = $1`,
        [challenge.id, valid],
      );
      await client.query("COMMIT");
      result = valid
        ? { kind: "verified" }
        : { kind: "invalid", attemptsLeft: OTP_MAX_ATTEMPTS - challenge.attempts - 1 };
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (result.kind === "expired") {
    return fail("Code expired or not found. Please request a new code.", 400);
  }
  if (result.kind === "locked") {
    return fail("Too many attempts. Please request a new code.", 429);
  }
  if (result.kind === "invalid") {
    return fail(
      result.attemptsLeft > 0
        ? `Incorrect code. ${result.attemptsLeft} attempt(s) left.`
        : "Too many attempts. Please request a new code.",
      400,
    );
  }

  const token = signOtpToken(phone);
  const jar = await cookies();
  jar.set(OTP_VERIFIED_COOKIE, createHash("sha256").update(token).digest("hex"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: process.env.NEXT_PUBLIC_BASE_PATH || "/",
    maxAge: 30 * 60,
  });
  return ok({ ok: true, message: "Mobile number verified.", token });
});
