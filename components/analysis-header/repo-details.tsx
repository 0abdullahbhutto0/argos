"use client";

import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AnalysisResult, RepoMetadata } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  UserMultiple02Icon,
  ComputerTerminal01Icon,
  Folder01Icon,
  RocketIcon,
  Layers01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";

import { generateExtendedAnalysis } from "./utils";
import { InfoSection } from "./info-section";
import { TechBadge } from "./tech-badge";
import { CommandStep } from "./command-step";
import { FolderCard } from "./folder-card";

interface RepoDetailsProps {
  metadata: RepoMetadata;
  techStack?: string[];
  summary?: string;
  result?: Partial<AnalysisResult>;
  isLoading?: boolean;
}

/**
 * AI-written overview of the repo (what it does, audience, stack, how to run,
 * key folders, summary). Kept separate from the header so the instant GitHub
 * info can sit at the top while these stream in further down the page.
 */
export function RepoDetails({
  metadata,
  techStack,
  summary,
  result,
  isLoading = false,
}: RepoDetailsProps) {
  const extendedAnalysis = useMemo(
    () => generateExtendedAnalysis(metadata, techStack, result),
    [metadata, techStack, result],
  );

  // While the AI is still streaming, show loaders for fields it hasn't sent yet
  // (instead of the generic fallbacks, which are only for after it finishes)
  const waiting = {
    whatItDoes: isLoading && !result?.whatItDoes,
    targetAudience: isLoading && !result?.targetAudience,
    techStack: isLoading && !techStack?.length,
    howToRun: isLoading && !result?.howToRun?.length,
    keyFolders: isLoading && !result?.keyFolders?.length,
    summary: isLoading && !summary,
  };

  return (
    <Card className="border-border/80 overflow-hidden p-0 bg-card shadow-xs">
        <CardContent className="p-4 sm:p-6 space-y-4">
          {/* What This Repo Does */}
          <InfoSection
            icon={RocketIcon}
            title="What This Repo Does"
            description="A plain English explanation of this project"
            accentColor="primary"
          >
            {waiting.whatItDoes ? (
              <TextSkeleton />
            ) : (
              <p className="text-sm text-foreground/80 leading-relaxed">
                {extendedAnalysis.whatItDoes}
              </p>
            )}
          </InfoSection>

          {/* Who It's For */}
          <InfoSection
            icon={UserMultiple02Icon}
            title="Who It's For"
            description="The target audience for this project"
            accentColor="blue"
          >
            {waiting.targetAudience ? (
              <TextSkeleton lines={1} />
            ) : (
              <p className="text-sm text-foreground/80 leading-relaxed">
                {extendedAnalysis.targetAudience}
              </p>
            )}
          </InfoSection>

          {/* Tech Stack */}
          {(waiting.techStack || (techStack && techStack.length > 0)) && (
            <InfoSection
              icon={Layers01Icon}
              title="Tech Stack"
              description="Technologies and frameworks used"
              accentColor="purple"
              count={techStack?.length || undefined}
            >
              <div className="flex flex-wrap gap-2">
                {waiting.techStack
                  ? [1, 2, 3, 4, 5].map((i) => (
                      <Skeleton key={i} className="h-6 w-20 rounded-md" />
                    ))
                  : techStack?.map((tech, index) => (
                      <TechBadge key={tech} name={tech} isPrimary={index < 3} />
                    ))}
              </div>
            </InfoSection>
          )}

          {/* How to Run Locally */}
          <InfoSection
            icon={ComputerTerminal01Icon}
            title="How to Run Locally"
            description="Quick start commands to get this running"
            accentColor="green"
          >
            <div className="space-y-2">
              {waiting.howToRun
                ? [1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-9 w-full rounded-md" />
                  ))
                : extendedAnalysis.howToRun.map((step, index) => (
                    <CommandStep key={index} step={index + 1} command={step} />
                  ))}
            </div>
          </InfoSection>

          {/* Key Folders Explained */}
          {(waiting.keyFolders || extendedAnalysis.keyFolders.length > 0) && (
            <InfoSection
              icon={Folder01Icon}
              title="Key Folders Explained"
              description="Understanding the project structure"
              accentColor="orange"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {waiting.keyFolders
                  ? [1, 2, 3, 4].map((i) => (
                      <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))
                  : extendedAnalysis.keyFolders.map((folder) => (
                      <FolderCard
                        key={folder.name}
                        name={folder.name}
                        description={folder.description}
                      />
                    ))}
              </div>
            </InfoSection>
          )}
          {/* AI Summary */}
          {(waiting.summary || summary) && (
            <InfoSection
              icon={Search01Icon}
              title="AI Summary"
              description="Intelligent analysis of this repository"
              accentColor="primary"
              isHighlighted
            >
              {waiting.summary ? (
                <TextSkeleton lines={3} />
              ) : (
                <p className="text-sm text-foreground/80 leading-relaxed">
                  {summary}
                </p>
              )}
            </InfoSection>
          )}
        </CardContent>
    </Card>
  );
}

/** Placeholder lines for text the AI hasn't written yet */
function TextSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn("h-4", i === lines - 1 && lines > 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}
