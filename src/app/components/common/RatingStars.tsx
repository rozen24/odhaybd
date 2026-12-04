import { Star } from "lucide-react";
import { cn } from "../ui/utils";

export function RatingStars({
  value,
  count,
  size = 14,
  className,
}: {
  value: number;
  count?: number;
  size?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <div className="flex">
        {[0, 1, 2, 3, 4].map((i) => {
          const fill = Math.max(0, Math.min(1, value - i));
          return (
            <span key={i} className="relative z-1 isolate inline-block" style={{ width: size, height: size }}>
              <Star size={size} className="absolute inset-0 text-muted-foreground/40" style={{ zIndex: -999 }} />
              <span className="absolute left-0 top-0 overflow-hidden" style={{ width: `${fill * 100}%`, height: size }}>
                <Star size={size} className="text-accent" fill="currentColor" />
              </span>
            </span>
          );
        })}
      </div>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground">({count.toLocaleString()})</span>
      )}
    </div>
  );
}
