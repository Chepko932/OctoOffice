import { describe, expect, it } from "vitest";
import {
  REPORT_DESIGN_TASK_PREFIX,
  REPORT_FLOW_PREFIX,
  extractReportDesignParentTaskId,
  extractReportPathByLabel,
  isPresentationReportTask,
  isReportDesignCheckpointTask,
  isReportRequestTask,
  readReportFlowValue,
  upsertReportFlowValue,
} from "../../modules/workflow/orchestration/report-flow-helpers.ts";

describe("core report flow utilities", () => {
  it("upserts and reads report flow metadata lines", () => {
    const base = "Some task description";
    const appended = upsertReportFlowValue(base, "report_task_id", "task-123");
    expect(appended).toContain(`${REPORT_FLOW_PREFIX} report_task_id=task-123`);
    expect(readReportFlowValue(appended, "report_task_id")).toBe("task-123");

    const replaced = upsertReportFlowValue(appended, "report_task_id", "task-456");
    expect(readReportFlowValue(replaced, "report_task_id")).toBe("task-456");
  });

  it("detects report request and design checkpoint tasks", () => {
    expect(isReportRequestTask({ task_type: "presentation", description: "[REPORT REQUEST] Q1 summary" })).toBe(true);
    expect(isPresentationReportTask({ task_type: "presentation", description: "[REPORT REQUEST] deck" })).toBe(true);
    expect(isPresentationReportTask({ task_type: "documentation", description: "[REPORT REQUEST] spec" })).toBe(false);

    const desc = `${REPORT_DESIGN_TASK_PREFIX} parent_task_id=abcdef12`;
    expect(isReportDesignCheckpointTask({ description: desc })).toBe(true);
    expect(extractReportDesignParentTaskId({ description: desc, source_task_id: "fallback-id" })).toBe("abcdef12");
    expect(extractReportDesignParentTaskId({ description: "none", source_task_id: "fallback-id" })).toBe("fallback-id");
  });

  it("extracts report file paths by label", () => {
    const description = ["Markdown file: /tmp/output/report.md", "Slides file: /tmp/output/report.pptx"].join("\n");
    expect(extractReportPathByLabel(description, "Markdown file")).toBe("/tmp/output/report.md");
    expect(extractReportPathByLabel(description, "Slides file")).toBe("/tmp/output/report.pptx");
    expect(extractReportPathByLabel(description, "Missing label")).toBeNull();
  });
});
