const SMS_TIMEOUT_MS = 10_000;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be configured for the selected SMS provider`);
  return value;
}

export async function sendSms(localPhone: string, message: string): Promise<void> {
  const provider = process.env.SMS_PROVIDER ?? "dev";
  const number = `88${localPhone}`;

  if (provider === "dev") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMS_PROVIDER=dev is not allowed in production");
    }
    console.info(`[DEV SMS → ${number}] ${message}`);
    return;
  }

  if (provider === "bulksmsbd") {
    const response = await fetch("https://bulksmsbd.net/api/smsapi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: requireEnv("BULKSMSBD_API_KEY"),
        senderid: requireEnv("BULKSMSBD_SENDER_ID"),
        number,
        message,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
    });
    const result = await response.json().catch(() => null) as { response_code?: number | string } | null;
    if (!response.ok || Number(result?.response_code) !== 202) {
      throw new Error(`BulkSMSBD rejected the request (HTTP ${response.status})`);
    }
    return;
  }

  if (provider === "smsnetbd") {
    const response = await fetch("https://api.sms.net.bd/sendsms", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        api_key: requireEnv("SMSNETBD_API_KEY"),
        msg: message,
        to: number,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
    });
    const result = await response.json().catch(() => null) as { error?: number | string } | null;
    if (!response.ok || Number(result?.error) !== 0) {
      throw new Error(`sms.net.bd rejected the request (HTTP ${response.status})`);
    }
    return;
  }

  throw new Error(`Unsupported SMS_PROVIDER: ${provider}`);
}
