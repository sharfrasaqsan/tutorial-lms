const SENSITIVE_KEY_RE =
  /password|secret|token|signed_?url|authorization|cookie|service_?role|answer_?key|correct_?option|apikey|api_key/i;

const SIGNED_URL_PARAM_RE =
  /([?&](?:token|signature|x-amz-signature|x-amz-credential)=)[^&\s]+/gi;

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

export function redactText(input: string): string {
  return input
    .replace(SIGNED_URL_PARAM_RE, "$1[REDACTED]")
    .replace(JWT_RE, "[REDACTED_JWT]");
}

export function redactContext(
  context?: Record<string, string | number | boolean>
): Record<string, string | number | boolean> | undefined {
  if (!context) return undefined;

  const out: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(context)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = "[REDACTED]";
    } else if (typeof val === "string") {
      out[key] = redactText(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}
