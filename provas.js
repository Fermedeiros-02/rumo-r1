"use strict";
/* Aba Provas: seleções, metas com notas de corte, simulados e currículo. Carregado antes do app.js. */
const MODALIDADES = ["Ampla concorrência", "Pretos e pardos", "PCD", "Outra"];
const FASES = { final: "nota final", prova: "só para passar da prova" };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const CATEGORIAS = ["Liga", "Monitoria", "Pesquisa", "Extensão", "Evento", "Publicação", "Outra"];
// Mês da prova conforme o calendário de 2026; vale só até sair o edital.
const PROVAS = [
  { id: "prova:enare", nome: "Enare (Enamed)", mes: 9 },
  { id: "prova:cajuru", nome: "Cajuru (PUCPR)", mes: 10 },
  { id: "prova:amp", nome: "AMP", mes: 11 }
].map((p) => ({ tipo: "prova", ano: "", inscIni: "", inscFim: "", dia: "", link: "", ...p }));
const F_PR = "https://med.estrategia.com/portal/residencia-medica/notas-de-corte-para-residencia-medica-parana/";
const F_HC = "https://www.otempo.com.br/educacao/2026/10/25/quanto-precisa-tirar-para-passar-em-clinica-medica-no-hc-ufpr";
const corte = (ano, valor, fase, fonte, modalidade = MODALIDADES[0]) => ({ ano, valor, fase, fonte, modalidade });
const METAS = [
  { id: "meta:hcufpr", programa: "HC-UFPR", banca: "Enare", cortes: [
    corte(2025, 74.1, "final", F_PR), corte(2026, 90, "final", F_HC),
    corte(2026, 73, "final", F_HC, "Pretos e pardos"), corte(2026, 72, "final", F_HC, "PCD")] },
  { id: "meta:cajuru", programa: "Cajuru (PUCPR)", banca: "Cajuru", cortes: [
    corte(2026, 78, "prova", F_PR), corte(2026, 85.4, "final", F_PR),
    corte(2027, 83, "prova", "https://med.estrategia.com/portal/noticias/hospital-cajuru-2027-resultado-prova-residencia-medica/"),
    corte(2027, 89.7, "final", "https://med.estrategia.com/portal/noticias/resultado-puc-pr-residencia-medica-2027/")] },
  { id: "meta:unioeste", programa: "Unioeste Cascavel", banca: "AMP", cortes: [] }
].map((m) => ({ tipo: "meta", espec: "Clínica Médica", modalidade: MODALIDADES[0], ...m }));

let editando = "";
/* Os padrões só vão para o banco quando a pessoa muda algo. */
const comPadrao = (tipo, base) => [...base.map((b) => itens.get(b.id) || b), ...todos(tipo).filter((i) => !base.some((b) => b.id === i.id))].filter((i) => !i.oculta);
const provas = () => comPadrao("prova", PROVAS);
const metas = () => comPadrao("meta", METAS);
const num = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const linkHttps = (u, txt) => /^https:\/\/\S+$/i.test(u || "") ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${txt} ↗</a>` : "";

/* ---------- simulados ---------- */
const simulados = () => todos("simulado").sort((a, b) => a.data.localeCompare(b.data));
const totalSim = (s) => Object.values(s.areas).reduce((t, a) => ({ acertos: t.acertos + a.acertos, total: t.total + a.total }), { acertos: 0, total: 0 });
const pctSim = (s) => { const t = totalSim(s); return (100 * t.acertos) / t.total; };
/* Simulados contam nas horas e questões da semana, como qualquer estudo. */
const estudos = () => [...todos("registro"), ...todos("simulado").map((s) => ({ data: s.data, minutos: s.minutos, questoes: totalSim(s).total }))];
function desempenhoAreas() {
  const ult = simulados().filter((s) => diff(s.data, hoje()) <= 180).slice(-3);
  return AREAS.map((area) => {
    const t = ult.reduce((x, s) => { const a = s.areas[area]; return a ? { acertos: x.acertos + a.acertos, total: x.total + a.total } : x; }, { acertos: 0, total: 0 });
    return { area, ...t, pct: t.total ? (100 * t.acertos) / t.total : null };
  }).filter((a) => a.pct != null).sort((a, b) => a.pct - b.pct);
}
const areaFraca = () => { const a = desempenhoAreas(); return a.length > 1 && a[0].pct < a[a.length - 1].pct ? a[0] : null; };

/* ---------- cortes ---------- */
/* Prova antiga usa o corte do mesmo ano e banca, se houver; o resto usa o mais recente. A nota final vem antes do corte da prova. */
function corteDe(meta, sim) {
  const cs = meta.cortes.filter((c) => c.modalidade === meta.modalidade)
    .sort((a, b) => b.ano - a.ano || (a.fase === "final" ? 0 : 1) - (b.fase === "final" ? 0 : 1));
  const igual = sim?.origem === "antiga" && sim.banca === meta.banca && cs.find((c) => c.ano === sim.ano);
  return igual ? { ...igual, mesma: true } : cs[0];
}
function distancia(pct, c) {
  const d = Math.round((pct - c.valor) * 10) / 10, n = num(Math.abs(d));
  return d < 0 ? `falta${d < -1 ? "m" : ""} ${n}` : d === 0 ? "no corte" : `${n} acima`;
}

/* ---------- partes da tela ---------- */
const diaInteiro = (titulo, d) => {
  const q = new URLSearchParams({ action: "TEMPLATE", text: titulo, dates: `${d.replace(/-/g, "")}/${soma(d, 1).replace(/-/g, "")}` });
  return `<a class="hd" href="https://calendar.google.com/calendar/render?${esc(q)}" target="_blank" rel="noopener noreferrer">Pôr ${titulo.startsWith("Prova") ? "prova" : "fim da inscrição"} na agenda ↗</a>`;
};
const campo = (nome, rotulo, valor = "", tipo = "text", extra = "") => `<label class="c">${rotulo}<input name="${nome}" type="${tipo}" value="${esc(valor)}" ${extra}></label>`;
const opcoes = (lista, atual) => lista.map((o) => `<option ${o === atual ? "selected" : ""}>${esc(o)}</option>`).join("");
const botaoX = (acao, id, rotulo, extra = "") => `<button type="button" class="b x" data-acao="${acao}" data-id="${esc(id)}" ${extra} aria-label="${esc(rotulo)}">✕</button>`;

function cartaoProva(p) {
  let quando = "Informe o ano em que vai prestar", prazo = "";
  if (p.dia) {
    const n = diff(hoje(), p.dia);
    prazo = n > 0 ? `faltam ${n} dias` : n === 0 ? "é hoje" : "já aconteceu";
    quando = `Prova em ${br(p.dia)}`;
  } else if (p.ano && p.mes) {
    const h = data(hoje()), n = (p.ano - h.getFullYear()) * 12 + p.mes - 1 - h.getMonth();
    prazo = n > 1 ? `cerca de ${n} meses` : n >= 0 ? "está chegando" : "";
    quando = `Prevista para ${MESES[p.mes - 1]} de ${p.ano}`;
  } else if (p.ano) quando = `Em ${p.ano}`;
  if (editando === p.id) return `<form id="p-prova" data-id="${esc(p.id)}" class="card" style="flex:1 1 280px"><h2>${esc(p.nome)}</h2>
    ${campo("ano", "Ano da prova", p.ano, "number", 'min="2026" max="2045"')}${campo("inscIni", "Inscrição: início", p.inscIni, "date")}${campo("inscFim", "Inscrição: fim", p.inscFim, "date")}
    ${campo("dia", "Data da prova", p.dia, "date")}${campo("link", "Link do edital", p.link, "url", 'placeholder="https://…" pattern="https://.*"')}
    <div class="linha"><button class="b p">Salvar</button><button type="button" class="b" data-acao="p-fechar">Cancelar</button></div></form>`;
  return `<section class="card" style="flex:1 1 240px"><h2>${esc(p.nome)}</h2>${prazo ? `<div style="font-size:20px"><b>${prazo}</b></div>` : ""}<div class="suave">${quando}</div>
    ${p.inscFim ? `<div class="suave">Inscrição ${p.inscIni ? `de ${br(p.inscIni)} ` : ""}até ${br(p.inscFim)}</div>` : ""}${linkHttps(p.link, "Edital")}
    ${p.inscFim >= hoje() ? diaInteiro(`Fim da inscrição: ${p.nome}`, p.inscFim) : ""}${p.dia >= hoje() ? diaInteiro(`Prova: ${p.nome}`, p.dia) : ""}
    <button class="b" data-acao="p-editar" data-id="${esc(p.id)}">Editar</button></section>`;
}

function cartaoMeta(m) {
  const c = corteDe(m), cs = m.cortes.map((x, i) => ({ ...x, i })).sort((a, b) => b.ano - a.ano || a.fase.localeCompare(b.fase));
  const aberto = editando === m.id;
  return `<div class="col item" style="gap:12px"><div class="linha entre">
    <div style="flex:1 1 220px"><b>${esc(m.programa)}</b><div class="suave">${esc(m.espec)} · ${esc(m.banca)} · ${esc(m.modalidade)}</div></div>
    <div style="flex:1 1 220px">${c ? `<b>Corte ${num(c.valor)}</b><div class="suave">ingresso ${c.ano} · ${FASES[c.fase]}</div>` : `<span class="suave">Sem corte cadastrado</span>`}</div>
    <button class="b" data-acao="${aberto ? "p-fechar" : "p-editar"}" data-id="${esc(m.id)}" aria-expanded="${aberto}">${aberto ? "Fechar" : "Ver cortes"}</button></div>
    ${aberto ? `${m.banca === "AMP" ? `<div class="aviso">O “corte 50” que circula para a AMP é só o mínimo para passar de fase, não a nota de quem ficou com a vaga. Use a nota do último convocado no resultado final da instituição.</div>` : ""}
    ${m.banca === "Enare" ? `<div class="aviso">A partir do ingresso em 2027, a nota do Enare vem do Enamed, em escala TRI. Ela não equivale à porcentagem de acertos.</div>` : ""}
    ${cs.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Ingresso</th><th>Corte</th><th>O que é</th><th>Modalidade</th><th>Fonte</th><th></th></tr></thead><tbody>
      ${cs.map((x) => `<tr><td>${x.ano}</td><td><b>${num(x.valor)}</b></td><td>${FASES[x.fase]}</td><td>${esc(x.modalidade)}</td><td>${linkHttps(x.fonte, "abrir") || esc(x.fonte) || "–"}</td><td>${botaoX("p-apagar-corte", m.id, "Excluir corte", `data-i="${x.i}"`)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <form id="p-corte" data-id="${esc(m.id)}" class="linha">${campo("ano", "Ingresso em", "", "number", 'min="2015" max="2045" required')}${campo("valor", "Corte (0 a 100)", "", "number", 'min="0" max="100" step="0.01" required')}
      <label class="c">O que é<select name="fase">${Object.entries(FASES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <label class="c">Modalidade<select name="modalidade">${opcoes(MODALIDADES, m.modalidade)}</select></label>${campo("fonte", "Fonte")}
      <button class="b" style="align-self:flex-end">Adicionar corte</button></form>
    <div class="linha"><label class="c" style="flex:0 1 260px">Comparar com a modalidade<select data-acao="p-modalidade" data-id="${esc(m.id)}">${opcoes(MODALIDADES, m.modalidade)}</select></label>
      <button class="b x" style="align-self:flex-end" data-acao="p-apagar-meta" data-id="${esc(m.id)}">Remover programa</button></div>` : ""}</div>`;
}

/* Uma linha (seus resultados) e os cortes como referência; os números também estão na tabela abaixo. */
function grafico(sims, ms) {
  if (sims.length < 2) return `<div class="suave">O gráfico aparece a partir do segundo simulado.</div>`;
  const cortes = ms.map((m) => ({ m, c: corteDe(m) })).filter((x) => x.c);
  const vals = [...sims.map(pctSim), ...cortes.map((x) => x.c.valor)];
  const L = 720, A = 280, e = 38, dir = 170, topo = 14, base = 34;
  const min = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10), max = Math.min(100, Math.ceil((Math.max(...vals) + 2) / 10) * 10);
  const dias = diff(sims[0].data, sims[sims.length - 1].data);
  const x = (s, i) => e + 8 + (L - e - dir - 16) * (dias ? diff(sims[0].data, s.data) / dias : i / (sims.length - 1));
  const y = (v) => topo + (A - topo - base) * (1 - (v - min) / (max - min));
  // Afasta os rótulos dos cortes que ficariam um sobre o outro.
  let ant = -99;
  const rot = cortes.sort((a, b) => b.c.valor - a.c.valor).map((r) => ({ ...r, y: (ant = Math.max(y(r.c.valor), ant + 16)) }));
  const passo = max - min > 50 ? 20 : 10, grade = [];
  for (let v = min; v <= max; v += passo) grade.push(v);
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${L} ${A}" style="width:100%;min-width:560px;display:block" role="img" aria-label="Evolução dos simulados em relação às notas de corte" font-size="12" fill="#4A5668">
    ${grade.map((v) => `<line x1="${e}" x2="${L - dir}" y1="${y(v)}" y2="${y(v)}" stroke="#EAEEF3"/><text x="${e - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${rot.map((r) => `<line x1="${e}" x2="${L - dir}" y1="${y(r.c.valor)}" y2="${y(r.c.valor)}" stroke="#6B7688" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${L - dir + 8}" y="${r.y + 4}">${esc(r.m.programa.replace(/ \(.*/, "").slice(0, 18))} ${num(r.c.valor)}</text>`).join("")}
    <polyline fill="none" stroke="#0F6E63" stroke-width="2" stroke-linejoin="round" points="${sims.map((s, i) => `${x(s, i)},${y(pctSim(s))}`).join(" ")}"/>
    ${sims.map((s, i) => `<g><title>${esc(s.nome)} · ${br(s.data)} · ${num(pctSim(s))}%</title><circle cx="${x(s, i)}" cy="${y(pctSim(s))}" r="14" fill="transparent"/><circle cx="${x(s, i)}" cy="${y(pctSim(s))}" r="5" fill="#0F6E63" stroke="#fff" stroke-width="2"/></g>`).join("")}
    <text x="${x(sims[0], 0)}" y="${A - 10}">${br(sims[0].data)}</text>${dias > 0 ? `<text x="${L - dir - 8}" y="${A - 10}" text-anchor="end">${br(sims[sims.length - 1].data)}</text>` : ""}</svg></div>
    <div class="suave">Linha verde: seus acertos (%). Tracejado: corte mais recente de cada programa.</div>`;
}

function blocoSimulados() {
  const sims = simulados(), ms = metas(), ult = sims[sims.length - 1], areas = desempenhoAreas();
  const comCorte = ms.filter((m) => corteDe(m));
  return `<section class="card"><h2>Simulados e provas antigas</h2>
    ${ult ? `<div class="linha">${comCorte.map((m) => { const c = corteDe(m, ult); return `<div class="aviso" style="flex:1 1 200px"><div class="suave">${esc(m.programa)}</div><b style="font-size:20px">${distancia(pctSim(ult), c)}</b><div class="suave">pontos · último: ${num(pctSim(ult))}% · corte ${num(c.valor)} (${c.ano})</div></div>`; }).join("")}</div>
      ${grafico(sims, ms)}
      <h2 style="font-size:16px">Onde há mais pontos a ganhar</h2><div class="suave">Seus 3 últimos resultados dos últimos 6 meses. A área mais fraca ganha prioridade no Plano.</div>
      ${areas.map((a) => barra(esc(a.area), a.pct, 100, `${num(a.pct)}% · ${a.total - a.acertos} erros em ${a.total}`)).join("") || `<div class="suave">Nenhum resultado recente.</div>`}
      <div style="overflow-x:auto"><table><thead><tr><th>Dia</th><th>Prova</th><th>Acertos</th>${comCorte.map((m) => `<th>${esc(m.programa)}</th>`).join("")}<th></th></tr></thead><tbody>
      ${[...sims].reverse().map((s) => `<tr><td>${br(s.data)}</td><td>${esc(s.nome)}${s.origem === "antiga" ? `<div class="suave">${esc(s.banca)}${s.ano ? ` · ingresso ${s.ano}` : ""}</div>` : ""}</td><td><b>${num(pctSim(s))}%</b></td>
        ${comCorte.map((m) => { const c = corteDe(m, s); return `<td>${distancia(pctSim(s), c)}<div class="suave">${num(c.valor)} em ${c.ano}${c.mesma ? " · mesma prova" : ""}</div></td>`; }).join("")}
        <td>${botaoX("p-apagar", s.id, "Excluir " + s.nome)}</td></tr>`).join("")}</tbody></table></div>
      <div class="suave">A comparação mais fiel é a de prova antiga com o corte do mesmo ano. Nos simulados de cursinho, a dificuldade varia: olhe mais a evolução. No Cajuru, a nota final inclui 10% de currículo.</div>`
    : `<div class="suave">Lance o primeiro resultado para ver a distância até cada corte.</div>`}
    <form id="p-simulado" class="col item" style="gap:12px"><b>Lançar resultado</b>
      <div class="linha">${campo("nome", "Nome", "", "text", "required maxlength=\"80\"")}<label class="c">Tipo<select name="origem"><option value="simulado">Simulado</option><option value="antiga">Prova antiga</option></select></label>
        <label class="c">Banca, se prova antiga<select name="banca">${opcoes(["Enare", "Cajuru", "AMP", "Outra"])}</select></label>${campo("ano", "Ingresso em, se prova antiga", "", "number", 'min="2015" max="2045"')}</div>
      <div class="linha">${campo("data", "Dia", hoje(), "date", `max="${hoje()}" required`)}${campo("minutos", "Minutos", 300, "number", 'min="0" required')}</div>
      ${AREAS.map((a, i) => `<div class="linha"><span style="flex:2 1 180px">${a}</span>${campo("a" + i, "Acertos", "", "number", 'min="0" required')}${campo("t" + i, "Questões", 20, "number", 'min="0" required')}</div>`).join("")}
      <div><button class="b p">Salvar resultado</button></div></form></section>`;
}

function blocoCurriculo() {
  const cs = todos("curriculo").sort((a, b) => (b.de || "").localeCompare(a.de || ""));
  return `<section class="card"><h2>Currículo</h2><div class="suave">Guarde aqui o que pode contar pontos. O valor de cada item depende do edital do ano.</div>
    ${cs.map((c) => `<div class="linha item"><div style="flex:1 1 220px"><b>${esc(c.titulo)}</b><div class="suave">${[esc(c.categoria), c.de && br(c.de) + (c.ate ? " a " + br(c.ate) : ""), c.horas && c.horas + " h"].filter(Boolean).join(" · ")}</div></div>
      ${linkHttps(c.link, "Certificado") || `<span class="tag">sem certificado</span>`}${botaoX("p-apagar", c.id, "Excluir " + c.titulo)}</div>`).join("")}
    <form id="p-curriculo" class="linha item">${campo("titulo", "Atividade", "", "text", "required")}<label class="c">Categoria<select name="categoria">${opcoes(CATEGORIAS)}</select></label>
      ${campo("de", "Início", "", "date")}${campo("ate", "Fim", "", "date")}${campo("horas", "Carga horária", "", "number", 'min="0"')}${campo("link", "Link do certificado", "", "url", 'placeholder="https://…" pattern="https://.*"')}
      <button class="b" style="align-self:flex-end">Adicionar</button></form></section>`;
}

function telaProvas() {
  return `<h1>Provas</h1><div class="linha" style="align-items:stretch">${provas().map(cartaoProva).join("")}</div>
  <section class="card"><h2>Suas metas</h2><div class="suave">Programas que você quer disputar e a nota do último aprovado em anos anteriores.</div>${metas().map(cartaoMeta).join("")}
    <form id="p-meta" class="linha item">${campo("programa", "Programa", "", "text", "required")}${campo("espec", "Especialidade", "Clínica Médica", "text", "required")}
      <label class="c">Seleção<select name="banca">${opcoes(["Enare", "Cajuru", "AMP", "Outra"])}</select></label><label class="c">Modalidade<select name="modalidade">${opcoes(MODALIDADES)}</select></label>
      <button class="b" style="align-self:flex-end">Adicionar programa</button></form></section>
  ${blocoSimulados()}${blocoCurriculo()}`;
}

/* ---------- ações (devolvem false quando a tela não deve ser refeita) ---------- */
async function acaoProvas(el) {
  const { acao, id, i } = el.dataset;
  if (acao === "p-editar") { editando = id; return; }
  if (acao === "p-fechar") { editando = ""; return; }
  if (el.dataset.certeza !== "sim") { el.dataset.certeza = "sim"; el.textContent = "Excluir?"; return false; }
  const m = metas().find((x) => x.id === id);
  if (acao === "p-apagar") await apagar(id);
  else if (acao === "p-apagar-corte") await salvar({ ...m, cortes: m.cortes.filter((_, n) => n !== Number(i)) });
  else if (acao === "p-apagar-meta") await (METAS.some((x) => x.id === id) ? salvar({ ...m, oculta: true }) : apagar(id));
}
async function enviarProvas(f, v) {
  const id = f.dataset.id, inteiro = (x) => (x ? Number(x) : "");
  if (f.id === "p-prova") {
    if (v.inscIni && v.inscFim && v.inscFim < v.inscIni) { alert("O fim da inscrição está antes do início."); return false; }
    await salvar({ ...provas().find((p) => p.id === id), ...v, ano: v.dia ? data(v.dia).getFullYear() : inteiro(v.ano) });
    editando = "";
  } else if (f.id === "p-meta") {
    const nova = { id: uid(), tipo: "meta", ...v, programa: v.programa.trim(), espec: v.espec.trim(), cortes: [] };
    await salvar(nova); editando = nova.id;
  } else if (f.id === "p-corte") {
    const m = metas().find((x) => x.id === id);
    await salvar({ ...m, cortes: [...m.cortes, { ...v, fonte: v.fonte.trim(), ano: Number(v.ano), valor: Number(v.valor) }] });
  } else if (f.id === "p-simulado") {
    const areas = {};
    for (const [n, a] of AREAS.entries()) {
      const acertos = Number(v["a" + n]), total = Number(v["t" + n]);
      if (acertos > total) { alert(`Em ${a}, os acertos passam do número de questões.`); return false; }
      if (total) areas[a] = { acertos, total };
    }
    if (!Object.keys(areas).length) { alert("Informe as questões de pelo menos uma área."); return false; }
    const antiga = v.origem === "antiga";
    await salvar({ id: uid(), tipo: "simulado", nome: v.nome.trim(), data: v.data, minutos: Number(v.minutos), origem: v.origem, banca: antiga ? v.banca : "", ano: antiga ? inteiro(v.ano) : "", areas });
  } else if (f.id === "p-curriculo") {
    await salvar({ id: uid(), tipo: "curriculo", ...v, titulo: v.titulo.trim(), horas: inteiro(v.horas) });
  }
}
