"use client";

import { useId, useState, useTransition } from "react";
import { Button, Card, Input } from "@/components/ui";
import {
  updateStudentContactPreferencesAction,
  type StudentNotifyBy,
} from "@/lib/admin/students-actions";

export function StudentContactCard({
  studentId,
  initialEmail,
  initialPhone,
  initialNotifyBy,
}: {
  studentId: string;
  initialEmail: string | null;
  initialPhone: string | null;
  initialNotifyBy: StudentNotifyBy;
}) {
  const selectId = useId();
  const [contactEmail, setContactEmail] = useState(initialEmail ?? "");
  const [contactPhone, setContactPhone] = useState(initialPhone ?? "");
  const [notifyBy, setNotifyBy] = useState<StudentNotifyBy>(initialNotifyBy);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    startTransition(async () => {
      const res = await updateStudentContactPreferencesAction(studentId, {
        contactEmail,
        contactPhone,
        notifyBy,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setMessage(res.message ?? "Saved.");
    });
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">
        Contact &amp; Notifications
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        Optional parent/student contact details for exam reminders and result
        alerts. Notifications never include passwords or answer keys.
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Contact email (optional)"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            disabled={isPending}
            placeholder="parent@example.com"
          />
          <Input
            label="Contact phone (optional)"
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            disabled={isPending}
            placeholder="+94 77 123 4567"
          />
        </div>

        <div>
          <label
            htmlFor={selectId}
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Notify via
          </label>
          <select
            id={selectId}
            value={notifyBy}
            onChange={(e) => setNotifyBy(e.target.value as StudentNotifyBy)}
            disabled={isPending}
            className="min-h-[44px] w-full rounded-[10px] border border-line bg-white px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          >
            <option value="none">Opted out (none)</option>
            <option value="email">Email</option>
            <option value="sms">SMS</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="all">Email + SMS</option>
          </select>
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-accent">
            {error}
          </p>
        ) : message ? (
          <p role="status" className="text-sm font-medium text-teal">
            {message}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" variant="secondary" isLoading={isPending}>
            Save preferences
          </Button>
        </div>
      </form>
    </Card>
  );
}
