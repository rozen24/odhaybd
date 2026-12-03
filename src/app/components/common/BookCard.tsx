// The primary catalogue card. Used in grids and (compact) in rails. Wires up
// add-to-cart, wishlist, compare and quick-view against the store context.
//
// Hover animations are plain CSS, injected once into <head> by this file:
//  - card lifts 4px
//  - cover image zooms in very slowly (1.18x over 1.6s)
//  - wishlist / compare icons slide in from the right
//  - quick view + qty stepper / add to cart drop in from the top, centered
//  - desktop: red pill buttons, black on hover
//  - touch: eye circle + (qty / cart) pill pinned bottom-right

import { useState } from "react";
import { Link } from "@/lib/navigation";
import { Eye, Heart, Shuffle, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { BookCover } from "./BookCover";
import { PriceTag } from "./PriceTag";
import { RatingStars } from "./RatingStars";
import { useStore } from "../../contexts/StoreContext";
import { useCatalog } from "../../contexts/CatalogContext";
import { useQuickView } from "../../contexts/QuickViewContext";
import { discountPercent, formatTk } from "../../../lib/format";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { cn } from "../ui/utils";
import type { Book } from "../../../types";

const MAX_QTY = 10;

// 16-point starburst outline used to clip the discount badge.
const BURST_CLIP = (() => {
  const points = 16;
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 50 : 42;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%`);
  }
  return `polygon(${pts.join(",")})`;
})();

const BOOK_CARD_CSS = `
/* Card lift */
.book-card { transition: transform 0.3s ease; }
.book-card:hover { transform: translateY(-4px); }

/* Cover frame (spine highlight + shadow that grows on hover) */
.book-card .book-card__cover {
  box-shadow:
    inset 4px 0 6px -4px rgb(0 0 0 / 0.35),
    0 0 0 1px rgb(0 0 0 / 0.1);
  transition: box-shadow 0.3s ease;
}
.book-card:hover .book-card__cover {
  box-shadow:
    inset 4px 0 6px -4px rgb(0 0 0 / 0.35),
    0 12px 24px -12px rgb(0 0 0 / 0.45),
    0 0 0 1px rgb(0 0 0 / 0.1);
}

/* Cover image: very slow, bigger zoom */
.book-card .book-card__img {
  display: block;
  width: 100%;
  height: 100%;
  transform: scale(1);
  transform-origin: center;
  transition: transform 1.6s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.book-card:hover .book-card__img { transform: scale(1.18); }

/* Icon buttons: slide in from the right */
.book-card .book-card__actions { pointer-events: none; }
.book-card:hover .book-card__actions,
.book-card:focus-within .book-card__actions { pointer-events: auto; }

.book-card .book-card__icon-btn {
  opacity: 0;
  transform: translateX(10px);
  transition: opacity 0.25s ease, transform 0.25s ease, background-color 0.2s ease, color 0.2s ease;
}
.book-card:hover .book-card__icon-btn,
.book-card:focus-within .book-card__icon-btn {
  opacity: 1;
  transform: translateX(0);
}
.book-card:hover .book-card__actions > :nth-child(2) .book-card__icon-btn { transition-delay: 50ms; }
.book-card:hover .book-card__icon-btn:hover { transform: scale(1.08); transition-delay: 0ms; }
.book-card:hover .book-card__icon-btn:active { transform: scale(0.95); }

/* CTA group: centered, each button drops in from the top */
.book-card .book-card__cta { pointer-events: none; }
.book-card .book-card__cta > * {
  opacity: 0;
  pointer-events: none;
  transform: translateY(-18px);
  transition: opacity 0.4s ease, transform 0.4s ease, background-color 0.2s ease;
}
.book-card:hover .book-card__cta > *,
.book-card:focus-within .book-card__cta > * {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}
/* Stagger: Quick view first, then the qty / Add to cart pill */
.book-card:hover .book-card__cta > :nth-child(2),
.book-card:focus-within .book-card__cta > :nth-child(2) { transition-delay: 90ms; }

/* Label <-> icon swap used by Quick view and Add to cart */
.book-card__swap { position: relative; overflow: hidden; }
.book-card__swap-label,
.book-card__swap-icon { transition: opacity 0.25s ease, transform 0.25s ease; }
.book-card__swap-label { display: block; transform: translateY(0); }
.book-card__swap-icon {
  position: absolute;
  top: 50%;
  left: 50%;
  opacity: 0;
  transform: translate(-50%, 100%);
}
.book-card__swap:hover .book-card__swap-label,
.book-card__swap:focus-visible .book-card__swap-label { opacity: 0; transform: translateY(-100%); }
.book-card__swap:hover .book-card__swap-icon,
.book-card__swap:focus-visible .book-card__swap-icon { opacity: 1; transform: translate(-50%, -50%); }

/* Touch screens: no hover, so everything is visible, icon-only, bottom-right:
   eye circle on top, then a (- qty + cart) pill underneath. */
@media (hover: none) {
  .book-card .book-card__icon-btn { opacity: 1; transform: none; }
  .book-card .book-card__actions { pointer-events: auto; }

  .book-card .book-card__cta {
    align-items: flex-end;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0 0.5rem 0.5rem;
  }
  .book-card .book-card__cta > * { opacity: 1; transform: none; pointer-events: auto; }

  /* Smaller controls on phones */
  .book-card .book-card__seg { height: 2.25rem; }
  .book-card .book-card__step { width: 1.75rem; }

  /* Quick view becomes a round eye button */
  .book-card .book-card__quick { width: 2.25rem; padding: 0; }

  /* Pill hugs its content instead of stretching */
  .book-card .book-card__add-pill { width: auto; max-width: none; }

  /* Add to cart becomes a cart icon segment */
  .book-card .book-card__add-btn { flex: none; width: 2.5rem; padding: 0; }

  /* Icons only, no text labels */
  .book-card .book-card__swap-label { display: none; }
  .book-card .book-card__swap-icon { opacity: 1; transform: translate(-50%, -50%); }
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .book-card,
  .book-card .book-card__cover,
  .book-card .book-card__img,
  .book-card .book-card__icon-btn,
  .book-card .book-card__cta > *,
  .book-card__swap-label,
  .book-card__swap-icon { transition: none !important; }
  .book-card:hover { transform: none; }
  .book-card:hover .book-card__img { transform: none; }
}
`;

// Inject once (and refresh on hot reload) so no separate CSS file is needed.
if (typeof document !== "undefined") {
  let styleEl = document.getElementById("book-card-styles") as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "book-card-styles";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = BOOK_CARD_CSS;
}

export function BookCard({
  book, compact = false, className, priceOverride, badge, stockNote, disableAdd = false, showDetails = false, removeFromWishlist = false,
}: {
  book: Book;
  compact?: boolean;
  className?: string;
  /** Replace the displayed price (e.g. a Quick Deal price). */
  priceOverride?: { price: number; oldPrice: number };
  /** Extra ribbon label (e.g. "Buy 1 Get 1"). */
  badge?: string;
  /** Small stock line under the price (e.g. "Only 3 left"). */
  stockNote?: string;
  /** Force the add-to-cart button disabled. */
  disableAdd?: boolean;
  /** Show a "View details" link under the add button. */
  showDetails?: boolean;
  /** Show a remove icon instead of the wishlist toggle. */
  removeFromWishlist?: boolean;
}) {
  const { addToCart, toggleWishlist, inWishlist, toggleCompare, inCompare } = useStore();
  const { authorById } = useCatalog();
  const quickView = useQuickView();
  const [qty, setQty] = useState(1);

  const authorName = book.authorIds.map((id) => authorById(id)?.name).filter(Boolean).join(", ");

  // Use the first in-stock format so the card price matches what Add to cart adds.
  const variants = book.variants ?? [];
  const activeVariant = variants.find((v) => v.stock > 0) ?? variants[0];
  const stock = activeVariant?.stock ?? book.stock;
  const outOfStock = variants.length ? variants.every((v) => v.stock <= 0) : book.stock <= 0;
  const addDisabled = outOfStock || disableAdd;
  const maxQty = Math.max(1, Math.min(stock, MAX_QTY));
  const safeQty = Math.min(qty, maxQty);

  const price = priceOverride?.price ?? activeVariant?.flashPrice ?? activeVariant?.price ?? book.flashSale?.price ?? book.price;
  const oldPrice = priceOverride?.oldPrice ?? (activeVariant ? activeVariant.oldPrice : book.oldPrice) ?? 0;
  const pct = discountPercent(price, oldPrice);
  const savingsAmt = oldPrice && pct > 0 ? oldPrice - price : 0;
  const wished = inWishlist(book.id);
  const compared = inCompare(book.id);

  // Discount badge + at most two label ribbons, so the cover never gets crowded.
  const tags: { label: string; cls: string }[] = [];
  if (badge) tags.push({ label: badge, cls: "bg-accent text-accent-foreground" });
  if ((book.flashSale || activeVariant?.flashPrice) && !priceOverride) tags.push({ label: "Flash", cls: "bg-foreground text-background" });
  if (book.isBestseller) tags.push({ label: "Bestseller", cls: "bg-accent text-accent-foreground" });
  else if (book.isNewArrival) tags.push({ label: "New", cls: "bg-card text-foreground" });

  return (
    <TooltipProvider delayDuration={300}>
      <div className={cn("book-card group flex h-full flex-col", !compact && "book-card--full", className)}>
        <div className="book-card__cover relative mb-3 aspect-[2/3] overflow-hidden rounded-[3px] bg-muted">
          <Link
            to={`/book/${book.slug}`}
            className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            aria-label={book.title}
          >
            <div className="book-card__img">
              <BookCover title={book.title} author={authorName} coverUrl={book.coverUrl} />
            </div>
          </Link>

          {/* Ribbons */}
          <div className="pointer-events-none absolute left-0 top-2 flex flex-col items-start gap-1">
            {pct > 0 && (
              <span
                className={cn(
                  "ml-2 flex flex-col items-center justify-center bg-primary leading-none text-primary-foreground",
                  compact ? "h-10 w-10" : "h-12 w-12",
                )}
                style={{ clipPath: BURST_CLIP }}
                aria-label={`${pct}% off`}
              >
                <span className={cn("font-extrabold tabular-nums", compact ? "text-[11px]" : "text-[13px]")}>
                  {String(pct).padStart(2, "0")}%
                </span>
                <span className={cn("mt-0.5 font-bold tracking-wide", compact ? "text-[8px]" : "text-[9px]")}>OFF</span>
              </span>
            )}
            {tags.slice(0, 2).map((t) => (
              <span key={t.label} className={cn("rounded-r px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide", t.cls)}>{t.label}</span>
            ))}
          </div>

          {outOfStock && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60">
              <span className="rounded bg-foreground/85 px-3 py-1 text-xs font-medium text-background">Out of stock</span>
            </div>
          )}

          {/* Wishlist + compare */}
          <div className="book-card__actions absolute right-2 top-2 flex flex-col gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <IconBtn
                  label={removeFromWishlist || wished ? "Remove from wishlist" : "Add to wishlist"}
                  active={wished}
                  onClick={() => toggleWishlist(book)}
                >
                  {removeFromWishlist ? <Trash2 size={17} /> : <Heart size={17} fill={wished ? "currentColor" : "none"} />}
                </IconBtn>
              </TooltipTrigger>
              <TooltipContent side="left">{removeFromWishlist || wished ? "Remove from wishlist" : "Add to wishlist"}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <IconBtn label={compared ? "Remove from compare" : "Compare"} active={compared} onClick={() => toggleCompare(book)}>
                  <Shuffle size={17} />
                </IconBtn>
              </TooltipTrigger>
              <TooltipContent side="left">{compared ? "Remove from compare" : "Compare"}</TooltipContent>
            </Tooltip>
          </div>

          {/* Centered CTA group (desktop) / bottom-right icons (touch) */}
          <div className="book-card__cta absolute inset-0 flex flex-col items-center justify-center gap-3 px-2">
            <button
              type="button"
              aria-label="Quick view"
              onClick={() => quickView.open(book)}
              className="book-card__swap book-card__quick book-card__seg flex h-10 items-center justify-center rounded-full bg-primary px-8 text-sm font-semibold text-primary-foreground shadow-lg hover:bg-black active:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <span className="book-card__swap-label whitespace-nowrap">Quick view</span>
              <Eye className="book-card__swap-icon" size={18} />
            </button>

            {!addDisabled && (
              <div className="book-card__add-pill flex w-full max-w-[220px] items-stretch divide-x divide-black/25 overflow-hidden rounded-full bg-primary text-primary-foreground shadow-lg">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={safeQty <= 1}
                  onClick={() => setQty(Math.max(1, safeQty - 1))}
                  className="book-card__seg book-card__step flex h-10 w-9 shrink-0 items-center justify-center transition-colors hover:bg-black active:bg-black disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Minus size={14} />
                </button>
                <span
                  className="book-card__seg book-card__step flex h-10 w-9 shrink-0 items-center justify-center text-sm font-semibold tabular-nums"
                  aria-live="polite"
                >
                  {safeQty}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={safeQty >= maxQty}
                  onClick={() => setQty(Math.min(maxQty, safeQty + 1))}
                  className="book-card__seg book-card__step flex h-10 w-9 shrink-0 items-center justify-center transition-colors hover:bg-black active:bg-black disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Add to cart"
                  onClick={() => { addToCart(book, safeQty, activeVariant); setQty(1); }}
                  className="book-card__swap book-card__add-btn book-card__seg flex h-10 flex-1 items-center justify-center px-4 text-sm font-semibold transition-colors hover:bg-black active:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
                >
                  <span className="book-card__swap-label whitespace-nowrap">Add to cart</span>
                  <ShoppingCart className="book-card__swap-icon" size={17} />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col">
          <Link to={`/book/${book.slug}`} className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
            <h3
              className={cn(
                "font-sans font-medium leading-snug line-clamp-2 transition-colors duration-300 ease-out group-hover:text-primary",
                compact ? "text-sm" : "text-[15px]",
              )}
            >
              {book.title}
            </h3>
          </Link>
          {authorName && <p className="mt-0.5 truncate text-xs text-muted-foreground">{authorName}</p>}
          {book.ratingCount > 0 && (
            <div className="mt-1.5">
              <RatingStars value={book.ratingAvg} count={compact ? undefined : book.ratingCount} size={12} />
            </div>
          )}
          <div className="mt-1.5 lining-nums">
            <PriceTag price={price} oldPrice={oldPrice} size={compact ? "sm" : "md"} hideDiscount />
          </div>
          {savingsAmt > 0 && (
            <p className={cn("mt-0.5 font-medium tabular-nums text-accent", compact ? "text-[10px]" : "text-xs")}>
              Save {formatTk(savingsAmt)} ({pct}% off)
            </p>
          )}
          {stockNote && <p className={cn("mt-1 text-xs", outOfStock ? "text-destructive" : "text-accent")}>{stockNote}</p>}

          {!compact && (
            <div className="mt-auto pt-3">
              <Button
                size="sm"
                className="w-full gap-2 transition-colors duration-200 ease-out active:scale-[0.98]"
                disabled={addDisabled}
                onClick={() => addToCart(book, 1, activeVariant)}
              >
                <ShoppingCart size={15} />
                {addDisabled ? "Out of stock" : "Add to cart"}
              </Button>
              {showDetails && (
                <Button asChild size="sm" variant="ghost" className="mt-1 w-full transition-colors duration-200 ease-out">
                  <Link to={`/book/${book.slug}`}>View details</Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

// One round action button. It spreads the remaining props onto the <button> so
// the Tooltip (which injects its own handlers and ref through `asChild`) can
// actually attach to it. Hover/fade animation lives in the injected CSS.
function IconBtn({
  children, label, active, onClick, className, ...rest
}: Omit<React.ComponentProps<"button">, "onClick"> & {
  label: string;
  active?: boolean;
  onClick: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "book-card__icon-btn flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-primary",
        // Soft shadow on the glyph only (no chip), so it stays visible on any cover.
        "[filter:drop-shadow(0_1px_2px_rgb(0_0_0/0.35))]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        className,
      )}
    >
      {children}
    </button>
  );
}