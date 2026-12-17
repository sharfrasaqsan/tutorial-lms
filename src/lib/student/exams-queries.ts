import "server-only";
import { parseDbError } from "@/lib/errors/db-errors";
import type { McqOption } from "@/lib/exams/status";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { formatColomboDateTime } from "@/lib/utils/datetime";

export type StudentExamActionKind =
  | "upcoming"
  | "start"
  | "continue"
  | "result"
  | "missed";

export interface StudentExamCardItem {
  id: string;
  title: string;
  className: string;
  academicYear: number;
  opensAtIso: string;
  closesAtIso: string;
  opensLabel: string;
  closesLabel: string;
  durationMinutes: number;
  questionCount: number;
  actionKind: StudentExamActionKind;
  attemptId: string | null;
  scoreLabel: string | null;
}

interface RawPublishedExamRow {
  id: string;
  class_id: string;
  title: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  classes: {
    id: string;
    name: string;
    academic_year: number;
  } | null;
}

interface RawAttemptRow {
  id: string;
  exam_id: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  correct_count: number | null;
  total_questions: number | null;
  shuffle_seed: number;
}

async function countQuestionsForExamIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  examIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (examIds.length === 0) return counts;

  const { data, error } = await supabase.rpc(
    "get_published_exam_question_counts",
    { p_exam_ids: examIds }
  );

  if (error || !data) {
    if (error) {
      await logError("student.exams.questionCounts", error, {
        examCount: examIds.length,
      });
    }
    return counts;
  }

  for (const row of data as Array<{ exam_id: string; question_count: number }>) {
    counts.set(row.exam_id, row.question_count);
  }

  return counts;
}

export async function fetchStudentExamsSections(): Promise<{
  openNow: StudentExamCardItem[];
  upcoming: StudentExamCardItem[];
  past: StudentExamCardItem[];
}> {
  const supabase = await createClient();

  // RLS returns only published exams of the student's enrolled classes & own attempts
  const [examsRes, attemptsRes] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, class_id, title, opens_at, closes_at, duration_minutes, classes(id, name, academic_year)"
      )
      .eq("is_published", true)
      .order("opens_at", { ascending: false })
      .limit(100),
    supabase
      .from("attempts")
      .select(
        "id, exam_id, started_at, deadline_at, submitted_at, correct_count, total_questions, shuffle_seed"
      )
      .order("started_at", { ascending: false })
      .limit(100),
  ]);

  if (examsRes.error || attemptsRes.error) {
    await logError(
      "student.exams.sections",
      examsRes.error ?? attemptsRes.error
    );
    throw new Error("Failed to load scheduled exams.");
  }

  const rawExams = (examsRes.data ?? []) as unknown as RawPublishedExamRow[];
  const rawAttempts = (attemptsRes.data ?? []) as RawAttemptRow[];
  const nowMs = Date.now();

  const questionCounts = await countQuestionsForExamIds(
    supabase,
    rawExams.map((e) => e.id)
  );

  const attemptByExamId = new Map<string, RawAttemptRow>();
  for (const attempt of rawAttempts) {
    attemptByExamId.set(attempt.exam_id, attempt);
  }

  const openNow: StudentExamCardItem[] = [];
  const upcoming: StudentExamCardItem[] = [];
  const past: StudentExamCardItem[] = [];

  for (const exam of rawExams) {
    const opensMs = new Date(exam.opens_at).getTime();
    const closesMs = new Date(exam.closes_at).getTime();
    const attempt = attemptByExamId.get(exam.id) ?? null;
    const hasActiveAttempt =
      attempt !== null &&
      attempt.submitted_at === null &&
      nowMs < new Date(attempt.deadline_at).getTime();
    const isSubmitted = attempt !== null && attempt.submitted_at !== null;
    const correct = attempt?.correct_count ?? 0;
    const total = attempt?.total_questions ?? 0;
    const pctLabel =
      total > 0 ? ((correct * 100) / total).toFixed(1) : "0.0";
    const scoreLabel = isSubmitted
      ? `${pctLabel} / 100 (${correct} / ${total})`
      : null;

    const baseCard = {
      id: exam.id,
      title: exam.title,
      className: exam.classes?.name ?? "Class",
      academicYear: exam.classes?.academic_year ?? 0,
      opensAtIso: exam.opens_at,
      closesAtIso: exam.closes_at,
      opensLabel: formatColomboDateTime(exam.opens_at),
      closesLabel: formatColomboDateTime(exam.closes_at),
      durationMinutes: exam.duration_minutes,
      questionCount: questionCounts.get(exam.id) ?? 0,
      attemptId: attempt?.id ?? null,
      scoreLabel,
    };

    if (hasActiveAttempt) {
      openNow.push({ ...baseCard, actionKind: "continue" });
      continue;
    }

    if (nowMs < opensMs) {
      upcoming.push({
        ...baseCard,
        actionKind: isSubmitted ? "result" : "upcoming",
      });
      continue;
    }

    if (nowMs < closesMs) {
      openNow.push({
        ...baseCard,
        actionKind: isSubmitted ? "result" : "start",
      });
      continue;
    }

    past.push({
      ...baseCard,
      actionKind: isSubmitted ? "result" : "missed",
    });
  }

  // Sort Past newest-first so recent exams appear at the top
  past.sort(
    (a, b) =>
      new Date(b.closesAtIso).getTime() - new Date(a.closesAtIso).getTime()
  );

  return { openNow, upcoming, past };
}

export async function fetchExamStartConfirmationData(examId: string): Promise<
  | { kind: "not_found" }
  | { kind: "redirect_live"; attemptId: string }
  | { kind: "redirect_result"; attemptId: string }
  | {
      kind: "closed_or_unopened";
      title: string;
      className: string;
      message: string;
    }
  | {
      kind: "ready";
      examId: string;
      title: string;
      className: string;
      academicYear: number;
      durationMinutes: number;
      closesLabel: string;
      questionCount: number;
    }
> {
  const supabase = await createClient();

  const [examRes, attemptRes] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, class_id, title, opens_at, closes_at, duration_minutes, classes(id, name, academic_year)"
      )
      .eq("id", examId)
      .eq("is_published", true)
      .maybeSingle<RawPublishedExamRow>(),
    supabase
      .from("attempts")
      .select("id, exam_id, deadline_at, submitted_at")
      .eq("exam_id", examId)
      .maybeSingle<{
        id: string;
        exam_id: string;
        deadline_at: string;
        submitted_at: string | null;
      }>(),
  ]);

  if (examRes.error) {
    await logError("student.exams.startInfo", examRes.error, { examId });
    throw new Error("Failed to load exam confirmation details.");
  }

  if (!examRes.data) {
    return { kind: "not_found" };
  }

  const exam = examRes.data;
  const attempt = attemptRes.data;
  const nowMs = Date.now();

  if (attempt) {
    if (
      attempt.submitted_at === null &&
      nowMs < new Date(attempt.deadline_at).getTime()
    ) {
      return { kind: "redirect_live", attemptId: attempt.id };
    }

    if (attempt.submitted_at === null) {
      await supabase.rpc("finalize_expired_attempts", { p_exam_id: exam.id });
    }
    return { kind: "redirect_result", attemptId: attempt.id };
  }

  const opensMs = new Date(exam.opens_at).getTime();
  const closesMs = new Date(exam.closes_at).getTime();

  if (nowMs < opensMs) {
    return {
      kind: "closed_or_unopened",
      title: exam.title,
      className: exam.classes?.name ?? "Class",
      message: `This exam opens at ${formatColomboDateTime(exam.opens_at)}.`,
    };
  }

  if (nowMs >= closesMs) {
    return {
      kind: "closed_or_unopened",
      title: exam.title,
      className: exam.classes?.name ?? "Class",
      message: `This exam closed at ${formatColomboDateTime(exam.closes_at)}.`,
    };
  }

  const counts = await countQuestionsForExamIds(supabase, [exam.id]);
  const questionCount = counts.get(exam.id) ?? 0;

  return {
    kind: "ready",
    examId: exam.id,
    title: exam.title,
    className: exam.classes?.name ?? "Class",
    academicYear: exam.classes?.academic_year ?? 0,
    durationMinutes: exam.duration_minutes,
    closesLabel: formatColomboDateTime(exam.closes_at),
    questionCount,
  };
}

async function signQuestionMediaMap(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: ReadonlyArray<{
    question_image_path?: string | null;
    option_a_image_path?: string | null;
    option_b_image_path?: string | null;
    option_c_image_path?: string | null;
    option_d_image_path?: string | null;
  }>,
  expiresInSeconds: number
): Promise<Map<string, string>> {
  const paths = Array.from(
    new Set(
      rows
        .flatMap((r) => [
          r.question_image_path ?? null,
          r.option_a_image_path ?? null,
          r.option_b_image_path ?? null,
          r.option_c_image_path ?? null,
          r.option_d_image_path ?? null,
        ])
        .filter((p): p is string => typeof p === "string" && p.length > 0)
    )
  );

  const map = new Map<string, string>();
  if (paths.length === 0) return map;

  const { data } = await supabase.storage
    .from("question-media")
    .createSignedUrls(paths, expiresInSeconds);

  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      map.set(item.path, item.signedUrl);
    }
  }
  return map;
}

export interface LiveExamQuestionPayload {
  display_order: number;
  question_id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_image_url: string | null;
  option_a_image_url: string | null;
  option_b_image_url: string | null;
  option_c_image_url: string | null;
  option_d_image_url: string | null;
  selected_option: McqOption | null;
}

export async function fetchLiveAttemptSessionData(attemptId: string): Promise<
  | { kind: "not_found" }
  | { kind: "redirect_result" }
  | {
      kind: "active";
      attemptId: string;
      examTitle: string;
      className: string;
      shuffleSeed: number;
      deadlineAtIso: string;
      serverNowMs: number;
      initialViolationCount: number;
      questions: LiveExamQuestionPayload[];
    }
> {
  const supabase = await createClient();

  const { data: attempt, error: attemptError } = await supabase
    .from("attempts")
    .select(
      "id, exam_id, deadline_at, submitted_at, shuffle_seed, violation_count, exams(id, title, classes(name))"
    )
    .eq("id", attemptId)
    .maybeSingle<{
      id: string;
      exam_id: string;
      deadline_at: string;
      submitted_at: string | null;
      shuffle_seed: number;
      violation_count: number;
      exams: {
        id: string;
        title: string;
        classes: { name: string } | null;
      } | null;
    }>();

  if (attemptError) {
    await logError("student.exams.liveAttempt", attemptError, { attemptId });
    throw new Error("Failed to load exam attempt.");
  }

  if (!attempt) {
    return { kind: "not_found" };
  }

  // If already submitted or deadline_at has passed when page loads, finalize and go to result
  if (
    attempt.submitted_at !== null ||
    new Date(attempt.deadline_at).getTime() <= Date.now()
  ) {
    if (attempt.submitted_at === null) {
      await supabase.rpc("submit_attempt", { p_attempt_id: attemptId });
    }
    return { kind: "redirect_result" };
  }

  const { data: rpcRows, error: rpcError } = await supabase.rpc(
    "get_attempt_questions",
    { p_attempt_id: attemptId }
  );

  const serverNowMs = Date.now();

  if (rpcError) {
    const parsed = parseDbError(rpcError);
    if (
      parsed.code === "ATTEMPT_SUBMITTED" ||
      parsed.code === "ATTEMPT_EXPIRED"
    ) {
      await supabase.rpc("submit_attempt", { p_attempt_id: attemptId });
      return { kind: "redirect_result" };
    }
    await logError("student.exams.getAttemptQuestions", rpcError, { attemptId });
    throw new Error("Failed to load exam questions.");
  }

  const rawList = (rpcRows ?? []) as Array<{
    display_order: number;
    question_id: string;
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    selected_option: string | null;
    deadline_at: string;
    question_image_path: string | null;
    option_a_image_path: string | null;
    option_b_image_path: string | null;
    option_c_image_path: string | null;
    option_d_image_path: string | null;
  }>;

  const authoritativeDeadline =
    rawList[0]?.deadline_at ?? attempt.deadline_at;
  const remainingSec = Math.max(
    300,
    Math.ceil((new Date(authoritativeDeadline).getTime() - serverNowMs) / 1000) +
      120
  );
  const signedMap = await signQuestionMediaMap(supabase, rawList, remainingSec);

  const questions: LiveExamQuestionPayload[] = rawList.map((row) => ({
    display_order: row.display_order,
    question_id: row.question_id,
    question_text: row.question_text,
    option_a: row.option_a,
    option_b: row.option_b,
    option_c: row.option_c,
    option_d: row.option_d,
    question_image_url: row.question_image_path
      ? (signedMap.get(row.question_image_path) ?? null)
      : null,
    option_a_image_url: row.option_a_image_path
      ? (signedMap.get(row.option_a_image_path) ?? null)
      : null,
    option_b_image_url: row.option_b_image_path
      ? (signedMap.get(row.option_b_image_path) ?? null)
      : null,
    option_c_image_url: row.option_c_image_path
      ? (signedMap.get(row.option_c_image_path) ?? null)
      : null,
    option_d_image_url: row.option_d_image_path
      ? (signedMap.get(row.option_d_image_path) ?? null)
      : null,
    selected_option:
      row.selected_option === "A" ||
      row.selected_option === "B" ||
      row.selected_option === "C" ||
      row.selected_option === "D"
        ? row.selected_option
        : null,
  }));

  return {
    kind: "active",
    attemptId: attempt.id,
    examTitle: attempt.exams?.title ?? "Online Exam",
    className: attempt.exams?.classes?.name ?? "Class",
    shuffleSeed: attempt.shuffle_seed,
    deadlineAtIso: authoritativeDeadline,
    serverNowMs,
    initialViolationCount: attempt.violation_count ?? 0,
    questions,
  };
}

export interface AttemptReviewRow {
  display_order: number;
  question_position: number;
  question_id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_image_url: string | null;
  option_a_image_url: string | null;
  option_b_image_url: string | null;
  option_c_image_url: string | null;
  option_d_image_url: string | null;
  selected_option: McqOption | null;
  correct_option: McqOption;
  is_correct: boolean;
}

export async function fetchAttemptResultPageData(attemptId: string): Promise<
  | { kind: "not_found" }
  | { kind: "redirect_live" }
  | {
      kind: "result";
      attemptId: string;
      examTitle: string;
      className: string;
      academicYear: number;
      correctCount: number;
      totalQuestions: number;
      percentageLabel: string;
      submittedAtLabel: string;
      closesAtLabel: string;
      canViewReview: boolean;
      shuffleSeed: number;
      reviewRows: AttemptReviewRow[];
    }
> {
  const supabase = await createClient();

  const fetchAttempt = () =>
    supabase
      .from("attempts")
      .select(
        "id, exam_id, deadline_at, submitted_at, correct_count, total_questions, shuffle_seed, exams(id, title, closes_at, classes(name, academic_year))"
      )
      .eq("id", attemptId)
      .maybeSingle<{
        id: string;
        exam_id: string;
        deadline_at: string;
        submitted_at: string | null;
        correct_count: number | null;
        total_questions: number | null;
        shuffle_seed: number;
        exams: {
          id: string;
          title: string;
          closes_at: string;
          classes: { name: string; academic_year: number } | null;
        } | null;
      }>();

  const initialRes = await fetchAttempt();

  if (initialRes.error) {
    await logError("student.exams.result.initial", initialRes.error, {
      attemptId,
    });
    throw new Error("Failed to load exam result.");
  }

  let attempt = initialRes.data;
  if (!attempt) {
    return { kind: "not_found" };
  }

  const nowMs = Date.now();

  if (attempt.submitted_at === null) {
    if (nowMs < new Date(attempt.deadline_at).getTime()) {
      return { kind: "redirect_live" };
    }

    // Deadline passed -> lazily finalize before reading score
    await supabase.rpc("finalize_expired_attempts", {
      p_exam_id: attempt.exam_id,
    });
    const refreshed = await fetchAttempt();
    if (refreshed.error || !refreshed.data) {
      if (refreshed.error) {
        await logError("student.exams.result.finalizeRefresh", refreshed.error, {
          attemptId,
        });
      }
      throw new Error("Failed to finalize expired exam attempt.");
    }
    attempt = refreshed.data;
  }

  const correctCount = attempt.correct_count ?? 0;
  const totalQuestions = attempt.total_questions ?? 0;
  const percentageLabel =
    totalQuestions > 0
      ? ((correctCount * 100) / totalQuestions).toFixed(1)
      : "0.0";

  const closesAtIso = attempt.exams?.closes_at ?? new Date(0).toISOString();
  const closesAtMs = new Date(closesAtIso).getTime();
  const canViewReview = Date.now() > closesAtMs;

  let reviewRows: AttemptReviewRow[] = [];
  if (canViewReview) {
    const { data: reviewData, error: reviewError } = await supabase.rpc(
      "get_attempt_review",
      { p_attempt_id: attemptId }
    );

    if (reviewError) {
      await logError("student.exams.result.review", reviewError, { attemptId });
      throw new Error("Failed to load exam answer review.");
    }

    const rawReview = (reviewData ?? []) as Array<{
      display_order: number;
      question_position: number;
      question_id: string;
      question_text: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      selected_option: string | null;
      correct_option: string;
      is_correct: boolean;
      question_image_path: string | null;
      option_a_image_path: string | null;
      option_b_image_path: string | null;
      option_c_image_path: string | null;
      option_d_image_path: string | null;
    }>;

    const reviewSignedMap = await signQuestionMediaMap(supabase, rawReview, 300);

    reviewRows = rawReview.map((r) => ({
      display_order: r.display_order,
      question_position: r.question_position,
      question_id: r.question_id,
      question_text: r.question_text,
      option_a: r.option_a,
      option_b: r.option_b,
      option_c: r.option_c,
      option_d: r.option_d,
      question_image_url: r.question_image_path
        ? (reviewSignedMap.get(r.question_image_path) ?? null)
        : null,
      option_a_image_url: r.option_a_image_path
        ? (reviewSignedMap.get(r.option_a_image_path) ?? null)
        : null,
      option_b_image_url: r.option_b_image_path
        ? (reviewSignedMap.get(r.option_b_image_path) ?? null)
        : null,
      option_c_image_url: r.option_c_image_path
        ? (reviewSignedMap.get(r.option_c_image_path) ?? null)
        : null,
      option_d_image_url: r.option_d_image_path
        ? (reviewSignedMap.get(r.option_d_image_path) ?? null)
        : null,
      selected_option:
        r.selected_option === "A" ||
        r.selected_option === "B" ||
        r.selected_option === "C" ||
        r.selected_option === "D"
          ? r.selected_option
          : null,
      correct_option: (["A", "B", "C", "D"].includes(r.correct_option)
        ? r.correct_option
        : "A") as McqOption,
      is_correct: r.is_correct,
    }));
  }

  return {
    kind: "result",
    attemptId: attempt.id,
    examTitle: attempt.exams?.title ?? "Online Exam",
    className: attempt.exams?.classes?.name ?? "Class",
    academicYear: attempt.exams?.classes?.academic_year ?? 0,
    correctCount,
    totalQuestions,
    percentageLabel,
    submittedAtLabel: attempt.submitted_at
      ? formatColomboDateTime(attempt.submitted_at)
      : "—",
    closesAtLabel: formatColomboDateTime(closesAtIso),
    canViewReview,
    shuffleSeed: attempt.shuffle_seed,
    reviewRows,
  };
}
