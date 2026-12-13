import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const rawValue = trimmed.slice(eqIdx + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvLocal();

  const [emailArg, passwordArg, fullNameArg] = process.argv.slice(2);

  if (!emailArg || !passwordArg || !fullNameArg) {
    console.error(
      'Usage: node scripts/create-owner.mjs <email> <password> "<full_name>"'
    );
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();
  const fullName = fullNameArg.trim();

  if (!email.includes("@")) {
    console.error("Owner login must be a valid email address containing '@'.");
    process.exit(1);
  }

  if (passwordArg.length < 8) {
    console.error("Owner password must be at least 8 characters.");
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let userId = null;

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password: passwordArg,
      email_confirm: true,
    });

  if (createError) {
    // If user already exists in Auth dashboard, locate them and ensure profile row exists
    const { data: listData, error: listError } =
      await admin.auth.admin.listUsers({ page: 1, perPage: 200 });

    if (listError) {
      console.error("Failed to create or locate Auth user:", createError.message);
      process.exit(1);
    }

    const existing = listData.users.find(
      (u) => u.email?.toLowerCase() === email
    );

    if (!existing) {
      console.error("Failed to create Auth user:", createError.message);
      process.exit(1);
    }

    userId = existing.id;
    console.log(`Found existing Auth user (${userId}); updating profile...`);
  } else {
    userId = created.user.id;
    console.log(`Created Auth user (${userId}); inserting admin profile...`);
  }

  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: userId,
      role: "admin",
      full_name: fullName,
      student_code: null,
      is_active: true,
    },
    { onConflict: "id" }
  );

  if (profileError) {
    console.error("Failed to upsert admin profile:", profileError.message);
    process.exit(1);
  }

  console.log(`Owner account ready: ${email} (role: admin)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
