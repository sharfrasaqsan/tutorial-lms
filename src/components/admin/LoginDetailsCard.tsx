"use client";

import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui";
import { COLLEGE_NAME } from "@/lib/constants";

export interface StudentCredentials {
  fullName: string;
  studentCode: string;
  password: string;
}

export interface LoginDetailsCardProps {
  credentials: StudentCredentials;
  heading?: string;
  onDismiss?: () => void;
}

export function LoginDetailsCard({
  credentials,
  heading = "Login details",
  onDismiss,
}: LoginDetailsCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = [
      COLLEGE_NAME,
      `Student: ${credentials.fullName}`,
      `Student ID: ${credentials.studentCode}`,
      `Password: ${credentials.password}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  function handlePrint() {
    const root = document.documentElement;
    root.dataset.printingSlip = "true";

    const cleanup = () => {
      delete root.dataset.printingSlip;
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup);
    window.print();
    // Fallback cleanup if afterprint fires synchronously
    window.setTimeout(cleanup, 1000);
  }

  return (
    <Card
      data-login-slip="true"
      className="border-teal bg-white"
      role="region"
      aria-label="Student login details"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            {COLLEGE_NAME}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-ink">{heading}</h2>
            <Badge variant="teal">One-time view</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            Copy or print these credentials for{" "}
            <span className="font-medium text-ink">{credentials.fullName}</span>.
            The password will not be shown again after you leave this screen.
          </p>
        </div>

        {onDismiss ? (
          <div data-slip-actions="true">
            <Button variant="secondary" onClick={onDismiss}>
              Done
            </Button>
          </div>
        ) : null}
      </div>

      <dl className="mt-4 grid gap-3 rounded-[10px] border border-line bg-bg p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">
            Student ID
          </dt>
          <dd className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
            {credentials.studentCode}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">
            Password
          </dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tracking-wide text-ink">
            {credentials.password}
          </dd>
        </div>
      </dl>

      <div
        data-slip-actions="true"
        className="mt-4 flex flex-wrap items-center gap-2.5"
      >
        <Button variant="primary" onClick={handleCopy}>
          {copied ? "Copied to clipboard" : "Copy login details"}
        </Button>
        <Button variant="secondary" onClick={handlePrint}>
          Print slip
        </Button>
      </div>
    </Card>
  );
}
