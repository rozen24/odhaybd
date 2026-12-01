// components/checkout/OtpVerifier.tsx
import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { services } from "../../../services";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export const normalizePhone = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.startsWith("880") ? `0${d.slice(3)}` : d; // → 01XXXXXXXXX
};
export const isValidBdPhone = (p: string) => /^01[3-9]\d{8}$/.test(normalizePhone(p));

export function OtpVerifier({ phone, verified, onVerified, onPhoneChange, id }: {
  phone: string; verified: boolean; onVerified: (token: string) => void; onPhoneChange?: (phone: string) => void; id?: string;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Phone changed → go back to the initial state
  useEffect(() => {
    setSent(false);
    setCode("");
    setCooldown(0);
  }, [phone]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    if (!isValidBdPhone(phone)) { toast.error("Enter a valid mobile number (01XXXXXXXXX)."); return; }
    setSending(true);
    try {
      const res = await services.otp.send(normalizePhone(phone));
      if (res.ok) {
        setSent(true);
        setCooldown(60);
        toast.success(res.devCode ? `${res.message}. Test code: ${res.devCode}` : res.message);
      }
      else { if (res.retryAfter) setCooldown(res.retryAfter); toast.error(res.message); }
    } catch { toast.error("Could not send OTP. Please try again."); }
    finally { setSending(false); }
  };

  const verify = async () => {
    if (code.length !== 6) return;
    setVerifying(true);
    try {
      const res = await services.otp.verify(normalizePhone(phone), code);
      if (res.ok && res.token) { onVerified(res.token); toast.success("Mobile number verified"); }
      else toast.error(res.message);
    } catch { toast.error("Verification failed. Please try again."); }
    finally { setVerifying(false); }
  };

  const phoneDigits = normalizePhone(phone);
  const localNumber = phoneDigits.startsWith("0") ? phoneDigits.slice(1) : phoneDigits;
  const changePhone = (value: string) => {
    const digits = value.replace(/\D/g, "");
    const local = digits.startsWith("880") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
    onPhoneChange?.(local ? `0${local.slice(0, 10)}` : "");
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring/40">
          <span className="flex h-10 shrink-0 items-center gap-2 border-r border-input px-3 text-sm text-muted-foreground" aria-label="Bangladesh country code">
            <span className="relative inline-flex h-4 w-6 items-center justify-center overflow-hidden rounded-[2px] bg-[#006a4e]" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#f42a41]" />
            </span>
            +880
          </span>
          <Input
            id={id}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="1XXXXXXXXX"
            value={localNumber}
            onChange={(e) => changePhone(e.target.value)}
            readOnly={!onPhoneChange}
            aria-label="Mobile number"
            className="min-w-0 border-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <Button type="button" onClick={send} disabled={sending || cooldown > 0 || verified}>
          {sending ? "পাঠানো হচ্ছে…" : cooldown > 0 ? `আবার পাঠান (${cooldown}s)` : sent ? "আবার OTP পাঠান" : "OTP পাঠান"}
        </Button>
      </div>
      {verified && (
        <p className="flex items-center gap-2 text-xs text-accent">
          <BadgeCheck size={14} /> +880 {localNumber} verified
        </p>
      )}
      {!verified && sent && (
        <div className="flex gap-2">
          <Input
            type="text" inputMode="numeric" maxLength={6} placeholder="6-digit code" aria-label="OTP code"
            autoComplete="one-time-code" value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); verify(); } }}
          />
          <Button type="button" variant="outline" onClick={verify} disabled={verifying || code.length !== 6}>
            {verifying ? "Checking…" : "Verify"}
          </Button>
        </div>
      )}
    </div>
  );
}