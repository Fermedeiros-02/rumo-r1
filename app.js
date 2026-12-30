"use strict";
const DEMO = !CONFIG.SB_URL;
const sb = DEMO ? null : supabase.createClient(CONFIG.SB_URL, CONFIG.SB_KEY);
const AREAS = ["Clínica Médica", "Cirurgia", "Pediatria", "Ginecologia e Obstetrícia", "Medicina Preventiva"];
const SUGESTOES = {
  "Clínica Médica": ["Insuficiência cardíaca", "Hipertensão", "Diabetes", "Síndrome coronariana aguda", "Asma", "DPOC", "Pneumonia", "Doença renal crônica", "AVC", "Sepse"],
  "Cirurgia": ["Trauma: atendimento inicial", "Apendicite", "Hérnias", "Doenças da vesícula e vias biliares", "Hemorragia digestiva", "Abdome agudo"],
  "Pediatria": ["Aleitamento materno", "Vacinação", "Crescimento e desenvolvimento", "Infecções respiratórias na infância", "Reanimação neonatal", "Diarreia e desidratação"],
  "Ginecologia e Obstetrícia": ["Pré-natal", "Pré-eclâmpsia", "Sangramentos da gestação", "Assistência ao parto", "Rastreamento do câncer de colo e mama", "Planejamento reprodutivo"],
  "Medicina Preventiva": ["SUS: princípios e legislação", "Estudos epidemiológicos", "Testes diagnósticos", "Indicadores de saúde", "Vigilância epidemiológica", "Atenção primária"]
};
const DIAS = { internato: "Internato", plantao: "Plantão", livre: "Dia livre", fds: "Fim de semana" };
const PADRAO = {
  nome: "", prova: "Enamed", dataProva: "", inicio: "2027-01-11", horas: "5, 7, 9", metaQuestoes: 100,
  intBaixo: 7, intMedio: 21, intAlto: 45, osler: false,
  min_internato: 90, min_plantao: 15, min_livre: 180, min_fds: 120,
  janelaIni: "07:00", janelaFim: "22:00", preferido: "18:00", ical: ""
};

/* ---------- utilidades ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const data = (s) => { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d, 12); };
const soma = (s, n) => { const d = data(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((data(b) - data(a)) / 864e5);
const br = (s) => s ? s.split("-").reverse().join("/") : "";
const hoje = () => iso(new Date());
const segunda = (s) => soma(s, -((data(s).getDay() + 6) % 7));
const horasTxt = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h}h${m ? pad(m) : ""}` : `${m} min`; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/* ---------- dados ---------- */
let perfil = { ...PADRAO }, itens = new Map(), tela = "hoje", eventos = null, erroAgenda = "", icalCarregado = null;
const todos = (tipo) => [...itens.values()].filter((i) => i.tipo === tipo);

async function carregar() {
  itens = new Map();
  if (DEMO) {
    let salvo = [];
    try { salvo = JSON.parse(localStorage.getItem("rumo-r1") || "[]"); } catch (e) {}
    salvo.forEach((i) => itens.set(i.id, i));
  } else {
    for (let de = 0; ; de += 1000) {
      const { data: linhas, error } = await sb.from("itens").select("id,tipo,dados").order("id").range(de, de + 999);
      if (error) throw error;
      linhas.forEach((l) => itens.set(l.id, { ...l.dados, id: l.id, tipo: l.tipo }));
      if (linhas.length < 1000) break;
    }
  }
  perfil = { ...PADRAO, ...(itens.get("perfil") || {}) };
}
function persistirDemo() { try { localStorage.setItem("rumo-r1", JSON.stringify([...itens.values()])); } catch (e) {} }
async function salvar(item) {
  if (DEMO) { itens.set(item.id, item); persistirDemo(); return; }
  const { id, tipo, ...dados } = item;
  const { error } = await sb.from("itens").upsert({ id, tipo, dados, atualizado_em: new Date().toISOString() }, { onConflict: "user_id,id" });
  if (error) { alert("Não consegui salvar. Confira a internet e tente de novo."); throw error; }
  itens.set(id, item);
}
async function apagar(id) {
  if (!DEMO) {
    const { error } = await sb.from("itens").delete().eq("id", id);
    if (error) { alert("Não consegui apagar. Tente de novo."); throw error; }
  }
  itens.delete(id);
  if (DEMO) persistirDemo();
}

/* ---------- regras ---------- */
function intervalo(pct) { return Number(pct < 60 ? perfil.intBaixo : pct <= 80 ? perfil.intMedio : perfil.intAlto); }
function temaPorNome(nome) { const n = nome.trim().toLowerCase(); return todos("tema").find((t) => t.nome.toLowerCase() === n); }
function areaSugerida(nome) { const n = nome.trim().toLowerCase(); return AREAS.find((a) => SUGESTOES[a].some((t) => t.toLowerCase() === n)) || ""; }
async function obterTema(nome, area) {
  const t = temaPorNome(nome);
  if (t) return t;
  const novo = { id: uid(), tipo: "tema", nome: nome.trim(), area: area || areaSugerida(nome) || AREAS[0], hd: "", revisao: "", pct: null };
  await salvar(novo);
  return novo;
}
/* Fase da rampa: só avança se o bloco de 2 semanas anterior teve pelo menos 80% das horas. */
function metaHoras(ref) {
  const fases = String(perfil.horas).split(",").map((x) => Number(x.trim())).filter((x) => x > 0);
  if (!fases.length) return 0;
  let fase = 0;
  for (let ini = perfil.inicio; soma(ini, 14) <= ref && fase < fases.length - 1; ini = soma(ini, 14)) {
    const fim = soma(ini, 14);
    const min = estudos().filter((r) => r.data >= ini && r.data < fim).reduce((s, r) => s + r.minutos, 0);
    if (min >= 0.8 * fases[fase] * 2 * 60) fase++;
  }
  return fases[fase];
}
const revisoesVencidas = (ref) => perfil.osler ? [] : todos("tema").filter((t) => t.revisao && t.revisao <= ref).sort((a, b) => a.revisao.localeCompare(b.revisao));
// O tipo do dia sai da agenda: "plantão" no título; dia útil com menos de 2 h de compromissos conta como livre.
function tipoDoDia(d) {
  const evs = eventos ? eventosDoDia(eventos, d) : null;
  if (evs?.some((e) => iso(e.a) === d && /plant[aã]o/i.test(e.titulo))) return "plantao";
  if ([0, 6].includes(data(d).getDay())) return "fds";
  if (!evs) return "internato";
  const ocupado = evs.filter((e) => !e.diaTodo && !e.livre).reduce((s, e) => s + (e.b - e.a), 0);
  return ocupado < 2 * 36e5 ? "livre" : "internato";
}

async function registrar({ temaNome, area, questoes, acertos, minutos, dia, id = uid() }) {
  const tema = await obterTema(temaNome, area);
  await salvar({ id, tipo: "registro", data: dia, tema: tema.id, questoes, acertos, minutos });
  // Lançamento antigo não desfaz o que um mais novo já decidiu.
  if (tema.ultimo && dia < tema.ultimo) return;
  if (questoes > 0) {
    const pct = Math.round((100 * acertos) / questoes);
    await salvar({ ...tema, pct, ultimo: dia, revisao: soma(dia, intervalo(pct)) });
  } else if (!tema.revisao) {
    await salvar({ ...tema, ultimo: dia, revisao: soma(dia, Number(perfil.intBaixo)) });
  }
}

/* ---------- agenda ---------- */
function eventosDoDia(textos, dia) {
  const ini = data(dia); ini.setHours(0, 0, 0, 0);
  const fim = new Date(ini); fim.setDate(fim.getDate() + 1);
  const saida = [];
  const incluir = (ev, s, e) => {
    const a = s.toJSDate(), b = e.toJSDate();
    if (a >= fim || (b <= ini && !(a >= ini && a.getTime() === b.getTime()))) return;
    if (String(ev.component.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED") return;
    const livre = String(ev.component.getFirstPropertyValue("transp")).toUpperCase() === "TRANSPARENT";
    saida.push({ titulo: ev.summary || "(sem título)", a, b, diaTodo: s.isDate, livre });
  };
  for (const texto of textos) {
    const cal = new ICAL.Component(ICAL.parse(texto));
    cal.getAllSubcomponents("vtimezone").forEach((z) => ICAL.TimezoneService.register(z));
    const evs = cal.getAllSubcomponents("vevent").map((c) => new ICAL.Event(c));
    const excecoes = evs.filter((e) => e.isRecurrenceException());
    for (const ev of evs) {
      if (ev.isRecurrenceException()) continue;
      if (!ev.isRecurring()) { incluir(ev, ev.startDate, ev.endDate); continue; }
      excecoes.filter((x) => x.uid === ev.uid).forEach((x) => ev.relateException(x));
      const it = ev.iterator();
      for (let n = 0, prox; n < 5000 && (prox = it.next()); n++) {
        const oc = ev.getOccurrenceDetails(prox);
        // Exceções podem ter sido movidas, então passamos um pouco do dia antes de parar.
        if (prox.toJSDate() > new Date(fim.getTime() + 31 * 864e5)) break;
        incluir(oc.item, oc.startDate, oc.endDate);
      }
    }
  }
  return saida.sort((x, y) => x.a - y.a);
}
function minutosLivres(evs, dia) {
  const hora = (h) => { const d = data(dia); const [a, b] = h.split(":").map(Number); d.setHours(a, b, 0, 0); return d.getTime(); };
  let cursor = hora(perfil.janelaIni), livre = 0;
  const fim = hora(perfil.janelaFim);
  for (const e of evs.filter((e) => !e.diaTodo && !e.livre)) {
    const a = Math.min(e.a.getTime(), fim);
    if (a - cursor >= 30 * 6e4) livre += a - cursor;
    cursor = Math.max(cursor, e.b.getTime());
  }
  if (fim - cursor >= 30 * 6e4) livre += fim - cursor;
  return livre / 6e4;
}
async function carregarAgenda() {
  if (DEMO || !perfil.ical || icalCarregado === perfil.ical) return;
  icalCarregado = perfil.ical;
  eventos = null; erroAgenda = "";
  const { data: textos, error } = await sb.functions.invoke("agenda");
  if (error || !Array.isArray(textos)) erroAgenda = "Não consegui ler a agenda. Confira o endereço em Ajustes.";
  else eventos = textos;
  if (tela === "hoje" || tela === "plano") desenhar();
}

/* ---------- sugestões ---------- */
const pulados = new Set();
const relogio = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const noDia = (dia, h) => { const d = data(dia); const [a, b] = h.split(":").map(Number); d.setHours(a, b, 0, 0); return d.getTime(); };
/* Intervalos livres do dia, já na ordem de preferência. Deixa 15 min de folga depois de cada compromisso. */
function vagas(dia) {
  const ocupado = (eventos ? eventosDoDia(eventos, dia).filter((e) => !e.diaTodo && !e.livre).map((e) => [e.a.getTime(), e.b.getTime() + 9e5]) : [])
    .concat(todos("tarefa").filter((t) => t.data === dia && t.hora && !t.feito).map((t) => [noDia(dia, t.hora), noDia(dia, t.hora) + t.minutos * 6e4]))
    .sort((a, b) => a[0] - b[0]);
  const fim = noDia(dia, perfil.janelaFim);
  let cursor = noDia(dia, perfil.janelaIni);
  if (dia === hoje()) cursor = Math.max(cursor, Math.ceil(Date.now() / 9e5) * 9e5);
  const livres = [];
  for (const [a, b] of [...ocupado, [fim, fim]]) {
    if (Math.min(a, fim) > cursor) livres.push([cursor, Math.min(a, fim)]);
    cursor = Math.max(cursor, b);
  }
  const pref = noDia(dia, perfil.preferido);
  const depois = livres.filter((v) => v[1] > pref).map((v) => [Math.max(v[0], pref), v[1]]);
  const antes = livres.filter((v) => v[0] < pref).map((v) => [v[0], Math.min(v[1], pref)]);
  return [...depois, ...antes];
}
/* Revisões vencidas primeiro; depois temas novos ou fracos, puxando a área menos estudada. */
function sugerir(primeiro, quantos) {
  const usados = new Set(todos("tarefa").filter((t) => !t.feito).map((t) => nomeTema(t.tema).toLowerCase()));
  const porArea = Object.fromEntries(AREAS.map((a) => [a, 0]));
  todos("registro").forEach((r) => { const a = itens.get(r.tema)?.area; if (a in porArea) porArea[a] += r.minutos; });
  // A área mais fraca nos simulados conta metade do tempo estudado, então aparece mais vezes.
  const fraca = areaFraca(), peso = (a) => (a === fraca?.area ? porArea[a] / 2 - 45 : porArea[a]);
  const usadoSemana = {}, dias = [];
  const livre = (n) => !usados.has(n.toLowerCase()) && !pulados.has(n);
  const novoTema = () => {
    for (const area of [...AREAS].sort((a, b) => peso(a) - peso(b))) {
      const semEstudo = todos("tema").find((t) => t.area === area && !t.ultimo && livre(t.nome));
      const nome = semEstudo?.nome || SUGESTOES[area].find((n) => !temaPorNome(n) && livre(n));
      if (nome) return { nome, area, motivo: area === fraca?.area ? `tema novo, área mais fraca nos simulados (${num(fraca.pct)}%)` : "tema novo" };
    }
    const fraco = todos("tema").filter((t) => t.pct != null && t.pct <= 80 && livre(t.nome)).sort((a, b) => a.pct - b.pct)[0];
    return fraco && { nome: fraco.nome, area: fraco.area, motivo: `reforço: ${fraco.pct}% nas questões` };
  };
  for (let i = 0; i < quantos; i++) {
    const d = soma(primeiro, i), tipo = tipoDoDia(d), ini = segunda(d);
    if (!(ini in usadoSemana)) {
      const na = (x) => x.data >= ini && x.data <= soma(ini, 6);
      usadoSemana[ini] = estudos().filter(na).reduce((s, r) => s + r.minutos, 0)
        + todos("tarefa").filter((t) => na(t) && !t.feito).reduce((s, t) => s + t.minutos, 0);
    }
    let doDia = Number(perfil["min_" + tipo])
      - todos("tarefa").filter((t) => t.data === d && !t.feito).reduce((s, t) => s + t.minutos, 0)
      - estudos().filter((r) => r.data === d).reduce((s, r) => s + r.minutos, 0);
    let semana = metaHoras(d > hoje() ? d : hoje()) * 60 - usadoSemana[ini];
    const janelas = vagas(d), blocos = [];
    const encaixar = (min) => {
      if (!eventos) return "";
      const v = janelas.find((v) => v[1] - v[0] >= min * 6e4);
      if (!v) return null;
      const hora = relogio(v[0]); v[0] += min * 6e4; return hora;
    };
    const por = (b) => {
      const hora = encaixar(b.minutos);
      if (hora === null) return false;
      blocos.push({ ...b, data: d, hora });
      usados.add(b.nome.toLowerCase());
      doDia -= b.minutos; semana -= b.minutos; usadoSemana[ini] += b.minutos;
      return true;
    };
    // Revisões entram mesmo com a meta da semana já batida.
    for (const t of revisoesVencidas(d)) {
      if (doDia < 15 || (tipo === "plantao" && blocos.length)) break;
      if (livre(t.nome)) por({ nome: t.nome, area: t.area, minutos: 15, modo: "questoes", motivo: "revisão vencida" });
    }
    for (let n = 0; tipo !== "plantao" && n < 3; n++) {
      const minutos = Math.floor(Math.min(45, doDia, semana) / 15) * 15;
      if (minutos < 30) break;
      const t = novoTema();
      if (!t || !por({ ...t, minutos, modo: "aula" })) break;
      porArea[t.area] += minutos;
    }
    blocos.sort((a, b) => a.hora.localeCompare(b.hora));
    dias.push({ data: d, tipo, blocos });
  }
  return dias;
}
const primeiroDia = () => hoje() > perfil.inicio ? hoje() : perfil.inicio;
let propostas = [];
function linhaSugestao(b) {
  const i = propostas.push(b) - 1;
  return `<div class="linha item">
    <b style="width:52px">${b.hora || "–"}</b>
    <div style="flex:1 1 200px"><b>${esc(b.nome)}</b><div class="suave">${esc(b.area)} · ${b.minutos} min · ${b.motivo}</div></div>
    <button class="b" data-acao="aceitar" data-i="${i}">Aceitar</button>
    <button class="b x" data-acao="trocar" data-i="${i}">Trocar</button></div>`;
}
const avisoAgenda = () => !perfil.ical ? "Sem a agenda conectada, as sugestões saem sem horário. Cole o endereço iCal em Ajustes."
  : erroAgenda ? erroAgenda : !DEMO && !eventos ? "Lendo a agenda…" : "";
const linkAgenda = (t) => {
  if (!t.hora || t.feito) return "";
  const f = (ms) => { const d = new Date(ms); return `${iso(d).replace(/-/g, "")}T${pad(d.getHours())}${pad(d.getMinutes())}00`; };
  const a = noDia(t.data, t.hora);
  const q = new URLSearchParams({ action: "TEMPLATE", text: "Estudo: " + nomeTema(t.tema), dates: `${f(a)}/${f(a + t.minutos * 6e4)}` });
  return `<a class="hd" href="https://calendar.google.com/calendar/render?${esc(q)}" target="_blank" rel="noopener noreferrer">Pôr na agenda ↗</a>`;
};
async function aceitar(b) {
  const tema = await obterTema(b.nome, b.area);
  await salvar({ id: uid(), tipo: "tarefa", tema: tema.id, modo: b.modo, minutos: b.minutos, data: b.data, hora: b.hora, feito: false });
}

function telaPlano() {
  const dias = sugerir(primeiroDia(), 7);
  const aviso = avisoAgenda();
  return `<div class="linha entre"><div><h1>Plano</h1><div class="suave">7 dias a partir de ${br(primeiroDia())}, conforme sua agenda e a meta da semana.</div></div>
    ${dias.some((d) => d.blocos.length) ? `<button class="b p" data-acao="aceitar-tudo">Aceitar tudo</button>` : ""}</div>
    ${aviso ? `<div class="aviso">${esc(aviso)}</div>` : ""}
    ${dias.map(({ data: d, tipo, blocos }) => {
      const marcadas = todos("tarefa").filter((t) => t.data === d).sort((a, b) => (a.hora || "").localeCompare(b.hora || ""));
      return `<section class="card"><div class="linha entre"><h2>${data(d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}</h2>
        <span class="suave">${DIAS[tipo]}</span></div>
        ${marcadas.map((t) => itemTarefa(t)).join("")}
        ${blocos.map(linhaSugestao).join("")}
        ${!marcadas.length && !blocos.length ? `<div class="suave item">Sem sugestão neste dia.</div>` : ""}</section>`;
    }).join("")}`;
}

/* ---------- telas ---------- */
const nomeTema = (id) => itens.get(id)?.nome || "Tema removido";
const listaTemas = () => `<datalist id="temas">${[...new Set([...todos("tema").map((t) => t.nome), ...AREAS.flatMap((a) => SUGESTOES[a])])].map((t) => `<option value="${esc(t)}">`).join("")}</datalist>`;
const opAreas = `<option value="">Automática</option>${AREAS.map((a) => `<option>${a}</option>`).join("")}`;
const botaoHD = (t) => /^https:\/\/\S+$/i.test(t?.hd) ? `<a class="hd" href="${esc(t.hd)}" target="_blank" rel="noopener noreferrer">Abrir material ↗</a>`
  : t?.hd ? `<button class="hd" data-acao="copiar" data-v="${esc(t.hd)}" title="Copiar caminho">No HD: ${esc(t.hd)}</button>` : "";
const barra = (rotulo, v, meta, txt) => `<div><div class="linha entre"><span>${rotulo}</span><b>${txt}</b></div><div class="barra"><i style="width:${meta ? Math.min(100, (100 * v) / meta) : 0}%"></i></div></div>`;

function itemTarefa(t, atrasada) {
  const tema = itens.get(t.tema);
  return `<div class="linha item">
    <input type="checkbox" data-acao="feito" data-id="${t.id}" ${t.feito ? "checked" : ""} aria-label="Concluir ${esc(nomeTema(t.tema))}">
    <div style="flex:1 1 200px"><b>${t.modo === "questoes" ? "Questões: " : ""}${esc(nomeTema(t.tema))}</b>
      <div class="suave">${esc(tema?.area)} · ${t.hora ? t.hora + " · " : ""}${t.minutos} min${atrasada ? ` · era para ${br(t.data)}` : ""}</div></div>
    ${botaoHD(tema)}${atrasada ? "" : linkAgenda(t)}
    ${atrasada ? `<button class="b" data-acao="mover" data-id="${t.id}">Mover para hoje</button>` : `<button class="b" data-acao="lancar" data-id="${t.id}">Lançar resultado</button>`}
    <button class="b x" data-acao="apagar" data-id="${t.id}" aria-label="Excluir">✕</button></div>`;
}
function itemRevisao(t) {
  return `<div class="linha item">
    <div style="flex:1 1 200px"><b>Revisão: ${esc(t.nome)}</b><div class="suave">${esc(t.area)} · marcada para ${br(t.revisao)}</div></div>
    ${botaoHD(t)}${t.pct == null ? "" : `<span class="tag">último: ${t.pct}%</span>`}
    <button class="b" data-acao="revisar" data-v="${esc(t.nome)}">Lançar resultado</button></div>`;
}

function telaHoje() {
  const d = hoje(), tipo = tipoDoDia(d);
  const doDia = todos("tarefa").filter((t) => t.data === d);
  const atrasadas = todos("tarefa").filter((t) => t.data < d && !t.feito).sort((a, b) => a.data.localeCompare(b.data));
  const rev = revisoesVencidas(d);
  const plantao = tipo === "plantao";
  const evs = eventos ? eventosDoDia(eventos, d) : null;
  const orcamento = Number(perfil["min_" + tipo]);
  const sug = d >= perfil.inicio ? sugerir(d, 1)[0].blocos : [];
  const planejado = doDia.reduce((s, t) => s + t.minutos, 0) + rev.length * 15;
  const ini = segunda(d), regs = estudos().filter((r) => r.data >= ini && r.data <= soma(ini, 6));
  const min = regs.reduce((s, r) => s + r.minutos, 0), q = regs.reduce((s, r) => s + r.questoes, 0), mh = metaHoras(d);
  const faltam = perfil.dataProva ? diff(d, perfil.dataProva) : null;
  const semana = data(d) >= data(perfil.inicio) ? `semana ${Math.floor(diff(perfil.inicio, d) / 7) + 1}` : `estudos começam em ${br(perfil.inicio)}`;
  const agenda = !perfil.ical ? `<div class="suave">Cole o endereço da sua agenda em Ajustes.</div>`
    : DEMO ? `<div class="suave">A leitura da agenda funciona depois que o banco estiver configurado.</div>`
    : erroAgenda ? `<div class="alerta">${erroAgenda}</div>`
    : !evs ? `<div class="suave">Lendo a agenda…</div>`
    : (evs.map((e) => `<div class="linha"><b style="width:70px">${e.diaTodo ? "Dia todo" : `${pad(e.a.getHours())}:${pad(e.a.getMinutes())}`}</b><span style="flex:1">${esc(e.titulo)}</span></div>`).join("") || `<div class="suave">Sem compromissos hoje.</div>`)
      + `<div style="color:#0F6E63">Livre na agenda entre ${perfil.janelaIni} e ${perfil.janelaFim}: <b>${horasTxt(minutosLivres(evs, d))}</b></div>`;
  return `
  <div class="linha entre">
    <div><h1>Olá${perfil.nome ? ", " + esc(perfil.nome) : ""}</h1><div class="suave">${data(d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })} · ${semana} · ${DIAS[tipo].toLowerCase()}</div></div>
    ${faltam != null && faltam >= 0 ? `<div class="card">${esc(perfil.prova)} · faltam <b>${faltam} dias</b></div>` : ""}
  </div>
  <div class="colunas">
    <div class="col" style="flex:2 1 440px">
      <section class="card"><div class="linha entre"><h2>Para hoje</h2><span class="suave">${horasTxt(planejado)} previstos · tempo do dia: ${horasTxt(orcamento)}</span></div>
        ${plantao ? `<div class="aviso">Dia de plantão. O mínimo é ${rev.length ? "1 revisão (15 min)" : "descansar ou fazer 1 bloco curto"}; o resto pode esperar.</div>` : planejado > orcamento ? `<div class="alerta">Há mais coisa do que cabe no dia. Comece pelas revisões.</div>` : ""}
        ${(plantao ? rev.slice(0, 1) : rev).map(itemRevisao).join("")}
        ${doDia.map((t) => itemTarefa(t)).join("")}
        ${!rev.length && !doDia.length ? `<div class="suave item">Nada marcado. Adicione o que pretende estudar abaixo.</div>` : ""}
        <form id="f-tarefa" class="linha item">
          <label class="c" style="flex:3 1 200px">Tema<input name="tema" list="temas" required></label>
          <label class="c">Tipo<select name="modo"><option value="aula">Aula / leitura</option><option value="questoes">Questões</option></select></label>
          <label class="c">Minutos<input name="minutos" type="number" min="5" value="30" required></label>
          <label class="c">Dia<input name="data" type="date" value="${d}" required></label>
          <button class="b" style="align-self:flex-end">Adicionar</button></form>
      </section>
      ${sug.length ? `<section class="card"><h2>Sugestões para hoje</h2>${sug.map(linhaSugestao).join("")}</section>` : ""}
      ${atrasadas.length ? `<section class="card"><h2>Atrasadas (${atrasadas.length})</h2>${atrasadas.map((t) => itemTarefa(t, true)).join("")}</section>` : ""}
      <section class="card" id="registro"><h2>Registro rápido</h2>
        <form id="f-registro" class="linha">
          <label class="c" style="flex:3 1 200px">Tema<input name="tema" list="temas" required></label>
          <label class="c">Área<select name="area">${opAreas}</select></label>
          <label class="c">Questões<input name="questoes" type="number" min="0" value="0" required></label>
          <label class="c">Acertos<input name="acertos" type="number" min="0" value="0" required></label>
          <label class="c">Minutos<input name="minutos" type="number" min="0" value="30" required></label>
          <label class="c">Dia<input name="dia" type="date" value="${d}" max="${d}" required></label>
          <button class="b p" style="align-self:flex-end">Salvar</button></form></section>
    </div>
    <div class="col" style="flex:1 1 260px">
      <section class="card"><h2>Sua agenda</h2>${agenda}</section>
      <section class="card"><h2>Meta da semana</h2>
        ${barra("Horas", min, mh * 60, `${horasTxt(min)} / ${mh}h`)}
        ${barra("Questões", q, perfil.metaQuestoes, `${q} / ${esc(perfil.metaQuestoes)}`)}</section>
    </div>
  </div>${listaTemas()}`;
}

function telaRevisoes() {
  const temas = todos("tema").sort((a, b) => (a.revisao || "9").localeCompare(b.revisao || "9"));
  return `<h1>Revisões</h1>
  ${perfil.osler ? `<div class="aviso">As revisões estão por conta do Osler. Para usar a fila daqui, desmarque a opção em Ajustes.</div>` : ""}
  <section class="card" style="overflow-x:auto">${temas.length ? `<table><thead><tr><th>Tema</th><th>Área</th><th>Último</th><th>Próxima revisão</th><th>Material (link ou caminho no HD)</th></tr></thead><tbody>
  ${temas.map((t) => `<tr><td>${esc(t.nome)}</td><td>${esc(t.area)}</td><td>${t.pct == null ? "–" : t.pct + "%"}</td>
    <td><input type="date" data-acao="data-revisao" data-id="${t.id}" value="${t.revisao}" aria-label="Próxima revisão de ${esc(t.nome)}"></td>
    <td><input data-acao="hd" data-id="${t.id}" value="${esc(t.hd)}" placeholder="https://… ou Cardiologia › …" aria-label="Material de ${esc(t.nome)}">${botaoHD(t)}</td></tr>`).join("")}</tbody></table>`
    : `<div class="suave">Os temas aparecem aqui depois do primeiro registro.</div>`}</section>`;
}
function telaHistorico() {
  const regs = todos("registro").sort((a, b) => b.data.localeCompare(a.data)).slice(0, 100);
  return `<h1>Registros</h1><section class="card" style="overflow-x:auto">${regs.length ? `<table><thead><tr><th>Dia</th><th>Tema</th><th>Questões</th><th>Acertos</th><th>Tempo</th><th></th></tr></thead><tbody>
  ${regs.map((r) => `<tr><td>${br(r.data)}</td><td>${esc(nomeTema(r.tema))}</td><td>${r.questoes}</td><td>${r.questoes ? Math.round((100 * r.acertos) / r.questoes) + "%" : "–"}</td><td>${horasTxt(r.minutos)}</td>
  <td><button class="b x" data-acao="apagar-registro" data-id="${r.id}" aria-label="Excluir registro">✕</button></td></tr>`).join("")}</tbody></table>` : `<div class="suave">Nenhum registro ainda.</div>`}</section>`;
}
function telaAjustes() {
  const c = (k, rotulo, tipo = "text", extra = "") => `<label class="c">${rotulo}<input name="${k}" type="${tipo}" value="${esc(perfil[k])}" ${extra}></label>`;
  const n = (k, rotulo) => c(k, rotulo, "number", 'min="1" required');
  return `<h1>Ajustes</h1><form id="f-ajustes" class="col">
  <section class="card"><h2>Você e a prova</h2><div class="linha">${c("nome", "Nome")}${c("prova", "Prova")}${c("dataProva", "Data da prova", "date")}</div></section>
  <section class="card"><h2>Metas</h2><div class="linha">${c("inicio", "Início dos estudos", "date", "required")}${c("horas", "Horas por semana, a cada 2 semanas", "text", "required")}${n("metaQuestoes", "Questões por semana")}</div>
    <div class="linha">${n("min_internato", "Minutos: internato")}${n("min_plantao", "Minutos: plantão")}${n("min_livre", "Minutos: dia livre")}${n("min_fds", "Minutos: fim de semana")}</div></section>
  <section class="card"><h2>Revisões</h2><div class="linha">${n("intBaixo", "Abaixo de 60%: dias")}${n("intMedio", "De 60 a 80%: dias")}${n("intAlto", "Acima de 80%: dias")}</div>
    <label class="linha"><input type="checkbox" name="osler" ${perfil.osler ? "checked" : ""}> Minhas revisões são controladas pelo Osler</label></section>
  <section class="card"><h2>Google Agenda</h2>
    <label class="c">Endereço secreto em formato iCal (um por linha, até 5)<textarea name="ical">${esc(perfil.ical)}</textarea></label>
    <div class="suave">No Google Agenda no computador: Configurações → clique na agenda → Integrar agenda → Endereço secreto no formato iCal. Trate como uma senha.</div>
    <div class="linha">${c("janelaIni", "Contar tempo livre de", "time", "required")}${c("janelaFim", "até", "time", "required")}${c("preferido", "Prefiro estudar a partir de", "time", "required")}</div></section>
  <div class="linha"><button class="b p">Salvar ajustes</button>${DEMO ? "" : `<button type="button" class="b" data-acao="sair">Sair</button>`}</div></form>`;
}

function desenhar() {
  propostas = [];
  const telas = { hoje: ["Hoje", telaHoje], plano: ["Plano", telaPlano], revisoes: ["Revisões", telaRevisoes], historico: ["Registros", telaHistorico], provas: ["Provas", telaProvas], ajustes: ["Ajustes", telaAjustes] };
  $("#app").innerHTML = `<nav aria-label="Menu"><div class="marca">Rumo à R1</div>
    ${Object.entries(telas).map(([k, [r]]) => `<button data-tela="${k}" class="${k === tela ? "on" : ""}">${r}</button>`).join("")}
    ${["Temas", "Desempenho"].map((r) => `<button disabled title="Próximas etapas">${r} · em breve</button>`).join("")}</nav>
    <main>${DEMO ? `<div class="alerta">Modo de demonstração: os dados ficam só neste navegador.</div>` : ""}${telas[tela][1]()}</main>`;
}

/* ---------- eventos ---------- */
document.addEventListener("click", async (ev) => {
  const nav = ev.target.closest("[data-tela]");
  if (nav) { tela = nav.dataset.tela; editando = ""; desenhar(); return; }
  const el = ev.target.closest("button[data-acao]");
  if (!el) return;
  const { acao, id, v } = el.dataset, item = itens.get(id);
  if (acao.startsWith("p-")) { if (await acaoProvas(el) === false) return; }
  else if (acao === "trocar") pulados.add(propostas[el.dataset.i].nome);
  else if (acao === "aceitar") { el.disabled = true; await aceitar(propostas[el.dataset.i]); }
  else if (acao === "aceitar-tudo") { el.disabled = true; for (const b of [...propostas]) await aceitar(b); }
  else if (acao === "mover") await salvar({ ...item, data: hoje() });
  else if (acao === "apagar") await apagar(id);
  else if (acao === "apagar-registro") {
    if (el.dataset.certeza !== "sim") { el.dataset.certeza = "sim"; el.textContent = "Excluir?"; return; }
    await apagar(id);
  }
  else if (acao === "sair") { await sb.auth.signOut(); location.reload(); return; }
  else if (acao === "copiar") { try { await navigator.clipboard.writeText(v); el.textContent = "Copiado"; } catch (e) {} return; }
  else if (acao === "lancar" || acao === "revisar") {
    const f = $("#f-registro");
    f.tema.value = acao === "revisar" ? v : nomeTema(item.tema);
    f.minutos.value = acao === "revisar" ? 15 : item.minutos;
    f.scrollIntoView({ block: "center" });
    f.questoes.select();
    return;
  }
  desenhar();
});
document.addEventListener("change", async (ev) => {
  const el = ev.target, { acao, id } = el.dataset || {};
  if (!acao) return;
  if (acao === "p-modalidade") { await salvar({ ...metas().find((m) => m.id === id), modalidade: el.value }); desenhar(); return; }
  const item = itens.get(id);
  if (acao === "feito") {
    await salvar({ ...item, feito: el.checked });
    // Concluir pela caixinha também conta o tempo; desmarcar desfaz o registro.
    if (el.checked) await registrar({ temaNome: nomeTema(item.tema), questoes: 0, acertos: 0, minutos: item.minutos, dia: hoje(), id: "r:" + item.id });
    else if (itens.has("r:" + item.id)) await apagar("r:" + item.id);
    desenhar();
  } else if (acao === "data-revisao") await salvar({ ...item, revisao: el.value });
  else if (acao === "hd") {
    await salvar({ ...item, hd: el.value.trim() });
    desenhar();
  }
});
document.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f));
  const botao = f.querySelector("button:not([type=button])");
  if (botao.disabled) return;
  botao.disabled = true;
  try {
    if (f.id === "f-login") {
      const { error } = await sb.auth.signInWithPassword({ email: v.email.trim(), password: v.senha });
      if (error) { $("#erro").textContent = "E-mail ou senha incorretos."; return; }
      await iniciar(); return;
    }
    if (f.id.startsWith("p-")) { if (await enviarProvas(f, v) === false) return; }
    else if (f.id === "f-tarefa") {
      if (!v.tema.trim()) return;
      const tema = await obterTema(v.tema);
      await salvar({ id: uid(), tipo: "tarefa", tema: tema.id, modo: v.modo, minutos: Number(v.minutos), data: v.data, feito: false });
    } else if (f.id === "f-registro") {
      const questoes = Number(v.questoes), acertos = Number(v.acertos), minutos = Number(v.minutos);
      if (!v.tema.trim()) return;
      if (acertos > questoes) { alert("Os acertos não podem passar do número de questões."); return; }
      if (!questoes && !minutos) { alert("Informe as questões ou o tempo."); return; }
      await registrar({ temaNome: v.tema, area: v.area, questoes, acertos, minutos, dia: v.dia });
      // Marca como feita a primeira tarefa pendente de hoje com o mesmo tema.
      const tema = temaPorNome(v.tema);
      const t = todos("tarefa").find((t) => t.tema === tema.id && t.data === v.dia && !t.feito);
      if (t) await salvar({ ...t, feito: true });
    } else if (f.id === "f-ajustes") {
      await salvar({ ...perfil, ...v, osler: f.osler.checked, ical: v.ical.trim(), id: "perfil", tipo: "perfil" });
      perfil = { ...PADRAO, ...itens.get("perfil") };
      icalCarregado = null; eventos = null; erroAgenda = "";
      tela = "hoje";
      carregarAgenda();
    }
    desenhar();
  } finally { botao.disabled = false; }
});

function telaLogin() {
  $("#app").innerHTML = `<main style="align-items:center;justify-content:center"><form id="f-login" class="card" style="width:min(360px,100%)">
    <h1>Rumo à R1</h1><label class="c">E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label class="c">Senha<input name="senha" type="password" autocomplete="current-password" required></label>
    <button class="b p">Entrar</button><div id="erro" role="alert" style="color:#9B1C1C"></div></form></main>`;
}
async function iniciar() {
  try {
    if (!DEMO) {
      const { data: s } = await sb.auth.getSession();
      if (!s.session) return telaLogin();
    }
    await carregar();
    desenhar();
    carregarAgenda().catch(() => { erroAgenda = "Não consegui ler a agenda."; desenhar(); });
  } catch (e) {
    console.error(e);
    $("#app").innerHTML = `<main><div class="alerta">Não consegui carregar os dados. Confira a internet e recarregue a página.</div></main>`;
  }
}
// Ao voltar para o app no dia seguinte, atualiza a tela e a agenda.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && tela === "hoje" && $("nav") && !document.activeElement?.closest("form")) { icalCarregado = null; desenhar(); carregarAgenda(); }
});
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
iniciar();
