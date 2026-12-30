// Liga a conta Google do usuário logado à agenda "Estudos". O refresh token fica só no servidor;
// o navegador recebe apenas tokens curtos, que só alcançam agendas criadas por este app.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGEM = "https://fermedeiros-02.github.io";
const ESCOPO = "https://www.googleapis.com/auth/calendar.app.created";
const cors = {
  "Access-Control-Allow-Origin": ORIGEM,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const ID = "211250246329-uqf77flmi9erljr3nskjt24qe7qffltb.apps.googleusercontent.com", SEGREDO = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "";
const pedirToken = (campos: Record<string, string>) =>
  fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: ID, client_secret: SEGREDO, ...campos }) });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resp({ erro: "método" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await admin.auth.getUser((req.headers.get("Authorization") ?? "").replace("Bearer ", ""));
  if (!user) return resp({ erro: "não autorizado" }, 401);
  if (!ID || !SEGREDO) return resp({ erro: "configuração" }, 503);
  const { acao, code } = await req.json().catch(() => ({}));
  const { data: atual, error } = await admin.from("google_conexoes").select("refresh_token,calendario_id").eq("user_id", user.id).maybeSingle();
  if (error) return resp({ erro: "banco" }, 500);
  const gravar = async (campos: Record<string, string | null>) => {
    const { error } = await admin.from("google_conexoes").upsert({ user_id: user.id, ...campos });
    if (error) throw error;
  };

  if (acao === "conectar") {
    const r = await pedirToken({ grant_type: "authorization_code", code: String(code ?? ""), redirect_uri: "postmessage" });
    const t = await r.json();
    if (!r.ok) { console.error("code", t.error); return resp({ erro: "o Google recusou a conexão" }, 502); }
    if (!String(t.scope ?? "").split(" ").includes(ESCOPO)) return resp({ erro: "a permissão da agenda não foi marcada" }, 400);
    const refresh = t.refresh_token ?? atual?.refresh_token;
    if (!refresh) return resp({ erro: "o Google não enviou a autorização permanente" }, 502);
    const cab = { Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json" };
    let cal = atual?.calendario_id;
    if (cal && !(await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal)}`, { headers: cab })).ok) cal = null;
    if (!cal) {
      const c = await fetch("https://www.googleapis.com/calendar/v3/calendars", { method: "POST", headers: cab, body: JSON.stringify({ summary: "Estudos", description: "Criada pelo app Rumo à R1", timeZone: "America/Sao_Paulo" }) });
      const criado = await c.json();
      if (!c.ok) { console.error("agenda", criado.error?.message); return resp({ erro: "não consegui criar a agenda Estudos" }, 502); }
      cal = criado.id;
    }
    await gravar({ refresh_token: refresh, calendario_id: cal! });
    return resp({ conectado: true, token: t.access_token, validade: t.expires_in, calendario: cal });
  }
  if (acao === "token") {
    if (!atual?.refresh_token) return resp({ conectado: false });
    const r = await pedirToken({ grant_type: "refresh_token", refresh_token: atual.refresh_token });
    const t = await r.json();
    if (t.error === "invalid_grant") { await gravar({ refresh_token: null }); return resp({ conectado: false, expirou: true }); }
    if (!r.ok) { console.error("refresh", t.error); return resp({ erro: "o Google não respondeu" }, 502); }
    return resp({ conectado: true, token: t.access_token, validade: t.expires_in, calendario: atual.calendario_id });
  }
  if (acao === "desconectar") {
    if (atual?.refresh_token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: atual.refresh_token }) }).catch(() => {});
    await gravar({ refresh_token: null });
    return resp({ conectado: false });
  }
  return resp({ erro: "ação" }, 400);
});
