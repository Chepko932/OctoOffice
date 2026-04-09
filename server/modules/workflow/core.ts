import type { RuntimeContext, WorkflowCoreExports } from "../../types/runtime-context.ts";
import type { ChildProcess } from "node:child_process";
import { CLI_OUTPUT_DEDUP_WINDOW_MS, readNonNegativeIntEnv } from "../../db/runtime.ts";
import { createWsHub } from "../../ws/hub.ts";
import { createProjectContextTools } from "./core/project-context-tools.ts";
import { createCliTools } from "./core/cli-tools.ts";
import { createConversationContextTools } from "./core/conversation-context-tools.ts";
import { createMeetingPromptTools } from "./core/meeting-prompt-tools.ts";
import { createOneShotRunner } from "./core/one-shot-runner.ts";
import { createReplyCoreTools } from "./core/reply-core-tools.ts";
import { createWorktreeLifecycleTools, rehydrateWorktrees, type WorktreeInfo } from "./core/worktree/lifecycle.ts";
import { createWorktreeMergeTools } from "./core/worktree/merge.ts";

export function initializeWorkflowPartA(ctx: RuntimeContext): WorkflowCoreExports {
  const __ctx: RuntimeContext = ctx;
  const db = __ctx.db;
  const logsDir = __ctx.logsDir;
  const nowMs = __ctx.nowMs;
  const appendTaskLog = (...args: any[]) => __ctx.appendTaskLog(...args);
  const getProviderModelConfig = (...args: any[]) => __ctx.getProviderModelConfig(...args);
  const killPidTree = (...args: any[]) => __ctx.killPidTree(...args);
  const executeApiProviderAgent = (...args: any[]) => __ctx.executeApiProviderAgent(...args);
  const executeCopilotAgent = (...args: any[]) => __ctx.executeCopilotAgent(...args);
  const executeAntigravityAgent = (...args: any[]) => __ctx.executeAntigravityAgent(...args);
  const detectLang = (...args: any[]) => __ctx.detectLang(...args);
  const getDeptName = (...args: any[]) => __ctx.getDeptName(...args);
  const getDeptRoleConstraint = (...args: any[]) => __ctx.getDeptRoleConstraint(...args);
  const getPreferredLanguage = (...args: any[]) => __ctx.getPreferredLanguage(...args);
  const getRoleLabel = (...args: any[]) => __ctx.getRoleLabel(...args);
  const l = (...args: any[]) => __ctx.l(...args);
  const pickL = (...args: any[]) => __ctx.pickL(...args);
  const prettyStreamJson = (...args: any[]) => __ctx.prettyStreamJson(...args);
  const resolveLang = (...args: any[]) => __ctx.resolveLang(...args);

  // ---------------------------------------------------------------------------
  // Track active child processes
  // ---------------------------------------------------------------------------
  const activeProcesses = new Map<string, ChildProcess>();
  const stopRequestedTasks = new Set<string>();
  const stopRequestModeByTask = new Map<string, "pause" | "cancel">();

  function readTimeoutMsEnv(name: string, fallbackMs: number): number {
    return readNonNegativeIntEnv(name, fallbackMs);
  }

  const TASK_RUN_IDLE_TIMEOUT_MS = readTimeoutMsEnv("TASK_RUN_IDLE_TIMEOUT_MS", 15 * 60_000);
  const TASK_RUN_HARD_TIMEOUT_MS = readTimeoutMsEnv("TASK_RUN_HARD_TIMEOUT_MS", 0);

  // ---------------------------------------------------------------------------
  // Git Worktree support — agent isolation per task
  // ---------------------------------------------------------------------------
  const taskWorktrees = new Map<string, WorktreeInfo>();
  // Rehydrate worktree info from disk for tasks that survived a server restart
  rehydrateWorktrees(db as any, taskWorktrees);

  const { isGitRepo, createWorktree, cleanupWorktree, ensureVideoTaskDirectory } = createWorktreeLifecycleTools({
    appendTaskLog,
    taskWorktrees,
  });

  const { mergeWorktree, mergeToDevAndCreatePR, rollbackTaskWorktree, getWorktreeDiffSummary, hasVisibleDiffSummary } =
    createWorktreeMergeTools({
      db: db as any,
      taskWorktrees,
      appendTaskLog,
      cleanupWorktree,
      resolveLang,
      l,
      pickL,
    });

  const {
    hasExplicitWarningFixRequest,
    buildTaskExecutionPrompt,
    buildAvailableSkillsPromptBlock,
    generateProjectContext,
    getRecentChanges,
    ensureClaudeMd,
  } = createProjectContextTools({
    db: db as any,
    isGitRepo,
    taskWorktrees,
  });

  // ---------------------------------------------------------------------------
  // WebSocket setup
  // ---------------------------------------------------------------------------
  const { wsClients, broadcast, handleClientMessage } = createWsHub(nowMs);

  // ---------------------------------------------------------------------------
  // CLI spawn helpers (ported from claw-kanban)
  // ---------------------------------------------------------------------------
  const {
    withCliPathFallback,
    buildAgentArgs,
    shouldSkipDuplicateCliOutput,
    clearCliOutputDedup,
    normalizeStreamChunk,
    hasStructuredJsonLines,
  } = createCliTools({
    nowMs,
    cliOutputDedupWindowMs: CLI_OUTPUT_DEDUP_WINDOW_MS,
  });

  const {
    normalizeMeetingLang,
    sleepMs,
    randomDelay,
    getAgentDisplayName,
    localeInstruction,
    normalizeConversationReply,
    chooseSafeReply,
    summarizeForMeetingBubble,
    isDeferrableReviewHold,
    classifyMeetingReviewDecision,
    wantsReviewRevision,
    findLatestTranscriptContentByAgent,
    compactTaskDescriptionForMeeting,
    formatMeetingTranscript,
  } = createReplyCoreTools({
    detectLang,
    getPreferredLanguage,
    pickL,
    prettyStreamJson,
  });

  const { getRecentConversationContext, getTaskContinuationContext } = createConversationContextTools({
    db: db as any,
    normalizeStreamChunk,
    summarizeForMeetingBubble,
  });

  const { buildMeetingPrompt, buildDirectReplyPrompt, buildCliFailureMessage } = createMeetingPromptTools({
    getDeptName,
    getDeptRoleConstraint,
    getRoleLabel,
    getRecentConversationContext,
    getAgentDisplayName,
    formatMeetingTranscript,
    compactTaskDescriptionForMeeting,
    normalizeMeetingLang,
    localeInstruction,
    resolveLang,
  });

  const { runAgentOneShot } = createOneShotRunner({
    logsDir,
    broadcast,
    getProviderModelConfig,
    executeApiProviderAgent,
    executeCopilotAgent,
    executeAntigravityAgent,
    killPidTree,
    prettyStreamJson,
    getPreferredLanguage,
    normalizeStreamChunk,
    hasStructuredJsonLines,
    normalizeConversationReply,
    buildAgentArgs,
    withCliPathFallback,
  });

  return {
    wsClients,
    broadcast,
    handleClientMessage,
    activeProcesses,
    stopRequestedTasks,
    stopRequestModeByTask,
    TASK_RUN_IDLE_TIMEOUT_MS,
    TASK_RUN_HARD_TIMEOUT_MS,
    taskWorktrees,
    createWorktree,
    ensureVideoTaskDirectory,
    mergeWorktree,
    mergeToDevAndCreatePR,
    cleanupWorktree,
    rollbackTaskWorktree,
    getWorktreeDiffSummary,
    hasExplicitWarningFixRequest,
    buildTaskExecutionPrompt,
    buildAvailableSkillsPromptBlock,
    generateProjectContext,
    getRecentChanges,
    ensureClaudeMd,
    buildAgentArgs,
    shouldSkipDuplicateCliOutput,
    clearCliOutputDedup,
    normalizeStreamChunk,
    hasStructuredJsonLines,
    getRecentConversationContext,
    getTaskContinuationContext,
    sleepMs,
    randomDelay,
    getAgentDisplayName,
    chooseSafeReply,
    summarizeForMeetingBubble,
    hasVisibleDiffSummary,
    isDeferrableReviewHold,
    classifyMeetingReviewDecision,
    wantsReviewRevision,
    findLatestTranscriptContentByAgent,
    buildMeetingPrompt,
    buildDirectReplyPrompt,
    buildCliFailureMessage,
    runAgentOneShot,
  };
}
