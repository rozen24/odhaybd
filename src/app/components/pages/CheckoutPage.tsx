// Checkout stepper: delivery → payment → review, with guests signing in before
// review. Supports saved addresses, mobile OTP verification, coupons, and orders.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@/lib/navigation";
import {
  ArrowRight, Banknote, Building2, Check, ChevronLeft, CreditCard, Gift, MapPin, Phone, Plus,
  LogIn, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Tag, Ticket, UserRound, Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useStore } from "../../contexts/StoreContext";
import { useAuth } from "../../contexts/AuthContext";
import { services } from "../../../services";
import { EmptyState } from "../common/EmptyState";
import { BookCover } from "../common/BookCover";
import { CONTAINER, Breadcrumbs, PanelSkeleton } from "../catalog/states";
import { useStoreSettings } from "../product/useStoreSettings";
import { COUPON_KEY, Row } from "./commerce";
import { OtpVerifier, normalizePhone, isValidBdPhone } from "../checkout/OtpVerifier";
import { formatTk } from "../../../lib/format";
import { DISTRICTS, DHAKA_CITY_AREAS, PAYMENT_METHODS, getDeliveryShippingFee } from "../../../lib/constants";
import {
  calculateEarnedRewardPoints,
  isRewardRedemptionEligible,
  maximumRedeemableRewardPoints,
  MIN_REWARD_REDEMPTION,
} from "../../../lib/rewards";
import type { Address, Book, OrderItem, PaymentMethod } from "../../../types";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { cn } from "../ui/utils";

const STEPS = [
  { id: "address", label: "Delivery", icon: MapPin },
  { id: "payment", label: "Payment", icon: CreditCard },
  { id: "review", label: "Review", icon: Check },
] as const;
const SIGN_IN_STEP = { id: "signin", label: "Sign in", icon: LogIn } as const;

const PAYMENT_ICONS: Record<PaymentMethod, LucideIcon> = {
  cod: Banknote,
  bkash: Smartphone,
  nagad: Wallet,
  rocket: Smartphone,
  sslcommerz: CreditCard,
  stripe: CreditCard,
};

const PAYMENT_LOGOS: Partial<Record<PaymentMethod, string>> = {
  bkash: "/payments/bkash.svg",
  nagad: "/payments/nagad.svg",
  rocket: "/payments/rocket.svg",
  sslcommerz: "/payments/card-networks.svg",
};

const variantOf = (b: Book, variantId?: string) => b.variants?.find((variant) => variant.id === variantId) ?? b.variants?.[0];
const priceOf = (b: Book, variantId?: string) => variantOf(b, variantId)?.flashPrice ?? variantOf(b, variantId)?.price ?? b.flashSale?.price ?? b.price;
const regularPriceOf = (b: Book, variantId?: string) => Math.max(priceOf(b, variantId), variantOf(b, variantId)?.oldPrice ?? b.oldPrice ?? priceOf(b, variantId));
const NEW = "__new";

export default function CheckoutPage() {
  const { cart, bookCache, clearCart } = useStore();
  const { user, loading: authLoading, saveAddress, signIn, signUp, refresh } = useAuth();
  const settings = useStoreSettings();
  const navigate = useNavigate();

  const saved = user?.addresses ?? [];
  const def = saved.find((a) => a.isDefault) ?? saved[0];
  const [step, setStep] = useState(0);
  const [addrChoice, setAddrChoice] = useState<string>(def?.id ?? NEW);
  const [form, setForm] = useState({
    fullName: def?.fullName ?? user?.name ?? "", 
    phone: def?.phone ?? user?.phone ?? "",
    district: def?.district ?? "Dhaka",
    area: def?.area ?? "",
    street: def?.street ?? "",
  });
  const [saveNew, setSaveNew] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  const [placing, setPlacing] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // OTP verification: the token is issued by the server for one specific phone.
  const [otpState, setOtpState] = useState<{ phone: string; token: string } | null>(null);

  // Coupon (pre-filled from cart, re-validated here against the live subtotal).
  // sessionStorage only exists in the browser, so it is read in an effect (not
  // in a useState initializer) to keep server prerendering from crashing.
  const [couponInput, setCouponInput] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [useRewardPoints, setUseRewardPoints] = useState(false);

  useEffect(() => {
    setCouponInput(sessionStorage.getItem(COUPON_KEY) ?? "");
  }, []);

  // When the user profile loads after mount, adopt the default address.
  useEffect(() => {
    if (def && addrChoice === NEW && !form.area && !form.street) setAddrChoice(def.id);
    if (user) {
      setForm((current) => ({
        ...current,
        fullName: current.fullName || user.name,
        phone: current.phone || user.phone || "",
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def?.id, user?.id]);

  const lines = cart.map((c) => ({ item: c, book: bookCache[c.bookId] })).filter((l): l is { item: typeof l.item; book: Book } => !!l.book);
  const resolving = cart.length > 0 && lines.length < cart.length;
  const subtotal = lines.reduce((s, l) => s + priceOf(l.book, l.item.variantId) * l.item.qty, 0);
  const regularSubtotal = lines.reduce((s, l) => s + regularPriceOf(l.book, l.item.variantId) * l.item.qty, 0);
  const rewardsEligible = lines.length > 0 && lines.every((l) => isRewardRedemptionEligible(l.book, l.item.variantId));
  const maxRewardPoints = rewardsEligible ? maximumRedeemableRewardPoints(user?.rewardPoints ?? 0, subtotal) : 0;
  const rewardPointsRedeemed = useRewardPoints && maxRewardPoints >= MIN_REWARD_REDEMPTION ? maxRewardPoints : 0;
  const couponDiscount = applied?.discount ?? 0;
  const discount = couponDiscount + rewardPointsRedeemed;
  const rewardPointsEarned = calculateEarnedRewardPoints(subtotal - couponDiscount - rewardPointsRedeemed);
  const savings = Math.max(0, regularSubtotal - subtotal) + discount;

  useEffect(() => {
    if (maxRewardPoints < MIN_REWARD_REDEMPTION) setUseRewardPoints(false);
  }, [maxRewardPoints]);

  const address: Omit<Address, "id" | "label" | "isDefault"> = useMemo(() => {
    if (addrChoice !== NEW) {
      const a = saved.find((x) => x.id === addrChoice);
      if (a) return { fullName: a.fullName, phone: a.phone, district: a.district, area: a.area, street: a.street };
    }
    return form;
  }, [addrChoice, saved, form]);

  // Verification is tied to the phone number: change the number or pick another
  // address and this becomes false again automatically.
  const phoneVerified = !!otpState && otpState.phone === normalizePhone(address.phone);

  const shipping = useMemo(() => {
    if (subtotal === 0) return 0;
    return getDeliveryShippingFee(address.district, address.area);
  }, [subtotal, address.district, address.area]);
  const total = Math.max(0, subtotal - discount) + shipping;

  const validateCoupon = async (code: string, silent = false) => {
    if (!code.trim()) return;
    setChecking(true);
    try {
      const res = await services.coupons.validate(code.trim(), subtotal);
      if (res.ok) {
        const c = code.trim().toUpperCase();
        setApplied({ code: c, discount: res.discount });
        sessionStorage.setItem(COUPON_KEY, c);
        if (!silent) toast.success(res.message);
      } else {
        setApplied(null);
        sessionStorage.removeItem(COUPON_KEY);
        if (!silent) toast.error(res.message); else toast.message(`Coupon not applied: ${res.message}`);
      }
    } catch (err) {
      if (!silent) toast.error(`Coupon check failed: ${(err as Error).message}`);
    } finally {
      setChecking(false);
    }
  };

  // Re-validate the carried-over coupon once the cart is resolved, and again
  // whenever the subtotal changes so the discount always matches the server.
  const lastValidated = useRef<number | null>(null);
  useEffect(() => {
    const code = applied?.code ?? sessionStorage.getItem(COUPON_KEY);
    if (!code || resolving || subtotal === 0 || lastValidated.current === subtotal) return;
    lastValidated.current = subtotal;
    validateCoupon(code, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal, resolving]);

  if (cart.length === 0) {
    return (
      <div className={cn(CONTAINER, "py-16")}>
        <EmptyState icon={ShoppingCart} title="Your cart is empty" description="Add books before checking out." action={<Button asChild><Link to="/books">Shop books</Link></Button>} />
      </div>
    );
  }

  if (authLoading) {
    return <div className={cn(CONTAINER, "py-8")}><PanelSkeleton rows={3} /></div>;
  }

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const addressValid = !!(address.fullName && isValidBdPhone(address.phone) && address.area && address.street);
  const steps = user ? STEPS : [...STEPS.slice(0, 2), SIGN_IN_STEP];
  const authenticate = async () => {
    if (!authEmail.trim() || !authPassword || (authMode === "signup" && !authName.trim())) {
      toast.error("Please fill in all sign-in details.");
      return;
    }
    if (authMode === "signup" && authPassword.length < 6) {
      toast.error("Your password must be at least 6 characters.");
      return;
    }
    setAuthSubmitting(true);
    try {
      if (authMode === "signup") {
        await signUp({ name: authName.trim(), email: authEmail.trim(), password: authPassword, role: "customer" });
        toast.success("Account created!");
      } else {
        await signIn(authEmail.trim(), authPassword);
        toast.success("Welcome back!");
      }
    } catch (err) {
      toast.error(`${authMode === "signup" ? "Sign-up" : "Sign-in"} failed: ${(err as Error).message}`);
    } finally {
      setAuthSubmitting(false);
    }
  };
  const submitAuthOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void authenticate();
    }
  };

  const next = () => {
    if (step === 0 && !addressValid) { toast.error("Please fill in all delivery details with a valid mobile number."); return; }
    if (step === 0 && !phoneVerified) { toast.error("Please verify your mobile number first."); return; }
    setStep((s) => Math.min(2, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error("Please sign in before placing your order.");
      return;
    }
    if (step < 2) { next(); return; }
    if (!addressValid) {
      toast.error("Please fill in all delivery details with a valid mobile number.");
      setStep(0);
      return;
    }
    if (!phoneVerified || !otpState) {
      toast.error("Please verify your mobile number first.");
      setStep(0);
      return;
    }
    setPlacing(true);
    const orderAddress: Address = { id: "addr", label: "Shipping", isDefault: true, ...address };
    const items: OrderItem[] = lines.map((l) => ({
      bookId: l.book.id, variantId: l.item.variantId, variantName: variantOf(l.book, l.item.variantId)?.name,
      title: l.book.title, coverUrl: l.book.coverUrl,
      price: priceOf(l.book, l.item.variantId), quantity: l.item.qty,
    }));
    try {
      if (addrChoice === NEW && saveNew) {
        await saveAddress({ id: `addr_${Date.now()}`, label: "Home", isDefault: saved.length === 0, ...form }).catch((err) => console.error("Save address failed:", err));
      }
      const order = await services.orders.create({
        userId: user.id, items, subtotal, shipping, discount, total,
        ...(applied ? { couponCode: applied.code } : {}),
        rewardPointsRedeemed,
        paymentMethod: payment, address: orderAddress,
        otpToken: otpState.token, // the server must re-verify this token against address.phone
      });
      await refresh();
      clearCart();
      sessionStorage.removeItem(COUPON_KEY);
      toast.success("Order placed successfully!");
      navigate(`/order/${order.id}`);
    } catch (err) {
      toast.error(`Could not place order: ${(err as Error).message}`);
    } finally {
      setPlacing(false);
    }
  };

  const payLabel = PAYMENT_METHODS.find((m) => m.id === payment)?.label ?? payment;

  return (
    <form onSubmit={placeOrder} className={cn(CONTAINER, "py-8")}>
      <Breadcrumbs items={[{ label: "Cart", to: "/cart" }, { label: "Checkout" }]} className="mb-4" />
      <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Checkout</h1>

      {/* Stepper */}
      <ol className="mb-8 mt-6 flex items-center gap-2 sm:gap-4" aria-label="Checkout steps">
        {steps.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li key={s.id} className="flex flex-1 items-center gap-2 sm:gap-4 last:flex-none">
              <button
                type="button"
                disabled={i > step}
                onClick={() => setStep(i)}
                aria-current={active ? "step" : undefined}
                className="flex items-center gap-2 disabled:cursor-default"
              >
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors", done ? "border-accent bg-accent text-accent-foreground" : active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground")}>
                  {done ? <Check size={15} /> : i + 1}
                </span>
                <span className={cn("hidden text-sm sm:inline", active ? "font-semibold" : "text-muted-foreground")}>{s.label}</span>
              </button>
              {i < steps.length - 1 && <span className={cn("h-px flex-1", done ? "bg-accent" : "bg-border")} />}
            </li>
          );
        })}
      </ol>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {step === 0 && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><MapPin size={19} /></span>
                <div>
                  <h2 className="font-display text-xl font-semibold">Delivery address</h2>
                  <p className="text-sm text-muted-foreground">Where should we deliver your books?</p>
                </div>
              </div>
              {saved.length > 0 && (
                <div className="mb-5 mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Saved addresses">
                  {saved.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={addrChoice === a.id}
                      onClick={() => setAddrChoice(a.id)}
                      className={cn("rounded-xl border p-4 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40", addrChoice === a.id ? "border-primary bg-primary/5" : "border-border hover:border-foreground/30")}
                    >
                      <span className="flex items-center justify-between font-medium">
                        <span className="flex items-center gap-2"><MapPin size={15} className="text-primary" />{a.label}</span>
                        {a.isDefault && <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">Default</span>}
                      </span>
                      <span className="mt-2 flex items-center gap-2"><UserRound size={14} className="text-muted-foreground" />{a.fullName}<Phone size={13} className="ml-1 text-muted-foreground" />{a.phone}</span>
                      <span className="mt-1 flex items-start gap-2 text-muted-foreground"><Building2 size={14} className="mt-0.5 shrink-0" />{a.street}, {a.area}, {a.district}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={addrChoice === NEW}
                    onClick={() => setAddrChoice(NEW)}
                    className={cn("flex items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-sm transition-colors", addrChoice === NEW ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:text-foreground")}
                  >
                    <Plus size={15} /> Use a new address
                  </button>
                </div>
              )}
              {addrChoice === NEW && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Phone number" id="co-phone" icon={Phone}>
                      <OtpVerifier
                        id="co-phone"
                        phone={address.phone}
                        verified={phoneVerified}
                        onVerified={(token) => setOtpState({ phone: normalizePhone(address.phone), token })}
                        onPhoneChange={(phone) => set("phone", phone)}
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label="Full name" id="co-name" icon={UserRound}><Input id="co-name" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} required autoComplete="name" /></Field>
                  </div>
                  <Field label="District" id="co-district" icon={MapPin}>
                    <Select value={form.district} onValueChange={(v) => {
                      set("district", v);
                      set("area", "");
                    }}>
                      <SelectTrigger id="co-district"><SelectValue /></SelectTrigger>
                      <SelectContent>{DISTRICTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  {form.district === "Dhaka" ? (
                    <Field label="Area / Thana" id="co-area" icon={Building2}>
                      <Select value={form.area} onValueChange={(v) => set("area", v)}>
                        <SelectTrigger id="co-area"><SelectValue placeholder="Select your thana" /></SelectTrigger>
                        <SelectContent>
                          {DHAKA_CITY_AREAS.map((area) => <SelectItem key={area} value={area}>{area}</SelectItem>)}
                          <SelectItem value="Other Dhaka Area">Other area in Dhaka</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : (
                    <Field label="Area / Thana" id="co-area" icon={Building2}><Input id="co-area" value={form.area} onChange={(e) => set("area", e.target.value)} required /></Field>
                  )}
                  <div className="sm:col-span-2"><Field label="Street address" id="co-street" icon={MapPin}><Input id="co-street" value={form.street} onChange={(e) => set("street", e.target.value)} required autoComplete="street-address" /></Field></div>
                  {user && (
                    <label className="flex items-center gap-2 text-sm sm:col-span-2">
                      <Checkbox checked={saveNew} onCheckedChange={(v) => setSaveNew(!!v)} /> Save this address to my account
                    </label>
                  )}
                </div>
              )}

              {addrChoice !== NEW && <div className="mt-5">
                <p className="mb-2 text-sm font-medium">Verify your mobile number</p>
                <OtpVerifier
                  phone={address.phone}
                  verified={phoneVerified}
                  onVerified={(token) => setOtpState({ phone: normalizePhone(address.phone), token })}
                />
              </div>}

              <p className="mt-5 text-xs text-muted-foreground">{settings.deliveryEstimate}. Inside Dhaka City: ৳60. Outside Dhaka City: ৳120. Outside Dhaka District: ৳180.</p>
            </section>
          )}

          {step === 1 && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><CreditCard size={19} /></span>
                <div>
                  <h2 className="font-display text-xl font-semibold">Payment method</h2>
                  <p className="text-sm text-muted-foreground">Choose how you would like to pay.</p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
                {PAYMENT_METHODS.map((m) => {
                  const Icon = PAYMENT_ICONS[m.id];
                  const logo = PAYMENT_LOGOS[m.id];
                  const selected = payment === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setPayment(m.id)}
                      className={cn("flex items-center gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40", selected ? "border-primary bg-primary/5 shadow-sm" : "border-border hover:border-foreground/30")}
                    >
                      <span className={cn("flex h-11 shrink-0 items-center justify-center rounded-lg", logo ? cn("border border-border bg-white px-2", m.id === "sslcommerz" ? "w-36" : "w-24") : cn("w-11", selected ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"))}>
                        {logo ? <img src={logo} alt={`${m.label} logo`} className="max-h-8 w-full object-contain" /> : <Icon size={20} aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{m.label}</span>
                        <span className="text-xs text-muted-foreground">{m.hint}</span>
                      </span>
                      <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-primary" : "border-muted-foreground/40")}>
                        {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {payment !== "cod" && (
                <p className="mt-4 rounded-md bg-secondary p-3 text-xs text-muted-foreground">
                  This is a demonstration store — online payments are simulated and no real transaction or card data is processed.
                </p>
              )}
            </section>
          )}

          {step === 2 && !user && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><LogIn size={19} /></span>
                <div>
                  <h2 className="font-display text-xl font-semibold">{authMode === "signin" ? "Sign in to place your order" : "Create your account"}</h2>
                  <p className="text-sm text-muted-foreground">Your delivery and payment details will be kept while you sign in.</p>
                </div>
              </div>
              <div className="mb-5 flex gap-2">
                <Button type="button" variant={authMode === "signin" ? "default" : "outline"} onClick={() => setAuthMode("signin")} disabled={authSubmitting}>Sign in</Button>
                <Button type="button" variant={authMode === "signup" ? "default" : "outline"} onClick={() => setAuthMode("signup")} disabled={authSubmitting}>Create account</Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {authMode === "signup" && (
                  <Field label="Full name" id="checkout-auth-name" icon={UserRound}>
                    <Input id="checkout-auth-name" autoComplete="name" value={authName} onChange={(e) => setAuthName(e.target.value)} />
                  </Field>
                )}
                <Field label="Email" id="checkout-auth-email" icon={UserRound}>
                  <Input id="checkout-auth-email" type="email" autoComplete="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} onKeyDown={submitAuthOnEnter} />
                </Field>
                <Field label="Password" id="checkout-auth-password" icon={ShieldCheck}>
                  <Input
                    id="checkout-auth-password"
                    type="password"
                    autoComplete={authMode === "signin" ? "current-password" : "new-password"}
                    minLength={authMode === "signup" ? 6 : undefined}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    onKeyDown={submitAuthOnEnter}
                  />
                </Field>
              </div>
              <Button type="button" size="lg" className="mt-5 w-full sm:w-auto" onClick={authenticate} disabled={authSubmitting}>
                {authSubmitting ? "Please wait…" : authMode === "signin" ? "Sign in and continue" : "Create account and continue"}
              </Button>
            </section>
          )}

          {step === 2 && !!user && (
            <section className="space-y-4">
              <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
                <div className="flex items-start justify-between">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><MapPin size={17} className="text-primary" />Deliver to</h2>
                  <button type="button" onClick={() => setStep(0)} className="text-sm text-primary hover:underline">Change</button>
                </div>
                <p className="mt-3 flex items-center gap-2 text-sm"><UserRound size={14} className="text-muted-foreground" />{address.fullName}<Phone size={13} className="ml-1 text-muted-foreground" />{address.phone}</p>
                <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground"><Building2 size={14} className="mt-0.5 shrink-0" />{address.street}, {address.area}, {address.district}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
                <div className="flex items-start justify-between">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><CreditCard size={17} className="text-primary" />Payment</h2>
                  <button type="button" onClick={() => setStep(1)} className="text-sm text-primary hover:underline">Change</button>
                </div>
                <p className="mt-2 text-sm">{payLabel}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
                <h2 className="mb-4 font-display text-lg font-semibold">Items ({lines.length})</h2>
                <ul className="divide-y divide-border">
                  {lines.map(({ item, book }) => (
                    <li key={`${item.bookId}:${item.variantId ?? ""}`} className="flex items-center gap-3 py-3">
                      <div className="h-16 w-11 shrink-0 overflow-hidden rounded-[3px] shadow-sm"><BookCover title={book.title} coverUrl={book.coverUrl} /></div>
                      <div className="min-w-0 flex-1"><p className="line-clamp-1 text-sm font-medium">{book.title}</p><p className="text-xs tabular-nums text-muted-foreground">{item.qty} × {formatTk(priceOf(book, item.variantId))}</p></div>
                      <span className="text-sm tabular-nums">{formatTk(priceOf(book, item.variantId) * item.qty)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          <div className="flex items-center justify-between">
            {step > 0 ? (
              <Button type="button" variant="ghost" className="gap-1" onClick={() => setStep((s) => s - 1)}><ChevronLeft size={16} /> Back</Button>
            ) : <Button asChild variant="ghost" className="gap-1"><Link to="/cart"><ChevronLeft size={16} /> Back to cart</Link></Button>}
            {step < 2 && <Button type="button" size="lg" onClick={next}>Continue to {steps[step + 1].label.toLowerCase()}</Button>}
          </div>
        </div>

        <div className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-xl font-semibold">Your order summary</h2>
            {resolving && lines.length === 0 ? <PanelSkeleton rows={2} className="mt-4" /> : (
              <ul className="mt-4 max-h-64 space-y-3 overflow-y-auto">
                {lines.map(({ item, book }) => (
                  <li key={`${item.bookId}:${item.variantId ?? ""}`} className="flex items-center gap-3">
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-[3px] shadow-sm"><BookCover title={book.title} coverUrl={book.coverUrl} /></div>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm">{book.title}</p><p className="text-xs text-muted-foreground">{variantOf(book, item.variantId)?.name ?? "Paperback (Premium)"} · Qty {item.qty}</p></div>
                    <span className="text-sm tabular-nums">{formatTk(priceOf(book, item.variantId) * item.qty)}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 rounded-md border border-accent/30 bg-accent/5 p-3">
              <div className="flex items-center gap-2 text-sm font-medium text-accent">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/10"><Gift size={15} /></span>
                {user ? `আপনি অর্জন করবেন ${rewardPointsEarned} পয়েন্ট` : `পয়েন্ট অর্জন করতে সাইন ইন করুন`}
              </div>
              <p className="mt-1 pl-9 text-xs text-muted-foreground">Earn 2 points per ৳100 spent. Points expire after 12 months without activity.</p>
            </div>

            {user && (
              <div className="mt-3 rounded-md border border-border p-3">
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={useRewardPoints && maxRewardPoints >= MIN_REWARD_REDEMPTION}
                    onCheckedChange={(checked) => setUseRewardPoints(!!checked)}
                    disabled={maxRewardPoints < MIN_REWARD_REDEMPTION}
                  />
                  <span>
                    <span className="block font-medium">Use reward points</span>
                    <span className="text-xs text-muted-foreground">
                      {rewardsEligible
                        ? `${user.rewardPoints} available · use up to ${maxRewardPoints} points (30% of subtotal)`
                        : "Points cannot be used on flash-sale items or books discounted by 30% or more."}
                    </span>
                  </span>
                </label>
                {rewardsEligible && maxRewardPoints < MIN_REWARD_REDEMPTION && user.rewardPoints >= MIN_REWARD_REDEMPTION && (
                  <p className="mt-2 pl-6 text-xs text-muted-foreground">The order subtotal is too low to redeem the minimum 50 points.</p>
                )}
              </div>
            )}

            <div className="mt-4 border-t border-border pt-4">
              <label htmlFor="co-coupon" className="coupon-label mb-2 flex items-center gap-2 text-sm font-semibold">
                <span className="coupon-icon" aria-hidden="true">
                  <Ticket size={16} className="coupon-ticket" />
                  <Sparkles size={10} className="coupon-spark coupon-spark-1" />
                  <Sparkles size={8} className="coupon-spark coupon-spark-2" />
                </span>
                Have a coupon code?
              </label>
              {applied ? (
                <div className="flex items-center justify-between rounded-md border border-accent/30 bg-accent/5 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 text-accent"><Tag size={14} /> {applied.code}</span>
                  <button type="button" onClick={() => { setApplied(null); setCouponInput(""); sessionStorage.removeItem(COUPON_KEY); }} className="text-xs text-muted-foreground hover:text-foreground">Remove</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input id="co-coupon" placeholder="Coupon code" aria-label="Coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); validateCoupon(couponInput); } }} />
                  <Button type="button" variant="outline" disabled={checking} onClick={() => validateCoupon(couponInput)}>{checking ? "…" : "Apply"}</Button>
                </div>
              )}
            </div>

            <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
              <Row label="Subtotal" value={formatTk(subtotal)} />
              {applied && <Row label={`Coupon (${applied.code})`} value={`- ${formatTk(couponDiscount)}`} tone="primary" />}
              {rewardPointsRedeemed > 0 && <Row label={`Reward points (${rewardPointsRedeemed})`} value={`- ${formatTk(rewardPointsRedeemed)}`} tone="primary" />}
              <Row label={`Delivery and Website Service Charge (${address.district})`} value={shipping === 0 ? "Free" : formatTk(shipping)} />
              <Row label="Total" value={formatTk(total)} />
            </dl>
            <p className="mt-3 text-center text-xs font-medium text-accent">You are saving {formatTk(savings)}</p>
            <div className="payable-card mt-3 flex items-center justify-between rounded-lg border-2 border-primary bg-primary/5 px-3 py-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-primary">Total payable</span>
              <span className="font-display text-xl font-bold tabular-nums text-primary">{formatTk(total)}</span>
            </div>

            {!phoneVerified && (
              <p className="mt-4 text-center text-sm text-destructive">Please verify your mobile number first</p>
            )}
            {step === 2 && user ? (
              <Button type="submit" size="lg" className="cta-pulse mt-5 w-full gap-2" disabled={placing || resolving || !phoneVerified}>
                {placing ? "অর্ডার করা হচ্ছে…" : (
                  <>
                    <ShoppingCart size={18} className="cta-icon" />
                    অর্ডার নিশ্চিত করুন · {formatTk(total)}
                    <ArrowRight size={18} className="cta-arrow" />
                  </>
                )}
              </Button>
            ) : step < 2 ? (
              <Button type="button" size="lg" className="cta-pulse mt-5 w-full gap-2" onClick={next}>
                <ShoppingCart size={18} className="cta-icon" />
                অর্ডার নিশ্চিত করুন · {formatTk(total)}
                <ArrowRight size={18} className="cta-arrow" />
              </Button>
            ) : <p className="mt-5 text-center text-sm text-muted-foreground">Sign in to continue and place your order.</p>}
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck size={13} className="text-accent" /> Your details are sent securely</p>
          </div>
        </div>
      </div>
    </form>
  );
}

function Field({ label, id, icon: Icon, children }: { label: string; id: string; icon: LucideIcon; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id} className="flex items-center gap-1.5"><Icon size={14} className="text-muted-foreground" />{label}</Label>{children}</div>;
}