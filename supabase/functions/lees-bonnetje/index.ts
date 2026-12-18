// Supabase Edge Function: leest een foto van een kassabon uit met Claude.
// Verwacht POST {image: <base64 zonder data:-prefix>, media_type: "image/jpeg"}
// met de Authorization-header van een aangemelde gebruiker (supabase.functions.invoke doet dat).
// Geheim nodig: ANTHROPIC_API_KEY  (supabase secrets set ANTHROPIC_API_KEY=...)
// Optioneel: SCAN_LIMIT = max. aantal scans per gebruiker per 24 uur (standaard 40).

import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MEDIA = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type Media = (typeof MEDIA)[number];

const PROMPT = `Je krijgt een foto van een kassabon (meestal Belgisch of Nederlands). Lees elke aangerekende lijn.
Regels:
- "prijs" is het lijnbedrag dat betaald werd voor die lijn (aantal x eenheidsprijs), als getal.
- Kortingen, acties en teruggave van leeggoed zijn aparte lijnen met een negatieve prijs.
- "aantal" is tekst zoals "2" of "1,25 kg"; gebruik "1" als er niets staat.
- Neem geen subtotalen, btw-overzicht, betaalwijze of wisselgeld op.
- "totaal" is het te betalen eindbedrag op de bon; 0 als je het niet kan lezen.
- "datum" in de vorm JJJJ-MM-DD, of "" als er geen datum staat.
- Is iets onleesbaar, geef dan je beste gok. Is het geen kassabon, geef dan lege velden en een lege lijst.`;

const SCHEMA = {
  type: "object",
  properties: {
    winkel: { type: "string" },
    datum: { type: "string" },
    totaal: { type: "number" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          naam: { type: "string" },
          aantal: { type: "string" },
          prijs: { type: "number" },
        },
        required: ["naam", "aantal", "prijs"],
        additionalProperties: false,
      },
    },
  },
  required: ["winkel", "datum", "totaal", "items"],
  additionalProperties: false,
};

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Gebruik POST" }, 405);

  // Wie vraagt dit? Enkel aangemelde leden van een groep.
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: "Niet aangemeld" }, 401);

  const { count: groups } = await sb.from("group_members").select("group_id", { count: "exact", head: true })
    .eq("user_id", user.id);
  if (!groups) return json({ error: "Je bent nog geen lid van een groep" }, 403);

  const limit = Number(Deno.env.get("SCAN_LIMIT") ?? 40);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count: used } = await sb.from("scan_log").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).gte("at", since);
  if ((used ?? 0) >= limit) return json({ error: `Maximum van ${limit} scans per dag bereikt` }, 429);

  let body: { image?: string; media_type?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Ongeldige aanvraag" }, 400);
  }
  const image = body.image ?? "";
  const media = (MEDIA as readonly string[]).includes(body.media_type ?? "") ? body.media_type as Media : null;
  if (!image || !media) return json({ error: "Foto ontbreekt" }, 400);
  if (image.length > 7_000_000) return json({ error: "Foto is te groot" }, 413);

  await sb.from("scan_log").insert({ user_id: user.id });

  try {
    const msg = await anthropic.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: media, data: image } },
          { type: "text", text: PROMPT },
        ],
      }],
    });
    if (msg.stop_reason === "refusal") return json({ error: "Deze foto kon niet gelezen worden" }, 422);
    if (msg.stop_reason === "max_tokens") return json({ error: "Het bonnetje is te lang om in één keer te lezen" }, 422);
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return json(JSON.parse(text));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Even te druk, probeer zo opnieuw" }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "API-sleutel van Claude ontbreekt of klopt niet" }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: "Claude gaf een fout: " + e.message }, 502);
    if (e instanceof SyntaxError) return json({ error: "Antwoord van Claude was onleesbaar" }, 502);
    return json({ error: "Onverwachte fout" }, 500);
  }
});
