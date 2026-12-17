import { describe, expect, it } from "vitest";
import { getExamLockState, getExamStatusInfo } from "../status";

describe("getExamStatusInfo", () => {
  const opensAt = "2026-12-20T04:30:00.000Z";
  const closesAt = "2026-12-20T06:30:00.000Z";

  it("returns Draft when is_published is false regardless of time", () => {
    const duringWindow = Date.parse("2026-12-20T05:00:00.000Z");
    expect(
      getExamStatusInfo(
        { is_published: false, opens_at: opensAt, closes_at: closesAt },
        duringWindow
      )
    ).toMatchObject({ status: "draft", label: "Draft" });
  });

  it("returns Scheduled before opens_at", () => {
    const before = Date.parse("2026-12-20T04:29:59.000Z");
    expect(
      getExamStatusInfo(
        { is_published: true, opens_at: opensAt, closes_at: closesAt },
        before
      )
    ).toMatchObject({ status: "scheduled", label: "Scheduled" });
  });

  it("returns Open now at opens_at and before closes_at", () => {
    const atOpen = Date.parse(opensAt);
    expect(
      getExamStatusInfo(
        { is_published: true, opens_at: opensAt, closes_at: closesAt },
        atOpen
      )
    ).toMatchObject({ status: "open", label: "Open now" });
  });

  it("returns Closed at and after closes_at", () => {
    const atClose = Date.parse(closesAt);
    expect(
      getExamStatusInfo(
        { is_published: true, opens_at: opensAt, closes_at: closesAt },
        atClose
      )
    ).toMatchObject({ status: "closed", label: "Closed" });
  });
});

describe("getExamLockState", () => {
  const opensAt = "2026-12-20T04:30:00.000Z";
  const closesAt = "2026-12-20T06:30:00.000Z";

  it("allows all edits and delete for unpublished draft with 0 attempts", () => {
    const state = getExamLockState(
      { is_published: false, opens_at: opensAt, closes_at: closesAt },
      0,
      Date.parse("2026-12-20T05:00:00.000Z")
    );
    expect(state.canEditSchedule).toBe(true);
    expect(state.canEditQuestions).toBe(true);
    expect(state.canDelete).toBe(true);
    expect(state.scheduleLockReason).toBeNull();
    expect(state.questionsLockReason).toBeNull();
  });

  it("locks schedule, questions, and delete when exam is open (0 attempts)", () => {
    const state = getExamLockState(
      { is_published: true, opens_at: opensAt, closes_at: closesAt },
      0,
      Date.parse("2026-12-20T05:00:00.000Z")
    );
    expect(state.canEditSchedule).toBe(false);
    expect(state.canEditQuestions).toBe(false);
    expect(state.canUnpublish).toBe(true);
    expect(state.canDelete).toBe(false);
  });

  it("locks schedule, questions, unpublish, and delete when attempts > 0", () => {
    const state = getExamLockState(
      { is_published: true, opens_at: opensAt, closes_at: closesAt },
      3,
      Date.parse("2026-12-20T07:00:00.000Z")
    );
    expect(state.canEditSchedule).toBe(false);
    expect(state.canEditQuestions).toBe(false);
    expect(state.canUnpublish).toBe(false);
    expect(state.canDelete).toBe(false);
    expect(state.questionsLockReason).toContain("3 student attempts");
  });

  it("allows schedule and unpublish (locks questions and delete) for published scheduled exam with 0 attempts", () => {
    const state = getExamLockState(
      { is_published: true, opens_at: opensAt, closes_at: closesAt },
      0,
      Date.parse("2026-12-20T03:00:00.000Z")
    );
    expect(state.canEditSchedule).toBe(true);
    expect(state.canEditQuestions).toBe(false);
    expect(state.canUnpublish).toBe(true);
    expect(state.canDelete).toBe(false);
  });
});
