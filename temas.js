"use strict";
/* Lista de temas, por área e prioridade (1 alta, 2 média, 3 baixa). Carregado antes do app.js.
   Base: áreas da matriz do Enamed e levantamentos de temas mais cobrados no Enamed, na AMP e em outras provas (dez/2026). */
const T = (s) => s.trim().split("\n").map((x) => x.trim()).filter(Boolean);
const TEMAS = {
  "Clínica Médica": [T(`Insuficiência cardíaca
    Hipertensão
    Diabetes
    Síndrome coronariana aguda
    Asma
    DPOC
    Pneumonia
    Doença renal crônica
    AVC
    Sepse
    Hipotireoidismo e hipertireoidismo
    Tuberculose
    HIV e aids
    Infecções sexualmente transmissíveis
    Hepatites virais
    Dengue, zika e chikungunya
    Depressão e risco de suicídio
    Anemias
    Parada cardiorrespiratória`), T(`Gasometria e distúrbios ácido-básicos
    Distúrbios hidroeletrolíticos
    Dislipidemia e risco cardiovascular
    Arritmias e fibrilação atrial
    Embolia pulmonar e trombose venosa
    Choque
    Lesão renal aguda
    Cetoacidose e estado hiperosmolar
    Lúpus
    Artrite reumatoide
    Cirrose e complicações
    Refluxo e dispepsia
    Obesidade
    Meningites
    Infecção urinária
    Glomerulopatias
    Cefaleias
    Epilepsia e crise convulsiva
    Demências e delirium
    Transtornos de ansiedade
    Esquizofrenia e outras psicoses
    Transtorno bipolar
    Álcool e outras drogas
    Hanseníase
    Intoxicações e animais peçonhentos
    Saúde do idoso
    Cuidados paliativos`), T(`Valvopatias
    Endocardite infecciosa
    Pericardite e miocardite
    Derrame pleural
    Câncer de pulmão e nódulo pulmonar
    Doenças pulmonares intersticiais
    Nódulos e câncer de tireoide
    Doenças da adrenal e da hipófise
    Osteoporose e distúrbios do cálcio
    Doença inflamatória intestinal
    Diarreia crônica e doença celíaca
    Leucemias e linfomas
    Mieloma múltiplo
    Distúrbios da coagulação e das plaquetas
    Gota e osteoartrite
    Espondiloartrites e vasculites
    Parkinson e distúrbios do movimento
    Neuropatias e Guillain-Barré
    Leptospirose, malária e febre amarela
    Doença de Chagas e leishmaniose
    Micoses sistêmicas
    Dermatoses comuns`)],
  "Cirurgia": [T(`Trauma: atendimento inicial
    Apendicite
    Hérnias
    Doenças da vesícula e vias biliares
    Hemorragia digestiva
    Abdome agudo
    Trauma abdominal
    Trauma de tórax
    Queimaduras
    Obstrução intestinal
    Pancreatite aguda
    Câncer colorretal
    Avaliação pré-operatória`), T(`Trauma cranioencefálico
    Trauma de pelve, coluna e extremidades
    Úlcera péptica
    Diverticulite
    Complicações pós-operatórias
    Infecção de sítio cirúrgico
    Resposta metabólica ao trauma e nutrição
    Feridas, cicatrização e suturas
    Anestesia
    Doenças orificiais
    Câncer de estômago
    Doenças e câncer do esôfago
    Icterícia obstrutiva e tumores do pâncreas
    Cálculo urinário
    Próstata: hiperplasia e câncer
    Escroto agudo
    Doença arterial periférica e aneurisma de aorta
    Varizes e insuficiência venosa
    Fraturas e luxações`), T(`Tumores do fígado
    Cirurgia bariátrica
    Massas cervicais
    Câncer de pele e melanoma
    Cirurgia pediátrica
    Transplantes e doação de órgãos
    Câncer de rim e de bexiga
    Lombalgia e queixas ortopédicas
    Urgências em otorrino
    Urgências em oftalmologia`)],
  "Pediatria": [T(`Aleitamento materno
    Vacinação
    Crescimento e desenvolvimento
    Infecções respiratórias na infância
    Reanimação neonatal
    Diarreia e desidratação
    Bronquiolite
    Icterícia neonatal
    Doenças exantemáticas
    Meningite na infância
    Infecção urinária na infância
    Alimentação e desnutrição infantil
    Sepse neonatal
    Asma na infância`), T(`Triagem neonatal
    Desconforto respiratório do recém-nascido
    Cuidados com o prematuro
    Infecções congênitas
    Convulsão febril
    Emergências pediátricas
    Anemia na infância
    Obesidade infantil
    Violência contra a criança
    Prevenção de acidentes
    Puberdade e baixa estatura
    Autismo e TDAH
    Febre sem foco
    Cardiopatias congênitas
    Constipação e dor abdominal na infância
    Consulta do adolescente`), T(`Síndromes nefrítica e nefrótica na infância
    Kawasaki e febre reumática
    Alergia à proteína do leite
    Diabetes na infância
    Parasitoses intestinais
    Lesões de pele na infância
    Câncer na infância
    Síndrome de Down e genética
    Doença falciforme na infância
    Fibrose cística
    Estridor e corpo estranho`)],
  "Ginecologia e Obstetrícia": [T(`Pré-natal
    Pré-eclâmpsia
    Sangramentos da gestação
    Assistência ao parto
    Rastreamento do câncer de colo e mama
    Planejamento reprodutivo
    Infecções na gestação
    Abortamento, gravidez ectópica e mola
    Câncer de mama e nódulos mamários
    Corrimentos vaginais e cervicites
    Climatério
    Diabetes gestacional
    Hemorragia pós-parto`), T(`Diagnóstico e fisiologia da gestação
    Sangramento uterino anormal
    Síndrome dos ovários policísticos
    Amenorreias
    Doença inflamatória pélvica
    Endometriose e dor pélvica
    Miomas
    Trabalho de parto prematuro e bolsa rota
    Vitalidade fetal
    Crescimento fetal e ultrassom
    Distócias, fórcipe e cesárea
    Puerpério
    Câncer de colo do útero
    Violência sexual
    Incontinência urinária e prolapso`), T(`Tumores do ovário
    Câncer de endométrio
    Infertilidade
    Gestação gemelar
    Incompatibilidade Rh
    Doenças clínicas na gestação
    Gestação prolongada e indução do parto
    Ciclo menstrual
    Doenças da vulva`)],
  "Medicina Preventiva": [T(`SUS: princípios e legislação
    Estudos epidemiológicos
    Testes diagnósticos
    Indicadores de saúde
    Vigilância epidemiológica
    Atenção primária
    Níveis de prevenção e rastreamento
    Financiamento e gestão do SUS
    Estratégia Saúde da Família
    Ética médica e bioética`), T(`Medidas de associação e risco
    Vieses e causalidade
    Bioestatística
    Medicina baseada em evidências
    Método clínico centrado na pessoa
    Sistemas de informação em saúde
    Declaração de óbito
    Saúde do trabalhador
    Surtos e epidemias
    Redes de atenção e regulação
    Participação social e humanização`), T(`Rede de atenção psicossocial
    Abordagem familiar
    Determinantes sociais e promoção da saúde
    Equidade e populações específicas
    Transição demográfica e epidemiológica
    Segurança do paciente
    Saúde suplementar
    Saúde ambiental
    Telemedicina e prontuário`)]
};
const PRIORIDADES = { 1: "Alta", 2: "Média", 3: "Baixa" };
// Parte de cada área nas provas do Inep; o Plano reparte o tempo nessa proporção.
const PESO_AREA = { "Clínica Médica": 28, "Ginecologia e Obstetrícia": 21, "Cirurgia": 19, "Pediatria": 19, "Medicina Preventiva": 13 };
let areaAberta = "";

/* Lista da área com o que a pessoa mudou, em ordem de prioridade. Tema criado por ela começa como alta. */
function temasDaArea(area) {
  const meus = new Map(todos("tema").map((t) => [t.nome.toLowerCase(), t])), vistos = new Set();
  const lista = TEMAS[area].flatMap((nomes, i) => nomes.map((nome) => {
    vistos.add(nome.toLowerCase());
    const t = meus.get(nome.toLowerCase());
    return { nome, area: t?.area || area, prio: Number(t?.prio) || i + 1, fora: !!t?.fora, item: t };
  })).filter((t) => t.area === area);
  for (const t of meus.values()) {
    if (t.area === area && !vistos.has(t.nome.toLowerCase())) lista.push({ nome: t.nome, area, prio: Number(t.prio) || 1, fora: !!t.fora, item: t });
  }
  return lista.sort((a, b) => a.prio - b.prio);
}
function telaTemas() {
  const etapas = etapasFeitas(), cota = (m) => Number(perfil["et_" + m]);
  const situacao = (t) => {
    const e = etapas.get(t.item?.id), n = e ? Object.keys(MODOS).filter((m) => e[m] >= cota(m)).length : 0;
    return n === 3 ? "completo" : e?.geral ? "visão geral" : e ? `${n} de 3 etapas` : t.item?.ultimo ? "estudado" : "";
  };
  const linhas = Object.fromEntries(AREAS.map((a) => [a, temasDaArea(a).map((t) => ({ ...t, sit: situacao(t) }))]));
  const total = AREAS.flatMap((a) => linhas[a]).filter((t) => !t.fora);
  return `<h1>Temas</h1><div class="suave">${total.length} temas no plano · ${total.filter((t) => t.sit).length} iniciados. O Plano segue a prioridade: alta, média e baixa.</div>
  <form id="t-novo" class="card"><div class="linha">${campo("nome", "Novo tema", "", "text", 'required maxlength="80"')}
    <label class="c">Área<select name="area">${opcoes(AREAS)}</select></label><button class="b" style="align-self:flex-end">Adicionar</button></div></form>
  ${AREAS.map((a) => `<details class="card" data-area="${a}" ${a === areaAberta ? "open" : ""}><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px"><h2>${a}</h2><span class="suave">${linhas[a].filter((t) => t.sit).length} de ${linhas[a].filter((t) => !t.fora).length}</span></summary>
    <div style="overflow-x:auto"><table><thead><tr><th>Tema</th><th>Situação</th><th>Prioridade</th><th>No plano</th></tr></thead><tbody>
    ${linhas[a].map((t) => `<tr><td>${esc(t.nome)}</td><td>${t.sit}${t.item?.pct != null ? ` · ${t.item.pct}%` : ""}</td>
      <td><select data-acao="t-prio" data-nome="${esc(t.nome)}" data-area="${a}" aria-label="Prioridade de ${esc(t.nome)}">${Object.entries(PRIORIDADES).map(([k, r]) => `<option value="${k}" ${Number(k) === t.prio ? "selected" : ""}>${r}</option>`).join("")}</select></td>
      <td><input type="checkbox" data-acao="t-plano" data-nome="${esc(t.nome)}" data-area="${a}" ${t.fora ? "" : "checked"} aria-label="Incluir ${esc(t.nome)} no plano"></td></tr>`).join("")}</tbody></table></div></details>`).join("")}`;
}
/* Só o que já foi feito, para mostrar a situação. */
function etapasFeitas() {
  const prog = new Map();
  todos("tarefa").filter((t) => t.feito).forEach((t) => { const e = prog.get(t.tema) || { aula: 0, resumo: 0, questoes: 0 }; e[t.modo] += t.minutos; if (t.geral) e.geral = true; prog.set(t.tema, e); });
  return prog;
}
async function mudarTema(el) {
  const { nome, area, acao } = el.dataset;
  const t = await obterTema(nome, area);
  await salvar(acao === "t-prio" ? { ...t, prio: Number(el.value) } : { ...t, fora: !el.checked });
}
document.addEventListener("toggle", (ev) => { const d = ev.target; if (d.dataset?.area && d.open) areaAberta = d.dataset.area; else if (d.dataset?.area === areaAberta) areaAberta = ""; }, true);
