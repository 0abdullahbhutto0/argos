import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { TechBadgeProps } from "./types";

export function TechBadge({ name, isPrimary = false }: TechBadgeProps) {

  return (
    <Badge
      variant={isPrimary ? "default" : "secondary"}
      className={cn(
        "gap-1.5 text-xs py-1 px-2.5 transition-all cursor-default",
        isPrimary
          ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
          : "hover:bg-muted/60"
      )}
    >
     
      {name}
    </Badge>
  );
}
