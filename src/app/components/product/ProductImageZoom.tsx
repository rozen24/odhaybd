import { useEffect, useState } from "react";
import { Maximize2 } from "lucide-react";
import { BookCover } from "../common/BookCover";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";

const PANE_SIZE = 450; // px, the preview pane is square
const LENS_FRACTION = 0.5; // lens width as a fraction of the image width (0.5 => 2x zoom of the pane)

export function ProductImageZoom({
  title,
  author,
  coverUrl,
  className,
  onOpenFullscreen,
}: {
  title: string;
  author?: string;
  coverUrl?: string;
  className?: string;
  onOpenFullscreen?: () => void;
}) {
  const [hovering, setHovering] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [lens, setLens] = useState({ left: 0, top: 0 });

  useEffect(() => {
    setHovering(false);
  }, [coverUrl, title]);

  // lens is square: its side is a fraction of the image width (never taller than the image)
  const lensSize = Math.min(box.w * LENS_FRACTION, box.h);
  // how much the image is magnified inside the pane
  const k = lensSize > 0 ? PANE_SIZE / lensSize : 1;

  const track = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const size = Math.min(bounds.width * LENS_FRACTION, bounds.height);
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    setBox({ w: bounds.width, h: bounds.height });
    setLens({
      left: Math.min(Math.max(x - size / 2, 0), bounds.width - size),
      top: Math.min(Math.max(y - size / 2, 0), bounds.height - size),
    });
  };

  const canZoom = Boolean(coverUrl);

  return (
    <div className={cn("relative", className)}>
      <div
        className={cn("relative h-full w-full overflow-hidden", canZoom && "cursor-crosshair")}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          track(event);
          setHovering(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setHovering(false);
        }}
        onPointerMove={track}
      >
        <BookCover title={title} author={author} coverUrl={coverUrl} className="h-full w-full object-cover" />

        {/* Lens */}
        {canZoom && hovering && lensSize > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border border-white/60 bg-neutral-500/40"
            style={{ width: lensSize, height: lensSize, left: lens.left, top: lens.top }}
          />
        )}

        <Button
          type="button"
          variant="secondary"
          size="icon"
          aria-label="Open image fullscreen"
          title="Open image fullscreen"
          onClick={onOpenFullscreen}
          className="absolute bottom-3 right-3 z-10 rounded-full bg-background/90 shadow-md backdrop-blur hover:bg-background"
        >
          <Maximize2 />
        </Button>
      </div>

      {/* Magnified preview pane (desktop only) */}
      {canZoom && hovering && lensSize > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-full top-0 z-50 ml-8 hidden border bg-background shadow-xl lg:block"
          style={{
            width: PANE_SIZE,
            height: PANE_SIZE,
            backgroundImage: `url("${coverUrl}")`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${box.w * k}px ${box.h * k}px`,
            backgroundPosition: `${-lens.left * k}px ${-lens.top * k}px`,
          }}
        />
      )}
    </div>
  );
}