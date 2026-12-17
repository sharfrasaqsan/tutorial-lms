"use client";

import { useId, useState, useTransition } from "react";
import { Button, Input, RichMathText } from "@/components/ui";
import {
  createQuestionImageUploadAction,
  finalizeQuestionImageAction,
  saveSingleQuestionAction,
  type QuestionDraftInput,
} from "@/lib/admin/exams-actions";
import { MCQ_OPTIONS, type McqOption } from "@/lib/exams/status";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils/cn";

export interface QuestionEditorInitialValues extends QuestionDraftInput {
  question_image_url?: string | null;
  option_a_image_url?: string | null;
  option_b_image_url?: string | null;
  option_c_image_url?: string | null;
  option_d_image_url?: string | null;
}

export interface QuestionEditorFormProps {
  examId: string;
  questionId?: string | null;
  initialValues?: QuestionEditorInitialValues;
  submitLabel?: string;
  onCancel?: () => void;
  onSaved?: () => void;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

async function reencodeImageStripExif(
  file: File
): Promise<{ blob: Blob; ext: "jpg" | "png" | "webp"; contentType: string }> {
  const mime = file.type.toLowerCase();
  const ext: "jpg" | "png" | "webp" =
    mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const contentType =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

  if (typeof window === "undefined" || typeof createImageBitmap !== "function") {
    return { blob: file, ext, contentType };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { blob: file, ext, contentType };
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const reencoded = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b),
        contentType,
        contentType === "image/png" ? undefined : 0.92
      );
    });

    if (reencoded && reencoded.size > 0 && reencoded.size <= MAX_IMAGE_BYTES) {
      return { blob: reencoded, ext, contentType };
    }
  } catch {
    // Fall back to original file bytes; server still validates magic bytes & size
  }

  return { blob: file, ext, contentType };
}

function ImageSlotControl({
  label,
  examId,
  imagePath,
  imageUrl,
  disabled,
  onUploaded,
  onRemove,
  onError,
}: {
  label: string;
  examId: string;
  imagePath: string | null;
  imageUrl: string | null;
  disabled: boolean;
  onUploaded: (path: string, url: string) => void;
  onRemove: () => void;
  onError: (msg: string) => void;
}) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      onError("Only JPEG, PNG, and WebP images are supported.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError("Image must be 2 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const prepared = await reencodeImageStripExif(file);
      if (prepared.blob.size > MAX_IMAGE_BYTES) {
        onError("Image exceeds 2 MB limit.");
        return;
      }

      const tokenRes = await createQuestionImageUploadAction(
        examId,
        prepared.ext,
        prepared.blob.size
      );
      if (!tokenRes.ok || !tokenRes.objectKey || !tokenRes.path || !tokenRes.token) {
        onError(tokenRes.error ?? "Could not start image upload.");
        return;
      }

      const supabase = createClient();
      const { error: uploadErr } = await supabase.storage
        .from("question-media")
        .uploadToSignedUrl(tokenRes.path, tokenRes.token, prepared.blob, {
          contentType: prepared.contentType,
          upsert: false,
        });

      if (uploadErr) {
        onError("Failed to upload image to storage.");
        return;
      }

      const finalized = await finalizeQuestionImageAction(
        examId,
        tokenRes.objectKey
      );
      if (!finalized.ok || !finalized.path || !finalized.signedUrl) {
        onError(finalized.error ?? "Uploaded image failed verification.");
        return;
      }

      onUploaded(finalized.path, finalized.signedUrl);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label
        htmlFor={inputId}
        className={cn(
          "inline-flex min-h-[38px] cursor-pointer items-center rounded-lg border border-line bg-bg px-3 text-xs font-medium text-ink hover:bg-white",
          (disabled || uploading) && "pointer-events-none opacity-60"
        )}
      >
        {uploading ? "Uploading..." : imagePath ? `Replace ${label}` : `Attach ${label} (<=2 MB)`}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || uploading}
        onChange={handleFileSelect}
        className="sr-only"
      />
      {imagePath && (
        <>
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={`${label} preview`}
              className="h-12 w-auto rounded border border-line object-contain bg-white"
            />
          ) : (
            <span className="text-xs text-muted">Image attached</span>
          )}
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={onRemove}
            className="text-xs font-medium text-accent hover:underline"
          >
            Remove
          </button>
        </>
      )}
    </div>
  );
}

const emptyDraft: QuestionEditorInitialValues = {
  question_text: "",
  option_a: "",
  option_b: "",
  option_c: "",
  option_d: "",
  correct_option: "A",
};

export function QuestionEditorForm({
  examId,
  questionId = null,
  initialValues = emptyDraft,
  submitLabel = "Add question",
  onCancel,
  onSaved,
}: QuestionEditorFormProps) {
  const textareaId = useId();
  const radioGroupName = useId();
  const [questionText, setQuestionText] = useState(
    initialValues.question_text
  );
  const [optionA, setOptionA] = useState(initialValues.option_a);
  const [optionB, setOptionB] = useState(initialValues.option_b);
  const [optionC, setOptionC] = useState(initialValues.option_c);
  const [optionD, setOptionD] = useState(initialValues.option_d);
  const [correctOption, setCorrectOption] = useState<McqOption>(
    initialValues.correct_option
  );

  const [qImgPath, setQImgPath] = useState<string | null>(
    initialValues.question_image_path ?? null
  );
  const [qImgUrl, setQImgUrl] = useState<string | null>(
    initialValues.question_image_url ?? null
  );
  const [optAImgPath, setOptAImgPath] = useState<string | null>(
    initialValues.option_a_image_path ?? null
  );
  const [optAImgUrl, setOptAImgUrl] = useState<string | null>(
    initialValues.option_a_image_url ?? null
  );
  const [optBImgPath, setOptBImgPath] = useState<string | null>(
    initialValues.option_b_image_path ?? null
  );
  const [optBImgUrl, setOptBImgUrl] = useState<string | null>(
    initialValues.option_b_image_url ?? null
  );
  const [optCImgPath, setOptCImgPath] = useState<string | null>(
    initialValues.option_c_image_path ?? null
  );
  const [optCImgUrl, setOptCImgUrl] = useState<string | null>(
    initialValues.option_c_image_url ?? null
  );
  const [optDImgPath, setOptDImgPath] = useState<string | null>(
    initialValues.option_d_image_path ?? null
  );
  const [optDImgUrl, setOptDImgUrl] = useState<string | null>(
    initialValues.option_d_image_url ?? null
  );

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const hasMathPreview = [questionText, optionA, optionB, optionC, optionD].some(
    (s) => s.includes("$")
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const result = await saveSingleQuestionAction(examId, questionId, {
        question_text: questionText,
        option_a: optionA,
        option_b: optionB,
        option_c: optionC,
        option_d: optionD,
        correct_option: correctOption,
        question_image_path: qImgPath,
        option_a_image_path: optAImgPath,
        option_b_image_path: optBImgPath,
        option_c_image_path: optCImgPath,
        option_d_image_path: optDImgPath,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (questionId === null) {
        setQuestionText("");
        setOptionA("");
        setOptionB("");
        setOptionC("");
        setOptionD("");
        setCorrectOption("A");
        setQImgPath(null);
        setQImgUrl(null);
        setOptAImgPath(null);
        setOptAImgUrl(null);
        setOptBImgPath(null);
        setOptBImgUrl(null);
        setOptCImgPath(null);
        setOptCImgUrl(null);
        setOptDImgPath(null);
        setOptDImgUrl(null);
        setMessage(result.message ?? "Question added.");
      }

      onSaved?.();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textareaId} className="text-sm font-medium text-ink">
          Question text (supports inline LaTeX with $...$)
        </label>
        <textarea
          id={textareaId}
          rows={3}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          disabled={isPending}
          placeholder="Enter the multiple-choice question stem (e.g. Solve $x^2 - 4 = 0$)..."
          className="w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:bg-bg disabled:text-muted"
          required
        />
        <ImageSlotControl
          label="question image"
          examId={examId}
          imagePath={qImgPath}
          imageUrl={qImgUrl}
          disabled={isPending}
          onUploaded={(p, u) => {
            setError(null);
            setQImgPath(p);
            setQImgUrl(u);
          }}
          onRemove={() => {
            setQImgPath(null);
            setQImgUrl(null);
          }}
          onError={(msg) => setError(msg)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Input
            label="Option A"
            value={optionA}
            onChange={(e) => setOptionA(e.target.value)}
            disabled={isPending}
            required
          />
          <ImageSlotControl
            label="Option A image"
            examId={examId}
            imagePath={optAImgPath}
            imageUrl={optAImgUrl}
            disabled={isPending}
            onUploaded={(p, u) => {
              setError(null);
              setOptAImgPath(p);
              setOptAImgUrl(u);
            }}
            onRemove={() => {
              setOptAImgPath(null);
              setOptAImgUrl(null);
            }}
            onError={(msg) => setError(msg)}
          />
        </div>

        <div className="space-y-1.5">
          <Input
            label="Option B"
            value={optionB}
            onChange={(e) => setOptionB(e.target.value)}
            disabled={isPending}
            required
          />
          <ImageSlotControl
            label="Option B image"
            examId={examId}
            imagePath={optBImgPath}
            imageUrl={optBImgUrl}
            disabled={isPending}
            onUploaded={(p, u) => {
              setError(null);
              setOptBImgPath(p);
              setOptBImgUrl(u);
            }}
            onRemove={() => {
              setOptBImgPath(null);
              setOptBImgUrl(null);
            }}
            onError={(msg) => setError(msg)}
          />
        </div>

        <div className="space-y-1.5">
          <Input
            label="Option C"
            value={optionC}
            onChange={(e) => setOptionC(e.target.value)}
            disabled={isPending}
            required
          />
          <ImageSlotControl
            label="Option C image"
            examId={examId}
            imagePath={optCImgPath}
            imageUrl={optCImgUrl}
            disabled={isPending}
            onUploaded={(p, u) => {
              setError(null);
              setOptCImgPath(p);
              setOptCImgUrl(u);
            }}
            onRemove={() => {
              setOptCImgPath(null);
              setOptCImgUrl(null);
            }}
            onError={(msg) => setError(msg)}
          />
        </div>

        <div className="space-y-1.5">
          <Input
            label="Option D"
            value={optionD}
            onChange={(e) => setOptionD(e.target.value)}
            disabled={isPending}
            required
          />
          <ImageSlotControl
            label="Option D image"
            examId={examId}
            imagePath={optDImgPath}
            imageUrl={optDImgUrl}
            disabled={isPending}
            onUploaded={(p, u) => {
              setError(null);
              setOptDImgPath(p);
              setOptDImgUrl(u);
            }}
            onRemove={() => {
              setOptDImgPath(null);
              setOptDImgUrl(null);
            }}
            onError={(msg) => setError(msg)}
          />
        </div>
      </div>

      {hasMathPreview && (
        <div className="rounded-[10px] border border-line bg-bg p-3.5 text-sm">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Live maths preview
          </p>
          <div className="font-medium text-ink">
            <RichMathText text={questionText || "—"} />
          </div>
          <div className="mt-2 grid gap-1.5 text-xs text-ink sm:grid-cols-2">
            <div>
              <strong>A:</strong> <RichMathText text={optionA || "—"} />
            </div>
            <div>
              <strong>B:</strong> <RichMathText text={optionB || "—"} />
            </div>
            <div>
              <strong>C:</strong> <RichMathText text={optionC || "—"} />
            </div>
            <div>
              <strong>D:</strong> <RichMathText text={optionD || "—"} />
            </div>
          </div>
        </div>
      )}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-ink">Correct answer</legend>
        <div className="flex flex-wrap gap-2">
          {MCQ_OPTIONS.map((opt) => {
            const active = correctOption === opt;
            return (
              <label
                key={opt}
                className={cn(
                  "inline-flex min-h-[44px] min-w-[64px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-white text-ink hover:bg-bg"
                )}
              >
                <input
                  type="radio"
                  name={radioGroupName}
                  value={opt}
                  checked={active}
                  disabled={isPending}
                  onChange={() => setCorrectOption(opt)}
                  className="sr-only"
                />
                <span>Option {opt}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm font-medium text-accent">
          {error}
        </p>
      ) : message ? (
        <p role="status" className="text-sm font-medium text-teal">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="secondary"
            disabled={isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" isLoading={isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
