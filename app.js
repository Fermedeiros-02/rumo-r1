"use strict";
const DEMO = !CONFIG.SB_URL;
const sb = DEMO ? null : supabase.createClient(CONFIG.SB_URL, CONFIG.SB_KEY);
const AREAS = ["Clínica Médica", "Cirurgia", "Pediatria", "Ginecologia e Obstetrícia", "Medicina Preventiva"];
const PADRAO = {
  nome: "", prova: "Enamed", dataProva: "", geralProva: "", geralAte: "", inicio: "2027-01-11", carga: "60, 90, 120", metaQuestoes: 100,
  intBaixo: 7, intMedio: 21, intAlto: 45, osler: false,
  janelaIni: "07:00", janelaFim: "22:00", manha: "08:00", tarde: "14:00", noite: "19:00", et_aula: 30, et_resumo: 30, et_questoes: 30, ical: ""
};

const BLOCO = 30; // menor bloco de estudo, para não partir uma aula ao meio
const MODOS = { aula: "Aula", resumo: "Resumo", questoes: "Questões" }; // também é a ordem das etapas de um tema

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

/* Quem já tinha salvo os padrões antigos, de blocos de 15 minutos, passa para os novos. */
function lerPerfil() {
  const p = { ...PADRAO, ...(itens.get("perfil") || {}) };
  if (p.carga === "30, 45, 60, 75, 90, 105, 120") p.carga = PADRAO.carga;
  for (const m in MODOS) p["et_" + m] = Math.max(BLOCO, Number(p["et_" + m]) || 0);
  return p;
}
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
  perfil = lerPerfil();
}
function persistirDemo() { try { localStorage.setItem("rumo-r1", JSON.stringify([...itens.values()])); } catch (e) {} }
async function salvar(item) {
  const antes = itens.get(item.id);
  if (DEMO) { itens.set(item.id, item); persistirDemo(); tarefaMudou(antes, item); return; }
  const { id, tipo, ...dados } = item;
  const { error } = await sb.from("itens").upsert({ id, tipo, dados, atualizado_em: new Date().toISOString() }, { onConflict: "user_id,id" });
  if (error) { alert("Não consegui salvar. Confira a internet e tente de novo."); throw error; }
  itens.set(id, item);
  tarefaMudou(antes, item);
}
async function apagar(id) {
  if (!DEMO) {
    const { error } = await sb.from("itens").delete().eq("id", id);
    if (error) { alert("Não consegui apagar. Tente de novo."); throw error; }
  }
  const antes = itens.get(id);
  itens.delete(id);
  if (DEMO) persistirDemo();
  if (antes) tarefaMudou(antes, null);
}

/* ---------- regras ---------- */
function intervalo(pct) { return Number(pct < 60 ? perfil.intBaixo : pct <= 80 ? perfil.intMedio : perfil.intAlto); }
function temaPorNome(nome) { const n = nome.trim().toLowerCase(); return todos("tema").find((t) => t.nome.toLowerCase() === n); }
function areaSugerida(nome) { const n = nome.trim().toLowerCase(); return AREAS.find((a) => TEMAS[a].flat().some((t) => t.toLowerCase() === n)) || ""; }
async function obterTema(nome, area) {
  const t = temaPorNome(nome);
  if (t) return t;
  const novo = { id: uid(), tipo: "tema", nome: nome.trim(), area: area || areaSugerida(nome) || AREAS[0], hd: "", revisao: "", pct: null };
  await salvar(novo);
  return novo;
}
/* Minutos por dia. A carga sobe a cada 2 semanas, se as 2 anteriores tiveram pelo menos 80% do previsto. */
const fasesCarga = () => String(perfil.carga).split(",").map((x) => Number(x.trim())).filter((x) => x > 0);
function faseAtual(ref) {
  const fases = fasesCarga();
  let fase = 0, ini = perfil.inicio;
  for (; soma(ini, 14) <= ref; ini = soma(ini, 14)) {
    const fim = soma(ini, 14), min = estudos().filter((r) => r.data >= ini && r.data < fim).reduce((s, r) => s + r.minutos, 0);
    if (fase < fases.length - 1 && min >= 0.8 * fases[fase] * 14) fase++;
  }
  return { minutos: fases[fase] || 0, proxima: fases[fase + 1], muda: soma(ini, 14), indice: fase };
}
/* Visão geral: até geralAte, passar por todos os temas; depois, reta final até a prova; depois dela, ciclo completo. */
const etapaDoAno = (d) => !perfil.geralProva || d > perfil.geralProva ? "normal" : d <= perfil.geralAte ? "geral" : "final";
/* Prioridade alta: resumo e questões. As demais: um bloco só. Uma aula já feita vale como resumo. */
function passosFaltando(t, e) {
  if (!e) return t.item?.ultimo ? [] : t.prio === 1 ? ["resumo", "questoes"] : ["resumo"];
  if (t.prio !== 1) return e.aula + e.resumo + e.questoes >= BLOCO ? [] : ["resumo"];
  return [e.aula + e.resumo >= BLOCO ? "" : "resumo", e.questoes >= BLOCO ? "" : "questoes"].filter(Boolean);
}
const temasNoPlano = () => AREAS.flatMap(temasDaArea).filter((t) => !t.fora);
/* Minutos que cabem até o prazo se a pessoa estudar todos os dias e a carga subir como previsto. */
function capacidade(de, ate) {
  const fases = fasesCarga(), f = faseAtual(de);
  let i = f.indice, muda = f.muda, soma_ = 0;
  for (let d = de; d <= ate; d = soma(d, 1)) {
    if (d >= muda) { i = Math.min(i + 1, fases.length - 1); muda = soma(muda, 14); }
    soma_ += fases[i] || 0;
  }
  return soma_ - todos("tarefa").filter((t) => !t.feito && t.data >= de && t.data <= ate).reduce((s, t) => s + t.minutos, 0);
}
const metaDia = (ref) => faseAtual(ref).minutos;
const revisoesVencidas = (ref) => perfil.osler ? [] : todos("tema").filter((t) => t.revisao && t.revisao <= ref).sort((a, b) => a.revisao.localeCompare(b.revisao));
async function registrar({ temaNome, area, questoes, acertos, minutos, dia, id = uid() }) {
  const tema = await obterTema(temaNome, area);
  await salvar({ id, tipo: "registro", data: dia, tema: tema.id, questoes, acertos, minutos });
  // Lançamento antigo não desfaz o que um mais novo já decidiu.
  if (tema.ultimo && dia < tema.ultimo) return;
  if (questoes > 0) {
    const pct = Math.round((100 * acertos) / questoes);
    await salvar({ ...tema, pct, ultimo: dia, revisao: soma(dia, intervalo(pct)) });
  } else if (!tema.revisao || tema.revisao <= dia) {
    // Na visão geral, só os temas de prioridade alta voltam para revisão; os demais ficam para a reta final.
    const geral = etapaDoAno(dia) !== "normal", alta = temasDaArea(tema.area).find((t) => t.nome === tema.nome)?.prio === 1;
    const revisao = geral && !alta ? "" : soma(dia, Number(geral || tema.revisao ? perfil.intMedio : perfil.intBaixo));
    await salvar({ ...tema, ultimo: dia, revisao });
  }
}

/* Apaga o registro e desfaz o que ele deixou no tema, se era o único. */
async function apagarRegistro(id) {
  const r = itens.get(id);
  await apagar(id);
  const tema = itens.get(r?.tema);
  if (!tema) return;
  const datas = todos("registro").filter((x) => x.tema === tema.id).map((x) => x.data).sort();
  if (!datas.length) { const { ultimo, ...resto } = tema; await salvar({ ...resto, pct: null, revisao: "" }); }
  else if (tema.ultimo > datas[datas.length - 1]) await salvar({ ...tema, ultimo: datas[datas.length - 1] });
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
const PERIODOS = ["manha", "tarde", "noite"], FIM_PERIODO = { manha: "12:00", tarde: "18:00" };
const limites = (dia, p) => [noDia(dia, perfil[p]), noDia(dia, FIM_PERIODO[p] || perfil.janelaFim)];
const compromissos = (dia) => eventos ? eventosDoDia(eventos, dia).filter((e) => !e.diaTodo && !e.livre) : [];
/* Dia útil sem nenhum compromisso entre o começo da manhã e o fim da tarde. */
const diaUtil = (dia) => ![0, 6].includes(data(dia).getDay());
const diaLivre = (dia) => diaUtil(dia) && !compromissos(dia).some((e) => e.a < limites(dia, "tarde")[1] && e.b > limites(dia, "manha")[0]);
/* Intervalos livres de um período, com 15 min de folga depois de cada compromisso. */
function vagas(dia, p) {
  const ocupado = compromissos(dia).map((e) => [e.a.getTime(), e.b.getTime() + 9e5])
    .concat(todos("tarefa").filter((t) => t.data === dia && t.hora && !t.feito).map((t) => [noDia(dia, t.hora), noDia(dia, t.hora) + t.minutos * 6e4]))
    .sort((a, b) => a[0] - b[0]);
  let [cursor, fim] = limites(dia, p);
  if (dia === hoje()) cursor = Math.max(cursor, Math.ceil(Date.now() / 9e5) * 9e5);
  const livres = [];
  for (const [a, b] of [...ocupado, [fim, fim]]) {
    if (Math.min(a, fim) > cursor) livres.push([cursor, Math.min(a, fim)]);
    cursor = Math.max(cursor, b);
  }
  return livres;
}
/* Quanto de cada etapa o tema já tem, feito ou marcado. */
function etapasDosTemas(semGeral) {
  const prog = new Map();
  const de = (id) => { if (!prog.has(id)) prog.set(id, { aula: 0, resumo: 0, questoes: 0 }); return prog.get(id); };
  todos("tarefa").sort((a, b) => a.data.localeCompare(b.data)).forEach((t) => { if (itens.has(t.tema) && !(semGeral && t.geral)) de(t.tema)[t.modo] += t.minutos; });
  return new Map([...prog].map(([id, e]) => [nomeTema(id), { area: itens.get(id).area, ...e }]));
}
/* Revisões vencidas primeiro (até metade do dia). Depois, cada tema passa por aula, resumo e questões;
   tema novo vem da área menos estudada, com prioridade para a mais fraca nos simulados. */
function sugerir(primeiro, quantos) {
  // O que foi visto só na visão geral volta ao ciclo completo depois da prova.
  const etapas = etapasDosTemas(etapaDoAno(primeiro) === "normal"), dias = [], lista = temasNoPlano();
  const soGeral = new Set(todos("tarefa").filter((t) => t.geral).map((t) => nomeTema(t.tema)));
  const porArea = Object.fromEntries(AREAS.map((a) => [a, 0]));
  todos("registro").forEach((r) => { const a = itens.get(r.tema)?.area; if (a in porArea) porArea[a] += r.minutos; });
  todos("tarefa").filter((t) => !t.feito).forEach((t) => { const a = itens.get(t.tema)?.area; if (a in porArea) porArea[a] += t.minutos; });
  // A área mais fraca nos simulados conta metade do tempo estudado, então aparece mais vezes.
  const fraca = areaFraca(), peso = (a) => (a === fraca?.area ? porArea[a] / 2 - 45 : porArea[a]) / PESO_AREA[a];
  const revisados = new Set(todos("tarefa").filter((t) => !t.feito).map((t) => nomeTema(t.tema)));
  const cota = (m) => Number(perfil["et_" + m]), inteiro = (min) => Math.floor(min / BLOCO) * BLOCO;
  const faltaVer = () => lista.reduce((s, t) => s + passosFaltando(t, etapas.get(t.nome)).length * BLOCO, 0);
  const proximoGeral = (final) => {
    const pendentes = lista.filter((t) => !pulados.has(t.nome) && passosFaltando(t, etapas.get(t.nome)).length);
    const ordem = [...AREAS].sort((a, b) => peso(a) - peso(b));
    const t = pendentes.find((t) => { const e = etapas.get(t.nome); return e && e.aula + e.resumo + e.questoes > 0; })
      || pendentes.sort((a, b) => a.prio - b.prio || ordem.indexOf(a.area) - ordem.indexOf(b.area))[0];
    if (t) {
      const modo = passosFaltando(t, etapas.get(t.nome))[0];
      return { nome: t.nome, area: t.area, modo, minutos: BLOCO, motivo: t.prio === 1 ? "visão geral" : "visão geral: leitura rápida e algumas questões" };
    }
    // Tudo visto: questões dos temas de prioridade alta, começando pelos piores resultados e pelos mais antigos.
    const r = lista.filter((t) => t.prio === 1 && !revisados.has(t.nome) && !pulados.has(t.nome))
      .sort((a, b) => (a.item?.pct ?? 70) - (b.item?.pct ?? 70) || (a.item?.ultimo || "").localeCompare(b.item?.ultimo || ""))[0];
    if (r) revisados.add(r.nome);
    return r && { nome: r.nome, area: r.area, modo: "questoes", minutos: BLOCO, motivo: final ? "reta final" : "reforço" };
  };
  const proximo = (max, d) => {
    const ano = etapaDoAno(d);
    if (ano !== "normal") return proximoGeral(ano === "final");
    for (const [nome, e] of etapas) {
      if (!e.aula || pulados.has(nome) || temaPorNome(nome)?.fora) continue;
      const modo = Object.keys(MODOS).find((m) => cota(m) - e[m] >= BLOCO);
      if (modo) return { nome, area: e.area, modo, minutos: Math.min(max, inteiro(cota(modo) - e[modo])), motivo: "continuação do tema" };
    }
    const novo = (n) => !etapas.get(n)?.aula && !pulados.has(n);
    for (const area of [...AREAS].sort((a, b) => peso(a) - peso(b))) {
      const nome = temasDaArea(area).find((t) => !t.fora && (!t.item?.ultimo || soGeral.has(t.nome)) && novo(t.nome))?.nome;
      if (nome) return { nome, area, modo: "aula", minutos: Math.min(max, inteiro(cota("aula"))), motivo: area === fraca?.area ? `tema novo, área mais fraca nos simulados (${num(fraca.pct)}%)` : "tema novo" };
    }
    const fraco = todos("tema").filter((t) => t.pct != null && t.pct <= 80 && !revisados.has(t.nome) && !pulados.has(t.nome)).sort((a, b) => a.pct - b.pct)[0];
    if (fraco) revisados.add(fraco.nome);
    return fraco && { nome: fraco.nome, area: fraco.area, modo: "questoes", minutos: BLOCO, motivo: `reforço: ${fraco.pct}% nas questões` };
  };
  for (let i = 0; i < quantos; i++) {
    const d = soma(primeiro, i), blocos = [], ano = etapaDoAno(d), total = d === perfil.geralProva ? 0 : metaDia(d);
    const doDia = todos("tarefa").filter((t) => t.data === d && !t.feito);
    let falta = total - doDia.reduce((s, t) => s + t.minutos, 0) - estudos().filter((r) => r.data === d).reduce((s, r) => s + r.minutos, 0);
    let paraRevisao = Math.min(falta, Math.ceil(total / 2 / BLOCO) * BLOCO);
    // Com prazo, primeiro o necessário para ver todos os temas; revisão usa a sobra. Na reta final, a revisão vem antes de tudo.
    if (ano === "geral") paraRevisao = Math.max(0, Math.min(paraRevisao, falta - Math.ceil(faltaVer() / (diff(d, perfil.geralAte) + 1) / BLOCO) * BLOCO));
    else if (ano === "final") paraRevisao = falta;
    const preencher = (livres, limite) => {
      let resta = Math.min(limite, falta);
      for (const v of livres) {
        while (resta >= 15) {
          const espaco = Math.min(resta, (v[1] - v[0]) / 6e4), cabe = inteiro(espaco);
          // Revisão leva 15 min; duas formam um bloco. Se só há uma, ela ocupa o bloco inteiro.
          const fila = paraRevisao >= 15 ? revisoesVencidas(d).filter((t) => !revisados.has(t.nome) && !pulados.has(t.nome)) : [];
          const par = paraRevisao % BLOCO === 15;
          let b;
          if (fila.length && (par ? espaco >= 15 : cabe)) {
            const r = fila[0], minutos = par || fila.length > 1 ? 15 : BLOCO;
            b = { nome: r.nome, area: r.area, modo: "questoes", minutos, motivo: "revisão vencida" }; revisados.add(r.nome); paraRevisao -= minutos;
          } else if (!cabe) break;
          else {
            b = proximo(cabe, d);
            if (!b) return;
            const e = etapas.get(b.nome) || { area: b.area, aula: 0, resumo: 0, questoes: 0 };
            e[b.modo] += b.minutos; etapas.set(b.nome, e); porArea[b.area] += b.minutos;
          }
          const ant = blocos[blocos.length - 1], hora = eventos ? relogio(v[0]) : "";
          // Mesmo tema e etapa em seguida vira um bloco só.
          if (ant && ant.nome === b.nome && ant.modo === b.modo && ant.fim === v[0]) ant.minutos += b.minutos;
          else blocos.push({ ...b, data: d, hora, geral: ano !== "normal" });
          v[0] += b.minutos * 6e4; blocos[blocos.length - 1].fim = v[0];
          resta -= b.minutos; falta -= b.minutos;
        }
      }
    };
    const noPeriodo = (p) => doDia.filter((t) => t.hora && noDia(d, t.hora) >= limites(d, p)[0] && noDia(d, t.hora) < limites(d, p)[1]).reduce((s, t) => s + t.minutos, 0);
    if (!eventos) preencher([[noDia(d, "00:00"), noDia(d, "23:45")]], falta);
    else if (diaLivre(d)) {
      // Dia útil livre: metade de manhã, metade à tarde. O que não couber num período vai para o outro.
      const metade = Math.ceil(total / 2 / BLOCO) * BLOCO;
      preencher(vagas(d, "manha"), metade - noPeriodo("manha"));
      preencher(vagas(d, "tarde"), falta);
    } else for (const p of diaUtil(d) ? PERIODOS : ["manha", "tarde"]) preencher(vagas(d, p), falta);
    dias.push({ data: d, blocos });
  }
  return dias;
}
const primeiroDia = () => hoje() > perfil.inicio ? hoje() : perfil.inicio;
let propostas = [];
function linhaSugestao(b) {
  const i = propostas.push(b) - 1;
  return `<div class="linha item">
    <b style="width:52px">${b.hora || "–"}</b>
    <div style="flex:1 1 200px"><b>${MODOS[b.modo]}: ${esc(b.nome)}</b><div class="suave">${esc(b.area)} · ${b.minutos} min · ${b.motivo}</div></div>
    <button class="b" data-acao="aceitar" data-i="${i}">Aceitar</button>
    <button class="b x" data-acao="trocar" data-i="${i}">Trocar</button></div>`;
}
const avisoAgenda = () => !perfil.ical ? "Sem a agenda conectada, as sugestões saem sem horário. Cole o endereço iCal em Ajustes."
  : erroAgenda ? erroAgenda : !DEMO && !eventos ? "Lendo a agenda…" : "";
const linkAgenda = (t) => {
  if (!t.hora || t.feito || googleLigado()) return "";
  const f = (ms) => { const d = new Date(ms); return `${iso(d).replace(/-/g, "")}T${pad(d.getHours())}${pad(d.getMinutes())}00`; };
  const a = noDia(t.data, t.hora);
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${MODOS[t.modo]}: ${nomeTema(t.tema)}`, dates: `${f(a)}/${f(a + t.minutos * 6e4)}` });
  return `<a class="hd" href="https://calendar.google.com/calendar/render?${esc(q)}" target="_blank" rel="noopener noreferrer">Pôr na agenda ↗</a>`;
};
async function aceitar(b) {
  const tema = await obterTema(b.nome, b.area);
  await salvar({ id: uid(), tipo: "tarefa", tema: tema.id, modo: b.modo, minutos: b.minutos, data: b.data, hora: b.hora, auto: true, feito: false, ...(b.geral ? { geral: true } : {}) });
}

/* Sugestões aceitas e ainda não feitas dos 7 dias. As tarefas que a pessoa criou ficam. */
const refaziveis = () => todos("tarefa").filter((t) => !t.feito && t.data >= primeiroDia() && t.data < soma(primeiroDia(), 7) && (t.auto ?? !!t.hora));
/* Próxima prova com data marcada, entre 3 semanas e 200 dias. */
function provaProxima() {
  return [perfil.dataProva, ...provas().map((p) => p.dia)].filter((d) => d && diff(hoje(), d) >= 21 && diff(hoje(), d) <= 200).sort()[0];
}
function blocoGeral() {
  const ini = primeiroDia(), ano = etapaDoAno(ini);
  if (ano === "normal") {
    const p = provaProxima();
    return p ? `<section class="card"><h2>Prova em ${br(p)}</h2><div>Posso reorganizar o Plano para você ver todos os temas até ${br(soma(p, -14))} e deixar as 2 últimas semanas para revisão. Depois da prova, volta o ciclo completo.</div>
      <div><button class="b p" data-acao="geral" data-id="${p}">Ativar visão geral</button></div></section>` : "";
  }
  const etapas = etapasDosTemas(), lista = temasNoPlano(), faltam = lista.map((t) => passosFaltando(t, etapas.get(t.nome)).length);
  const min = faltam.reduce((a, b) => a + b, 0) * BLOCO, prontos = faltam.filter((n) => !n).length;
  if (ano === "final") return `<section class="card"><h2>Reta final até ${br(perfil.geralProva)}</h2><div class="suave">Revisões e questões dos temas de prioridade alta. ${prontos} de ${lista.length} temas vistos ou marcados.</div></section>`;
  const cabe = capacidade(ini, perfil.geralAte);
  return `<section class="card"><h2>Visão geral até ${br(perfil.geralAte)}</h2>${barra("Temas vistos ou marcados", prontos, lista.length, `${prontos} / ${lista.length}`)}
    ${min > cabe ? `<div class="alerta">Faltam ${horasTxt(min)} de temas e só cabem ${horasTxt(Math.max(0, cabe))} até lá. Aumente os minutos por dia em Ajustes ou tire temas de prioridade baixa.</div>`
      : `<div class="suave">Faltam ${horasTxt(min)} de temas; cabem ${horasTxt(cabe)} até lá, se você estudar todos os dias e a carga subir como previsto.</div>`}</section>`;
}
function telaPlano() {
  const dias = sugerir(primeiroDia(), 7), carga = faseAtual(primeiroDia());
  const aviso = avisoAgenda();
  return `<div class="linha entre"><div><h1>Plano</h1><div class="suave">7 dias a partir de ${br(primeiroDia())}, conforme sua agenda. ${carga.minutos} min por dia${carga.proxima ? `; ${carga.proxima} a partir de ${br(carga.muda)}, se você cumprir 80%` : ""}.</div></div>
    <div class="linha">${refaziveis().length ? `<button class="b" data-acao="refazer">Refazer plano</button>` : ""}${dias.some((d) => d.blocos.length) ? `<button class="b p" data-acao="aceitar-tudo">Aceitar tudo</button>` : ""}</div></div>
    ${aviso ? `<div class="aviso">${esc(aviso)}</div>` : ""}
    ${blocoGeral()}
    ${dias.map(({ data: d, blocos }) => {
      const marcadas = todos("tarefa").filter((t) => t.data === d).sort((a, b) => (a.hora || "").localeCompare(b.hora || ""));
      return `<section class="card"><div class="linha entre"><h2>${data(d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}</h2></div>
        ${marcadas.map((t) => itemTarefa(t)).join("")}
        ${blocos.map(linhaSugestao).join("")}
        ${!marcadas.length && !blocos.length ? `<div class="suave item">Sem sugestão neste dia.</div>` : ""}</section>`;
    }).join("")}`;
}

/* ---------- telas ---------- */
const nomeTema = (id) => itens.get(id)?.nome || "Tema removido";
const listaTemas = () => `<datalist id="temas">${[...new Set([...todos("tema").map((t) => t.nome), ...AREAS.flatMap((a) => TEMAS[a].flat())])].map((t) => `<option value="${esc(t)}">`).join("")}</datalist>`;
const opAreas = `<option value="">Automática</option>${AREAS.map((a) => `<option>${a}</option>`).join("")}`;
const botaoHD = (t) => /^https:\/\/\S+$/i.test(t?.hd) ? `<a class="hd" href="${esc(t.hd)}" target="_blank" rel="noopener noreferrer">Abrir material ↗</a>`
  : t?.hd ? `<button class="hd" data-acao="copiar" data-v="${esc(t.hd)}" title="Copiar caminho">No HD: ${esc(t.hd)}</button>` : "";
const barra = (rotulo, v, meta, txt) => `<div><div class="linha entre"><span>${rotulo}</span><b>${txt}</b></div><div class="barra"><i style="width:${meta ? Math.min(100, (100 * v) / meta) : 0}%"></i></div></div>`;

/* Compromisso marcado por cima de um estudo: a faculdade tem prioridade. */
function conflito(t) {
  if (!t.hora || t.feito || t.data < hoje()) return null;
  const a = noDia(t.data, t.hora), b = a + t.minutos * 6e4;
  return compromissos(t.data).find((e) => e.a < b && e.b > a);
}
function itemTarefa(t, atrasada) {
  const tema = itens.get(t.tema), choque = conflito(t);
  return `<div class="linha item">
    <input type="checkbox" data-acao="feito" data-id="${t.id}" ${t.feito ? "checked" : ""} aria-label="Concluir ${esc(nomeTema(t.tema))}">
    <div style="flex:1 1 200px"><b>${MODOS[t.modo]}: ${esc(nomeTema(t.tema))}</b>
      <div class="suave">${esc(tema?.area)} · ${t.hora ? t.hora + " · " : ""}${t.minutos} min${atrasada ? ` · era para ${br(t.data)}` : ""}</div>${choque ? `<span class="tag">Conflita com: ${esc(choque.titulo)}</span>` : ""}</div>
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
  const d = hoje();
  const doDia = todos("tarefa").filter((t) => t.data === d);
  const atrasadas = todos("tarefa").filter((t) => t.data < d && !t.feito).sort((a, b) => a.data.localeCompare(b.data));
  const rev = revisoesVencidas(d);
  const evs = eventos ? eventosDoDia(eventos, d) : null;
  const livre = evs ? minutosLivres(evs, d) : null;
  const sug = d >= perfil.inicio ? sugerir(d, 1)[0].blocos : [];
  const planejado = doDia.reduce((s, t) => s + t.minutos, 0) + rev.length * 15;
  const ini = segunda(d), regs = estudos().filter((r) => r.data >= ini && r.data <= soma(ini, 6));
  const min = regs.reduce((s, r) => s + r.minutos, 0), q = regs.reduce((s, r) => s + r.questoes, 0), mh = 7 * metaDia(d);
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
    <div><h1>Olá${perfil.nome ? ", " + esc(perfil.nome) : ""}</h1><div class="suave">${data(d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })} · ${semana}</div></div>
    ${faltam != null && faltam >= 0 ? `<div class="card">${esc(perfil.prova)} · faltam <b>${faltam} dias</b></div>` : ""}
  </div>
  <div class="colunas">
    <div class="col" style="flex:2 1 440px">
      <section class="card"><div class="linha entre"><h2>Para hoje</h2><span class="suave">${horasTxt(planejado)} previstos</span></div>
        ${livre != null && planejado > livre ? `<div class="alerta">Há mais coisa do que cabe na agenda de hoje. Comece pelas revisões.</div>` : ""}
        ${rev.map(itemRevisao).join("")}
        ${doDia.map((t) => itemTarefa(t)).join("")}
        ${!rev.length && !doDia.length ? `<div class="suave item">Nada marcado. Adicione o que pretende estudar abaixo.</div>` : ""}
        <form id="f-tarefa" class="linha item">
          <label class="c" style="flex:3 1 200px">Tema<input name="tema" list="temas" required></label>
          <label class="c">Tipo<select name="modo">${Object.entries(MODOS).map(([k, r]) => `<option value="${k}">${r}</option>`).join("")}</select></label>
          <label class="c">Minutos<input name="minutos" type="number" min="5" value="30" required></label>
          <label class="c">Dia<input name="data" type="date" value="${d}" required></label>
          <label class="c">Horário (opcional)<input name="hora" type="time"></label>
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
        ${barra("Tempo", min, mh, `${horasTxt(min)} / ${horasTxt(mh)}`)}
        ${barra("Questões", q, perfil.metaQuestoes, `${q} / ${esc(perfil.metaQuestoes)}`)}</section>
    </div>
  </div>${listaTemas()}`;
}

function telaRevisoes() {
  const temas = todos("tema").filter((t) => t.ultimo || t.revisao || t.hd || (!t.prio && t.fora === undefined)).sort((a, b) => (a.revisao || "9").localeCompare(b.revisao || "9"));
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
  <section class="card"><h2>Visão geral antes de uma prova</h2><div class="linha">${c("geralProva", "Data da prova", "date")}${c("geralAte", "Ver todos os temas até", "date")}</div>
    <div class="suave">Deixe a data da prova em branco para seguir o ciclo completo de aula, resumo e questões.</div></section>
  <section class="card"><h2>Metas</h2><div class="linha">${c("inicio", "Início dos estudos", "date", "required")}${c("carga", "Minutos por dia, a cada 2 semanas", "text", "required")}${n("metaQuestoes", "Questões por semana")}</div>
    <div class="linha">${n("et_aula", "Aula: minutos por tema")}${n("et_resumo", "Resumo: minutos por tema")}${n("et_questoes", "Questões: minutos por tema")}</div>
    <div class="suave">Use múltiplos de 30 nos minutos, porque os blocos têm pelo menos meia hora.</div></section>
  <section class="card"><h2>Revisões</h2><div class="linha">${n("intBaixo", "Abaixo de 60%: dias")}${n("intMedio", "De 60 a 80%: dias")}${n("intAlto", "Acima de 80%: dias")}</div>
    <label class="linha"><input type="checkbox" name="osler" ${perfil.osler ? "checked" : ""}> Minhas revisões são controladas pelo Osler</label></section>
  <section class="card"><h2>Google Agenda</h2>
    <label class="c">Endereço secreto em formato iCal (um por linha, até 5)<textarea name="ical">${esc(perfil.ical)}</textarea></label>
    <div class="suave">No Google Agenda no computador: Configurações → clique na agenda → Integrar agenda → Endereço secreto no formato iCal. Trate como uma senha.</div>
    <div class="linha">${c("janelaIni", "Contar tempo livre de", "time", "required")}${c("janelaFim", "até", "time", "required")}</div>
    <div class="linha">${c("manha", "Estudo de manhã a partir de", "time", "required")}${c("tarde", "À tarde a partir de", "time", "required")}${c("noite", "À noite, em dias com aula, a partir de", "time", "required")}</div></section>
  ${blocoGoogle()}
  <div class="linha"><button class="b p">Salvar ajustes</button>${DEMO ? "" : `<button type="button" class="b" data-acao="sair">Sair</button>`}</div></form>`;
}

function desenhar() {
  propostas = [];
  const telas = { hoje: ["Hoje", telaHoje], plano: ["Plano", telaPlano], revisoes: ["Revisões", telaRevisoes], historico: ["Registros", telaHistorico], temas: ["Temas", telaTemas], provas: ["Provas", telaProvas], ajustes: ["Ajustes", telaAjustes] };
  $("#app").innerHTML = `<nav aria-label="Menu"><div class="marca">Rumo à R1</div>
    ${Object.entries(telas).map(([k, [r]]) => `<button data-tela="${k}" class="${k === tela ? "on" : ""}">${r}</button>`).join("")}
    ${["Desempenho"].map((r) => `<button disabled title="Próximas etapas">${r} · em breve</button>`).join("")}</nav>
    <main>${DEMO ? `<div class="alerta">Modo de demonstração: os dados ficam só neste navegador.</div>` : ""}${alertaGoogle()}${telas[tela][1]()}</main>`;
}

/* ---------- eventos ---------- */
document.addEventListener("click", async (ev) => {
  const nav = ev.target.closest("[data-tela]");
  if (nav) { tela = nav.dataset.tela; editando = ""; desenhar(); return; }
  const el = ev.target.closest("button[data-acao]");
  if (!el) return;
  const { acao, id, v } = el.dataset, item = itens.get(id);
  if (acao.startsWith("g-")) { await acaoGoogle(el); return; }
  if (acao.startsWith("p-")) { if (await acaoProvas(el) === false) return; }
  else if (acao === "refazer") {
    const l = refaziveis();
    if (el.dataset.certeza !== "sim") { el.dataset.certeza = "sim"; el.textContent = `Apagar ${l.length} e sugerir de novo?`; return; }
    el.disabled = true;
    for (const t of l) await apagar(t.id);
  }
  else if (acao === "geral") await salvar({ ...perfil, geralProva: el.dataset.id, geralAte: soma(el.dataset.id, -14), id: "perfil", tipo: "perfil" }), perfil = lerPerfil();
  else if (acao === "trocar") pulados.add(propostas[el.dataset.i].nome);
  else if (acao === "aceitar") { el.disabled = true; await aceitar(propostas[el.dataset.i]); }
  else if (acao === "aceitar-tudo") { el.disabled = true; for (const b of [...propostas]) await aceitar(b); }
  else if (acao === "mover") await salvar({ ...item, data: hoje() });
  else if (acao === "apagar") await apagar(id);
  else if (acao === "apagar-registro") {
    if (el.dataset.certeza !== "sim") { el.dataset.certeza = "sim"; el.textContent = "Excluir?"; return; }
    await apagarRegistro(id);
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
  if (acao.startsWith("t-")) { await mudarTema(el); return; }
  if (acao === "p-modalidade") { await salvar({ ...metas().find((m) => m.id === id), modalidade: el.value }); desenhar(); return; }
  const item = itens.get(id);
  if (acao === "feito") {
    await salvar({ ...item, feito: el.checked });
    // Concluir pela caixinha também conta o tempo; desmarcar desfaz o registro.
    if (el.checked) await registrar({ temaNome: nomeTema(item.tema), questoes: 0, acertos: 0, minutos: item.minutos, dia: hoje(), id: "r:" + item.id });
    else if (itens.has("r:" + item.id)) await apagarRegistro("r:" + item.id);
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
    if (f.id === "t-novo") {
      if (!v.nome.trim()) return;
      if (AREAS.some((a) => temasDaArea(a).some((t) => t.nome.toLowerCase() === v.nome.trim().toLowerCase()))) { alert("Esse tema já está na lista."); return; }
      await obterTema(v.nome, v.area); areaAberta = v.area;
    } else if (f.id.startsWith("p-")) { if (await enviarProvas(f, v) === false) return; }
    else if (f.id === "f-tarefa") {
      if (!v.tema.trim()) return;
      const tema = await obterTema(v.tema);
      await salvar({ id: uid(), tipo: "tarefa", tema: tema.id, modo: v.modo, minutos: Number(v.minutos), data: v.data, hora: v.hora, auto: false, feito: false });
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
      if (!v.geralProva) v.geralAte = "";
      else if (!v.geralAte || v.geralAte >= v.geralProva) v.geralAte = soma(v.geralProva, -14);
      await salvar({ ...perfil, ...v, osler: f.osler.checked, ical: v.ical.trim(), id: "perfil", tipo: "perfil" });
      perfil = lerPerfil();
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
    <button class="b p">Entrar</button><a href="privacidade.html" class="suave">Privacidade</a><div id="erro" role="alert" style="color:#9B1C1C"></div></form></main>`;
}
async function iniciar() {
  try {
    if (!DEMO) {
      const { data: s } = await sb.auth.getSession();
      if (!s.session) return telaLogin();
    }
    await carregar();
    desenhar();
    sincronizar();
    carregarAgenda().catch(() => { erroAgenda = "Não consegui ler a agenda."; desenhar(); });
  } catch (e) {
    console.error(e);
    $("#app").innerHTML = `<main><div class="alerta">Não consegui carregar os dados. Confira a internet e recarregue a página.</div></main>`;
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && $("nav")) sincronizar(); });
// Ao voltar para o app no dia seguinte, atualiza a tela e a agenda.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && tela === "hoje" && $("nav") && !document.activeElement?.closest("form")) { icalCarregado = null; desenhar(); carregarAgenda(); }
});
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
iniciar();
