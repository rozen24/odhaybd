import { useEffect, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { BookCover } from "../common/BookCover";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";

export function ProductImageZoom({
  title,
  author,
  coverUrl,
  className,
}: {
  title: string;
  author?: string;
  coverUrl?: string;
  className?: string;
}) {
  const [hovering, setHovering] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const zoomed = hovering || pinned;

  useEffect(() => {
    setHovering(false);
    setPinned(false);
    setOrigin({ x: 50, y: 50 });
  }, [coverUrl, title]);

  const updateOrigin = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setOrigin({
      x: ((event.clientX - bounds.left) / bounds.width) * 100,
      y: ((event.clientY - bounds.top) / bounds.height) * 100,
    });
  };

  return (
    <div
      className={cn("group relative overflow-hidden", className)}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovering(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setHovering(false);
      }}
      onPointerMove={updateOrigin}
    >
      <div
        className={cn("h-full w-full transition-transform duration-200 ease-out", zoomed && "scale-[1.8]")}
        style={{ transformOrigin: `${origin.x}% ${origin.y}%` }}
      >
        <BookCover title={title} author={author} coverUrl={coverUrl} className="object-cover" />
      </div>
      <Button
        type="button"
        variant="secondary"
        size="icon"
        aria-label={pinned ? "Zoom out" : "Zoom in"}
        aria-pressed={pinned}
        title={pinned ? "Zoom out" : "Zoom in"}
        onClick={() => setPinned((value) => !value)}
        className="absolute bottom-3 right-3 z-10 rounded-full bg-background/90 shadow-md backdrop-blur hover:bg-background"
      >
        {pinned ? <ZoomOut /> : <ZoomIn />}
      </Button>
    </div>
  );
}
