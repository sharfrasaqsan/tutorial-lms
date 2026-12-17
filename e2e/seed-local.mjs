import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminEmail = process.env.E2E_ADMIN_EMAIL || "e2e-admin@example.invalid";
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD || "E2E-Admin-Pass-2026!";

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set."
  );
}

// Strict safety guard: never seed against a remote/production Supabase project
if (
  !supabaseUrl.startsWith("http://127.0.0.1") &&
  !supabaseUrl.startsWith("http://localhost")
) {
  throw new Error(
    `Refusing to seed non-local Supabase URL: ${supabaseUrl}. E2E tests must run against local Supabase only.`
  );
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: usersData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listErr) throw listErr;

  let adminUser = usersData.users.find(
    (u) => u.email?.toLowerCase() === adminEmail.toLowerCase()
  );

  if (!adminUser) {
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: adminEmail,
        password: adminPassword,
        email_confirm: true,
      });
    if (createErr || !created.user) {
      throw createErr ?? new Error("Failed to create E2E admin user.");
    }
    adminUser = created.user;
  } else {
    const { error: updateErr } = await admin.auth.admin.updateUserById(
      adminUser.id,
      { password: adminPassword }
    );
    if (updateErr) throw updateErr;
  }

  const { error: profileErr } = await admin.from("profiles").upsert(
    {
      id: adminUser.id,
      role: "admin",
      full_name: "E2E Teacher",
      student_code: null,
      is_active: true,
      must_change_password: false,
    },
    { onConflict: "id" }
  );

  if (profileErr) throw profileErr;
  console.log(`Seeded local E2E admin: ${adminEmail} (${adminUser.id})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
