// admin-users — privileged account management for the ePCR.
// The service-role key lives only here. Every call re-checks that the caller is an
// *Active Administrator* according to public.profiles (not JWT claims).
//
// POST { action: "create",         name, email, role }
// POST { action: "update",         id, name?, role?, status? }   status: Active | Inactive
// POST { action: "remove",         id }                          soft delete -> status "Removed"
// POST { action: "reset-password", id }
// POST { action: "password-changed" }                            any active user: clears own must_change_password
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function tempPassword(): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%&*?"];
  const all = sets.join("");
  const pick = (s: string) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  const chars = [...sets.map(pick), ...Array.from({ length: 10 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

async function audit(actorId: string, actor: string, action: string, detail: string) {
  await admin.from("audit_events").insert({ actor_id: actorId, actor, action, detail });
}

const BAN_FOREVER = "876000h"; // ~100 years; "none" lifts the ban

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // --- authenticate caller ---------------------------------------------------
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: "Not authenticated" }, 401);
  const caller = userData.user;

  const { data: me } = await admin
    .from("profiles")
    .select("id, name, role, status")
    .eq("id", caller.id)
    .single();
  if (!me || me.status !== "Active") return json({ error: "Account is not active" }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = String(body.action ?? "");

  // --- self-service: clear the first-login flag ------------------------------
  if (action === "password-changed") {
    await admin.from("profiles").update({ must_change_password: false }).eq("id", caller.id);
    return json({ ok: true });
  }

  // --- everything else is admin-only ----------------------------------------
  if (me.role !== "Administrator") return json({ error: "Administrator access required" }, 403);

  try {
    if (action === "create") {
      const name = String(body.name ?? "").trim();
      const email = String(body.email ?? "").trim().toLowerCase();
      const role = body.role === "Administrator" ? "Administrator" : "User";
      if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return json({ error: "A name and a valid email are required" }, 400);
      }
      const password = tempPassword();
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name },
        app_metadata: { provisioned: true, role },
      });
      if (error) {
        const dup = /already|exists|registered/i.test(error.message);
        return json({ error: dup ? "Email already exists" : error.message }, dup ? 409 : 400);
      }
      await audit(me.id, me.name, "Account created", `${name} (${role})`);
      return json({ id: data.user.id, name, email, role, status: "Active", temporaryPassword: password }, 201);
    }

    const id = String(body.id ?? "");
    if (!id) return json({ error: "id is required" }, 400);
    const { data: target } = await admin.from("profiles").select("*").eq("id", id).single();
    if (!target) return json({ error: "User not found" }, 404);

    if (action === "update") {
      const patch: Record<string, unknown> = {};
      if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim().slice(0, 120);
      if (body.role === "User" || body.role === "Administrator") patch.role = body.role;
      if (body.status === "Active" || body.status === "Inactive") patch.status = body.status;
      if (!Object.keys(patch).length) return json({ error: "Nothing to update" }, 400);

      // Prevent locking everyone out
      if (id === me.id && (patch.role === "User" || patch.status === "Inactive")) {
        return json({ error: "You cannot demote or deactivate your own account" }, 400);
      }
      const { error } = await admin.from("profiles").update(patch).eq("id", id);
      if (error) return json({ error: error.message }, 400);
      if (patch.status) {
        await admin.auth.admin.updateUserById(id, {
          ban_duration: patch.status === "Active" ? "none" : BAN_FOREVER,
        });
      }
      if (patch.name) await admin.auth.admin.updateUserById(id, { user_metadata: { name: patch.name } });
      await audit(me.id, me.name, "Account updated", `${target.name} (${Object.keys(patch).join(", ")})`);
      const { data: fresh } = await admin.from("profiles").select("*").eq("id", id).single();
      return json(fresh);
    }

    if (action === "remove") {
      if (id === me.id) return json({ error: "You cannot remove your own account" }, 400);
      await admin.from("profiles").update({ status: "Removed" }).eq("id", id);
      await admin.auth.admin.updateUserById(id, { ban_duration: BAN_FOREVER });
      await audit(me.id, me.name, "Account removed", `${target.name} (soft delete)`);
      return json({ ok: true });
    }

    if (action === "reset-password") {
      if (target.status === "Removed") return json({ error: "Account was removed" }, 400);
      const password = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) return json({ error: error.message }, 400);
      await admin.from("profiles").update({ must_change_password: true }).eq("id", id);
      await audit(me.id, me.name, "Password reset", target.name);
      return json({ temporaryPassword: password });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("admin-users error", e);
    return json({ error: "Unexpected server error" }, 500);
  }
});
