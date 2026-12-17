import "server-only";
import type { ExamClassOption } from "@/app/(admin)/admin/exams/CreateExamCard";
import type { AdminExamListItem } from "@/app/(admin)/admin/exams/ExamListRowCard";
import type { AdminExamQuestionItem } from "@/app/(admin)/admin/exams/[examId]/ExamQuestionsSection";
import {
  formatMarksPerQuestion,
  getExamLockState,
  getExamStatusInfo,
  type ExamLockState,
  type ExamStatusInfo,
  type McqOption,
} from "@/lib/exams/status";
import { createClient } from "@/lib/supabase/server";
import { logError } from "@/lib/log";
import {
  formatColomboDateTime,
  utcIsoToColomboDateTimeLocal,
} from "@/lib/utils/datetime";

interface RawExamListRow {
  id: string;
  title: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  is_published: boolean;
  classes: {
    id: string;
    name: string;
    academic_year: number;
  } | null;
  questions: Array<{ count: number }> | null;
  attempts: Array<{ count: number }> | null;
}

interface RawExamDetailRow {
  id: string;
  class_id: string;
  title: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  is_published: boolean;
  classes: {
    id: string;
    name: string;
    academic_year: number;
  } | null;
}

interface RawQuestionWithKey {
  id: string;
  position: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_image_path: string | null;
  option_a_image_path: string | null;
  option_b_image_path: string | null;
  option_c_image_path: string | null;
  option_d_image_path: string | null;
  question_keys:
    | { correct_option: McqOption }
    | Array<{ correct_option: McqOption }>
    | null;
}

export async function fetchAdminExamsListData(pagination?: {
  from: number;
  to: number;
}): Promise<{
  classes: ExamClassOption[];
  exams: AdminExamListItem[];
  totalExams: number;
  defaultOpensLocal: string;
  defaultClosesLocal: string;
}> {
  const supabase = await createClient();
  const from = pagination?.from ?? 0;
  const to = pagination?.to ?? 24;

  const [classesRes, examsRes] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .eq("is_archived", false)
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("exams")
      .select(
        "id, title, opens_at, closes_at, duration_minutes, is_published, classes(id, name, academic_year), questions(count), attempts(count)",
        { count: "exact" }
      )
      .order("opens_at", { ascending: false })
      .range(from, to),
  ]);

  if (classesRes.error || examsRes.error) {
    await logError(
      "admin.exams.list",
      classesRes.error ?? examsRes.error
    );
    throw new Error("Failed to load exams or classes.");
  }

  const classes: ExamClassOption[] = classesRes.data ?? [];
  const rawExams = (examsRes.data ?? []) as unknown as RawExamListRow[];
  const nowMs = Date.now();

  const nextHourUtc = new Date(
    Math.ceil(nowMs / 3_600_000) * 3_600_000 + 3_600_000
  );
  const twoHoursLaterUtc = new Date(nextHourUtc.getTime() + 2 * 3_600_000);

  const exams: AdminExamListItem[] = rawExams.map((row) => {
    const questionCount = row.questions?.[0]?.count ?? 0;
    const attemptCount = row.attempts?.[0]?.count ?? 0;
    const statusInfo = getExamStatusInfo(row, nowMs);
    const lockState = getExamLockState(row, attemptCount, nowMs);

    return {
      id: row.id,
      title: row.title,
      className: row.classes?.name ?? "Unknown class",
      academicYear: row.classes?.academic_year ?? 0,
      opensLabel: formatColomboDateTime(row.opens_at),
      closesLabel: formatColomboDateTime(row.closes_at),
      durationMinutes: row.duration_minutes,
      isPublished: row.is_published,
      statusLabel: statusInfo.label,
      statusBadgeVariant: statusInfo.badgeVariant,
      questionCount,
      marksPerQuestionLabel: formatMarksPerQuestion(questionCount),
      attemptCount,
      canUnpublish: lockState.canUnpublish,
      canDelete: lockState.canDelete,
    };
  });

  return {
    classes,
    exams,
    totalExams: examsRes.count ?? exams.length,
    defaultOpensLocal: utcIsoToColomboDateTimeLocal(nextHourUtc.toISOString()),
    defaultClosesLocal: utcIsoToColomboDateTimeLocal(
      twoHoursLaterUtc.toISOString()
    ),
  };
}

export interface KeyCorrectionHistoryItem {
  id: string;
  questionId: string;
  questionPosition: number | null;
  actionType: "key_change" | "void_award_all" | "void_exclude";
  oldOption: string | null;
  newOption: string | null;
  reason: string;
  correctedByName: string;
  correctedAtLabel: string;
  attemptsAffected: number;
  resultsChanged: number;
}

export async function fetchAdminExamDetailData(examId: string): Promise<{
  exam: RawExamDetailRow;
  classes: ExamClassOption[];
  questions: AdminExamQuestionItem[];
  attemptCount: number;
  submittedAttemptCount: number;
  keyCorrections: KeyCorrectionHistoryItem[];
  statusInfo: ExamStatusInfo;
  lockState: ExamLockState;
  marksPerQuestionLabel: string;
  initialOpensLocal: string;
  initialClosesLocal: string;
} | null> {
  const supabase = await createClient();

  const [
    examRes,
    classesRes,
    questionsRes,
    attemptsCountRes,
    submittedCountRes,
    correctionsRes,
  ] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, class_id, title, opens_at, closes_at, duration_minutes, is_published, classes(id, name, academic_year)"
      )
      .eq("id", examId)
      .maybeSingle<RawExamDetailRow>(),
    supabase
      .from("classes")
      .select("id, name, academic_year")
      .eq("is_archived", false)
      .order("academic_year", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("questions")
      .select(
        "id, position, question_text, option_a, option_b, option_c, option_d, question_image_path, option_a_image_path, option_b_image_path, option_c_image_path, option_d_image_path, void_policy, question_keys(correct_option)"
      )
      .eq("exam_id", examId)
      .order("position", { ascending: true }),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId)
      .not("submitted_at", "is", null),
    supabase
      .from("key_corrections")
      .select(
        "id, question_id, action_type, old_option, new_option, reason, corrected_at, attempts_affected, results_changed, profiles(full_name), questions(position)"
      )
      .eq("exam_id", examId)
      .order("corrected_at", { ascending: false }),
  ]);

  if (examRes.error) {
    await logError("admin.exams.detail", examRes.error, { examId });
    throw new Error("Failed to load exam details.");
  }

  if (!examRes.data) {
    return null;
  }

  if (classesRes.error || questionsRes.error || attemptsCountRes.error) {
    await logError(
      "admin.exams.detail.children",
      classesRes.error ?? questionsRes.error ?? attemptsCountRes.error,
      { examId }
    );
    throw new Error("Failed to load exam questions or class list.");
  }

  const exam = examRes.data;
  const classes: ExamClassOption[] = classesRes.data ?? [];
  const attemptCount = attemptsCountRes.count ?? 0;
  const submittedAttemptCount = submittedCountRes.count ?? 0;

  const rawQuestions = (questionsRes.data ??
    []) as unknown as Array<
    RawQuestionWithKey & { void_policy?: "award_all" | "exclude" | null }
  >;

  const mediaPaths = Array.from(
    new Set(
      rawQuestions
        .flatMap((r) => [
          r.question_image_path,
          r.option_a_image_path,
          r.option_b_image_path,
          r.option_c_image_path,
          r.option_d_image_path,
        ])
        .filter((p): p is string => typeof p === "string" && p.length > 0)
    )
  );

  const signedMediaMap = new Map<string, string>();
  if (mediaPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("question-media")
      .createSignedUrls(mediaPaths, 300);

    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedMediaMap.set(item.path, item.signedUrl);
      }
    }
  }

  const questions: AdminExamQuestionItem[] = rawQuestions.map((row) => {
    const keyObj = Array.isArray(row.question_keys)
      ? row.question_keys[0]
      : row.question_keys;

    return {
      id: row.id,
      position: row.position,
      question_text: row.question_text,
      option_a: row.option_a,
      option_b: row.option_b,
      option_c: row.option_c,
      option_d: row.option_d,
      question_image_path: row.question_image_path,
      option_a_image_path: row.option_a_image_path,
      option_b_image_path: row.option_b_image_path,
      option_c_image_path: row.option_c_image_path,
      option_d_image_path: row.option_d_image_path,
      question_image_url: row.question_image_path
        ? (signedMediaMap.get(row.question_image_path) ?? null)
        : null,
      option_a_image_url: row.option_a_image_path
        ? (signedMediaMap.get(row.option_a_image_path) ?? null)
        : null,
      option_b_image_url: row.option_b_image_path
        ? (signedMediaMap.get(row.option_b_image_path) ?? null)
        : null,
      option_c_image_url: row.option_c_image_path
        ? (signedMediaMap.get(row.option_c_image_path) ?? null)
        : null,
      option_d_image_url: row.option_d_image_path
        ? (signedMediaMap.get(row.option_d_image_path) ?? null)
        : null,
      correct_option: keyObj?.correct_option ?? "A",
      void_policy: row.void_policy ?? null,
    };
  });

  const rawCorrections = (correctionsRes.data ?? []) as unknown as Array<{
    id: string;
    question_id: string;
    action_type: "key_change" | "void_award_all" | "void_exclude";
    old_option: string | null;
    new_option: string | null;
    reason: string;
    corrected_at: string;
    attempts_affected: number;
    results_changed: number;
    profiles: { full_name: string } | null;
    questions: { position: number } | null;
  }>;

  const keyCorrections: KeyCorrectionHistoryItem[] = rawCorrections.map((c) => ({
    id: c.id,
    questionId: c.question_id,
    questionPosition: c.questions?.position ?? null,
    actionType: c.action_type,
    oldOption: c.old_option,
    newOption: c.new_option,
    reason: c.reason,
    correctedByName: c.profiles?.full_name ?? "Teacher",
    correctedAtLabel: utcIsoToColomboDateTimeLocal(c.corrected_at).replace(
      "T",
      " "
    ),
    attemptsAffected: c.attempts_affected,
    resultsChanged: c.results_changed,
  }));

  const activeQuestionCount = questions.filter(
    (q) => q.void_policy !== "exclude"
  ).length;
  const nowMs = Date.now();
  const statusInfo = getExamStatusInfo(exam, nowMs);
  const lockState = getExamLockState(exam, attemptCount, nowMs);

  return {
    exam,
    classes,
    questions,
    attemptCount,
    submittedAttemptCount,
    keyCorrections,
    statusInfo,
    lockState,
    marksPerQuestionLabel: formatMarksPerQuestion(activeQuestionCount),
    initialOpensLocal: utcIsoToColomboDateTimeLocal(exam.opens_at),
    initialClosesLocal: utcIsoToColomboDateTimeLocal(exam.closes_at),
  };
}


export interface LiveExamProgressRow {
  studentId: string;
  fullName: string;
  studentCode: string;
  attemptId: string | null;
  status: "not_started" | "in_progress" | "submitted";
  answeredCount: number;
  totalQuestions: number;
  deadlineAtIso: string | null;
  submittedAtIso: string | null;
  submittedAtLabel: string | null;
  violationCount: number;
  lastActivityAtIso: string | null;
  lastActivityLabel: string;
}

export async function fetchAdminExamLiveMonitorData(examId: string): Promise<{
  exam: {
    id: string;
    title: string;
    className: string;
    academicYear: number;
    opensLabel: string;
    closesLabel: string;
    durationMinutes: number;
    statusLabel: string;
    badgeVariant: ExamStatusInfo["badgeVariant"];
  };
  rows: LiveExamProgressRow[];
  serverNowMs: number;
} | null> {
  const supabase = await createClient();

  const [examRes, progressRes] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, title, opens_at, closes_at, duration_minutes, is_published, classes(name, academic_year)"
      )
      .eq("id", examId)
      .maybeSingle<{
        id: string;
        title: string;
        opens_at: string;
        closes_at: string;
        duration_minutes: number;
        is_published: boolean;
        classes: { name: string; academic_year: number } | null;
      }>(),
    supabase.rpc("admin_exam_progress", { p_exam_id: examId }),
  ]);

  if (examRes.error) {
    await logError("admin.exams.live.exam", examRes.error, { examId });
    throw new Error("Failed to load live exam details.");
  }

  if (!examRes.data) {
    return null;
  }

  if (progressRes.error) {
    await logError("admin.exams.live.progress", progressRes.error, { examId });
    throw new Error("Failed to load live exam progress.");
  }

  const nowMs = Date.now();
  const statusInfo = getExamStatusInfo(examRes.data, nowMs);

  const rawRows = (progressRes.data ?? []) as Array<{
    student_id: string;
    full_name: string;
    student_code: string | null;
    attempt_id: string | null;
    status: "not_started" | "in_progress" | "submitted";
    answered_count: number;
    total_questions: number;
    deadline_at: string | null;
    submitted_at: string | null;
    violation_count: number;
    last_activity_at: string | null;
  }>;

  const rows: LiveExamProgressRow[] = rawRows.map((row) => ({
    studentId: row.student_id,
    fullName: row.full_name,
    studentCode: row.student_code ?? "—",
    attemptId: row.attempt_id,
    status: row.status,
    answeredCount: row.answered_count,
    totalQuestions: row.total_questions,
    deadlineAtIso: row.deadline_at,
    submittedAtIso: row.submitted_at,
    submittedAtLabel: row.submitted_at
      ? formatColomboDateTime(row.submitted_at)
      : null,
    violationCount: row.violation_count,
    lastActivityAtIso: row.last_activity_at,
    lastActivityLabel: row.last_activity_at
      ? formatColomboDateTime(row.last_activity_at)
      : "—",
  }));

  return {
    exam: {
      id: examRes.data.id,
      title: examRes.data.title,
      className: examRes.data.classes?.name ?? "Class",
      academicYear: examRes.data.classes?.academic_year ?? 0,
      opensLabel: formatColomboDateTime(examRes.data.opens_at),
      closesLabel: formatColomboDateTime(examRes.data.closes_at),
      durationMinutes: examRes.data.duration_minutes,
      statusLabel: statusInfo.label,
      badgeVariant: statusInfo.badgeVariant,
    },
    rows,
    serverNowMs: nowMs,
  };
}
