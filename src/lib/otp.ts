import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_VERIFIED_COOKIE = "bp_otp_verified";
export const OTP_TTL_MINUTES = 5;
export const OTP_TOKEN_TTL_SECONDS = 30 * 60;
export const OTP_MAX_ATTEMPTS = 5;

function hmac(scope: string, value: string) {
  const secret = process.env.OTP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("OTP_SECRET must be configured with at least 32 characters");
  }
  return createHmac("sha256", secret).update(`${scope}:${value}`);
}

export const normalizeOtpPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("880") ? `0${digits.slice(3)}` : digits;
};

export const isValidOtpPhone = (phone: string) => /^01[3-9]\d{8}$/.test(normalizeOtpPhone(phone));

export function generateOtpCode(): string {
  const provider = process.env.SMS_PROVIDER ?? "dev";
  if (provider === "dev") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMS_PROVIDER=dev is not allowed in production");
    }
    return "123456";
  }
  return String(randomInt(100000, 1000000));
}

export const hashOtpCode = (phone: string, code: string) =>
  hmac("otp", `${normalizeOtpPhone(phone)}:${code}`).digest("hex");

export function safeEqualHex(left: string, right: string): boolean {
  if (!/^[\da-f]{64}$/i.test(left) || !/^[\da-f]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export function signOtpToken(phone: string): string {
  const body = Buffer.from(JSON.stringify({
    phone: normalizeOtpPhone(phone),
    exp: Math.floor(Date.now() / 1000) + OTP_TOKEN_TTL_SECONDS,
  })).toString("base64url");
  return `${body}.${hmac("token", body).digest("base64url")}`;
}

export function verifyOtpToken(token: string): { phone: string } | null {
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length) return null;

  const expected = hmac("token", body).digest("base64url");
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length || !timingSafeEqual(signatureBuffer, expectedBuffer)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { phone?: unknown; exp?: unknown };
    if (
      typeof payload.phone !== "string" ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) return null;
    return { phone: normalizeOtpPhone(payload.phone) };
  } catch {
    return null;
  }
}
