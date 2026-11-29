// Renders the quick-view preview modal driven by QuickViewContext.

import { useEffect, useState } from "react";
import { Link, useNavigate } from "@/lib/navigation";
import { ArrowRight, GitCompare, Heart, Minus, Plus, Share2, ShoppingCart, Zap } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "../ui/dialog";
import { Button } from "../ui/button";
import { RatingStars } from "./RatingStars";
import { useQuickView } from "../../contexts/QuickViewContext";
import { useStore } from "../../contexts/StoreContext";
import { useCatalog } from "../../contexts/CatalogContext";
import { discountPercent, formatDate, formatTk } from "../../../lib/format";
import type { ProductVariant } from "../../../types";
import { cn } from "../ui/utils";
import { ProductImageZoom } from "../product/ProductImageZoom";

const MAX_QTY = 10;
const keyOf = (v: ProductVariant) => v.id ?? v.name;

export function QuickViewModal() {
  const { book, close } = useQuickView();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, inWishlist, toggleCompare, inCompare } = useStore();
  const { authorById, publisherById } = useCatalog();
  const [variantKey, setVariantKey] = useState("");
  const [qty, setQty] = useState(1);

  // Reset when a different book is opened; pre-select the first in-stock format.
  useEffect(() => {
    if (!book) return;
    const first = book.variants?.find((v) => v.stock > 0) ?? book.variants?.[0];
    setVariantKey(first ? keyOf(first) : "");
    setQty(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id]);

  if (!book) return null;

  const authorName = book.authorIds.map((id) => authorById(id)?.name).filter(Boolean).join(", ");
  const publisher = publisherById(book.publisherId)?.name;

  const variants = book.variants ?? [];
  const variant = variants.find((v) => keyOf(v) === variantKey) ?? variants[0];
  const price = variant?.flashPrice ?? variant?.price ?? book.flashSale?.price ?? book.price;
  const oldPrice = (variant ? variant.oldPrice : book.oldPrice) ?? 0;
  const stock = variant?.stock ?? book.stock;
  const savings = oldPrice > price ? oldPrice - price : 0;
  const discount = discountPercent(price, oldPrice);
  const outOfStock = stock <= 0;
  const lowStock = !outOfStock && stock <= 5;
  const maxQty = Math.max(1, Math.min(stock, MAX_QTY));
  const safeQty = Math.min(qty, maxQty);
  const wished = inWishlist(book.id);
  const compared = inCompare(book.id);

  const flashEndsAt =
    book.flashSale && (variant ? variant.flashPrice != null : true) && new Date(book.flashSale.endsAt).getTime() > Date.now()
      ? book.flashSale.endsAt
      : undefined;

  const add = () => { addToCart(book, safeQty, variant); close(); };
  const buyNow = () => { addToCart(book, safeQty, variant); close(); navigate("/checkout"); };
  const share = async () => {
    const url = `${window.location.origin}/book/${book.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: book.title, url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copied to clipboard"); }
    } catch { /* cancelled */ }
  };

  const ghost = "flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";

  return (
    <Dialog open={!!book} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] gap-0 overflow-hidden p-0 sm:max-w-3xl lg:max-w-4xl">
        {/* Mobile: whole modal scrolls. sm+: each column manages its own height. */}
        <div className="grid max-h-[90dvh] overflow-y-auto sm:grid-cols-[2fr_3fr] sm:overflow-hidden">
          {/* Cover */}
          <div className="flex items-center justify-center bg-secondary/60 p-6 sm:p-8">
            <ProductImageZoom
              title={book.title}
              author={authorName}
              coverUrl={book.coverUrl}
              className="aspect-[2/3] w-full max-w-[220px] rounded-md shadow-lg ring-1 ring-black/5 sm:max-w-[280px]"
            />
          </div>

          {/* Details */}
          <div className="flex min-h-0 flex-col sm:max-h-[90dvh]">
            <div className="flex-1 sm:overflow-y-auto p-6 pb-4">
              <DialogTitle className="pr-8 font-display text-2xl font-semibold leading-tight tracking-tight">{book.title}</DialogTitle>
              <DialogDescription className="mt-1 text-sm">
                {authorName}
                {publisher ? ` · ${publisher}` : ""}
              </DialogDescription>

              <div className="mt-3 flex items-center gap-2 text-sm">
                <RatingStars value={book.ratingAvg} size={15} />
                {book.ratingCount > 0 ? (
                  <span className="text-muted-foreground tabular-nums">{book.ratingAvg.toFixed(1)} · {book.ratingCount} {book.ratingCount === 1 ? "rating" : "ratings"}</span>
                ) : (
                  <span className="text-muted-foreground">No ratings yet</span>
                )}
              </div>

              {flashEndsAt && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Zap size={14} fill="currentColor" /> Flash sale
                  </span>
                  <span className="text-xs text-muted-foreground">Ends {formatDate(flashEndsAt)}</span>
                </div>
              )}

              {variants.length > 1 && (
                <div className="mt-4" role="radiogroup" aria-label="Choose format">
                  <p className="mb-2 text-sm font-medium">Choose format</p>
                  <div className="grid gap-2">
                    {variants.map((candidate) => {
                      const selected = keyOf(candidate) === (variant ? keyOf(variant) : "");
                      const soldOut = candidate.stock <= 0;
                      const cPrice = candidate.flashPrice ?? candidate.price;
                      const cPct = discountPercent(cPrice, candidate.oldPrice ?? 0);
                      return (
                        <button
                          key={keyOf(candidate)}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={soldOut}
                          onClick={() => { setVariantKey(keyOf(candidate)); setQty(1); }}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left text-sm transition-colors",
                            selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-foreground/30",
                            soldOut && "cursor-not-allowed opacity-50",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block font-medium leading-snug">{candidate.name}</span>
                            <span className={cn("text-xs", soldOut ? "text-destructive" : candidate.stock <= 5 ? "text-amber-600" : "text-muted-foreground")}>
                              {soldOut ? "Out of stock" : candidate.stock <= 5 ? `Only ${candidate.stock} left` : "In stock"}
                            </span>
                          </span>
                          <span className="shrink-0 text-right tabular-nums lining-nums">
                            <span className="block font-semibold">{formatTk(cPrice)}</span>
                            {cPct > 0 && (
                              <span className="text-xs text-muted-foreground">
                                <span className="line-through">{formatTk(candidate.oldPrice ?? 0)}</span> · -{cPct}%
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Summary for the selected format */}
              <div className="mt-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-display text-2xl font-semibold tabular-nums lining-nums text-destructive">{formatTk(price)}</span>
                  {savings > 0 && (
                    <>
                      <span className="text-2xl tabular-nums lining-nums text-muted-foreground line-through">{formatTk(oldPrice)}</span>
                      {discount > 0 && <span className="-translate-y-1 rounded bg-primary px-1.5 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">-{discount}%</span>}
                    </>
                  )}
                </div>
                {savings > 0 && (
                  <p className="mt-2 inline-block rounded bg-orange px-3 py-1.5 text-base font-semibold tabular-nums lining-nums text-white">
                    You save {formatTk(savings)}
                  </p>
                )}
                <p className={cn("mt-3 flex items-center gap-2 text-sm font-medium", outOfStock && "text-destructive", lowStock && "text-amber-600")}>
                  <span className={cn("h-2 w-2 rounded-full", outOfStock ? "bg-destructive" : lowStock ? "bg-amber-500" : "bg-accent")} aria-hidden />
                  <span className="font-normal text-muted-foreground">Availability:</span>
                  {outOfStock ? "Out of stock" : lowStock ? `Only ${stock} left in stock` : "In stock"}
                </p>
              </div>

              {book.description && (
                <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{book.description}</p>
              )}
            </div>

            {/* Actions: always visible */}
            <div className="shrink-0 space-y-3 border-t border-border bg-background p-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">Quantity</span>
                <div className="inline-flex items-center rounded-md border border-border">
                  <button aria-label="Decrease quantity" className="flex h-9 w-9 items-center justify-center disabled:opacity-40" disabled={outOfStock || safeQty <= 1} onClick={() => setQty(Math.max(1, safeQty - 1))}><Minus size={14} /></button>
                  <span className="w-9 text-center text-sm tabular-nums" aria-live="polite">{outOfStock ? 0 : safeQty}</span>
                  <button aria-label="Increase quantity" className="flex h-9 w-9 items-center justify-center disabled:opacity-40" disabled={outOfStock || safeQty >= maxQty} onClick={() => setQty(Math.min(maxQty, safeQty + 1))}><Plus size={14} /></button>
                </div>
                {!outOfStock && safeQty >= maxQty && <span className="text-xs text-muted-foreground">Max {maxQty}</span>}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button className="cta-add gap-2" disabled={outOfStock} onClick={add}>
                  <ShoppingCart size={16} /> Add to cart
                </Button>
                <Button className="hover:bg-accent hover:text-accent-foreground" variant="outline" disabled={outOfStock} onClick={buyNow}>Buy now</Button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="grid flex-1 grid-cols-3 gap-1">
                  <button onClick={() => toggleWishlist(book)} aria-pressed={wished} className={ghost}>
                    <Heart size={15} fill={wished ? "currentColor" : "none"} className={wished ? "text-primary" : ""} /> {wished ? "Saved" : "Wishlist"}
                  </button>
                  <button onClick={() => { toggleCompare(book); toast(compared ? "Removed from compare" : "Added to compare"); }} aria-pressed={compared} className={ghost}>
                    <GitCompare size={15} className={compared ? "text-primary" : ""} /> {compared ? "Comparing" : "Compare"}
                  </button>
                  <button onClick={share} className={ghost}>
                    <Share2 size={15} /> Share
                  </button>
                </div>
              </div>

              <Link
                to={`/book/${book.slug}`}
                onClick={close}
                className="flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary"
              >
                View full details <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}