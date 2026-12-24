import { Card, CardContent } from "@/components/ui/card";
import { HugeiconsIcon } from "@hugeicons/react";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

interface PendingStateProps {
  title: string;
  description: string;
  className?: string;
}

/** Placeholder for a section the AI is still generating */
export function PendingState({ title, description, className }: PendingStateProps) {
  return (
    <Card className={cn("border-primary/20 bg-primary/5", className)}>
      <CardContent className="h-full py-12 sm:py-16 flex items-center justify-center">
        <div className="flex flex-col items-center text-center max-w-sm mx-auto">
          <div className="w-14 h-14 rounded-xl mb-5 bg-primary/10 border border-primary/20 flex items-center justify-center">
            <HugeiconsIcon
              icon={Loading03Icon}
              className="w-6 h-6 text-primary animate-spin"
              strokeWidth={1.5}
            />
          </div>
          <h3 className="text-sm font-medium text-foreground mb-1.5">{title}</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {description}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
