// generate-narrative — executive narrative from AGGREGATE statistics only (PRD 7.5).
// Stats are computed in Postgres via public.report_stats() using the caller's JWT, so
// RLS applies (admins: all records; responders: their own) and the browser cannot inject
// numbers. No patient-level data ever reaches the model.
//
// POST { period: "Monthly" | "Quarterly" | "Yearly" }
// Secret (optional): GEMINI_API_KEY  -> without it a deterministic fallback is returned.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
const MODEL = "gemini-2.5-flash";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: uErr } = await userClient.auth.getUser();
  if (uErr || !u.user) return json({ error: "Not authenticated" }, 401);

  let period = "Monthly";
  try {
    const b = await req.json();
    if (["Monthly", "Quarterly", "Yearly"].includes(b?.period)) period = b.period;
  } catch { /* default */ }

  const { data: stats, error: sErr } = await userClient.rpc("report_stats", { p_period: period });
  if (sErr || !stats) return json({ error: "Could not compute statistics" }, 403);

  const t = stats.totals ?? { crash: 0, fire: 0, medical: 0, all: 0 };
  const sev = stats.severity ?? { stable: 0, unstable: 0, critical: 0 };
  const top: { barangay: string; count: number }[] = stats.barangays ?? [];

  const summary = `Period: ${period} (last 6 ${period === "Monthly" ? "months" : period === "Quarterly" ? "quarters" : "years"})
Total Emergency Incidents Logged: ${t.all}
- Road Crash Incidents: ${t.crash}
- Fire Incidents: ${t.fire}
- Medical Assistance Calls: ${t.medical}
Severity Breakdown:
- Stable: ${sev.stable}
- Unstable: ${sev.unstable}
- Critical: ${sev.critical}
Top Incident Locations:
${top.map((b) => `- Barangay ${b.barangay}: ${b.count} incidents`).join("\n") || "None recorded"}`;

  const fallback = () =>
    `During this ${period.toLowerCase()} reporting window, San Pablo City CDRRMO responded to ${t.all} emergency incidents: ` +
    `${t.medical} medical assistance calls, ${t.crash} road crashes and ${t.fire} fire incidents. ` +
    `Patients assessed included ${sev.stable} stable, ${sev.unstable} unstable and ${sev.critical} critical cases. ` +
    (top.length
      ? `The busiest response areas were ${top.slice(0, 2).map((b) => `Barangay ${b.barangay} (${b.count})`).join(" and ")}, ` +
        `where heightened road safety and community emergency awareness measures remain recommended.`
      : `No location hotspots were recorded.`);

  let narrative = "";
  let source = "fallback";
  let warning: string | undefined;

  if (!GEMINI_API_KEY) {
    warning = "GEMINI_API_KEY is not configured; showing a template summary.";
  } else {
    try {
      const prompt = `You are the chief reporting analyst for the San Pablo City Disaster Risk Reduction and Management Office (CDRRMO) in the Philippines.
Write a concise, professional executive narrative report summarizing emergency response operations based strictly on these verified aggregate statistics:

${summary}

Guidelines:
1. Provide a professional 1 to 2 paragraph narrative summary.
2. Highlight leading incident types, notable hotspots, and patient stability distributions.
3. Suggest 1-2 realistic, practical public safety preventive measures (e.g., road safety enforcement, fire prevention inspection, community health triage).
4. Do not invent any numbers, names, or false claims. Base facts solely on the data provided.
5. End with a concise status statement.`;
      let lastError = "Gemini request failed.";
      for (let attempt = 1; attempt <= 3; attempt++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.3, maxOutputTokens: 700 },
              }),
              signal: controller.signal,
            },
          );
          if (!res.ok) {
            const detail = await res.text().catch(() => "");
            throw new Error(`Gemini API returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 240)}` : ""}`);
          }
          const data = await res.json();
          const generated = data?.candidates?.[0]?.content?.parts
            ?.map((part: { text?: string }) => part.text ?? "")
            .join("")
            .trim();
          if (!generated) throw new Error("Gemini returned no text. The response may have been blocked or incomplete.");
          narrative = generated;
          source = MODEL;
          lastError = "";
          break;
        } catch (e) {
          lastError = e instanceof Error
            ? (e.name === "AbortError" ? "Gemini request timed out after 20 seconds." : e.message)
            : String(e);
          if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
        } finally {
          clearTimeout(timeout);
        }
      }
      if (lastError) warning = `${lastError} Tried 3 times; showing the statistics-based template instead.`;
    }
  }
  if (!narrative) narrative = fallback();

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: p } = await admin.from("profiles").select("name").eq("id", u.user.id).single();
  await admin.from("audit_events").insert({
    actor_id: u.user.id,
    actor: p?.name ?? "System",
    action: "Generated narrative draft",
    detail: `${period} report (${t.all} incidents, ${source})`,
  });

  return json({ narrative, source, warning, generatedAt: new Date().toISOString() });
});
