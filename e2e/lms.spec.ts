import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "e2e-admin@example.invalid";
const ADMIN_PASSWORD =
  process.env.E2E_ADMIN_PASSWORD || "E2E-Admin-Pass-2026!";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function colomboOffsetLocal(minutesDelta: number): string {
  const targetMs = Date.now() + minutesDelta * 60_000 + 5.5 * 3600_000;
  const d = new Date(targetMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

test.describe("Tutorial LMS end-to-end flows", () => {
  test("owner setup, student offline exam submit, admin results, isolation, and PostgREST key block", async ({
    browser,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    const className = `E2E Science ${suffix}`;
    const examTitle = `E2E Quiz ${suffix}`;
    const student1InitialPass = "pass-one-2026";
    const student1NewPass = "Student1-New-2026";
    const student2InitialPass = "pass-two-2026";
    const student2NewPass = "Student2-New-2026";

    // ------------------------------------------------------------------------
    // 1. Owner creates class, 2 students, and a published 3-question exam
    // ------------------------------------------------------------------------
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    await adminPage.goto("/login");
    await adminPage.getByLabel("Student ID").fill(ADMIN_EMAIL);
    await adminPage.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
    await adminPage.getByRole("button", { name: "Sign in" }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);

    // Create class
    await adminPage.goto("/admin/classes?tab=create");
    await adminPage.getByLabel("Class name").fill(className);
    await adminPage.getByRole("button", { name: "Create class" }).click();
    await expect(adminPage.getByText(className)).toBeVisible();

    // Create Student 1
    await adminPage.goto("/admin/students?tab=create");
    await adminPage.getByLabel("Full name").fill("E2E Student One");
    await adminPage
      .getByLabel("Initial password", { exact: true })
      .fill(student1InitialPass);
    await adminPage.getByLabel(className).check();
    await adminPage
      .getByRole("button", { name: "Create student account" })
      .click();

    const s1Card = adminPage.getByText("Login details").locator("..");
    await expect(s1Card).toBeVisible();
    const s1CodeMatch = (await s1Card.innerText()).match(/S\d{2}-\d{3}/);
    expect(s1CodeMatch).not.toBeNull();
    const student1Code = s1CodeMatch![0];

    // Create Student 2
    await adminPage.goto("/admin/students?tab=create");
    await adminPage.getByLabel("Full name").fill("E2E Student Two");
    await adminPage
      .getByLabel("Initial password", { exact: true })
      .fill(student2InitialPass);
    await adminPage.getByLabel(className).check();
    await adminPage
      .getByRole("button", { name: "Create student account" })
      .click();

    const s2Card = adminPage.getByText("Login details").locator("..");
    await expect(s2Card).toBeVisible();
    const s2CodeMatch = (await s2Card.innerText()).match(/S\d{2}-\d{3}/);
    expect(s2CodeMatch).not.toBeNull();
    const student2Code = s2CodeMatch![0];

    // Create Exam
    await adminPage.goto("/admin/exams?tab=create");
    await adminPage.getByLabel("Class").selectOption({ label: `${className} (${new Date().getUTCFullYear()})` });
    await adminPage.getByLabel("Exam title").fill(examTitle);
    await adminPage.getByLabel("Opens at").fill(colomboOffsetLocal(-10));
    await adminPage.getByLabel("Closes at").fill(colomboOffsetLocal(60));
    await adminPage.getByLabel("Duration (minutes)").fill("30");
    await adminPage.getByRole("button", { name: "Create draft exam" }).click();
    await expect(adminPage).toHaveURL(/\/admin\/exams\/[0-9a-f-]+$/);

    // Add 3 questions
    for (let q = 1; q <= 3; q += 1) {
      await adminPage.getByRole("button", { name: "Add question" }).click();
      await adminPage.getByLabel("Question text").fill(`E2E Question ${q}`);
      await adminPage.getByLabel("Option A").fill(`Q${q} Opt A`);
      await adminPage.getByLabel("Option B").fill(`Q${q} Opt B`);
      await adminPage.getByLabel("Option C").fill(`Q${q} Opt C`);
      await adminPage.getByLabel("Option D").fill(`Q${q} Opt D`);
      await adminPage.getByLabel("Correct answer").selectOption("A");
      await adminPage.getByRole("button", { name: "Save question" }).click();
      await expect(adminPage.getByText(`E2E Question ${q}`)).toBeVisible();
    }

    // Publish exam
    await adminPage.getByRole("button", { name: "Publish exam" }).click();
    await expect(adminPage.getByText("Open now")).toBeVisible();

    // ------------------------------------------------------------------------
    // 2. Student 1 logs in, updates password, starts exam, answers, goes offline, submits
    // ------------------------------------------------------------------------
    const s1Context = await browser.newContext();
    const s1Page = await s1Context.newPage();

    await s1Page.goto("/login");
    await s1Page.getByLabel("Student ID").fill(student1Code);
    await s1Page.getByLabel("Password", { exact: true }).fill(student1InitialPass);
    await s1Page.getByRole("button", { name: "Sign in" }).click();
    await expect(s1Page).toHaveURL(/\/account/);

    await s1Page.getByLabel("Current password").fill(student1InitialPass);
    await s1Page.getByLabel("New password").fill(student1NewPass);
    await s1Page.getByLabel("Confirm new password").fill(student1NewPass);
    await s1Page.getByRole("button", { name: "Update password" }).click();
    await expect(s1Page).toHaveURL(/\/home/);

    await s1Page.goto("/exams");
    await s1Page.getByRole("link", { name: "Start exam" }).first().click();
    await expect(s1Page).toHaveURL(/\/exams\/start\//);

    await s1Page
      .getByRole("button", { name: /Enter fullscreen & start|Start now/i })
      .click();
    await expect(s1Page).toHaveURL(/\/exams\/[0-9a-f-]+$/);
    const s1AttemptUrl = s1Page.url();
    const s1AttemptId = s1AttemptUrl.split("/").pop()!;

    // Answer all 3 questions
    for (let q = 0; q < 3; q += 1) {
      await s1Page.locator("button[data-option]").first().click();
      if (q < 2) {
        await s1Page.getByRole("button", { name: "Next" }).click();
      }
    }

    // Go offline and submit -> verify offline UX, then reconnect -> verify result
    await s1Context.setOffline(true);
    await s1Page.getByRole("button", { name: "Submit exam" }).click();
    await s1Page.getByRole("button", { name: "Confirm submit" }).click();
    await expect(
      s1Page.getByText(/You are offline|Try again|reconnecting/i)
    ).toBeVisible();

    await s1Context.setOffline(false);
    await expect(s1Page).toHaveURL(
      new RegExp(`/exams/${s1AttemptId}/result$`),
      { timeout: 30_000 }
    );
    await expect(s1Page.getByText(/\/ 100/)).toBeVisible();

    // ------------------------------------------------------------------------
    // 3. Results appear in Admin
    // ------------------------------------------------------------------------
    await adminPage.goto("/admin/marks?tab=online");
    await expect(adminPage.getByText(student1Code)).toBeVisible();
    await expect(adminPage.getByText("Submitted")).toBeVisible();

    // ------------------------------------------------------------------------
    // 4. Student 2 isolation, /admin block, and PostgREST question_keys check
    // ------------------------------------------------------------------------
    const s2Context = await browser.newContext();
    const s2Page = await s2Context.newPage();

    await s2Page.goto("/login");
    await s2Page.getByLabel("Student ID").fill(student2Code);
    await s2Page.getByLabel("Password", { exact: true }).fill(student2InitialPass);
    await s2Page.getByRole("button", { name: "Sign in" }).click();
    await expect(s2Page).toHaveURL(/\/account/);

    await s2Page.getByLabel("Current password").fill(student2InitialPass);
    await s2Page.getByLabel("New password").fill(student2NewPass);
    await s2Page.getByLabel("Confirm new password").fill(student2NewPass);
    await s2Page.getByRole("button", { name: "Update password" }).click();
    await expect(s2Page).toHaveURL(/\/home/);

    // Cannot open /admin
    await s2Page.goto("/admin");
    await expect(s2Page).toHaveURL(/\/home$/);

    // Cannot view Student 1's result URL
    await s2Page.goto(`/exams/${s1AttemptId}/result`);
    await expect(s2Page.getByText(/not found|404/i)).toBeVisible();

    // Cannot read question_keys via PostgREST directly with Student 2's JWT
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      const tokenRes = await s2Context.request.post(
        `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
        {
          headers: { apikey: SUPABASE_ANON_KEY },
          data: {
            email: `${student2Code.toLowerCase()}@students.invalid`,
            password: student2NewPass,
          },
        }
      );
      expect(tokenRes.ok()).toBe(true);
      const tokenJson = (await tokenRes.json()) as { access_token: string };

      const keysRes = await s2Context.request.get(
        `${SUPABASE_URL}/rest/v1/question_keys?select=*`,
        {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${tokenJson.access_token}`,
          },
        }
      );
      if (keysRes.status() === 200) {
        const rows = (await keysRes.json()) as unknown[];
        expect(rows).toEqual([]);
      } else {
        expect([401, 403]).toContain(keysRes.status());
      }
    }

    await adminContext.close();
    await s1Context.close();
    await s2Context.close();
  });
});
