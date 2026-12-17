import "server-only";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { redactContext, redactText } from "./redact";

async function getRequestId(): Promise<string | undefined> {
  try {
    const hdrs = await headers();
    return (
      hdrs.get("x-request-id") ??
      hdrs.get("x-vercel-id") ??
      undefined
    );
  } catch {
    return undefined;
  }
}

function extractErrorMeta(error: unknown): {
  message: string;
  code: string | null;
} {
  if (error instanceof Error) {
    const withCode = error as Error & { code?: unknown; details?: unknown };
    const code =
      typeof withCode.code === "string"
        ? withCode.code
        : typeof withCode.details === "string"
          ? withCode.details
          : null;
    return {
      message: redactText(error.message || "Unknown error"),
      code,
    };
  }

  if (error && typeof error === "object") {
    const obj = error as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
    };
    const message =
      typeof obj.message === "string" ? redactText(obj.message) : "Error object";
    const code =
      typeof obj.code === "string"
        ? obj.code
        : typeof obj.details === "string"
          ? obj.details
          : null;
    return { message, code };
  }

  return {
    message: typeof error === "string" ? redactText(error) : "Unknown error",
    code: null,
  };
}

export async function logError(
  scope: string,
  error: unknown,
  context?: Record<string, string | number | boolean>
): Promise<void> {
  const { message, code } = extractErrorMeta(error);
  const safeContext = redactContext(context);
  const requestId = await getRequestId();

  const line = {
    level: "error",
    scope,
    message,
    code,
    context: safeContext ?? null,
    requestId: requestId ?? null,
    timestamp: new Date().toISOString(),
  };

  console.error(JSON.stringify(line));

  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    const errToSend =
      error instanceof Error ? error : new Error(`${scope}: ${message}`);
    Sentry.captureException(errToSend, {
      tags: { scope },
      extra: {
        code,
        requestId,
        ...(safeContext ?? {}),
      },
    });
  }
}
