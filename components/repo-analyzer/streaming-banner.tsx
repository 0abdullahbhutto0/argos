import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import { Progress } from "@/components/ui/progress";
import { StreamingAnalysis } from "@/lib/types";

/** Compact progress indicator shown above results while the AI is still streaming */
export function StreamingBanner({ status }: { status: StreamingAnalysis }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="sticky top-2 z-20 flex justify-center"
    >
      <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-background/90 backdrop-blur border border-primary/20 shadow-sm">
        <HugeiconsIcon
          icon={Loading03Icon}
          className="w-4 h-4 animate-spin text-primary shrink-0"
          strokeWidth={1.5}
        />
        <span className="text-xs sm:text-sm font-medium text-primary whitespace-nowrap">
          {status.currentStep}
        </span>
        <Progress value={status.progress} className="h-1.5 w-20 sm:w-32" />
        <span className="text-[10px] sm:text-xs text-muted-foreground tabular-nums">
          {Math.round(status.progress)}%
        </span>
      </div>
    </motion.div>
  );
}
