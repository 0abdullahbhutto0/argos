"use client";

import { useCallback, useState, useRef } from "react";
import { parsePartialJson } from "ai";
import { useAnalysisContext } from "@/context/analysis-context";
import { AnalysisResult, AIInsight } from "@/lib/types";
import { analysisStorage } from "@/lib/storage";

type Fields = Record<string, unknown>;

// ─── Repo URL ────────────────────────────────────────────────────────

const GITHUB_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?github\.com\/([^\/]+\/[^\/\s?#]+)/;
const SIMPLE_REPO_REGEX = /^([^\/\s]+\/[^\/\s]+)$/;

function extractRepoFullName(url: string): string | null {
  const match = url.match(GITHUB_URL_REGEX);
  if (match) return match[1].replace(/\.git$/, "");
  const simple = url.trim().match(SIMPLE_REPO_REGEX);
  return simple ? simple[1] : null;
}

// ─── Server stream ───────────────────────────────────────────────────

/** Yields each `data: {...}` event sent by /api/analyze */
async function* readServerEvents(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) return;

    buffer += decoder.decode(value, { stream: true });
    const messages = buffer.split("\n\n");
    buffer = messages.pop() || ""; // last one may be incomplete

    for (const message of messages) {
      if (!message.startsWith("data: ")) continue;
      try {
        yield JSON.parse(message.slice(6));
      } catch (e) {
        console.error("Parse error:", e);
      }
    }
  }
}

/** Progress for the sections the server sends before the AI starts */
const SECTION_PROGRESS: Record<string, [number, string]> = {
  scores: [30, "Scores ready..."],
  automations: [40, "Automations ready..."],
  refactors: [50, "Refactors ready..."],
};

const LOADING_MESSAGES = [
  "Scanning repository...",
  "Analyzing patterns...",
  "Checking architecture...",
  "Generating insights...",
  "Evaluating code quality...",
  "Building recommendations...",
  "Preparing results...",
  "Finalizing analysis...",
];

/** Progress while the AI writes: moves fast at first, then slows toward 98% */
function aiProgress(textLength: number): [number, string] {
  const progress = Math.min(50 + 48 * (1 - Math.exp(-textLength / 4000)), 98);
  const messageIndex = Math.min(Math.floor(textLength / 600), LOADING_MESSAGES.length - 1);
  return [progress, LOADING_MESSAGES[messageIndex]];
}

// ─── AI answer ───────────────────────────────────────────────────────

const EMPTY_GRAPH = { nodes: [], edges: [] };

/** Used for any field the AI left out */
const AI_DEFAULTS: Partial<AnalysisResult> = {
  summary: "",
  whatItDoes: "",
  targetAudience: "",
  techStack: [],
  howToRun: [],
  keyFolders: [],
  coreFeatures: [],
  keyConcepts: [],
  insights: [],
  designPatterns: [],
  architecture: [],
  dataFlow: EMPTY_GRAPH,
  dependencyGraph: EMPTY_GRAPH,
};

const GRAPH_FIELDS = ["dataFlow", "dependencyGraph", "diagrams"];

/**
 * Read the AI's JSON answer, even while it's only half written.
 * The `ai` package's parsePartialJson does the hard work (closing open
 * strings/brackets, ignoring a trailing ``` fence).
 *
 * While streaming, pass `sentGraphs` (graphs already shown in this analysis).
 * Pass null once the answer is complete.
 */
async function readAIAnswer(text: string, sentGraphs: Set<string> | null): Promise<Fields> {
  const start = text.indexOf("{"); // skip a leading ```json fence
  if (start === -1) return {};

  const { value } = await parsePartialJson(text.slice(start));
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const fields: Fields = { ...value };

  if (sentGraphs) {
    // The field the AI is still writing is always the last one
    const keys = Object.keys(fields);
    const lastKey = keys.at(-1);

    // The newest list item may be cut off mid-way — wait until it's complete
    if (lastKey && Array.isArray(fields[lastKey])) {
      fields[lastKey] = (fields[lastKey] as unknown[]).slice(0, -1);
    }

    // Send each graph exactly once, when it's finished, so it's laid out only once
    for (const graph of GRAPH_FIELDS) {
      const finished = keys.includes(graph) && graph !== lastKey;
      if (!finished || sentGraphs.has(graph)) delete fields[graph];
      else sentGraphs.add(graph);
    }
  }

  if (fields.insights) fields.insights = normalizeInsights(fields.insights);
  return fields;
}

const INSIGHT_TYPES: AIInsight["type"][] = ["strength", "weakness", "suggestion", "warning"];

/** The AI sometimes returns unexpected insight types (e.g. "Issue") — map them to known ones */
function normalizeInsights(raw: unknown): AIInsight[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((insight: AIInsight) => {
    const type = String(insight.type ?? "").toLowerCase() as AIInsight["type"];
    if (INSIGHT_TYPES.includes(type)) return { ...insight, type };
    return { ...insight, type: (type as string) === "issue" ? "weakness" : "suggestion" };
  });
}

// ─── Hook ────────────────────────────────────────────────────────────

export function useAnalysis() {
  const {
    status,
    result,
    setStatus,
    setResult,
    updateResult,
    reset: contextReset,
    isLoading,
    isComplete,
    hasError,
    isIdle,
  } = useAnalysisContext();

  const [isCached, setIsCached] = useState(false);
  const [currentRepoUrl, setCurrentRepoUrl] = useState<string | null>(null);
  const [currentBranch, setCurrentBranch] = useState<string | undefined>();
  const abortRef = useRef<AbortController | null>(null);

  const analyze = useCallback(
    async (url: string, branch?: string, skipCache = false, forceRefresh = false) => {
      const showError = (error: string) =>
        setStatus({ stage: "error", progress: 0, currentStep: "", error });
      const showStep = (progress: number, currentStep: string) =>
        setStatus({ stage: "analyzing", progress, currentStep });

      const repoFullName = extractRepoFullName(url);
      if (!repoFullName) return showError("Invalid GitHub URL");

      abortRef.current?.abort();
      setCurrentRepoUrl(url);
      setCurrentBranch(branch);

      // Use the saved result if we have one
      const cached = skipCache ? null : analysisStorage.get(repoFullName, branch);
      if (cached) {
        setResult(cached);
        setIsCached(true);
        setStatus({ stage: "complete", progress: 100, currentStep: "Loaded from cache" });
        return;
      }

      setIsCached(false);
      setResult(null);
      setStatus({ stage: "fetching", progress: 5, currentStep: "Connecting..." });
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // forceRefresh also skips the server's cache, so the AI runs again
          body: JSON.stringify({ url, branch, refresh: forceRefresh }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || "Analysis failed");
        }
        if (!response.body) throw new Error("No response body");

        setStatus({ stage: "fetching", progress: 15, currentStep: "Fetching data..." });

        let serverData: Partial<AnalysisResult> = {}; // metadata, scores, ...
        let aiText = ""; // the AI's answer so far
        const sentGraphs = new Set<string>(); // graphs already shown

        for await (const { type, data } of readServerEvents(response.body)) {
          switch (type) {
            case "metadata": // metadata, fileTree, fileStats, branch, availableBranches
              serverData = { ...serverData, ...data };
              updateResult(data);
              setCurrentBranch(data.branch);
              showStep(20, `Analyzing ${data.branch}...`);
              break;

            case "scores":
            case "automations":
            case "refactors":
              serverData = { ...serverData, [type]: data };
              updateResult({ [type]: data });
              showStep(...SECTION_PROGRESS[type]);
              break;

            case "content": {
              aiText += data;
              updateResult(await readAIAnswer(aiText, sentGraphs));
              showStep(...aiProgress(aiText.length));
              break;
            }

            case "error": // show the server's error instead of hanging on the loader
              throw new Error(data || "Analysis failed");

            case "done": {
              const ai = await readAIAnswer(aiText, null);
              const final = { ...AI_DEFAULTS, ...ai, ...serverData } as AnalysisResult;
              if (!ai.summary) final.summary = "Analysis completed.";

              updateResult(final);
              if (serverData.metadata?.fullName) {
                analysisStorage.set(serverData.metadata.fullName, final, serverData.branch);
              }
              setStatus({ stage: "complete", progress: 100, currentStep: "Complete!" });
              break;
            }
          }
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        showError(error instanceof Error ? error.message : "Analysis failed");
      } finally {
        // Don't wipe the controller of a newer analysis that replaced this one
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [setStatus, setResult, updateResult],
  );

  const analyzeBranch = useCallback(
    async (branch: string) => {
      if (currentRepoUrl) await analyze(currentRepoUrl, branch, true);
    },
    [currentRepoUrl, analyze],
  );

  const clearCache = useCallback(() => {
    const name = currentRepoUrl && extractRepoFullName(currentRepoUrl);
    if (!name) return;
    analysisStorage.remove(name, currentBranch);
    setIsCached(false);
  }, [currentRepoUrl, currentBranch]);

  const refresh = useCallback(async () => {
    // Never restart while an analysis is still streaming
    if (!currentRepoUrl || isLoading) return;
    clearCache();
    await analyze(currentRepoUrl, currentBranch, true, true);
  }, [currentRepoUrl, currentBranch, analyze, isLoading, clearCache]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    contextReset();
    setIsCached(false);
    setCurrentRepoUrl(null);
    setCurrentBranch(undefined);
  }, [contextReset]);

  return {
    analyze,
    analyzeBranch,
    refresh,
    reset,
    clearCache,
    status,
    result,
    isLoading,
    isComplete,
    hasError,
    isIdle,
    isCached,
    currentRepoUrl,
    currentBranch,
  };
}
