import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2 } from "lucide-react";
import { BookCover } from "../common/BookCover";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";

const PANE_SIZE = 450; // px, the preview pane is square
const PANE_GAP = 32; // px gap between the image and the pane
const LENS_FRACTION = 0.5; // lens width as a fraction of the image width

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
  const [pane, setPane] = useState({ left: 0, top: 0 }); // viewport coordinates

  useEffect(() => {
    setHovering(false);
  }, [coverUrl, title]);

  const lensSize = Math.min(box.w * LENS_FRACTION, box.h);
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
    setPane({
      left: Math.min(bounds.right + PANE_GAP, window.innerWidth - PANE_SIZE - 16),
      top: Math.min(Math.max(bounds.top, 8), window.innerHeight - PANE_SIZE - 8),
    });
  };

  const canZoom = Boolean(coverUrl);
  const showZoom = canZoom && hovering && lensSize > 0;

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
        {showZoom && (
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
          onPointerEnter={(event) => event.stopPropagation()}
          className="absolute bottom-3 right-3 z-10 rounded-full bg-background/90 shadow-md backdrop-blur hover:bg-background"
        >
          <Maximize2 />
        </Button>
      </div>

      {/* Magnified preview pane: portaled to <body> so nothing can paint over it */}
      {showZoom &&
        createPortal(
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[9999] hidden border bg-background shadow-xl lg:block"
            style={{
              left: pane.left,
              top: pane.top,
              width: PANE_SIZE,
              height: PANE_SIZE,
              backgroundImage: `url("${coverUrl}")`,
              backgroundRepeat: "no-repeat",
              backgroundSize: `${box.w * k}px ${box.h * k}px`,
              backgroundPosition: `${-lens.left * k}px ${-lens.top * k}px`,
            }}
          />,
          document.body,
        )}
    </div>
  );
}