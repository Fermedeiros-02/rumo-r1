// Busca o calendário (iCal) do próprio usuário logado. O navegador não consegue ler o Google direto.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const resp = (body: string, status = 200) =>
  new Response(body, { status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await sb.auth.getUser((req.headers.get("Authorization") ?? "").replace("Bearer ", ""));
  if (!user) return resp("não autorizado", 401);
  const { data } = await sb.from("itens").select("dados").eq("id", "perfil").maybeSingle();
  const urls: string[] = String(data?.dados?.ical ?? "").split(/\s+/).filter(Boolean).slice(0, 5);
  const out: string[] = [];
  for (const u of urls) {
    // Só aceita endereços do Google Agenda, sem seguir redirecionamentos.
    if (!u.startsWith("https://calendar.google.com/calendar/ical/")) return resp("endereço inválido", 400);
    const r = await fetch(u, { redirect: "error" });
    if (!r.ok) return resp("o Google recusou o endereço", 502);
    out.push(await r.text());
  }
  return new Response(JSON.stringify(out), { headers: { ...cors, "Content-Type": "application/json" } });
});
