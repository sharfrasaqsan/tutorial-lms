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
    <main className="min-h-dvh bg-bg px-5 py-10 md:flex md:items-center md:justify-center md:px-6 md:py-12">
      <section className="mx-auto w-full max-w-sm md:max-w-[420px] md:rounded-card md:border md:border-line md:bg-white md:p-8">
        <header>
          <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            {COLLEGE_NAME}
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-ink sm:text-3xl">
            Sign in
          </h1>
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
