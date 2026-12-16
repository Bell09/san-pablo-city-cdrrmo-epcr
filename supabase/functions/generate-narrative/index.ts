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
const MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
const ATTEMPTS_PER_MODEL = 2;
const ATTEMPT_TIMEOUT_MS = 18_000;
const TOTAL_BUDGET_MS = 60_000;
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

function toPlainText(value: string): string {
  return value.replace(/^#{1,6}\\s*/gm, "").replace(/\\*\\*(.*?)\\*\\*/g, "$1").replace(/^[ \\t]*[-*•][ \\t]+/gm, "").replace(/\\n{3,}/g, "\\n\\n").trim();
}

class GeminiError extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); this.name = "GeminiError"; }
}

async function callGemini(model: string, prompt: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY! },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 1200, thinkingConfig: { thinkingBudget: 0 } },
      }),
    });
    if (!response.ok) {
      let detail = "";
      try { const body = await response.json(); detail = String(body?.error?.message ?? "").slice(0, 180); } catch { /* ignore */ }
      throw new GeminiError("Gemini " + model + " returned HTTP " + response.status + (detail ? ": " + detail : ""), RETRYABLE.has(response.status));
    }
    const body = await response.json();
    if (body?.promptFeedback?.blockReason) throw new GeminiError("Gemini blocked the prompt (" + body.promptFeedback.blockReason + ")", false);
    const candidate = body?.candidates?.[0];
    const generated = (candidate?.content?.parts ?? []).filter((part: { thought?: boolean }) => !part.thought).map((part: { text?: string }) => part.text ?? "").join("").trim();
    if (!generated) throw new GeminiError("Gemini " + model + " returned no text (" + (candidate?.finishReason ?? "no candidate") + ")", true);
    return generated;
  } catch (error) {
    if (error instanceof GeminiError) throw error;
    const timedOut = error instanceof DOMException && error.name === "AbortError";
    throw new GeminiError(timedOut ? "Gemini " + model + " timed out" : "Gemini " + model + " network error: " + (error instanceof Error ? error.message : String(error)), true);
  } finally { clearTimeout(timer); }
}

async function generateWithRetry(prompt: string): Promise<{ text: string; model: string; attempts: number }> {
  const started = Date.now();
  let attempts = 0;
  let lastError = "Unknown Gemini error";
  for (const model of MODELS) {
    for (let attempt = 0; attempt < ATTEMPTS_PER_MODEL; attempt++) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
      if (remaining <= 1000) throw new Error(lastError + " (generation time budget exhausted)");
      attempts++;
      try { return { text: await callGemini(model, prompt, Math.min(ATTEMPT_TIMEOUT_MS, remaining)), model, attempts }; }
      catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.warn("[generate-narrative] attempt " + attempts + " failed: " + lastError);
        if (!(error instanceof GeminiError) || !error.retryable) break;
        if (attempt + 1 < ATTEMPTS_PER_MODEL) await sleep(Math.min(700 * 2 ** attempt, Math.max(0, TOTAL_BUDGET_MS - (Date.now() - started) - 1000)));
      }
    }
  }
  throw new Error(lastError);
}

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
  const top: { barangay: string; count: number; flag?: boolean }[] = stats.barangays ?? [];
  const hotspots = top.filter((barangay) => barangay.flag);
  const unit = period === "Monthly" ? "months" : period === "Quarterly" ? "quarters" : "years";

  if (!t.all) {
    return json({
      narrative: "No submitted incidents were recorded in the last 6 " + unit + "; there is no operational activity to summarize for this " + period.toLowerCase() + " report.",
      source: "fallback",
      warning: "No submitted incidents were recorded in this reporting window.",
      generatedAt: new Date().toISOString(),
    });
  }

  const summary = "Reporting window: last 6 " + unit + " (" + period + " view)\\n" +
    "Total emergency incidents logged: " + t.all + "\\n" +
    "- Road crash incidents: " + t.crash + " (" + pct(t.crash, t.all) + "%)\\n" +
    "- Fire incidents: " + t.fire + " (" + pct(t.fire, t.all) + "%)\\n" +
    "- Medical assistance calls: " + t.medical + " (" + pct(t.medical, t.all) + "%)\\n" +
    "Patient acuity:\\n" +
    "- Stable: " + sev.stable + " (" + pct(sev.stable, t.all) + "%)\\n" +
    "- Unstable: " + sev.unstable + " (" + pct(sev.unstable, t.all) + "%)\\n" +
    "- Critical: " + sev.critical + " (" + pct(sev.critical, t.all) + "%)\\n" +
    "Incident volume by barangay:\\n" +
    (top.map((b) => "- " + b.barangay + ": " + b.count + " incidents" + (b.flag ? " [HOTSPOT]" : "")).join("\\n") || "None recorded");

  const fallback = () => "During this " + period.toLowerCase() + " reporting window (last 6 " + unit + "), San Pablo City CDRRMO recorded " + t.all + " emergency incidents: " +
    t.medical + " medical assistance calls, " + t.crash + " road crashes, and " + t.fire + " fire incidents. " +
    "Patient acuity included " + sev.stable + " stable, " + sev.unstable + " unstable, and " + sev.critical + " critical cases. " +
    (hotspots.length
      ? "The highest-volume locations were " + hotspots.map((b) => "Barangay " + b.barangay + " (" + b.count + ")").join(" and ") + ". These areas may benefit from targeted prevention and response-readiness measures."
      : top.length ? "No barangay was flagged as a hotspot; the highest recorded count was in Barangay " + top[0].barangay + " (" + top[0].count + ")."
      : "No barangay location data was recorded.");
  let narrative = "";
  let source = "fallback";
  let warning: string | undefined;
  let attempts = 0;

  if (!GEMINI_API_KEY) {
    warning = "GEMINI_API_KEY is not configured; showing a template summary.";
  } else {
    const prompt = "You are the reporting analyst for San Pablo City CDRRMO.\\n" +
      "Write exactly two short paragraphs of professional plain text, with no headings, bullets, markdown, or invented details.\\n\\n" +
      "Use only these verified aggregate statistics:\\n" + summary + "\\n\\n" +
      "Requirements:\\n" +
      "1. Highlight the leading incident type, patient acuity distribution, and barangays marked [HOTSPOT]. If none are marked, state that no barangay stands out as a hotspot.\\n" +
      "2. Recommend one or two practical preventive measures relevant to the incident types and locations shown.\\n" +
      "3. Do not invent numbers, dates, names, trends, or comparisons with other periods.\\n" +
      "4. End with one concise operational status sentence.";
    try {
      const result = await generateWithRetry(prompt);
      narrative = toPlainText(result.text);
      source = result.model;
      attempts = result.attempts;
      if (result.model !== MODELS[0]) warning = "The primary Gemini model was unavailable; " + result.model + " generated this draft.";
    } catch (error) {
      warning = "AI service unavailable (" + (error instanceof Error ? error.message : String(error)) + "); showing a statistics-based template.";
    }
  }
  if (!narrative) narrative = fallback();

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: p } = await admin.from("profiles").select("name").eq("id", u.user.id).single();
  await admin.from("audit_events").insert({
    actor_id: u.user.id,
    actor: p?.name ?? "System",
    action: "Generated narrative draft",
    detail: `${period} report (${t.all} incidents, ${source}${attempts > 1 ? `, ${attempts} attempts` : ""})`,
  });

  return json({ narrative, source, warning, generatedAt: new Date().toISOString() });
});
