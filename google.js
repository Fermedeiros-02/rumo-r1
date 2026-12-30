"use strict";
/* Sincroniza as tarefas com horário e a agenda "Estudos" do Google. Carregado antes do app.js. */
const ESCOPO_GOOGLE = "https://www.googleapis.com/auth/calendar.app.created";
let google_ = { estado: CONFIG.GOOGLE_ID ? "verificando" : "desligado", token: "", ate: 0, cal: "" }, sincronizando = null, denovo = false, timerSync = 0;
const googleLigado = () => google_.estado === "ligado";

async function funcaoGoogle(corpo) {
  const { data: r, error } = await sb.functions.invoke("google", { body: corpo });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.erro || "sem conexão");
  guardarToken(r);
  return r;
}
function guardarToken(r) {
  google_ = r.conectado ? { estado: "ligado", token: r.token, ate: Date.now() + (r.validade - 120) * 1000, cal: r.calendario }
    : { estado: r.expirou ? "expirou" : "desconectado", token: "", ate: 0, cal: "" };
}
async function api(metodo, caminho, corpo) {
  if (Date.now() > google_.ate) await funcaoGoogle({ acao: "token" });
  if (!googleLigado()) throw new Error("desconectado");
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(google_.cal)}/events${caminho}`, {
    method: metodo, headers: { Authorization: "Bearer " + google_.token, "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo)
  });
  if (r.ok) return r.status === 204 ? {} : r.json();
  if ([404, 409, 410].includes(r.status)) return { falta: r.status };
  throw new Error("Google " + r.status);
}

/* ---------- conversões ---------- */
const idEvento = (t) => t.id.replace(/-/g, "").toLowerCase();
const foto = (t) => ({ c: google_.cal, d: t.data, h: t.hora || "", m: t.minutos });
const mesma = (a, b) => a.d === b.d && a.h === b.h && a.m === b.m;
const vinculada = (t) => t.g?.c === google_.cal;
function corpoEvento(t) {
  const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const q = (ms) => ({ dateTime: `${iso(new Date(ms))}T${relogio(ms)}:00`, timeZone: fuso, date: null });
  const a = t.hora && noDia(t.data, t.hora);
  return {
    id: idEvento(t), status: "confirmed", summary: `${MODOS[t.modo]}: ${nomeTema(t.tema)}`,
    ...(t.hora ? { start: q(a), end: q(a + t.minutos * 6e4) } : { start: { date: t.data, dateTime: null }, end: { date: soma(t.data, 1), dateTime: null } }),
    extendedProperties: { private: { rumo: "1" } }, reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] }
  };
}
function doEvento(e, t) {
  if (e.start.date) return { d: e.start.date, h: "", m: t.minutos };
  const a = new Date(e.start.dateTime), b = new Date(e.end.dateTime);
  return { d: iso(a), h: relogio(a.getTime()), m: Math.max(5, Math.round((b - a) / 6e4)) };
}

/* ---------- sincronização ---------- */
// O banco devolve as chaves em outra ordem.
const canon = (o) => o && JSON.stringify(Object.entries(o).map(([k, v]) => [k, v && typeof v === "object" ? Object.entries(v).sort() : v]).sort());
async function tarefasNoBanco(desde) {
  const { data: l, error } = await sb.from("itens").select("id,dados").eq("tipo", "tarefa").gte("dados->>data", desde).limit(1000);
  if (error) throw error;
  return l.map((x) => ({ ...x.dados, id: x.id, tipo: "tarefa" }));
}
async function enviarEvento(t) {
  const corpo = corpoEvento(t);
  let r = vinculada(t) ? { falta: 409 } : await api("POST", "", corpo);
  if (r.falta === 409) r = await api("PUT", "/" + corpo.id, corpo);
  if (r.falta) throw new Error("evento não gravado");
  await salvar({ ...itens.get(t.id), g: foto(t) });
}
async function passadaGoogle() {
  const desde = soma(hoje(), -60), inicio = Date.now(), antes = new Set(todos("tarefa").filter((t) => t.data >= desde).map((t) => t.id));
  let mudou = false;
  // Traz o que outro aparelho mudou, para não comparar com dados velhos.
  const banco = await tarefasNoBanco(desde), noBanco = new Set(banco.map((t) => t.id));
  for (const t of banco) if (canon(itens.get(t.id)) !== canon(t)) { itens.set(t.id, t); mudou = true; }
  if (banco.length < 1000) for (const id of antes) if (!noBanco.has(id)) { itens.delete(id); mudou = true; }

  const janela = new URLSearchParams({ timeMin: new Date(noDia(soma(hoje(), -30), "00:00")).toISOString(), maxResults: "2500", showDeleted: "true" });
  const lista = await api("GET", "?" + janela);
  if (lista.falta) { google_.estado = "sem-agenda"; return true; }
  const eventos_ = new Map(lista.items.map((e) => [e.id, e])), meus = new Set(todos("tarefa").map(idEvento));

  for (const t of todos("tarefa").filter((t) => vinculada(t) && !t.feito && t.data >= soma(hoje(), -30))) {
    const e = eventos_.get(idEvento(t)) || await api("GET", "/" + idEvento(t));
    if (!itens.has(t.id)) continue;
    if (e.falta || e.status === "cancelled") { await apagar(t.id); mudou = true; continue; }
    const la = doEvento(e, t);
    if (!mesma(foto(t), t.g)) await enviarEvento(t);          // mudou no app
    else if (!mesma(la, t.g)) {                               // mudou no Google
      const novo = { ...itens.get(t.id), data: la.d, hora: la.h, minutos: la.m };
      await salvar({ ...novo, g: foto(novo) }); mudou = true;
    }
  }
  for (const t of todos("tarefa").filter((t) => !vinculada(t) && t.hora && !t.feito && t.data >= hoje())) await enviarEvento(t);
  // Tarefa excluída no app: some da agenda também. A folga evita apagar o que outro aparelho acabou de criar.
  for (const e of eventos_.values()) {
    if (e.status !== "cancelled" && e.extendedProperties?.private?.rumo && !meus.has(e.id) && new Date(e.created) < inicio - 3e5) await api("DELETE", "/" + e.id);
  }
  for (const id of excluidas) { await api("DELETE", "/" + id); excluidas.delete(id); }
  return mudou;
}
const excluidas = new Set();
function sincronizar() {
  if (!CONFIG.GOOGLE_ID || !sb || ["desconectado", "expirou", "sem-agenda"].includes(google_.estado)) return Promise.resolve();
  if (sincronizando) { denovo = true; return sincronizando; }
  const estadoAntes = google_.estado;
  sincronizando = (async () => {
    let mudou = false;
    try {
      if (!googleLigado()) await funcaoGoogle({ acao: "token" });
      if (googleLigado()) mudou = await passadaGoogle();
      google_.erro = "";
    } catch (e) {
      console.error(e);
      if (google_.estado === "ligado" || google_.estado === "verificando") google_.erro = "Não consegui sincronizar com o Google. Tento de novo quando você voltar ao app.";
    }
    sincronizando = null;
    // Não refaz a tela enquanto a pessoa digita.
    if ((mudou || estadoAntes !== google_.estado || google_.erro) && $("nav") && !document.activeElement?.closest("form")) desenhar();
    if (denovo) { denovo = false; agendarSync(); }
  })();
  return sincronizando;
}
function agendarSync() { clearTimeout(timerSync); timerSync = setTimeout(sincronizar, 1500); }
/* Chamado pelo app ao salvar ou excluir. Durante a própria sincronização não há por que repetir. */
function tarefaMudou(antes, depois) {
  if (!googleLigado() || (antes || depois)?.tipo !== "tarefa") return;
  if (depois && antes && mesma(foto(antes), foto(depois))) return;
  if (!depois && vinculada(antes)) excluidas.add(idEvento(antes));
  if (!depois && !vinculada(antes)) return;
  if (depois && !depois.hora && !vinculada(depois)) return;
  agendarSync();
}

/* ---------- conectar ---------- */
const carregarGIS = () => window.google?.accounts?.oauth2 ? Promise.resolve() : new Promise((ok, falha) => {
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client"; s.onload = ok; s.onerror = () => falha(new Error("não consegui abrir o Google")); document.head.append(s);
});
function conectarGoogle(aviso) {
  // O script já foi carregado ao abrir Ajustes; assim a janela abre no próprio clique e não é bloqueada.
  if (!window.google?.accounts?.oauth2) { carregarGIS().then(() => aviso("Pronto. Clique de novo para conectar."), (e) => aviso(e.message)); return; }
  google.accounts.oauth2.initCodeClient({
    client_id: CONFIG.GOOGLE_ID, scope: ESCOPO_GOOGLE, ux_mode: "popup",
    error_callback: () => aviso("A janela do Google foi fechada antes de terminar."),
    callback: async (r) => {
      if (r.error) return aviso("Você não autorizou o acesso.");
      aviso("Conectando…");
      try { await funcaoGoogle({ acao: "conectar", code: r.code }); desenhar(); sincronizar(); } catch (e) { aviso("Não deu certo: " + e.message + "."); }
    }
  }).requestCode();
}
function blocoGoogle() {
  if (!CONFIG.GOOGLE_ID) return "";
  carregarGIS().catch(() => {});
  const e = google_.estado, txt = {
    ligado: "Conectada. O que você aceitar, mudar ou excluir no app muda na agenda Estudos, e vice-versa, sempre que o app estiver aberto.",
    verificando: "Verificando a conexão…", desconectado: "Os estudos com horário vão para uma agenda separada, chamada Estudos. O app não ganha acesso às suas outras agendas por aqui.",
    expirou: "O Google encerrou a autorização. Conecte de novo.", "sem-agenda": "A agenda Estudos não existe mais no Google. Conecte de novo para criar outra."
  }[e];
  return `<section class="card"><h2>Agenda Estudos</h2><div class="suave" id="g-aviso" role="status">${txt}</div>${google_.erro ? `<div class="alerta">${google_.erro}</div>` : ""}
    <div class="linha">${e === "ligado" ? `<button type="button" class="b" data-acao="g-sync">Sincronizar agora</button><button type="button" class="b x" data-acao="g-sair">Desconectar</button>` : e === "verificando" ? "" : `<button type="button" class="b p" data-acao="g-conectar">Conectar ao Google</button>`}</div></section>`;
}
const alertaGoogle = () => ["expirou", "sem-agenda"].includes(google_.estado) ? `<div class="alerta">A agenda Estudos está desconectada. Reconecte em Ajustes.</div>` : "";
async function acaoGoogle(el) {
  const aviso = (t) => { const a = $("#g-aviso"); if (a) a.textContent = t; };
  if (el.dataset.acao === "g-conectar") conectarGoogle(aviso);
  else if (el.dataset.acao === "g-sync") { aviso("Sincronizando…"); await sincronizar(); aviso(google_.erro || "Sincronizado."); }
  else { try { await funcaoGoogle({ acao: "desconectar" }); desenhar(); } catch (e) { aviso("Não consegui desconectar. Tente de novo."); } }
}
