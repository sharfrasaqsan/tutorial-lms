import { Badge, Button, Card, Input, Spinner } from "@/components/ui";

const colorTokens = [
  {
    name: "bg",
    hex: "#F2F4F7",
    role: "Page background",
    swatchClass: "bg-bg",
  },
  {
    name: "ink",
    hex: "#0F1B2D",
    role: "Primary text & answered state",
    swatchClass: "bg-ink",
  },
  {
    name: "muted",
    hex: "#566274",
    role: "Secondary / helper text",
    swatchClass: "bg-muted",
  },
  {
    name: "accent",
    hex: "#C23B1E",
    role: "Primary actions & active selection",
    swatchClass: "bg-accent",
  },
  {
    name: "teal",
    hex: "#1F6F78",
    role: "Success & completed state",
    swatchClass: "bg-teal",
  },
  {
    name: "line",
    hex: "#DDE1E8",
    role: "1px borders & dividers",
    swatchClass: "bg-line",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <header className="mb-8 flex flex-col gap-2 border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ink">Step 1</Badge>
          <Badge variant="muted">Design System Check</Badge>
        </div>
        <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
          Tutorial College Learning Platform
        </h1>
        <p className="max-w-2xl text-base text-muted">
          Verification screen for color tokens, Bricolage Grotesque display
          typography, Inter body copy, and base UI primitives.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="md:col-span-2">
          <h2 className="mb-4 text-xl font-semibold text-ink">Color Tokens</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {colorTokens.map((token) => (
              <div
                key={token.name}
                className="flex items-center gap-3.5 rounded-[10px] border border-line bg-white p-3"
              >
                <div
                  className={`h-12 w-12 shrink-0 rounded-lg border border-line ${token.swatchClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-base font-semibold text-ink">
                      {token.name}
                    </span>
                    <code className="text-xs font-medium text-muted">
                      {token.hex}
                    </code>
                  </div>
                  <p className="truncate text-xs text-muted">{token.role}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Typography — Bricolage Grotesque
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-ink">
              2026 A/L Physics — Unit 03 Mechanics
            </h2>
          </div>

          <div className="rounded-[10px] border border-line bg-bg p-4">
            <p className="text-xs font-medium text-muted">
              Sample Exam Score (1 decimal place)
            </p>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-display text-5xl font-bold tracking-tight text-ink">
                87.5%
              </span>
              <span className="text-sm font-medium text-muted">
                35 / 40 correct
              </span>
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Typography — Inter
            </p>
            <p className="mt-1.5 text-base leading-relaxed text-ink">
              Exams open and close automatically in Asia/Colombo time. Select a
              single option from A, B, C, or D before submitting.
            </p>
            <p className="mt-1 text-sm text-muted">
              Secondary metadata and timestamps use muted text (#566274) with
              high contrast on both white cards and #F2F4F7 backgrounds.
            </p>
          </div>
        </Card>

        <Card className="flex flex-col gap-5">
          <div>
            <h2 className="text-xl font-semibold text-ink">Base Components</h2>
            <p className="mt-1 text-sm text-muted">
              44px minimum touch targets, semantic HTML controls, and 14px card
              radius.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Primary Action</Button>
            <Button variant="secondary">Secondary Action</Button>
            <Button variant="primary" isLoading>
              Saving
            </Button>
          </div>

          <div className="grid gap-4">
            <Input
              label="Student ID"
              name="studentId"
              placeholder="S26-001"
              hint="Assigned by the college administrator."
            />
            <Input
              label="Invalid Input Example"
              name="invalidSample"
              defaultValue="S26"
              error="Enter a valid student ID (for example, S26-001)."
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">Neutral</Badge>
              <Badge variant="muted">Scheduled</Badge>
              <Badge variant="accent">Live Now</Badge>
              <Badge variant="teal">Completed</Badge>
              <Badge variant="ink">Answered</Badge>
            </div>
            <div className="flex items-center gap-2 text-teal">
              <Spinner size="sm" />
              <Spinner size="md" />
            </div>
          </div>
        </Card>
      </div>
    </main>
  );
}
