import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

Sentry.init({
  dsn: dsn || undefined,
  enabled: Boolean(dsn),
  tracesSampleRate: 0.1,
  release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
