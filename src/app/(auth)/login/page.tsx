import { Suspense } from "react";
import type { Metadata } from "next";
import { Spinner } from "@/components/ui";
import { COLLEGE_NAME } from "@/lib/constants";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: `Sign in — ${COLLEGE_NAME}`,
};

async function LoginFormWithParams({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; next?: string }>;
}) {
  const params = await searchParams;
  const initialNotice =
    params.reason === "inactive"
      ? "Your account is inactive. Please contact your teacher."
      : null;

  return <LoginForm initialNotice={initialNotice} nextPath={params.next ?? null} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; next?: string }>;
}) {
  return (
    <main className="min-h-dvh bg-bg px-4 py-10 md:flex md:items-center md:justify-center md:px-6 md:py-12">
      <section className="mx-auto w-full max-w-sm rounded-card border border-t-[3px] border-line border-t-accent bg-white p-6 shadow-[0_2px_8px_rgba(15,27,45,0.04)] md:max-w-[400px] md:p-7">
        <header className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-accent font-display text-xs font-bold text-white"
          >
            TC
          </span>
          <div>
            <p className="font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
              {COLLEGE_NAME}
            </p>
            <h1 className="text-xl font-semibold text-ink sm:text-[22px]">
              Sign in
            </h1>
          </div>
        </header>

        <Suspense
          fallback={
            <div className="mt-8 flex items-center justify-center py-8 text-teal">
              <Spinner size="md" label="Loading sign-in form" />
            </div>
          }
        >
          <LoginFormWithParams searchParams={searchParams} />
        </Suspense>
      </section>
    </main>
  );
}
