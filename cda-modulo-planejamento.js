// ════════════════════════════════════════════════════════════════════
// cda-modulo-planejamento.js — PROJETO 6 · Planejamento Anual
// Orçamento anual de Receitas e Despesas: Ano Anterior × Ano Exercício.
// Migrado do Manus (Sistema Orçamentário Anual, commit d0d1eadc).
//
// Banco: tabelas cda_pa_* (Supabase). Acesso via `sb` (axios com o token
// da sessão — ver index.html). Permissão: projeto 'planejamento_anual' na
// tabela equipe (ou is_admin). Exclusões/limpeza: somente admin.
//
// Fase 2: Tabela Contábil · Orçamento Anual · Orçamento Realizado.
// Fase 3 (a seguir): Provisão Prevista e painéis Previsto × Realizado.
// ════════════════════════════════════════════════════════════════════

var PA_PROJETO = 'planejamento_anual';
// Menu reorganizado em 02/11/2026 (Cardoso): ciclo de gestão — Estrutura → Orçamento → Acompanhamento → Análises e Decisões.
// Telas com o mesmo cálculo em recortes diferentes viram uma entrada só, com abas (campo `tela`; `aba` = rótulo da aba).
// Os ids das páginas não mudaram (links internos e memória da última tela continuam valendo).
var PA_PAGES = {
  tabela:      {icon:'🗂', label:'Plano de Contas', grupo:'est'},
  grupos:      {icon:'🏷', label:'Grupos e Metas', grupo:'est'},
  orcamento:   {icon:'🎯', label:'Orçamento', tela:'orc', aba:'Previsto'},
  realizado:   {icon:'🎯', label:'Orçamento', tela:'orc', aba:'Realizado'},
  provisao:    {icon:'🎯', label:'Orçamento', tela:'orc', aba:'Provisões'},
  comparativo: {icon:'📊', label:'Previsto × Realizado', tela:'pxr', aba:'Mês', grupo:'aco'},
  trimestral:  {icon:'📊', label:'Previsto × Realizado', tela:'pxr', aba:'Trimestre', grupo:'aco'},
  anual:       {icon:'📊', label:'Previsto × Realizado', tela:'pxr', aba:'Ano acumulado', grupo:'aco'},
  metas:       {icon:'📊', label:'Previsto × Realizado', tela:'pxr', aba:'Desvios e Projeção', grupo:'aco'},
  modelo:      {icon:'⚖', label:'Ciclo × Mercado', grupo:'aco'},
  mix:         {icon:'🧩', label:'Mix de Vendas e Custo Ideal', grupo:'ana', sec:'Receitas e Canais'},
  margem:      {icon:'🧮', label:'Margem por Canal', grupo:'ana', sec:'Receitas e Canais'},
  estrutura:   {icon:'🏛', label:'Plano de Redução de Custos', tela:'ec', aba:'Fixos', grupo:'ana', sec:'Custos'},
  variaveis:   {icon:'🏛', label:'Plano de Redução de Custos', tela:'ec', aba:'Variáveis', grupo:'ana', sec:'Custos'},
  compras:     {icon:'🛒', label:'Saldo de Compras Anual (R$)', grupo:'ana', sec:'Compras de Produção'},
  pecas:       {icon:'📦', label:'Saldo de Compras Anual (Peças)', grupo:'ana', sec:'Compras de Produção'},
  tutorial:    {icon:'📘', label:'Tutorial'}
};
var PA_GRUPOS = {
  est:{icon:'⚙️', label:'Estrutura', desc:'Como o orçamento é organizado e onde as metas são definidas'},
  aco:{icon:'📉', label:'Acompanhamento', desc:'Estamos dentro do plano e das metas?'},
  ana:{icon:'🧭', label:'Análises e Decisões', desc:'O que fazer daqui para frente'}
};
// Páginas (abas) de uma tela, na ordem do menu
function paAbasDe(tela){return Object.keys(PA_PAGES).filter(function(id){return PA_PAGES[id].tela===tela;});}
var PA_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

// Estado da tela (filtros persistem entre páginas do módulo)
var paEstado = {
  page: 'tabela',
  grupoAberto: {est:false, aco:false, ana:false},
  abaTela: {orc:'realizado'}, // última aba aberta de cada tela com abas (Orçamento abre em Realizado na primeira vez)
  ano: new Date().getFullYear(),
  mes: null,               // definido pelo último mês realizado
  tipo: '',                // '' | RECEITAS | DESPESAS
  subcontaId: '',
  sintetico: false,
  verAnoAnt: false,
  visaoCompras: 'orc',
  visaoPecas: 'orc',       // Saldo de Compras (Peças): 'orc' | 'ideal' | 'cmp' (volta para Orçado ao abrir a tela) — 11/11/2026     // Saldo de Compras (R$) quadro 2: 'orc' | 'ideal' | 'cmp' (volta para Orçado ao abrir a tela) — 11/11/2026       // Orçamento: exibir coluna/card Realizado ano anterior (volta para Não ao abrir a tela) — 11/11/2026
  busca: '',
  centroId: '',          // filtro por centro de custo (Tabela Contábil e Margem por Canal)
  grupoId: ''            // filtro por grupo do ecossistema (todas as telas com filtro) — 27/10/2026
};
var paCache = {hier: null};

// ─── Utilidades ──────────────────────────────────────────────────────
function paEsc(v){return String(v===null||v===undefined?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
var paFmtBRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
function paBRL(v){var n=Math.round((Number(v)||0)*100)/100;if(n===0)n=0;return paFmtBRL.format(n);}
// Valor sem o símbolo (tabelas largas; o cabeçalho avisa "valores em R$")
function paValor(v){var n=Math.round((Number(v)||0)*100)/100;if(n===0)n=0;return n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
// Digitação manual: "6.500" (sem vírgula, com milhar) = 6500; demais casos como paParseValor
function paParseDigitado(raw){var t=String(raw==null?'':raw).trim().replace(/R\$\s*/gi,'').replace(/\s/g,'');if(/^\d{1,3}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');return paParseValor(t);}
function paNum(v){return Math.round((Number(v)||0)*100)/100;}
// Aceita "1.234,56", "1234.56", "R$ 1.234,56", número
function paParseValor(raw){
  if(typeof raw==='number')return raw;
  var t=String(raw==null?'':raw).trim().replace(/R\$\s*/gi,'').replace(/\s/g,'');
  if(!t)return 0;
  var n=t.indexOf(',')>=0?t.replace(/\./g,'').replace(',','.'):t;
  var f=parseFloat(n);return isNaN(f)?0:f;
}
function paValorInput(v){return (Number(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
function paPodeLer(){return typeof canAccessProject==='function'&&canAccessProject(PA_PROJETO);}
function paPodeEditar(){return paPodeLer()&&!isReadOnly();}
function paIsAdmin(){return !!(cu&&cu.is_admin);}
function paNorm(s){return String(s||'').trim().toLowerCase().replace(/\s+/g,' ').normalize('NFD').replace(/[̀-ͯ]/g,'');}

async function paRpc(fn, body){
  var r = await axios.post(SUPABASE_URL+'/rest/v1/rpc/'+fn, body||{}, {headers: sb.headers});
  return r.data;
}
async function paUpsert(tabela, conflito, linhas){
  var h = Object.assign({}, sb.headers, {'Prefer':'resolution=merge-duplicates,return=representation'});
  var r = await axios.post(SUPABASE_URL+'/rest/v1/'+tabela+'?on_conflict='+conflito, linhas, {headers: h});
  return r.data;
}
// Mensagem de erro amigável (sem exibir) — usada em showToast(...) e em textos de formulário
function paMsgErro(e, padrao){
  var m = e&&e.response&&e.response.data&&(e.response.data.message||e.response.data.hint||e.response.data.details);
  if(m&&/foreign key|violates/i.test(m))m='Este item possui lançamentos vinculados e não pode ser excluído. Inative-o.';
  if(m&&/duplicate key|unique/i.test(m))m='Já existe um cadastro com esse nome.';
  console.error('[Planejamento]', e);
  return m||padrao||'Não foi possível concluir a operação';
}
function paErro(e, padrao){var m=paMsgErro(e,padrao);showToast(m,'error');return m;}

// ─── Estilos do módulo (prefixo pa-) ─────────────────────────────────
(function paEstilos(){
  if(document.getElementById('pa-estilos'))return;
  var s=document.createElement('style');s.id='pa-estilos';
  s.textContent=[
    '.pa-filtros{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:16px}',
    '.pa-filtros label{display:flex;flex-direction:column;gap:4px;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted2)}',
    '.pa-filtros select,.pa-filtros input{background:var(--navy3);border:1px solid var(--border2);color:var(--white);border-radius:8px;padding:8px 10px;font-family:var(--ff-b);font-size:13px;min-width:120px}',
    '.pa-toggle{display:inline-flex;border:1px solid var(--border2);border-radius:8px;overflow:hidden}',
    '.pa-toggle button{background:transparent;color:var(--muted2);border:0;padding:8px 12px;font-family:var(--ff-b);font-size:12px;font-weight:600;cursor:pointer}',
    '.pa-toggle button.on{background:var(--red);color:#fff}',
    '.pa-info{font-size:12px;color:var(--muted2);margin:-6px 0 14px}',
    '.pa-info b{color:var(--gold2)}',
    '.pa-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:10px;margin-bottom:14px}',
    '.pa-kpi{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:9px 14px}',
    '.pa-kpi .t{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}',
    '.pa-kpi .v{font-family:var(--ff-m);font-size:14.5px;font-weight:500;margin-top:4px;line-height:1.3}',
    '.pa-kpi .s{font-size:11px;color:var(--muted2);margin-top:2px;font-family:var(--ff-m)}',
    '.pa-kpis-mini{gap:8px;margin-bottom:10px}.pa-kpis-mini .pa-kpi{padding:6px 12px;display:flex;flex-wrap:wrap;align-items:baseline;column-gap:14px;row-gap:1px}',
    '.pa-kpis-mini .pa-kpi .t{flex:1 0 100%;font-size:9.5px}.pa-kpis-mini .pa-kpi .v,.pa-kpis-mini .pa-kpi .s{font-size:12px;margin-top:2px;line-height:1.25}',
    '#pa-root{min-width:0;max-width:100%}',
    '.pa-tbl-wrap{overflow:auto;max-height:calc(100vh - 290px);border:1px solid var(--border);border-radius:12px;width:0;min-width:100%}',
    '.pa-prev{width:0;min-width:100%}',
    '.pa-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}',
    '.pa-tbl th{position:sticky;top:0;z-index:2;background:var(--navy2);color:var(--muted2);font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;padding:9px 10px;text-align:right;border-bottom:1px solid var(--border2);white-space:nowrap}',
    '.pa-tbl th:first-child{text-align:left;min-width:280px}',
    '.pa-tbl td{padding:6px 10px;border-bottom:1px solid var(--border);text-align:right;font-family:var(--ff-m);font-size:12px;white-space:nowrap}',
    '.pa-tbl td:first-child{text-align:left;font-family:var(--ff-b);font-size:12.5px;white-space:normal}',
    '.pa-tbl tr.conta td{background:rgba(255,255,255,.06);font-weight:700;font-size:12.5px}',
    '.pa-tbl tr.conta.rec td:first-child{border-left:3px solid var(--green)}',
    '.pa-tbl tr.conta.desp td:first-child{border-left:3px solid var(--red)}',
    '.pa-tbl tr.sub td{background:rgba(255,255,255,.025);font-weight:600}',
    '.pa-tbl tr.sub td:first-child{padding-left:22px}',
    '.pa-tbl tr.cc td:first-child{padding-left:40px;color:var(--muted2)}',
    '.pa-tbl tr.cc.inativo td{opacity:.45}',
    '.pa-tbl tr.total td{background:var(--navy3);font-weight:700;border-top:1px solid var(--border2)}',
    '.pa-tbl tr.resultado td{background:rgba(201,148,58,.12);font-weight:700;color:var(--gold2)}',
    '.pa-tbl tr.cc:hover td{background:rgba(255,255,255,.03)}',
    '.pa-in{width:128px;background:rgba(201,148,58,.07);border:1px solid rgba(201,148,58,.35);border-radius:6px;color:var(--white);text-align:right;font-family:var(--ff-m);font-size:12px;padding:4px 22px 4px 6px;cursor:text;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%23c9943a%27 stroke-width=%272%27%3E%3Cpath d=%27M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 6px center}',
    '.pa-in:hover{border-color:var(--gold)}.pa-in:focus{outline:none;border-color:var(--gold2);background-color:var(--navy3)}',
    '.pa-link{color:var(--blue);text-decoration:none;border-bottom:1px dotted var(--blue);cursor:pointer}.pa-link:hover{color:var(--white)}',
    '.pa-legenda{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--gold2);background:rgba(201,148,58,.08);border:1px solid rgba(201,148,58,.3);border-radius:6px;padding:2px 8px}',
    '.pa-in.salvando{border-color:var(--blue)}.pa-in.ok{border-color:var(--green)}.pa-in.err{border-color:var(--red)}',
    '.pa-in-txt{width:100%;min-width:200px;text-align:left;font-family:var(--ff-b);background-color:transparent;border:1px solid transparent;padding-right:24px;background-position:right 7px center}',
    '.pa-in-txt:hover,.pa-in-txt:focus{border-color:rgba(201,148,58,.6)}',
    '.pa-btn-ico{font-size:14px!important;padding:3px 6px!important}',
    '.pa-neg{color:var(--red)}.pa-pos{color:var(--green)}.pa-mut{color:var(--muted)}',
    '.pa-acoes{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}',
    '.pa-badge{display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:10px;font-family:var(--ff-b)}',
    '.pa-sel-grupo{color:var(--white)!important;background:var(--card2);border:1px solid var(--border2);font-weight:600;max-width:210px}.pa-sel-grupo option{color:var(--white);background:var(--navy2)}',
    '.pa-sel-nat{background:var(--card2);border:1px solid var(--border);border-radius:6px;font-size:11.5px;padding:3px 6px;font-family:var(--ff-b);max-width:170px}.pa-sel-nat option{color:var(--white);background:var(--navy2)}',
    '.pa-orig{font-size:10px;color:var(--muted);font-family:var(--ff-b);white-space:nowrap}.pa-orig.cad{color:var(--gold2)}',
    '.pa-alerta{background:rgba(201,148,58,.15);color:var(--gold2);border:1px solid rgba(201,148,58,.4);border-radius:6px;font-size:10px;font-weight:700;padding:1px 6px;cursor:pointer;font-family:var(--ff-b);white-space:nowrap;margin-top:2px}',
    '.pa-param{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 14px;margin:0 0 12px;font-size:12.5px}.pa-param label{display:flex;align-items:center;gap:6px;color:var(--muted2);font-size:11.5px}',
    '.pa-param-g{display:inline-flex;align-items:center;gap:8px;padding:4px 10px;border:1px solid var(--border);border-radius:8px;font-size:11.5px;color:var(--white)}',
    '.pa-cong{background:rgba(255,255,255,.025)}',
    '.pa-reguas.pa-tbl th:first-child{min-width:155px}.pa-mini.pa-tbl td,.pa-mini.pa-tbl th{padding-left:4px;padding-right:4px}.pa-mini.pa-tbl td{font-size:10.5px}.pa-reguas th.pa-c-merc{color:#8fb3ff}.pa-reguas th.pa-c-cons{color:#e8a87c}.pa-reguas td.pa-c-cons{background:rgba(232,168,124,.05)}.pa-reguas th.pa-c-orc{color:var(--white)}.pa-base{font-weight:700;text-decoration:underline dotted rgba(201,148,58,.7);text-underline-offset:3px}.pa-c-plano{text-align:left!important;white-space:normal!important;min-width:150px;max-width:220px}.pa-mini .pa-c-plano{min-width:96px;max-width:130px}.pa-reguas td.pa-c-cons{white-space:normal;max-width:150px}.pa-mini.pa-tbl td.pa-c-cons{max-width:112px}.pa-mini.pa-tbl td:first-child{min-width:140px;max-width:165px}.pa-plano{display:flex;gap:4px;align-items:flex-start;font-size:11px;color:var(--muted2);font-family:var(--ff-b)}.pa-plano-hist{max-height:320px;overflow:auto;border:1px solid var(--border);border-radius:8px}.pa-plano-item{padding:8px 10px;border-bottom:1px solid var(--border);font-size:12.5px}.pa-h3{font-family:var(--ff-h,inherit);font-size:15px;margin:18px 0 8px;color:var(--white)}.pa-barra-res{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12.5px;color:var(--muted2);margin:4px 0 12px}.pa-selo{background:rgba(201,148,58,.15);color:var(--gold2);border:0;border-radius:12px;padding:3px 10px;font-size:11.5px;cursor:pointer;font-family:inherit}.pa-modal-res{width:1000px!important;max-width:96vw}.pa-res-tbl{width:100%;border-collapse:collapse}.pa-res-tbl th{font-size:10.5px;color:var(--muted2);letter-spacing:.08em;text-transform:uppercase;text-align:right;padding:6px 10px;border-bottom:1px solid var(--border)}.pa-res-tbl th:first-child{text-align:left}.pa-res-tbl th.pa-res-r{color:var(--gold2)}.pa-res-tbl th.pa-res-m{color:#8fb3ff}.pa-res-tbl th.pa-res-d{color:var(--gold2)}.pa-res-tbl td{padding:10px;border-bottom:1px solid var(--border);text-align:right;font-size:14.5px;font-variant-numeric:tabular-nums;vertical-align:top;font-family:var(--ff-m,inherit)}.pa-res-tbl td small{display:block;color:var(--muted2);font-size:11px;margin-top:2px}.pa-res-tbl td.pa-res-l{text-align:left;font-weight:700;font-size:13.5px;font-family:inherit}.pa-res-tbl td.pa-res-l small{font-weight:400;max-width:340px;line-height:1.35;white-space:normal}.pa-res-tot td{background:rgba(255,255,255,.03)}.pa-res-concl{margin-top:14px;background:rgba(201,148,58,.1);border-left:3px solid var(--gold2);border-radius:6px;padding:11px 13px;font-size:13px;line-height:1.5}.pa-ref-grid{display:grid;gap:12px}.pa-ref-grid>div{border:1px solid var(--border);border-radius:10px;padding:12px 14px;font-size:13px}.pa-ref-grid small{display:block;color:var(--muted2);font-size:11.5px;margin:3px 0 8px}.pa-reguas th.pa-c-atual{color:var(--gold2)}.pa-reguas th.pa-c-meta{color:var(--green)}.pa-reguas td.pa-c-merc{background:rgba(74,128,255,.05)}.pa-reguas td.pa-c-atual{background:rgba(201,148,58,.05)}.pa-reguas td.pa-c-meta{background:rgba(62,201,122,.05)}',
    '.pa-chip{display:inline-block;font-size:11px;padding:2px 8px;border-radius:10px;background:var(--card2);border:1px solid var(--border);margin:1px 2px;white-space:nowrap}',
    '.pa-in-pct{width:72px!important;padding-right:18px!important}.pa-estreita .pa-in-pct{width:54px!important;padding-right:4px!important;background-image:none}.pa-estreita.pa-tbl th:first-child{min-width:170px}.pa-estreita.pa-tbl th,.pa-estreita.pa-tbl td{padding-left:5px;padding-right:5px}',
    '.pa-badge.ok{background:rgba(62,201,122,.15);color:var(--green)}.pa-badge.err{background:rgba(232,51,74,.15);color:var(--red)}.pa-badge.mut{background:var(--card2);color:var(--muted2)}',
    '.pa-modal-wide{width:860px!important}',
    '.pa-prev{max-height:340px;overflow:auto;border:1px solid var(--border);border-radius:8px;margin:12px 0}',
    '.pa-btn-ico{background:none;border:0;color:var(--muted2);cursor:pointer;font-size:13px;padding:2px 5px;border-radius:5px}',
    '.pa-btn-ico:hover{color:var(--white);background:var(--card2)}',
    '.pa-tbl.pa-compras3 td,.pa-tbl.pa-compras3 th{padding-left:5px!important;padding-right:5px!important}.pa-tbl.pa-compras3 th:first-child{min-width:170px!important}.pa-tbl.pa-compras3 td:first-child{white-space:normal}',
    '.pa-compacta th{padding:7px 8px;font-size:9.5px;line-height:1.25}.pa-compacta th:first-child{min-width:230px}',
    '.pa-modelo td.pa-mot{text-align:left;white-space:normal;font-size:10.5px;color:var(--muted2);max-width:230px;min-width:160px;line-height:1.3}'+'.pa-modelo td.pa-mot div{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.pa-compacta td{padding:4px 8px;font-size:11.5px}.pa-compacta td:first-child{font-size:12px}',
    '.pa-compacta .pa-in{width:112px;font-size:11.5px;padding:3px 20px 3px 5px;background-position:right 5px center}',
    '.pa-compacta tr.sub td:first-child{padding-left:16px}.pa-compacta tr.cc td:first-child{padding-left:28px}',
    '.pa-estreita th{padding:7px 6px}.pa-estreita td{padding:4px 6px;font-size:11px}.pa-estreita th:first-child{min-width:190px}.pa-estreita td:first-child{white-space:normal;font-size:11.5px}',
    '@media (max-width:700px){.pa-tbl th:first-child{min-width:170px}.pa-in{width:96px}.pa-filtros label{flex:1 1 140px}.pa-filtros select,.pa-filtros input{min-width:0;width:100%}.pa-acoes{margin-left:0}.pa-kpi .v{font-size:15px;overflow-wrap:anywhere}.pa-info{overflow-wrap:anywhere}}'
  ].join('\n');
  document.head.appendChild(s);
})();

// ─── Sidebar e navegação ─────────────────────────────────────────────
function paRenderSidebar(nav){
  nav.innerHTML+='<div class="sb-section">Planejamento Anual</div>';
  var feitos={},atual=PA_PAGES[paEstado.page]||{};
  function item(id,recuo){
    var p=PA_PAGES[id],ativo=paEstado.page===id||(p.tela&&p.tela===atual.tela);
    var destino=p.tela?(paEstado.abaTela[p.tela]||id):id;
    return '<div class="nav-item '+(ativo?'active':'')+'" id="nav-pa-'+(p.tela?'tela-'+p.tela:id)+'" onclick="navigatePlanejamento(\''+destino+'\')" style="padding-left:'+recuo+'px;font-size:11.5px'+(p.fase?';opacity:.55':'')+'"'+(p.tela?' title="'+paEsc(paAbasDe(p.tela).map(function(x){return PA_PAGES[x].aba;}).join(' · '))+'"':'')+'><span class="nav-icon">'+p.icon+'</span>'+p.label+'</div>';
  }
  var telasSoltas={};
  Object.keys(PA_PAGES).forEach(function(id){
    var g=PA_PAGES[id].grupo,tl=PA_PAGES[id].tela;
    if(!g){if(tl){if(telasSoltas[tl])return;telasSoltas[tl]=1;}nav.innerHTML+=item(id,32);return;}
    if(feitos[g])return;feitos[g]=1;
    var dentro=atual.grupo===g;
    var aberto=paEstado.grupoAberto[g]||dentro;
    nav.innerHTML+='<div class="nav-item'+(dentro?' active':'')+'" id="nav-pa-grupo-'+g+'" onclick="paAlternarGrupo(\''+g+'\')" style="padding-left:32px;font-size:11.5px" role="button" aria-expanded="'+aberto+'" title="'+paEsc(PA_GRUPOS[g].desc||'')+'"><span class="nav-icon">'+PA_GRUPOS[g].icon+'</span>'+PA_GRUPOS[g].label+'<span style="margin-left:auto;font-size:10px;opacity:.7">'+(aberto?'▾':'▸')+'</span></div>';
    var secAtual=null,telas={};
    if(aberto)Object.keys(PA_PAGES).forEach(function(sid){var sp=PA_PAGES[sid];if(sp.grupo!==g)return;
      if(sp.tela){if(telas[sp.tela])return;telas[sp.tela]=1;}
      var sc=sp.sec;if(sc&&sc!==secAtual){secAtual=sc;nav.innerHTML+='<div class="pa-nav-sec" style="padding:8px 0 2px 52px;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted2);opacity:.8">'+sc+'</div>';}
      nav.innerHTML+=item(sid,48);});
  });
}
function paAlternarGrupo(g){paEstado.grupoAberto[g]=!paEstado.grupoAberto[g];renderSidebarNav();}

async function navigatePlanejamento(page){
  if(!paPodeLer()){showToast('Seu usuário não tem acesso ao Planejamento Anual.','info');return;}
  if(!PA_PAGES[page])page='tabela';
  if(page==='orcamento'&&paEstado.page!=='orcamento')paEstado.verAnoAnt=false;
  if(page==='compras'&&paEstado.page!=='compras')paEstado.visaoCompras='orc';
  if(page==='pecas'&&paEstado.page!=='pecas')paEstado.visaoPecas='orc';
  currentProject=PA_PROJETO;paEstado.page=page;renderSidebarNav();
  var iframeWrap=document.getElementById('financeiro-iframe-wrap');if(iframeWrap)iframeWrap.style.display='none';
  var p=PA_PAGES[page];
  if(p.tela)paEstado.abaTela[p.tela]=page;
  document.getElementById('page-title').textContent='Planejamento Anual · '+p.label+(p.aba?' · '+p.aba:'');
  var el=document.getElementById('main-content');
  var banner=isReadOnly()?'<div class="readonly-banner">👁 Modo somente leitura — você pode consultar, mas não alterar.</div>':'';
  var abas=p.tela?'<div class="pa-abas-tela" role="tablist">'+paAbasDe(p.tela).map(function(id){return '<button role="tab" aria-selected="'+(id===page)+'" class="'+(id===page?'on':'')+'" onclick="navigatePlanejamento(\''+id+'\')">'+PA_PAGES[id].aba+'</button>';}).join('')+'</div>':'';
  var trilha=(p.grupo&&PA_GRUPOS[p.grupo]?PA_GRUPOS[p.grupo].label+(p.sec?' › '+p.sec:''):'');
  el.innerHTML=banner+'<div class="ph"><h1>'+p.icon+' '+p.label+'</h1><p>Planejamento Anual'+(trilha?' · '+trilha:'')+'</p></div>'+abas+'<div id="pa-root"><div class="card">Carregando…</div></div>';
  if(p.fase){
    document.getElementById('pa-root').innerHTML='<div class="rec-box"><div class="rec-title">🚧 Em desenvolvimento — Fase '+p.fase+'</div><p>Este painel está sendo migrado do Manus. Enquanto isso, use o sistema antigo para esta consulta.</p></div>';
    return;
  }
  try{
    if(page==='tabela')await paTabelaContabil();
    else if(page==='grupos')await paTabelaGrupos();
    else if(page==='orcamento')await paOrcamentoAnual();
    else if(page==='realizado')await paOrcamentoRealizado();
    else if(page==='provisao')await paProvisaoPrevista();
    else if(page==='comparativo')await paComparativoMensal();
    else if(page==='trimestral')await paVisaoTrimestral();
    else if(page==='anual')await paVisaoAnual();
    else if(page==='metas')await paComparativoMetas();
    else if(page==='estrutura')await paEstruturaCustos('fixa');
    else if(page==='variaveis')await paEstruturaCustos('variavel');
    else if(page==='modelo')await paComparativoModelo();
    else if(page==='mix')await paMixVendas();
    else if(page==='compras')await paSaldoCompras();
    else if(page==='pecas')await paPecasComprar();
    else if(page==='margem')await paMargemCanal();
    else if(page==='simcampanha'&&typeof paSimCampanha==='function')await paSimCampanha();
    else if(page==='tutorial')paTutorial();
  }catch(e){
    document.getElementById('pa-root').innerHTML='<div class="card">Não foi possível carregar os dados. Atualize a página e tente novamente.</div>';
    paErro(e,'Falha ao carregar o Planejamento Anual');
  }
}

// ─── Carga de dados ──────────────────────────────────────────────────
async function paCarregarHierarquia(forcar){
  if(paCache.hier&&!forcar)return paCache.hier;
  var r=await Promise.all([
    sb.get('cda_pa_conta','order=ordem,id'),
    sb.get('cda_pa_subconta','order=ordem,id'),
    sb.get('cda_pa_centro_custo','order=ordem,id'),
    sb.get('cda_grupo','order=tipo,ordem,id').catch(function(){return [];})
  ]);
  var contas=r[0],subs=r[1],ccs=r[2];paCache.grupos=r[3]||[];
  contas.forEach(function(c){c.subcontas=subs.filter(function(s){return s.conta_id===c.id;});
    c.subcontas.forEach(function(s){s.conta=c;s.centros=ccs.filter(function(x){return x.subconta_id===s.id;});s.centros.forEach(function(x){x.subconta=s;x.conta=c;});});});
  paCache.hier={contas:contas,subcontas:subs,centros:ccs,grupos:paCache.grupos};
  return paCache.hier;
}
// Realizado anual por centro (mensal 1–12 ou legado) — view cda_pa_v_realizado_anual
async function paRealizadoAnualMapa(ano){
  var rows=await sb.get('cda_pa_v_realizado_anual','ano=eq.'+ano);
  var m={};rows.forEach(function(x){m[x.centro_custo_id]=Number(x.valor_realizado)||0;});
  // _mensal = o ano tem lançamentos mês a mês (então o total vem do Orçamento Realizado e não é editável aqui)
  Object.defineProperty(m,'_mensal',{value:rows.some(function(x){return x.fonte==='mensal';}),enumerable:false});
  return m;
}
async function paAnosDisponiveis(){
  var r=await Promise.all([sb.get('cda_pa_orcamento_previsto','select=ano'),sb.get('cda_pa_realizado_mensal','select=ano')]);
  var s={};r[0].concat(r[1]).forEach(function(x){s[x.ano]=1;});
  var hoje=new Date().getFullYear();s[hoje]=1;s[hoje+1]=1;
  return Object.keys(s).map(Number).sort();
}
async function paUltimoMes(ano){
  try{return Number(await paRpc('cda_pa_ultimo_mes_realizado',{p_ano:ano}))||0;}catch(e){return 0;}
}

// ─── Filtros comuns ──────────────────────────────────────────────────
// Filtro por Grupo: o centro passa se não há grupo escolhido ou se pertence a ele
function paNoGrupo(cc){return !paEstado.grupoId||(cc&&String(cc.grupo_id)===String(paEstado.grupoId));}
function paNoGrupoId(id){if(!paEstado.grupoId)return true;var cc=paCache.hier&&paCache.hier.centros.find(function(x){return String(x.id)===String(id);});return paNoGrupo(cc);}
// Listas dos filtros (subcontas, grupos, centros) conforme o estado atual e a natureza da tela
function paListasFiltro(h, opts){
  opts=opts||{};
  var natOk=function(x,s){var c=h.contas.find(function(k){return k.id===s.conta_id;});return !opts.centroNat||opts.centroNat(paNaturezaCentro(x),c&&c.tipo);};
  var subs=h.subcontas.filter(function(s){var c=h.contas.find(function(x){return x.id===s.conta_id;});
    if(opts.centroNat&&!(s.centros||[]).some(function(x){return opts.centroNat(paNaturezaCentro(x),c&&c.tipo);}))return false;
    return !paEstado.tipo||(c&&c.tipo===paEstado.tipo);});
  var gruposF=(paCache.grupos||[]).filter(function(g){return g.ativo&&(!paEstado.tipo||(paEstado.tipo==='RECEITAS')===(g.tipo==='Receita'))&&h.centros.some(function(x){return String(x.grupo_id)===String(g.id)&&x.subconta&&natOk(x,x.subconta);});})
    .sort(function(a,b){return (a.tipo===b.tipo?0:(a.tipo==='Receita'?-1:1))||((a.ordem||0)-(b.ordem||0));});
  if(paEstado.grupoId&&!gruposF.some(function(g){return String(g.id)===String(paEstado.grupoId);}))paEstado.grupoId='';
  if(paEstado.grupoId)subs=subs.filter(function(s){return (s.centros||[]).some(function(x){return paNoGrupo(x)&&natOk(x,s);});});
  function ccsDe(subId){var ccs=[];subs.forEach(function(s){if(subId&&String(s.id)!==String(subId))return;(s.centros||[]).forEach(function(x){if(!natOk(x,s))return;if(!paNoGrupo(x))return;ccs.push({id:x.id,nome:(subId?'':s.nome+' › ')+x.nome});});});return ccs;}
  return {subs:subs,gruposF:gruposF,ccsDe:ccsDe};
}
// Troca de filtro: limpa os de baixo e, se o seguinte ficar com UMA opção só, preenche sozinho (em cascata) — 28/10/2026
function paMudaFiltro(qual,valor){
  if(qual==='tipo'){paEstado.tipo=valor;paEstado.grupoId='';paEstado.subcontaId='';paEstado.centroId='';}
  else if(qual==='grupo'){paEstado.grupoId=valor;paEstado.subcontaId='';paEstado.centroId='';}
  else if(qual==='sub'){paEstado.subcontaId=valor;paEstado.centroId='';}
  var ctx=paCache.filtroCtx;
  if(ctx&&valor){
    var L=paListasFiltro(ctx.h,ctx.opts);
    if(!paEstado.subcontaId&&L.subs.length===1)paEstado.subcontaId=String(L.subs[0].id);
    if(ctx.opts.centro&&!paEstado.centroId){var cs=L.ccsDe(paEstado.subcontaId);if(cs.length===1)paEstado.centroId=String(cs[0].id);}
  }
  navigatePlanejamento(paEstado.page);
}
function paFiltroHTML(h, opts){
  opts=opts||{};
  paCache.filtroCtx={h:h,opts:opts};
  var L=paListasFiltro(h,opts),subs=L.subs,gruposF=L.gruposF;
  // Filtro herdado de outra tela que não existe nesta lista (ex.: centro fixo ao abrir os Variáveis) → limpa, para não esconder tudo
  if(paEstado.subcontaId&&!subs.some(function(s){return String(s.id)===String(paEstado.subcontaId);})){paEstado.subcontaId='';paEstado.centroId='';}
  var html='<div class="pa-filtros">';
  if(opts.anos)html+='<label>Ano<select onchange="paEstado.ano=+this.value;navigatePlanejamento(paEstado.page)">'+opts.anos.map(function(a){return '<option '+(a===paEstado.ano?'selected':'')+'>'+a+'</option>';}).join('')+'</select></label>';
  if(opts.mes)html+='<label>Mês<select onchange="paEstado.mes=+this.value;navigatePlanejamento(paEstado.page)">'+PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'" '+(i+1===paEstado.mes?'selected':'')+'>'+n+'</option>';}).join('')+'</select></label>';
  html+='<label>Conta<select onchange="paMudaFiltro(\'tipo\',this.value)"><option value="">Todas</option><option value="RECEITAS" '+(paEstado.tipo==='RECEITAS'?'selected':'')+'>Receitas</option><option value="DESPESAS" '+(paEstado.tipo==='DESPESAS'?'selected':'')+'>Despesas</option></select></label>';
  if(gruposF.length)html+='<label>Grupo<select aria-label="Filtrar por grupo" onchange="paMudaFiltro(\'grupo\',this.value)"><option value="">Todos</option>'+
    gruposF.map(function(g){return '<option value="'+g.id+'" '+(String(g.id)===String(paEstado.grupoId)?'selected':'')+'>'+paEsc(g.nome)+' ('+(g.tipo==='Receita'?'receita':(g.natureza==='variavel'?'var.':'fixo'))+')</option>';}).join('')+'</select></label>';
  html+='<label>Subconta<select aria-label="Filtrar por subconta" onchange="paMudaFiltro(\'sub\',this.value)"><option value="">Todas</option>'+subs.map(function(s){return '<option value="'+s.id+'" '+(String(s.id)===String(paEstado.subcontaId)?'selected':'')+'>'+paEsc(s.nome)+'</option>';}).join('')+'</select></label>';
  if(opts.centro){
    var ccs=L.ccsDe(paEstado.subcontaId);
    if(paEstado.centroId&&!ccs.some(function(x){return String(x.id)===String(paEstado.centroId);}))paEstado.centroId='';
    html+='<label>Centro de Custo<select aria-label="Filtrar por centro de custo" onchange="paEstado.centroId=this.value;navigatePlanejamento(paEstado.page)" style="max-width:280px"><option value="">Todos</option>'+ccs.map(function(x){return '<option value="'+x.id+'" '+(String(x.id)===String(paEstado.centroId)?'selected':'')+'>'+paEsc(x.nome)+'</option>';}).join('')+'</select></label>';
  }
  if(opts.busca)html+='<label>Buscar<input type="search" placeholder="Nome…" value="'+paEsc(paEstado.busca)+'" onchange="paEstado.busca=this.value;navigatePlanejamento(paEstado.page)"></label>';
  html+='<div class="pa-toggle" role="group" aria-label="Modo de exibição"><button class="'+(!paEstado.sintetico?'on':'')+'" onclick="paEstado.sintetico=false;navigatePlanejamento(paEstado.page)">Analítico</button><button class="'+(paEstado.sintetico?'on':'')+'" onclick="paEstado.sintetico=true;navigatePlanejamento(paEstado.page)">Sintético</button></div>';
  if(opts.extra)html+=opts.extra;
  if(opts.acoes)html+='<div class="pa-acoes"'+(opts.acoesJunto?' style="margin-left:0"':'')+'>'+opts.acoes+'</div>';
  return html+'</div>';
}
function paContasFiltradas(h){
  return h.contas.filter(function(c){return !paEstado.tipo||c.tipo===paEstado.tipo;}).map(function(c){
    var subs=c.subcontas.filter(function(s){return (!paEstado.subcontaId||String(s.id)===String(paEstado.subcontaId))&&(!paEstado.grupoId||s.centros.some(paNoGrupo));});
    return {conta:c,subcontas:subs};
  }).filter(function(x){return x.subcontas.length;});
}
// Cartões (KPIs) sempre mostram o total geral; Conta/Subconta filtram só a tabela (23/10/2026)
function paGruposCartoes(h){
  var t=paEstado.tipo,sc=paEstado.subcontaId,gr=paEstado.grupoId;paEstado.tipo='';paEstado.subcontaId='';paEstado.grupoId='';
  try{return paGruposAtivos(h);}finally{paEstado.tipo=t;paEstado.subcontaId=sc;paEstado.grupoId=gr;}
}
function paSoma(lista, f){return lista.reduce(function(a,x){return a+(Number(f(x))||0);},0);}

// ════════════════════════════════════════════════════════════════════
// 1) ORÇAMENTO ANUAL — Realizado (Ano Ant.) | Previsto (Exercício) |
//    Previsto (Mês) | Realizado (Exercício) | Saldo Mensal a Realizar
// ════════════════════════════════════════════════════════════════════
async function paOrcamentoAnual(){
  var ano=paEstado.ano;
  var r=await Promise.all([paCarregarHierarquia(),paAnosDisponiveis(),sb.get('cda_pa_orcamento_previsto','ano=eq.'+ano),paRealizadoAnualMapa(ano),paRealizadoAnualMapa(ano-1),paUltimoMes(ano),sb.get('cda_pa_provisao','ano=eq.'+ano)]);
  var h=r[0],anos=r[1],prevRows=r[2],realEx=r[3],realAnt=r[4],ultimo=r[5];
  var prov={};r[6].forEach(function(x){prov[x.centro_custo_id]=Number(x.valor_provisao)||0;});
  if(anos.indexOf(ano)<0){anos.push(ano);anos.sort();}
  var prev={};prevRows.forEach(function(x){prev[x.centro_custo_id]=Number(x.valor_previsto)||0;});
  var restantes=Math.max(12-ultimo,0);
  function linha(cc){
    var p=prev[cc.id]||0,re=realEx[cc.id]||0,pv=prov[cc.id]||0;
    return {ant:realAnt[cc.id]||0,prev:p,mes:p/12,real:re,saldoSem:p-re,prov:pv,saldoCom:p-re-pv,temProv:pv!==0};
  }
  var grupos=paContasFiltradas(h);
  var root=document.getElementById('pa-root');if(!root)return;
  var podeEd=paPodeEditar(),antEditavel=podeEd&&!realAnt._mensal;
  paEstado._anoAntMensal=!!realAnt._mensal;
  var acoes=(podeEd?'<button class="btn btn-primary btn-sm" onclick="paOrcBlingAbrir()" title="Lê as contas a pagar em aberto do ano no Bling e grava como Previsto das despesas (exceto Produção)">🔗 Buscar no Bling</button><button class="btn btn-ghost btn-sm" onclick="paAbrirImportacaoAnual()">⬆ Importar Excel</button>':'')+'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'orcamento\')">ℹ️ Tutorial Informativo</button>';
  var verAnt=!!paEstado.verAnoAnt;
  var togAnt='<div class="pa-toggle" role="group" aria-label="Visualizar Realizado '+(ano-1)+'" title="Deseja visualizar o Realizado '+(ano-1)+'?"><span style="font-size:11.5px;opacity:.75;padding:0 6px;align-self:center">Realizado '+(ano-1)+'?</span><button class="'+(!verAnt?'on':'')+'" onclick="paEstado.verAnoAnt=false;navigatePlanejamento(paEstado.page)">Não</button><button class="'+(verAnt?'on':'')+'" onclick="paEstado.verAnoAnt=true;navigatePlanejamento(paEstado.page)">Sim</button></div>';
  var html=paFiltroHTML(h,{anos:anos,acoes:acoes,extra:togAnt});
  html+='<div class="pa-info">Período do exercício: <b>'+(ultimo?(ultimo===1?'Janeiro':'Janeiro a '+PA_MESES[ultimo-1])+' de '+ano:'nenhum mês realizado em '+ano)+'</b></div>';

  // Totais gerais para KPIs
  var tot={RECEITAS:{ant:0,prev:0,mes:0,real:0,saldoSem:0,prov:0,saldoCom:0},DESPESAS:{ant:0,prev:0,mes:0,real:0,saldoSem:0,prov:0,saldoCom:0}};
  h.contas.forEach(function(c){c.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);['ant','prev','mes','real','saldoSem','prov','saldoCom'].forEach(function(k){tot[c.tipo][k]+=l[k];});if(l.temProv)tot[c.tipo].temProv=true;});});});
  var resPrev=tot.RECEITAS.prev-tot.DESPESAS.prev,resReal=tot.RECEITAS.real-tot.DESPESAS.real;
  html+='<div class="pa-kpis">'+
    paKpi('Receitas '+ano,'Previsto '+paBRL(tot.RECEITAS.prev),'Realizado '+paBRL(tot.RECEITAS.real),'var(--green)')+
    paKpi('Despesas '+ano,'Previsto '+paBRL(tot.DESPESAS.prev),'Realizado '+paBRL(tot.DESPESAS.real),'var(--red)')+
    paKpi('Resultado (Receita − Despesa)','Previsto '+paBRL(resPrev),'Realizado '+paBRL(resReal),resReal>=0?'var(--blue)':'var(--red)')+
    (verAnt?paKpi('Realizado '+(ano-1),'Receitas '+paBRL(tot.RECEITAS.ant),'Despesas '+paBRL(tot.DESPESAS.ant),'var(--gold2)'):'')+
  '</div>';

  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><thead><tr><th>Conta / Subconta / Centro de Custo</th>'+(verAnt?'<th>Realizado<br>'+(ano-1)+'</th>':'')+'<th>Previsto<br>'+ano+'</th><th>Previsto<br>Mês</th><th>Realizado<br>'+ano+'</th><th title="Previsto − Realizado">Saldo Total<br>sem Provisão</th><th title="Provisão Prevista acumulada (Orçamento › Provisões)" style="color:var(--purple)">Total<br>Provisão</th><th title="Previsto − (Realizado + Provisão Prevista)" style="color:var(--purple)">Saldo Total<br>com Provisão</th></tr></thead><tbody>';
  var tipoAtual='';
  function corS(v){return tipoAtual?paCorSaldo(v,tipoAtual):'inherit';}
  function cels(t,campoPrev,campoAnt,campoReal){return (verAnt?'<td>'+(campoAnt||paBRL(t.ant))+'</td>':'')+'<td>'+(campoPrev||paBRL(t.prev))+'</td><td>'+paBRL(t.mes)+'</td><td>'+(campoReal||paBRL(t.real))+'</td><td style="color:'+corS(t.saldoSem)+'">'+paBRL(t.saldoSem)+'</td>'+(t.temProv?'<td style="color:'+(t.prov<0?'var(--red)':'var(--purple)')+'">'+paBRL(t.prov)+'</td>':'<td></td>')+(t.temProv?'<td style="color:'+corS(t.saldoCom)+';font-weight:600">'+paBRL(t.saldoCom)+'</td>':'<td></td>');}
  function somaCentros(lista){var t={ant:0,prev:0,mes:0,real:0,saldoSem:0,prov:0,saldoCom:0},tp=false;lista.forEach(function(cc){var l=linha(cc);for(var k in t)t[k]+=l[k];if(l.temProv)tp=true;});t.temProv=tp;return t;}
  grupos.forEach(function(g){
    var c=g.conta,todosCC=[];g.subcontas.forEach(function(s){todosCC=todosCC.concat(s.centros);});
    tipoAtual=c.tipo;
    html+='<tr class="conta '+(c.tipo==='RECEITAS'?'rec':'desp')+'"><td>'+paEsc(c.nome)+'</td>'+cels(somaCentros(todosCC))+'</tr>';
    g.subcontas.forEach(function(s){
      html+='<tr class="sub"><td>'+paEsc(s.nome)+'</td>'+cels(somaCentros(s.centros))+'</tr>';
      if(paEstado.sintetico)return;
      s.centros.forEach(function(cc){
        var l=linha(cc);
        var campo=podeEd?'<input class="pa-in" inputmode="decimal" title="Editar previsto '+ano+'" aria-label="Previsto '+paEsc(cc.nome)+'" value="'+paValorInput(l.prev)+'" data-orig="'+l.prev+'" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarPrevisto(this,'+cc.id+','+ano+')">':null;
        var campoAnt=antEditavel?'<input class="pa-in" inputmode="decimal" title="Editar realizado '+(ano-1)+'" aria-label="Realizado ano anterior '+paEsc(cc.nome)+'" value="'+paValorInput(l.ant)+'" data-orig="'+l.ant+'" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarAnoAnterior(this,'+cc.id+','+(ano-1)+')">':null;
        var campoReal='<a class="pa-link" title="Abrir lançamentos mensais de '+ano+'" onclick="paEstado.mes=null;navigatePlanejamento(\'realizado\');return false;" href="#">'+paBRL(l.real)+'</a>';
        html+='<tr class="cc'+(cc.ativo?'':' inativo')+'"><td>'+paEsc(cc.nome)+(cc.ativo?'':' <span class="pa-badge mut">inativo</span>')+'</td>'+cels(l,campo,campoAnt,campoReal)+'</tr>';
      });
    });
  });
  if(!paEstado.subcontaId&&!paEstado.tipo){
    tipoAtual='RECEITAS';html+='<tr class="total"><td>Total Receitas</td>'+cels(tot.RECEITAS)+'</tr>';
    tipoAtual='DESPESAS';html+='<tr class="total"><td>Total Despesas</td>'+cels(tot.DESPESAS)+'</tr>';
    tipoAtual='';var res={};['ant','prev','mes','real','saldoSem','prov','saldoCom'].forEach(function(k){res[k]=tot.RECEITAS[k]-tot.DESPESAS[k];});res.temProv=!!(tot.RECEITAS.temProv||tot.DESPESAS.temProv);
    html+='<tr class="resultado"><td>Resultado Líquido (Receitas − Despesas)</td>'+cels(res)+'</tr>';
  }
  html+='</tbody></table></div>';
  root.innerHTML=html;
}
function paKpiValores(txt){return paEsc(txt).replace(/-?R\$[\s\u00a0]?[\d.,]+/g,function(m){return '<span style="white-space:nowrap">'+m+'</span>';});}
function paKpi(t,v,s,cor){return '<div class="pa-kpi" style="border-top:3px solid '+cor+'"><div class="t">'+paEsc(t)+'</div><div class="v">'+paKpiValores(v)+'</div><div class="s">'+paKpiValores(s)+'</div></div>';}

async function paSalvarAnoAnterior(inp, ccId, anoAnt){
  if(!paPodeEditar())return;
  var v=paNum(paParseValor(inp.value));
  if(v===paNum(inp.dataset.orig)){inp.value=paValorInput(v);return;}
  inp.className='pa-in salvando';
  try{
    await paUpsert('cda_pa_realizado_anual_legado','ano,centro_custo_id',[{ano:anoAnt,centro_custo_id:ccId,valor_realizado:v}]);
    inp.dataset.orig=v;inp.className='pa-in ok';
    setTimeout(function(){navigatePlanejamento('orcamento');},350);
  }catch(e){inp.className='pa-in err';paErro(e,'Não foi possível salvar o realizado do ano anterior');}
}

// ─── Importação anual (layout do Manus): A Tipo | B Subconta | C Centro | D Realizado ano anterior | E Previsto
var paImpAnual=null;
function paAbrirImportacaoAnual(){
  if(!paPodeEditar())return;
  paImpAnual=null;
  var ano=paEstado.ano,antMensal=!!paEstado._anoAntMensal;
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">⬆ Importar Orçamento Anual (Excel)</div>'+
    '<p class="pa-info" style="margin:6px 0 14px">Layout (linha 1 = cabeçalho): <b>A</b> Tipo · <b>B</b> Subconta · <b>C</b> Centro de Custo · <b>D</b> Realizado '+(ano-1)+' · <b>E</b> Previsto '+ano+'. Os centros são localizados pelo nome (ou pelos apelidos da Tabela Contábil). Linhas não encontradas são listadas e <b>não</b> são gravadas.</p>'+
    '<div class="pa-filtros"><label>Exercício<input value="'+ano+'" disabled style="width:90px"></label><label>Arquivo<input type="file" id="pa-ia-arq" accept=".xls,.xlsx"></label></div>'+
    '<div style="display:flex;gap:18px;flex-wrap:wrap;font-size:13px;margin-bottom:6px">'+
      '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pa-ia-prev" checked> Gravar Previsto '+ano+' (coluna E)</label>'+
      '<label style="display:flex;gap:6px;align-items:center'+(antMensal?';opacity:.5':'')+'"><input type="checkbox" id="pa-ia-ant" '+(antMensal?'disabled':'checked')+'> Gravar Realizado '+(ano-1)+' (coluna D)'+(antMensal?' — '+(ano-1)+' já tem lançamentos mensais':'')+'</label></div>'+
    '<div id="pa-ia-res" aria-live="polite"></div>'+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button><button class="btn btn-ghost" onclick="paImpAnualPrevia()">🔍 Pré-visualizar</button><button class="btn btn-primary" id="pa-ia-ok" disabled onclick="paImpAnualConfirmar()">Gravar</button></div></div>');
}
async function paImpAnualPrevia(){
  var arq=document.getElementById('pa-ia-arq').files[0],res=document.getElementById('pa-ia-res');
  document.getElementById('pa-ia-ok').disabled=true;
  if(!arq){showToast('Escolha o arquivo Excel','info');return;}
  res.innerHTML='<div class="card">Lendo planilha…</div>';
  try{
    var r=await Promise.all([paCarregarHierarquia(),sb.get('cda_pa_alias_importacao','select=alias,centro_custo_id')]);
    var h=r[0],alias={};r[1].forEach(function(a){alias[paNorm(a.alias)]=a.centro_custo_id;});
    var porNome={};h.centros.forEach(function(c){var k=paNorm(c.nome);if(!porNome[k])porNome[k]=c;});
    var buf=await arq.arrayBuffer(),wb=XLSX.read(new Uint8Array(buf),{type:'array'});
    var raw=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''});
    var linhas=[];
    for(var i=1;i<raw.length;i++){
      var row=raw[i]||[],nome=String(row[2]==null?'':row[2]).trim();
      if(!nome||['total','totais'].indexOf(paNorm(nome))>=0)continue;
      var tipoPl=paNorm(row[0]),cc=alias[paNorm(nome)]?h.centros.find(function(c){return c.id===alias[paNorm(nome)];}):porNome[paNorm(nome)];
      var st='ok';
      if(!cc)st='nao_encontrado';
      else if(tipoPl&&((tipoPl.indexOf('receita')>=0&&cc.conta.tipo!=='RECEITAS')||(tipoPl.indexOf('despesa')>=0&&cc.conta.tipo!=='DESPESAS')))st='tipo_diferente';
      linhas.push({linha:i+1,tipo:String(row[0]||''),sub:String(row[1]||''),nome:nome,ant:paNum(paParseValor(row[3])),prev:paNum(paParseValor(row[4])),cc:cc,status:st});
    }
    // centros repetidos: soma
    var ok=linhas.filter(function(l){return l.status==='ok';}),ruins=linhas.filter(function(l){return l.status!=='ok';});
    var agreg={};ok.forEach(function(l){var a=agreg[l.cc.id]||(agreg[l.cc.id]={cc:l.cc,ant:0,prev:0});a.ant+=l.ant;a.prev+=l.prev;});
    paImpAnual={ano:paEstado.ano,itens:Object.keys(agreg).map(function(k){return agreg[k];})};
    var sPrev=paImpAnual.itens.reduce(function(a,x){return a+x.prev;},0),sAnt=paImpAnual.itens.reduce(function(a,x){return a+x.ant;},0);
    var badge=function(st){return st==='ok'?'<span class="pa-badge ok">ok</span>':st==='tipo_diferente'?'<span class="pa-badge err">tipo diferente</span>':'<span class="pa-badge err">não encontrado</span>';};
    res.innerHTML='<div style="display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;margin:6px 0"><span>Linhas: <b>'+linhas.length+'</b></span><span>Centros a gravar: <b>'+paImpAnual.itens.length+'</b></span><span>Previsto: <b>'+paBRL(sPrev)+'</b></span><span>Realizado '+(paEstado.ano-1)+': <b>'+paBRL(sAnt)+'</b></span>'+(ruins.length?'<span class="pa-neg">Ignoradas: <b>'+ruins.length+'</b></span>':'')+'</div>'+
      (ruins.length?'<div class="pa-neg" style="font-size:12.5px;margin:4px 0 8px">Não serão gravadas: '+ruins.map(function(l){return paEsc(l.nome);}).join(' · ')+'<br><span class="pa-mut">Cadastre o centro ou crie um apelido na Tabela Contábil, se quiser incluí-las.</span></div>':'')+
      '<div class="pa-prev"><table class="pa-tbl"><thead><tr><th>Linha</th><th style="text-align:left">Centro na planilha</th><th>Realizado '+(paEstado.ano-1)+'</th><th>Previsto '+paEstado.ano+'</th><th>Status</th></tr></thead><tbody>'+
      linhas.map(function(l){return '<tr><td>'+l.linha+'</td><td style="text-align:left;font-family:var(--ff-b)">'+paEsc(l.nome)+'</td><td>'+paBRL(l.ant)+'</td><td>'+paBRL(l.prev)+'</td><td>'+badge(l.status)+'</td></tr>';}).join('')+'</tbody></table></div>';
    document.getElementById('pa-ia-ok').disabled=!paImpAnual.itens.length;
  }catch(e){res.innerHTML='<div class="card">Não foi possível ler a planilha.</div>';paErro(e,'Falha na pré-visualização');}
}
async function paImpAnualConfirmar(){
  if(!paImpAnual||!paPodeEditar())return;
  var gPrev=document.getElementById('pa-ia-prev').checked,gAnt=document.getElementById('pa-ia-ant').checked&&!paEstado._anoAntMensal;
  if(!gPrev&&!gAnt){showToast('Marque o que deseja gravar','info');return;}
  var btn=document.getElementById('pa-ia-ok');btn.disabled=true;btn.textContent='Gravando…';
  try{
    if(gPrev)await paUpsert('cda_pa_orcamento_previsto','ano,centro_custo_id',paImpAnual.itens.map(function(x){return {ano:paImpAnual.ano,centro_custo_id:x.cc.id,valor_previsto:paNum(x.prev)};}));
    if(gAnt)await paUpsert('cda_pa_realizado_anual_legado','ano,centro_custo_id',paImpAnual.itens.map(function(x){return {ano:paImpAnual.ano-1,centro_custo_id:x.cc.id,valor_realizado:paNum(x.ant)};}));
    closeModal();showToast('Importação concluída — '+paImpAnual.itens.length+' centros'+(gPrev?' · Previsto '+paImpAnual.ano:'')+(gAnt?' · Realizado '+(paImpAnual.ano-1):''),'success');
    navigatePlanejamento('orcamento');
  }catch(e){btn.disabled=false;btn.textContent='Gravar';paErro(e,'Falha ao gravar a importação');}
}

// ─── Orçamento Previsto lido do Bling (13/12/2026, Cardoso) ─────────────────────────────
// Contas a pagar EM ABERTO com vencimento no ano → soma por categoria (= centro de custo) → Previsto anual das DESPESAS.
// Fica de fora: subcontas de Produção (Varejo/Atacado) — a previsão de produção sai da receita. Receitas não são tocadas.
// Ao gravar: cópia do previsto atual em cda_pa_orcamento_previsto_hist; centros de despesa sem conta no Bling vão a 0
// (a leitura substitui a anterior). Pode ser repetida sempre que os títulos forem ajustados no Bling.
var paOrcBling=null;
function paOrcEhProducao(cc){var n=paNorm(cc&&cc.subconta&&cc.subconta.nome);return n.indexOf('producao varejo')===0||n.indexOf('producao atacado')===0;}
function paOrcBlingAbrir(){
  if(!paPodeEditar())return;
  paOrcBling=null;
  var ano=paEstado.ano;
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">🔗 Orçamento '+ano+' — Despesas lidas do Bling</div>'+
    '<p class="pa-info" style="margin:6px 0 14px">Lê no Bling as <b>contas a pagar em aberto com vencimento em '+ano+'</b>, soma por categoria (= centro de custo) e mostra o <b>Previsto anual das despesas</b>. '+
    'Ficam de fora as subcontas de <b>Produção Varejo e Atacado</b> (a previsão de produção sai da receita) e as <b>receitas</b>. Nada é gravado antes de você confirmar.</p>'+
    '<div id="pa-ob-res" aria-live="polite"><div class="card">Clique em <b>Buscar</b> para ler o Bling (leva alguns minutos — não feche esta janela).</div></div>'+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button>'+
    '<button class="btn btn-ghost" id="pa-ob-buscar" onclick="paOrcBlingBuscar()">🔗 Buscar</button>'+
    '<button class="btn btn-primary" id="pa-ob-ok" disabled onclick="paOrcBlingConfirmar()">Gravar Previsto '+ano+'</button></div></div>');
}
async function paOrcBlingBuscar(){
  var ano=paEstado.ano,res=document.getElementById('pa-ob-res'),bt=document.getElementById('pa-ob-buscar'),ok=document.getElementById('pa-ob-ok');
  var mostra=function(t,cor){res.innerHTML='<div class="card"'+(cor?' style="color:'+cor+'"':'')+'>'+t+'</div>';};
  bt.disabled=true;ok.disabled=true;paOrcBling=null;
  try{
    mostra('⏳ Consultando as contas a pagar em aberto de '+ano+' no Bling…');
    var r=await paBlingApi({acao:'contas_abertas_ids',ano:ano});
    var lista=(r&&r.contas)||[];
    if(!lista.length){mostra('Nenhuma conta a pagar em aberto com vencimento em '+ano+' no Bling.','var(--neg, #c94a2b)');return;}
    var LOTE=50,contas=[],avisos=[];
    for(var i=0;i<lista.length;i+=LOTE){
      mostra('⏳ Lendo as categorias no Bling: '+Math.min(i+LOTE,lista.length)+' de '+lista.length+' contas… não feche esta janela.');
      var x=await paBlingApi({acao:'contas_categorias',abertas:true,ids:lista.slice(i,i+LOTE).map(function(c){return c.id;})});
      (x.contas||[]).forEach(function(c){contas.push(c);});(x.avisos||[]).forEach(function(a){avisos.push(a);});
    }
    var q=await Promise.all([paCarregarHierarquia(true),sb.get('cda_pa_alias_importacao','select=alias,centro_custo_id'),sb.get('cda_pa_orcamento_previsto','ano=eq.'+ano),paRealizadoAnualMapa(ano-1),paUltimoMes(ano-1)]);
    var h=q[0],alias={},porNome={},prevAtual={},realAnt=q[3],ultAnt=q[4]||12,fatorAnt=12/ultAnt;
    q[1].forEach(function(a){alias[paNorm(a.alias)]=a.centro_custo_id;});
    h.centros.forEach(function(c){var k=paNorm(c.nome);if(!porNome[k])porNome[k]=c;});
    q[2].forEach(function(p){prevAtual[p.centro_custo_id]=Number(p.valor_previsto)||0;});
    var ehSemCat=function(c){var n=paNorm(c.categoria);if(n==='sem categoria'||n==='erro ao consultar categoria')return true;var cc=alias[n]?h.centros.find(function(x){return x.id===alias[n];}):porNome[n];return !!(cc&&paNorm(cc.subconta&&cc.subconta.nome)==='sem categoria');};
    var semCat=contas.filter(ehSemCat);
    var porCat={},ordemCat=[];
    contas.forEach(function(c){if(ehSemCat(c))return;if(!(c.categoria in porCat)){porCat[c.categoria]={cat:c.categoria,valor:0,n:0};ordemCat.push(c.categoria);}porCat[c.categoria].valor+=c.valor;porCat[c.categoria].n++;});
    var soma={},ruins=[],prod=[],totLido=0;
    ordemCat.forEach(function(k){
      var g=porCat[k];totLido+=g.valor;
      var cc=alias[paNorm(k)]?h.centros.find(function(c){return c.id===alias[paNorm(k)];}):porNome[paNorm(k)];
      if(!cc){ruins.push({cat:k,valor:g.valor,n:g.n,motivo:'centro não encontrado'});return;}
      if(cc.conta.tipo!=='DESPESAS'){ruins.push({cat:k,valor:g.valor,n:g.n,motivo:'é centro de receita'});return;}
      if(paOrcEhProducao(cc)){prod.push({cat:k,valor:g.valor,n:g.n});return;}
      soma[cc.id]=(soma[cc.id]||0)+g.valor;
    });
    // alvo: todos os centros de DESPESA fora da Produção (ativos ou com previsto já gravado) — sem conta no Bling vão a 0
    var itens=h.centros.filter(function(c){return c.conta&&c.conta.tipo==='DESPESAS'&&!paOrcEhProducao(c)&&(c.ativo!==false||prevAtual[c.id]||soma[c.id]);})
      .map(function(c){var an=paNum(realAnt[c.id]||0);return {cc:c,novo:paNum(soma[c.id]||0),atual:paNum(prevAtual[c.id]||0),ant:an,antAn:paNum(an*fatorAnt)};})
      .filter(function(x){return x.novo||x.atual;});
    itens.sort(function(a,b){var sa=a.cc.subconta.nome.localeCompare(b.cc.subconta.nome,'pt-BR');return sa||a.cc.nome.localeCompare(b.cc.nome,'pt-BR');});
    paOrcBling={ano:ano,itens:itens,prevAtual:prevAtual};
    var tNovo=itens.reduce(function(a,x){return a+x.novo;},0),tAtual=itens.reduce(function(a,x){return a+x.atual;},0),tAnt=itens.reduce(function(a,x){return a+x.ant;},0),tAntAn=itens.reduce(function(a,x){return a+x.antAn;},0);
    var tSem=semCat.reduce(function(a,c){return a+c.valor;},0);
    var pct=function(n,b){return b?((n-b)/b*100).toLocaleString('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1})+'%':'—';};
    var rotAnt=ultAnt===12?'Realizado '+(ano-1):'Realizado '+(ano-1)+' (jan–'+PA_MESES[ultAnt-1].slice(0,3).toLowerCase()+')';
    var tProd=prod.reduce(function(a,x){return a+x.valor;},0),tRuim=ruins.reduce(function(a,x){return a+x.valor;},0);
    var sub='',html='';
    itens.forEach(function(x){
      if(x.cc.subconta.nome!==sub){sub=x.cc.subconta.nome;html+='<tr><td colspan="8" style="text-align:left;font-weight:700;background:rgba(255,255,255,.04)">'+paEsc(sub)+'</td></tr>';}
      var dif=x.novo-x.antAn,st=!x.novo?'<span class="pa-badge err">vai a zero</span>':(!x.atual?'<span class="pa-badge ok">novo</span>':(Math.abs(dif)<0.01?'<span class="pa-badge ok">igual</span>':'<span class="pa-badge ok">altera</span>'));
      html+='<tr><td style="text-align:left;font-family:var(--ff-b)">'+paEsc(x.cc.nome)+'</td><td>'+paBRL(x.ant)+'</td><td>'+paBRL(x.antAn)+'</td><td>'+paBRL(x.atual)+'</td><td><b>'+paBRL(x.novo)+'</b></td><td class="'+(dif>0.005?'pa-neg':'')+'">'+paBRL(dif)+'</td><td>'+pct(x.novo,x.antAn)+'</td><td>'+st+'</td></tr>';
    });
    res.innerHTML='<div style="display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;margin:6px 0">'+
        '<span>Contas lidas: <b>'+contas.length+'</b> · '+paBRL(totLido)+'</span><span>Previsto despesas a gravar: <b>'+paBRL(tNovo)+'</b> ('+paBRL(tNovo/12)+'/mês)</span>'+
        '<span>Previsto atual: '+paBRL(tAtual)+'</span><span>'+rotAnt+': '+paBRL(tAnt)+' · anualizado '+paBRL(tAntAn)+'</span></div>'+(semCat.length?'<div class="pa-neg" style="font-size:12.5px;margin:6px 0"><b>⛔ '+semCat.length+' conta(s) sem categoria no Bling ('+paBRL(tSem)+') — a gravação fica bloqueada.</b> Categorize cada uma no Bling e clique em Buscar de novo.'+'<div class="pa-prev" style="max-height:200px;margin-top:6px"><table class="pa-tbl"><thead><tr><th>Vencimento</th><th style="text-align:left">Fornecedor</th><th style="text-align:left">Histórico</th><th>Valor</th><th>Nº no Bling</th></tr></thead><tbody>'+semCat.slice().sort(function(a,b){return String(a.vencimento).localeCompare(String(b.vencimento));}).map(function(c){var v=String(c.vencimento||'').slice(0,10).split('-');return '<tr><td>'+(v.length===3?v[2]+'/'+v[1]+'/'+v[0]:'')+'</td><td style="text-align:left">'+paEsc(c.fornecedor||(c.contatoId?'contato '+c.contatoId:''))+'</td><td style="text-align:left">'+paEsc(c.historico||'')+(paNorm(c.categoria)==='erro ao consultar categoria'?' <i>(erro ao consultar a categoria)</i>':'')+'</td><td>'+paBRL(c.valor)+'</td><td>'+c.id+'</td></tr>';}).join('')+'</tbody></table></div></div>':'')+
      (prod.length?'<div class="pa-info" style="font-size:12.5px;margin:4px 0">Fora do orçamento — <b>Produção</b> ('+paBRL(tProd)+'): '+prod.map(function(p){return paEsc(p.cat)+' '+paBRL(p.valor);}).join(' · ')+'</div>':'')+
      (ruins.length?'<div class="pa-neg" style="font-size:12.5px;margin:4px 0 8px">⚠ Não serão gravadas ('+paBRL(tRuim)+'): '+ruins.map(function(r){return '<b>'+paEsc(r.cat)+'</b> '+paBRL(r.valor)+' ('+r.motivo+')';}).join(' · ')+'<br><span class="pa-mut">Ajuste a categoria no Bling ou crie um apelido na Tabela Contábil e busque de novo.</span></div>':'')+
      (avisos.length?'<details style="font-size:12px;margin:4px 0 8px;color:#c94a2b"><summary>⚠ '+avisos.length+' aviso(s) do Bling</summary>'+avisos.map(paEsc).join('<br>')+'</details>':'')+
      '<div class="pa-prev"><table class="pa-tbl"><thead><tr><th style="text-align:left">Centro de custo</th><th>'+rotAnt+'</th><th>Realizado '+(ano-1)+' anualizado</th><th>Previsto atual</th><th>Previsto Bling</th><th>Dif. × anualizado</th><th>Dif. %</th><th>Status</th></tr></thead><tbody>'+html+
      '<tr class="total"><td>Total despesas (exceto Produção)</td><td>'+paBRL(tAnt)+'</td><td>'+paBRL(tAntAn)+'</td><td>'+paBRL(tAtual)+'</td><td>'+paBRL(tNovo)+'</td><td>'+paBRL(tNovo-tAntAn)+'</td><td>'+pct(tNovo,tAntAn)+'</td><td></td></tr></tbody></table></div>'+
      '<p class="pa-mut" style="font-size:12px;margin-top:8px">Anualizado = '+rotAnt+' ÷ '+ultAnt+' × 12. Status compara com o Previsto atual. Ao gravar, o Previsto atual de '+ano+' é copiado para o histórico antes de ser substituído. Centros de despesa sem conta em aberto no Bling ficam com previsto zero.</p>';
    ok.disabled=!itens.length||semCat.length>0;
  }catch(e){console.error(e);mostra('⛔ '+paEsc(e&&e.message||e),'#c94a2b');}
  finally{bt.disabled=false;}
}
async function paOrcBlingConfirmar(){
  if(!paOrcBling||!paPodeEditar())return;
  var btn=document.getElementById('pa-ob-ok');btn.disabled=true;btn.textContent='Gravando…';
  try{
    var ano=paOrcBling.ano,email='';
    try{var ss=await sbAuth.auth.getSession();email=(ss&&ss.data&&ss.data.session&&ss.data.session.user&&ss.data.session.user.email)||'';}catch(e){}
    var copia=Object.keys(paOrcBling.prevAtual).map(function(id){return {ano:ano,centro_custo_id:+id,valor_previsto:paOrcBling.prevAtual[id],snapshot_por:email,motivo:'Antes da leitura do Bling'};});
    if(copia.length)await axios.post(SUPABASE_URL+'/rest/v1/cda_pa_orcamento_previsto_hist',copia,{headers:sb.headers});
    await paUpsert('cda_pa_orcamento_previsto','ano,centro_custo_id',paOrcBling.itens.map(function(x){return {ano:ano,centro_custo_id:x.cc.id,valor_previsto:x.novo,atualizado_por:'Bling '+(email||'')};}));
    var tot=paOrcBling.itens.reduce(function(a,x){return a+x.novo;},0);
    closeModal();showToast('Previsto '+ano+' gravado a partir do Bling — '+paOrcBling.itens.length+' centros · '+paBRL(tot),'success');
    navigatePlanejamento('orcamento');
  }catch(e){btn.disabled=false;btn.textContent='Gravar Previsto '+paOrcBling.ano;paErro(e,'Falha ao gravar o previsto');}
}

async function paSalvarPrevisto(inp, ccId, ano){
  if(!paPodeEditar())return;
  var v=paNum(paParseValor(inp.value));
  if(v===paNum(inp.dataset.orig)){inp.value=paValorInput(v);return;}
  inp.className='pa-in salvando';
  try{
    await paUpsert('cda_pa_orcamento_previsto','ano,centro_custo_id',[{ano:ano,centro_custo_id:ccId,valor_previsto:v}]);
    inp.dataset.orig=v;inp.className='pa-in ok';
    setTimeout(function(){navigatePlanejamento('orcamento');},350);
  }catch(e){inp.className='pa-in err';paErro(e,'Não foi possível salvar o previsto');}
}

// ════════════════════════════════════════════════════════════════════
// 2) ORÇAMENTO REALIZADO — lançamento mensal + importação Excel
// ════════════════════════════════════════════════════════════════════
async function paOrcamentoRealizado(){
  var ano=paEstado.ano;
  var r0=await Promise.all([paCarregarHierarquia(),paAnosDisponiveis(),paUltimoMes(ano)]);
  var h=r0[0],anos=r0[1],ultimo=r0[2];
  if(anos.indexOf(ano)<0){anos.push(ano);anos.sort();}
  if(!paEstado.mes)paEstado.mes=Math.min(Math.max(ultimo,1),12);
  var mes=paEstado.mes;
  var rows=await sb.get('cda_pa_realizado_mensal','ano=eq.'+ano+'&mes=eq.'+mes);
  var val={},orig={};rows.forEach(function(x){val[x.centro_custo_id]=Number(x.valor_realizado)||0;orig[x.centro_custo_id]=x.origem;});
  var podeEd=paPodeEditar();
  // 07/12/2026: importações do BLING só em Financeiro › Integração Bling (receitas e despesas) — o Realizado não importa mais
  var acoes=''+(paIsAdmin()?'<button class="btn btn-danger btn-sm" onclick="paAbrirLimpeza()">🗑 Limpar Período</button>':'')+'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'realizado\')">ℹ️ Tutorial Informativo</button>';
  var html=paFiltroHTML(h,{anos:anos,mes:true,acoes:acoes});
  var totMes={RECEITAS:0,DESPESAS:0};
  h.centros.forEach(function(cc){var c=h.contas.find(function(x){return x.id===cc.subconta.conta_id;});if(c)totMes[c.tipo]+=val[cc.id]||0;});
  html+='<div class="pa-info">Último mês realizado em '+ano+': <b>'+(ultimo?PA_MESES[ultimo-1]:'nenhum')+'</b></div>';
  html+='<div class="pa-kpis">'+paKpi('Receitas — '+PA_MESES[mes-1],paBRL(totMes.RECEITAS),'','var(--green)')+paKpi('Despesas — '+PA_MESES[mes-1],paBRL(totMes.DESPESAS),'','var(--red)')+paKpi('Resultado do mês',paBRL(totMes.RECEITAS-totMes.DESPESAS),'',(totMes.RECEITAS-totMes.DESPESAS)>=0?'var(--blue)':'var(--red)')+'</div>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl"><thead><tr><th>Conta / Subconta / Centro de Custo</th><th>Realizado — '+PA_MESES[mes-1]+'/'+ano+'</th><th>Origem</th></tr></thead><tbody>';
  paContasFiltradas(h).forEach(function(g){
    var c=g.conta,todos=[];g.subcontas.forEach(function(s){todos=todos.concat(s.centros);});
    html+='<tr class="conta '+(c.tipo==='RECEITAS'?'rec':'desp')+'"><td>'+paEsc(c.nome)+'</td><td>'+paBRL(paSoma(todos,function(x){return val[x.id];}))+'</td><td></td></tr>';
    g.subcontas.forEach(function(s){
      html+='<tr class="sub"><td>'+paEsc(s.nome)+'</td><td>'+paBRL(paSoma(s.centros,function(x){return val[x.id];}))+'</td><td></td></tr>';
      if(paEstado.sintetico)return;
      s.centros.forEach(function(cc){
        var v=val[cc.id]||0;
        var cel=podeEd?'<input class="pa-in" inputmode="decimal" aria-label="Realizado '+paEsc(cc.nome)+'" value="'+paValorInput(v)+'" data-orig="'+v+'" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarRealizado(this,'+cc.id+','+ano+','+mes+')">':paBRL(v);
        var o=orig[cc.id];
        html+='<tr class="cc'+(cc.ativo?'':' inativo')+'"><td>'+paEsc(cc.nome)+'</td><td>'+cel+'</td><td style="font-family:var(--ff-b)">'+(o?'<span class="pa-badge mut">'+({excel:'Excel',manual:'Manual',migracao_manus:'Manus',bling:'Bling'}[o]||o)+'</span>':'')+'</td></tr>';
      });
    });
  });
  html+='</tbody></table></div>';
  document.getElementById('pa-root').innerHTML=html;
}

async function paSalvarRealizado(inp, ccId, ano, mes){
  if(!paPodeEditar())return;
  var v=paNum(paParseValor(inp.value));
  if(v===paNum(inp.dataset.orig)){inp.value=paValorInput(v);return;}
  inp.className='pa-in salvando';
  try{
    await paUpsert('cda_pa_realizado_mensal','ano,mes,centro_custo_id',[{ano:ano,mes:mes,centro_custo_id:ccId,valor_realizado:v,origem:'manual'}]);
    inp.dataset.orig=v;inp.className='pa-in ok';
    setTimeout(function(){navigatePlanejamento('realizado');},350);
  }catch(e){inp.className='pa-in err';paErro(e,'Não foi possível salvar o realizado');}
}

// ─── Importação Excel (regras do Manus, processadas no banco) ───────
var paImport=null;
// 07/12/2026: modal de importação do Realizado removido — importações só em Financeiro › Integração Bling.
// ─── Importação no FINANCEIRO (07/12/2026) ──────────────────────────
// Centralização das importações do BLING no Financeiro: mesma leitura (paLerPlanilha) e mesma
// validação/gravação no banco (cda_pa_importar_mes) do Orçamento Realizado. opts.tipo = 'DESPESAS' | 'RECEITAS'.
async function montarImportacaoRealizadoFin(containerId,opts){
  opts=opts||{};var tipo=opts.tipo==='RECEITAS'?'RECEITAS':'DESPESAS',el=document.getElementById(containerId);if(!el)return;
  paImport=null;window._paImpCtx='painel';
  var hoje=new Date(),mesDef=hoje.getMonth(),anoDef=hoje.getFullYear();if(mesDef===0){mesDef=12;anoDef--;}
  var nomeT=tipo==='RECEITAS'?'Receitas':'Despesas';
  var html='<div class="ph"><h1>'+(tipo==='RECEITAS'?'⬆ 1 – Receitas':'⬇ 2 – Despesas')+' no Período</h1><p>Financeiro · Integração Bling · grava em Planejamento Anual › Orçamento › Realizado</p></div>';
  if(!paPodeEditar()){el.innerHTML=html+'<div class="card">🔒 Esta importação grava no Orçamento Realizado do Planejamento Anual e exige permissão de escrita lá (administrador ou usuário com o Planejamento Anual liberado para gravação).</div>';return;}
  var mesOpts=PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'" '+(i+1===mesDef?'selected':'')+'>'+n+'</option>';}).join('');
  var arqUI='<input type="hidden" id="pa-imp-tipo" value="'+tipo+'">'+
    '<label>Arquivo<input type="file" id="pa-imp-arq" accept=".xls,.xlsx" onchange="paImport=null;document.getElementById(\'pa-imp-res\').innerHTML=\'\';document.getElementById(\'pa-imp-fim\').innerHTML=\'\'"></label>';
  if(tipo==='DESPESAS'){
    // 08/12/2026: Bling (API) é o caminho padrão; a planilha (Relatório de Pagamentos) fica numa janela de contingência.
    html+='<div class="card" style="margin-bottom:12px;border-color:rgba(74,124,89,.55)">'+
      '<div class="pa-filtros" style="align-items:flex-end;margin-bottom:0"><label>Ano<input type="number" id="pa-imp-ano" value="'+anoDef+'" style="width:100px"></label><label>Mês<select id="pa-imp-mes">'+mesOpts+'</select></label>'+
      '<button class="btn btn-primary" id="pa-bling-bt" style="align-self:flex-end;padding:10px 20px" onclick="paDespBuscarBling()">🔗 Buscar no Bling</button>'+
      '<span id="pa-bling-con" class="pa-mut" style="align-self:center;font-size:12.5px">verificando conexão…</span>'+
      '<span style="margin-left:auto;display:flex;gap:8px;align-self:center">'+
        '<button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'pa-plan-mo\').style.display=\'flex\'">📄 Importar por planilha (contingência)</button>'+
        '<button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'pa-tut-mo\').style.display=\'flex\'">ℹ️ Tutorial</button></span></div>'+
      '<div id="pa-bling-st" style="font-size:12.5px;display:none;margin-top:10px" aria-live="polite"></div></div>'+
      '<div id="pa-tut-mo" style="display:none;position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.55);align-items:center;justify-content:center" onclick="if(event.target===this)this.style.display=\'none\'">'+
        '<div class="card" style="max-width:760px;width:94%;max-height:86vh;overflow:auto;margin:0;font-size:13px;line-height:1.6">'+
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><div class="card-title" style="margin:0">ℹ️ Tutorial — 2 Despesas no Período</div><button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'pa-tut-mo\').style.display=\'none\'">✕</button></div>'+
          '<p><b>1. Como atualizar o mês</b><br>Escolha ano e mês › <b>🔗 Buscar no Bling</b> › confira a pré-visualização › <b>Importar Despesas</b>. Nada é gravado antes de importar. A busca leva de 1 a 2 minutos (o Bling limita 3 consultas por segundo) — não feche a tela.</p>'+
          '<p><b>2. O que vem do Bling</b><br>As <b>contas a pagar com data de pagamento no mês</b> (mesma base do Relatório de Pagamentos), somadas pela <b>categoria</b> de cada conta. A categoria do Bling é o <b>centro de custo</b> do Orçamento.</p>'+
          '<p><b>3. Gravação</b><br>A importação <b>substitui todas as despesas do mês</b> no Orçamento Realizado (Planejamento Anual). Exige permissão de escrita no Planejamento Anual.</p>'+
          '<p><b>4. "Centro não encontrado"</b><br>Quando o nome de uma categoria do Bling não existe na Tabela Contábil, <b>nada é gravado</b>. Corrija a categoria da conta no Bling, ou cadastre o centro / crie um <b>apelido</b> em Planejamento Anual › Tabela Contábil, e busque de novo.</p>'+
          '<p><b>5. Avisos do Bling</b><br>• <b>"sem categoria no Bling"</b>: a conta foi paga sem categoria e cai no centro <b>Sem Categoria</b> (como no Relatório de Pagamentos). Ex.: nov/2026 — Gol Linhas Aéreas (doc. 6237/3, R$ 1.051,64) e Rafael Araújo de Sousa (doc. 001400/01, R$ 250,00). Para corrigir: abra a conta no Bling, informe a categoria e busque de novo.<br>'+
          '• <b>"erro ao consultar a categoria"</b>: falha momentânea do Bling — busque de novo. O mês fica bloqueado até a categoria ser lida.<br>'+
          '• <b>"não é pago total"</b>: conta com pagamento parcial — confira no Bling.</p>'+
          '<p><b>6. Contingência</b><br>Se a busca não estiver disponível (indicador "⚠ Bling desconectado" ou Bling fora do ar), use <b>📄 Importar por planilha</b> com o Relatório de Pagamentos do Bling (1ª coluna = categoria, 2ª = valor). A pré-visualização mostra a fonte (Bling ou planilha).</p>'+
          '<p><b>7. Conexão</b><br>Somente leitura, pelo usuário de consulta do Bling — o sistema nunca altera nada lá. Se aparecer "reautorizar", peça ao Claude um novo link de autorização.</p>'+
        '</div></div>'+
      '<div id="pa-plan-mo" style="display:none;position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.55);align-items:center;justify-content:center" onclick="if(event.target===this)this.style.display=\'none\'">'+
        '<div class="card" style="max-width:620px;width:92%;margin:0">'+
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><div class="card-title" style="margin:0">📄 Importar por planilha — contingência</div><button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'pa-plan-mo\').style.display=\'none\'">✕</button></div>'+
          '<p class="pa-info" style="margin:0 0 12px">Use quando a busca no Bling não estiver disponível ou para conferir lado a lado. Arquivo: <b>BLING › Relatório de Pagamentos</b> (1ª coluna = categoria/centro de custo, 2ª = valor pago no mês). Ano e mês são os da tela principal.</p>'+
          '<div class="pa-filtros">'+arqUI+
          '<button class="btn btn-primary btn-sm" style="align-self:flex-end" onclick="document.getElementById(\'pa-imp-fim\').innerHTML=\'\';document.getElementById(\'pa-plan-mo\').style.display=\'none\';paImportarPrevia()">🔍 Pré-visualizar</button></div>'+
        '</div></div>'+
      '<div id="pa-imp-res" aria-live="polite"></div><div id="pa-imp-fim" style="margin-top:10px" aria-live="polite"></div>';
    el.innerHTML=html;paBlingConDesp();return;
  }
  var orig='<b>BLING › exportação de vendas</b> (detalhada por item, ou total por Vendedor).';
  html+='<div class="card" style="margin-bottom:14px"><p class="pa-info" style="margin:0 0 12px">Arquivo: '+orig+' A importação <b>substitui todas as '+nomeT.toLowerCase()+' do mês escolhido</b>. Se algum centro não for encontrado, <b>nada é gravado</b> — cadastre o centro ou crie um apelido em Planejamento Anual › Tabela Contábil e pré-visualize de novo.</p>'+
    '<div class="pa-filtros"><label>Ano<input type="number" id="pa-imp-ano" value="'+anoDef+'" style="width:100px"></label><label>Mês<select id="pa-imp-mes">'+mesOpts+'</select></label>'+arqUI+
    '<button class="btn btn-primary btn-sm" style="align-self:flex-end" onclick="document.getElementById(\'pa-imp-fim\').innerHTML=\'\';paImportarPrevia()">🔍 Pré-visualizar</button></div></div>'+
    '<div id="pa-imp-res" aria-live="polite"></div><div id="pa-imp-fim" style="margin-top:10px" aria-live="polite"></div>';
  el.innerHTML=html;
}
// Financeiro › 2 – Despesas no Período › Buscar no Bling (08/12/2026): contas a pagar com pagamento no mês, somadas pela
// categoria do Bling (= centro de custo, como no Relatório de Pagamentos). Monta a planilha em memória e segue pelo
// mesmo caminho do arquivo (paImportarPrevia → cda_pa_importar_mes), com a mesma validação de centros.
async function paBlingConDesp(ok){
  var el=document.getElementById('pa-bling-con');if(!el)return;
  var okH='<span style="color:var(--pos,#4a7c59);font-weight:700">✓ Bling conectado</span>';
  if(ok===true){el.innerHTML=okH;return;}
  try{var r=await paBlingApi({acao:'status'});
    el.innerHTML=r&&r.conectado?okH:'<span style="color:#c94a2b;font-weight:700">⚠ Bling desconectado — é preciso reautorizar. Use a planilha (contingência).</span>';
  }catch(e){el.innerHTML='<span style="color:#c94a2b;font-weight:700">⚠ '+paEsc(e&&e.message||e)+'</span>';}
}
var PA_BLING_DESP_ATIVO=false;
async function paDespBuscarBling(){
  if(PA_BLING_DESP_ATIVO)return;
  var st=document.getElementById('pa-bling-st'),bt=document.getElementById('pa-bling-bt');
  var mostra=function(h,cor){st.style.display='block';st.style.color=cor||'';st.innerHTML=h;};
  var ano=+document.getElementById('pa-imp-ano').value,mes=+document.getElementById('pa-imp-mes').value;
  if(!ano||!mes){showToast('Escolha ano e mês','info');return;}
  var ref=String(mes).padStart(2,'0')+'/'+ano;
  PA_BLING_DESP_ATIVO=true;bt.disabled=true;
  document.getElementById('pa-imp-res').innerHTML='';document.getElementById('pa-imp-fim').innerHTML='';paImport=null;
  try{
    mostra('⏳ Consultando as contas pagas em '+ref+' no Bling…');
    var r=await paBlingApi({acao:'contas_pagas_ids',ano:ano,mes:mes});
    var lista=(r&&r.contas)||[];
    if(!lista.length){mostra('Nenhuma conta paga no Bling em '+ref+'.','var(--neg, #c94a2b)');return;}
    var LOTE=50,contas=[],avisos=[];
    for(var i=0;i<lista.length;i+=LOTE){
      mostra('⏳ Lendo as categorias no Bling: '+Math.min(i+LOTE,lista.length)+' de '+lista.length+' contas ('+ref+')… não feche esta tela.');
      var x=await paBlingApi({acao:'contas_pagas_categorias',ids:lista.slice(i,i+LOTE).map(function(c){return c.id;})});
      (x.contas||[]).forEach(function(c){contas.push(c);});(x.avisos||[]).forEach(function(a){avisos.push(a);});
    }
    var soma={},ordem=[],tot=0;
    contas.forEach(function(c){if(!(c.categoria in soma)){soma[c.categoria]=0;ordem.push(c.categoria);}soma[c.categoria]+=c.valor;tot+=c.valor;});
    ordem.sort(function(a,b){return a.localeCompare(b,'pt-BR');});
    var aoa=[['Categoria','Valor']].concat(ordem.map(function(k){return [k,Math.round(soma[k]*100)/100];}));
    var wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(aoa),'Worksheet');
    var buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
    var f=new File([buf],'Bling API — pagamentos '+String(mes).padStart(2,'0')+'-'+ano+'.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    var dt=new DataTransfer();dt.items.add(f);document.getElementById('pa-imp-arq').files=dt.files;
    mostra('✔ Bling '+ref+': <b>'+contas.length+' contas pagas</b> · '+paBRL(Math.round(tot*100)/100)+' em '+ordem.length+' categorias. Confira a pré-visualização abaixo e importe.'+
      (avisos.length?'<div style="color:#c94a2b;margin-top:6px">⚠ '+avisos.length+' aviso(s) do Bling:<br>'+avisos.map(paEsc).join('<br>')+'</div>':''));
    paBlingConDesp(true);await paImportarPrevia();
  }catch(e){console.error(e);paBlingConDesp();mostra('⛔ '+paEsc(e&&e.message||e)+' — se precisar, use o Relatório de Pagamentos exportado do Bling (contingência).','#c94a2b');}
  finally{PA_BLING_DESP_ATIVO=false;bt.disabled=false;}
}
// Total já gravado no Realizado de um mês para um tipo (usado pelo Financeiro › Integração Bling, que roda no iframe)
async function paRealizadoGravadoMes(ano,mes,tipo){
  var h=await paCarregarHierarquia(),ids={};h.centros.forEach(function(c){if(c.conta&&c.conta.tipo===tipo)ids[c.id]=1;});
  var rows=await sb.get('cda_pa_realizado_mensal','ano=eq.'+ano+'&mes=eq.'+mes+'&select=centro_custo_id,valor_realizado');
  var t=0,n=0;rows.forEach(function(x){if(ids[x.centro_custo_id]){t+=Number(x.valor_realizado)||0;n++;}});
  return {total:Math.round(t*100)/100,n:n};
}
// Integração Bling por API (08/12/2026) — chamada pelo Financeiro (iframe) com a sessão do usuário logado.
// Ações: pedidos_ids {ano,mes} · pedidos_linhas {ids} (mesmas 35 colunas da exportação "Vendas com Cadastro Completo").
// Sessão: renova o token antes da chamada (aba parada > 1 h deixa o token vencido) e, se ainda vier 401, renova e tenta 1 vez.
async function _paTokenAtual(forcar){
  try{
    var r=forcar?await sbAuth.auth.refreshSession():await sbAuth.auth.getSession();
    var s=r&&r.data&&r.data.session;
    if(s&&s.access_token)sb.headers.Authorization='Bearer '+s.access_token;
  }catch(e){console.warn('renovação de sessão',e);}
  return sb.headers.Authorization;
}
// Função do Bling chamada pelo sistema (bling-api; no Preview de uma mudança, apontar para bling-api-preview)
var PA_BLING_FN='bling-api';
async function paBlingApi(body){
  var post=async function(forcar){
    var auth=await _paTokenAtual(forcar);
    return axios.post(SUPABASE_URL+'/functions/v1/'+PA_BLING_FN,body||{},{headers:{'Authorization':auth,'apikey':SUPABASE_KEY,'Content-Type':'application/json'},timeout:170000});
  };
  try{
    var r;
    try{r=await post(false);}
    catch(e1){if(e1&&e1.response&&e1.response.status===401)r=await post(true);else throw e1;}
    return r.data;
  }catch(e){
    var d=e&&e.response&&e.response.data,c=d&&d.erro;
    if(!c&&e&&e.response&&e.response.status===401)c='NAO_AUTENTICADO';
    var txt={NAO_AUTENTICADO:'Sessão expirada — saia e entre de novo no sistema.',SEM_PERMISSAO:'Seu usuário não tem acesso ao Financeiro.',
      BLING_NAO_CONECTADO:'O Bling não está conectado ao sistema.',BLING_REAUTORIZAR:'A autorização do Bling expirou — é preciso autorizar o aplicativo de novo.',
      BLING_LIMITE:'O Bling recusou por excesso de consultas — aguarde 1 minuto e tente de novo.'}[c];
    throw new Error(txt||('Falha na consulta ao Bling'+(c?' ('+c+')':'')+(d&&d.detalhe?': '+d.detalhe:'')));
  }
}
function paLerPlanilha(arquivo, tipoForcado){
  return new Promise(function(resolve,reject){
    var fr=new FileReader();
    fr.onload=function(ev){
      try{
        var wb=XLSX.read(new Uint8Array(ev.target.result),{type:'array'});
        var blocos={};
        wb.SheetNames.forEach(function(nome){
          var up=nome.trim().toUpperCase(),tipo=null;
          var raw=XLSX.utils.sheet_to_json(wb.Sheets[nome],{header:1,defval:''});
          var cab=(raw[0]||[]).map(function(c){return paNorm(c);});
          // 07/12/2026: exportação DETALHADA de vendas do BLING (uma linha por item: Data, Número do pedido, Nome, Situação, … Valor total).
          // "Nome" = vendedor (canal/centro de receita); soma "Valor total" por vendedor; só pedidos com Situação = Atendido.
          var bNome=cab.indexOf('nome'),bVal=cab.indexOf('valor total'),bPed=cab.indexOf('numero do pedido'),bSit=cab.indexOf('situacao');
          var blingDet=bNome>=0&&bVal>=0&&bPed>=0;
          if(up.indexOf('RECEITA')>=0)tipo='RECEITAS';else if(up.indexOf('DESPESA')>=0)tipo='DESPESAS';
          else if(tipoForcado&&wb.SheetNames.length===1)tipo=tipoForcado;
          else if(blingDet)tipo='RECEITAS';
          if(!tipo)return;
          if(tipoForcado&&tipo!==tipoForcado)return;
          if(blingDet){
            var soma={},ordem=[],descart=0,itens=0;
            for(var j=1;j<raw.length;j++){var rw=raw[j]||[];var nm=String(rw[bNome]==null?'':rw[bNome]).trim();if(!nm)continue;
              if(bSit>=0&&paNorm(rw[bSit])!=='atendido'){descart++;continue;}
              itens++;if(!(nm in soma)){soma[nm]=0;ordem.push(nm);}soma[nm]+=paParseValor(rw[bVal]);}
            var lb=ordem.map(function(nm){return {nome:nm,valor:Math.round(soma[nm]*100)/100};});
            if(!blocos[tipo])blocos[tipo]={tipo:tipo,abas:[],linhas:[],vendedor:true};
            blocos[tipo].abas.push(nome);blocos[tipo].linhas=blocos[tipo].linhas.concat(lb);blocos[tipo].vendedor=true;
            blocos[tipo].blingDet={itens:itens,descartados:descart};
            return;
          }
          var iv=cab.indexOf('vendedor'),it=cab.indexOf('total venda');if(it<0)it=cab.indexOf('total vendas');
          var vend=iv>=0&&it>=0,ic=vend?iv:0,ival=vend?it:1;
          var linhas=[];
          for(var i=1;i<raw.length;i++){var row=raw[i]||[];var n=String(row[ic]==null?'':row[ic]).trim();if(!n)continue;linhas.push({nome:n,valor:paParseValor(row[ival])});}
          if(!blocos[tipo])blocos[tipo]={tipo:tipo,abas:[],linhas:[],vendedor:vend};
          blocos[tipo].abas.push(nome);blocos[tipo].linhas=blocos[tipo].linhas.concat(linhas);blocos[tipo].vendedor=blocos[tipo].vendedor||vend;
        });
        resolve(Object.keys(blocos).map(function(k){return blocos[k];}));
      }catch(e){reject(e);}
    };
    fr.onerror=reject;fr.readAsArrayBuffer(arquivo);
  });
}
async function paImportarPrevia(){
  var arq=document.getElementById('pa-imp-arq').files[0];
  var res=document.getElementById('pa-imp-res');
  if(!arq){showToast('Escolha o arquivo Excel','info');return;}
  var ano=+document.getElementById('pa-imp-ano').value,mes=+document.getElementById('pa-imp-mes').value,tipoF=document.getElementById('pa-imp-tipo').value;
  res.innerHTML='<div class="card">Lendo planilha…</div>';
  try{
    var blocos=await paLerPlanilha(arq,tipoF);
    if(!blocos.length){res.innerHTML='<div class="card">Nenhuma aba de <b>Receita</b> ou <b>Despesa</b> encontrada. Renomeie a aba ou escolha o tipo.</div>';return;}
    var resumo=[],corpo='';
    for(var i=0;i<blocos.length;i++){
      var b=blocos[i],nomeT=b.tipo==='RECEITAS'?'Receitas':'Despesas';
      var r=await paRpc('cda_pa_importar_mes',{p_ano:ano,p_mes:mes,p_tipo:b.tipo,p_linhas:b.linhas,p_layout_vendedor:b.vendedor,p_simular:true});
      b.resultado=r;
      var ne=r.nao_encontrados||[],ot=r.de_outro_tipo||[];
      b.ok=!ne.length&&!ot.length;
      var motivo=[];if(ne.length)motivo.push(ne.length+' centro(s) não encontrado(s)');if(ot.length)motivo.push(ot.length+' centro(s) de '+(b.tipo==='RECEITAS'?'Despesas':'Receitas')+' nesta aba');
      resumo.push(b.ok?'<div class="pa-pos">✓ <b>'+nomeT+'</b> pronta para importar — '+paBRL(r.total_valor)+'</div>':'<div class="pa-neg">⛔ <b>'+nomeT+'</b> bloqueada: '+motivo.join(' e ')+'. Veja abaixo.</div>');
      var outros={};ot.forEach(function(n){outros[n]=1;});
      corpo+='<div class="card" style="margin-top:10px;'+(b.ok?'':'border-color:rgba(232,51,74,.45)')+'"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div class="card-title" style="margin:0">'+(b.tipo==='RECEITAS'?'🟢 Receitas':'🔴 Despesas')+(String(arq.name||'').indexOf('Bling API')===0?' — Fonte: Bling':' — Fonte: planilha · aba(s): '+paEsc(b.abas.join(', ')))+(b.blingDet?' · exportação detalhada BLING ('+b.blingDet.itens+' itens somados por vendedor'+(b.blingDet.descartados?' · '+b.blingDet.descartados+' fora de "Atendido" ignorados':'')+')':b.vendedor?' · layout Vendedor':'')+'</div>'+
        '<button class="btn btn-primary btn-sm" style="margin-left:auto" id="pa-imp-btn-'+i+'" '+(b.ok?'':'disabled title="Corrija os itens em vermelho e pré-visualize de novo"')+' onclick="paImportarConfirmar('+i+')">⬆ Importar '+nomeT+' ('+PA_MESES[mes-1]+')</button></div>'+
        '<div style="display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;margin:8px 0 6px"><span>Linhas: <b>'+r.linhas+'</b></span><span>Subtotais ignorados: <b>'+r.subtotais_ignorados+'</b></span><span>Total a gravar: <b>'+paBRL(r.total_valor)+'</b></span></div>'+
        (ne.length?'<div class="pa-neg" style="font-size:12.5px;margin:6px 0">❌ Centros não encontrados ('+ne.length+'): '+ne.map(paEsc).join(' · ')+'<br><span class="pa-mut">Cadastre-os na Tabela Contábil ou crie um apelido, e pré-visualize de novo.</span></div>':'')+
        (ot.length?'<div class="pa-neg" style="font-size:12.5px;margin:6px 0">❌ Centros de '+(b.tipo==='RECEITAS'?'Despesas':'Receitas')+' nesta aba de '+nomeT+': '+ot.map(paEsc).join(' · ')+'<br><span class="pa-mut">Mova a linha para a aba certa ou corrija o nome/apelido.</span></div>':'')+
        '<div class="pa-prev"><table class="pa-tbl"><thead><tr><th>Linha</th><th style="text-align:left">Nome na planilha</th><th>Valor</th><th>Status</th></tr></thead><tbody>'+
        (r.previa||[]).map(function(p){var st=p.status==='subtotal'?'<span class="pa-badge mut">subtotal</span>':p.status!=='ok'?'<span class="pa-badge err">não encontrado</span>':outros[p.nome]?'<span class="pa-badge err">outro tipo</span>':'<span class="pa-badge ok">ok</span>';
          return '<tr><td>'+p.linha+'</td><td style="text-align:left;font-family:var(--ff-b)">'+paEsc(p.nome)+'</td><td>'+paBRL(p.valor)+'</td><td>'+st+'</td></tr>';}).join('')+
        '</tbody></table></div></div>';
    }
    paImport={ano:ano,mes:mes,blocos:blocos};
    res.innerHTML='<div class="card" style="font-size:13px;line-height:1.7">'+resumo.join('')+'<div class="pa-mut" style="font-size:12px;margin-top:4px">Cada aba é importada separadamente e substitui '+PA_MESES[mes-1]+'/'+ano+' somente daquela conta.</div></div>'+corpo;
  }catch(e){res.innerHTML='<div class="card">Não foi possível ler/validar a planilha.</div>';paErro(e,'Falha na pré-visualização');}
}
async function paImportarConfirmar(i){
  if(!paImport||!paPodeEditar())return;
  var b=paImport.blocos[i];if(!b||!b.ok)return;
  var nomeT=b.tipo==='RECEITAS'?'Receitas':'Despesas';
  var btn=document.getElementById('pa-imp-btn-'+i);btn.disabled=true;btn.textContent='Importando…';
  try{
    var r=await paRpc('cda_pa_importar_mes',{p_ano:paImport.ano,p_mes:paImport.mes,p_tipo:b.tipo,p_linhas:b.linhas,p_layout_vendedor:b.vendedor,p_simular:false});
    if(!r.gravado)throw new Error('Validação falhou em '+nomeT+' — pré-visualize de novo');
    b.importado=true;btn.textContent='✓ '+nomeT+' importada';btn.className='btn btn-ghost btn-sm';
    showToast(nomeT+' de '+PA_MESES[paImport.mes-1]+'/'+paImport.ano+': '+r.gravados+' centros gravados ('+r.removidos+' lançamentos anteriores substituídos)','success');
    paEstado.ano=paImport.ano;paEstado.mes=paImport.mes;
    var pend=paImport.blocos.filter(function(x){return x.ok&&!x.importado;}).length;
    if(!pend){
      if(window._paImpCtx==='painel'){var fim=document.getElementById('pa-imp-fim');if(fim)fim.innerHTML='<div class="card" style="border-color:rgba(62,201,122,.45)"><div class="pa-pos" style="font-size:13px">✓ '+nomeT+' de '+PA_MESES[paImport.mes-1]+'/'+paImport.ano+' gravada no Orçamento Realizado — '+r.gravados+' centros ('+r.removidos+' lançamentos anteriores substituídos).</div><button class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="navigatePlanejamento(\'realizado\')">Ver no Planejamento Anual › Realizado →</button></div>';}
      else setTimeout(function(){closeModal();navigatePlanejamento('realizado');},900);
    }
  }catch(e){btn.disabled=false;btn.textContent='⬆ Importar '+nomeT;paErro(e,'Falha na importação de '+nomeT);}
}

// ─── Limpeza de período (somente admin) ─────────────────────────────
function paAbrirLimpeza(){
  if(!paIsAdmin())return;
  var h=paCache.hier;
  openModal('<div class="modal-box"><div class="modal-title">🗑 Limpar Período</div><p class="pa-info" style="margin:6px 0 14px">Remove os lançamentos realizados do mês escolhido. Esta ação não pode ser desfeita.</p>'+
    '<div class="form-group"><label class="form-label">Período</label><div style="display:flex;gap:8px"><input class="form-input" type="number" id="pa-lp-ano" value="'+paEstado.ano+'"><select class="form-input" id="pa-lp-mes">'+PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'" '+(i+1===paEstado.mes?'selected':'')+'>'+n+'</option>';}).join('')+'</select></div></div>'+
    '<div class="form-group"><label class="form-label">Abrangência</label><select class="form-input" id="pa-lp-conta" onchange="paLimpezaSubs()"><option value="">Todo o período (Receitas e Despesas)</option>'+h.contas.map(function(c){return '<option value="'+c.id+'">Somente '+paEsc(c.nome)+'</option>';}).join('')+'</select></div>'+
    '<div class="form-group"><label class="form-label">Subconta (opcional)</label><select class="form-input" id="pa-lp-sub" disabled><option value="">Todas</option></select></div>'+
    '<div class="form-group"><label class="form-label">Digite LIMPAR para confirmar</label><input class="form-input" id="pa-lp-conf" autocomplete="off"></div>'+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ghost" onclick="closeModal()">Cancelar</button><button class="btn btn-danger" onclick="paLimparConfirmar()">Limpar</button></div></div>');
}
function paLimpezaSubs(){
  var cid=document.getElementById('pa-lp-conta').value,sel=document.getElementById('pa-lp-sub');
  sel.disabled=!cid;
  sel.innerHTML='<option value="">Todas</option>'+(cid?paCache.hier.subcontas.filter(function(s){return String(s.conta_id)===cid;}).map(function(s){return '<option value="'+s.id+'">'+paEsc(s.nome)+'</option>';}).join(''):'');
}
async function paLimparConfirmar(){
  if(!paIsAdmin())return;
  if(document.getElementById('pa-lp-conf').value.trim().toUpperCase()!=='LIMPAR'){showToast('Digite LIMPAR para confirmar','info');return;}
  var ano=+document.getElementById('pa-lp-ano').value,mes=+document.getElementById('pa-lp-mes').value;
  var c=document.getElementById('pa-lp-conta').value,s=document.getElementById('pa-lp-sub').value;
  try{
    var n=await paRpc('cda_pa_limpar_periodo',{p_ano:ano,p_mes:mes,p_conta_id:c?+c:null,p_subconta_id:s?+s:null});
    closeModal();showToast(n+' lançamento(s) removido(s) de '+PA_MESES[mes-1]+'/'+ano,'success');
    paEstado.ano=ano;paEstado.mes=mes;navigatePlanejamento('realizado');
  }catch(e){paErro(e,'Não foi possível limpar o período');}
}

// ════════════════════════════════════════════════════════════════════
// 3) TABELA CONTÁBIL — Conta → Subconta → Centro de Custo + apelidos
// ════════════════════════════════════════════════════════════════════
async function paTabelaContabil(){
  var h=await paCarregarHierarquia(true);
  var extra=await Promise.all([sb.get('cda_pa_alias_importacao','order=alias'),sb.get('cda_pa_valor_vigente','order=ano_inicio.desc,mes_inicio.desc'),sb.get('cda_pa_vinculo','order=id'),sb.get('cda_grupo','order=tipo,ordem,id').catch(function(){return [];})]);
  var aliases=extra[0];paCache.vigentes=extra[1];paCache.vinculos=extra[2];paCache.grupos=extra[3]||[];
  var podeEd=paPodeEditar(),adm=paIsAdmin();
  var acoes=podeEd?'<button class="btn btn-primary btn-sm" onclick="paFormCadastro()">＋ Novo cadastro</button>':'';
  var html=paFiltroHTML(h,{busca:true,centro:true,acoes:acoes});
  html+='<div id="pa-form"></div>';
  var b=paNorm(paEstado.busca);
  var tot=h.centros.length,ativos=h.centros.filter(function(x){return x.ativo;}).length;
  var semG=0,confG=0;h.centros.forEach(function(x){if(!x.conta||!x.ativo)return;var rec=x.conta.tipo==='RECEITAS',g=paGrupoDe(x);if(!g)semG++;else if(g.tipo!==(rec?'Receita':'Despesa'))confG++;});
  if(semG||confG)html+='<div class="pa-info" style="color:var(--gold2)">⚠ '+(semG?semG+' centro(s) sem grupo':'')+(semG&&confG?' · ':'')+(confG?confG+' centro(s) em grupo do tipo errado':'')+' — ajuste na coluna Grupo.</div>';
  html+='<div class="pa-info">'+h.contas.length+' contas · '+h.subcontas.length+' subcontas · '+tot+' centros de custo ('+ativos+' ativos)'+(podeEd?' · <b>✏️ Clique no nome</b> para renomear · <b>⏸</b> inativa / <b>▶</b> reativa · <b>🗑</b> exclui (só sem lançamentos) · <b>＋ Novo cadastro</b> inclui conta, subconta ou centro':'')+'</div>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl"><thead><tr><th>Conta / Subconta / Centro de Custo</th><th style="text-align:center" title="Despesas: variável (acompanha a venda) ou fixa (estrutura). Vem do GRUPO do centro — para mudar, troque o grupo na coluna Grupo. Na subconta, resumo dos centros. Receitas: sem natureza fixa/variável.">Natureza</th><th style="text-align:center" title="Grupo do ecossistema (Grupos e Metas). A natureza do centro precisa ser a mesma do grupo.">Grupo</th><th style="text-align:center" title="Valor que vale hoje (reprevisão): R$/mês para despesas fixas e financeiras e receitas recorrentes; % sobre a receita vinculada para despesas variáveis. Em branco = o sistema usa a média dos últimos 3 meses.">Vigente</th><th style="text-align:center">Situação</th><th style="text-align:center">Ações</th></tr></thead><tbody>';
  paContasFiltradas(h).forEach(function(g){
    var c=g.conta;
    if(paEstado.centroId&&!g.subcontas.some(function(s){return s.centros.some(function(x){return String(x.id)===String(paEstado.centroId);});}))return;
    html+='<tr class="conta '+(c.tipo==='RECEITAS'?'rec':'desp')+'"><td>'+paEsc(c.nome)+' <span class="pa-badge mut">'+c.tipo+'</span></td><td></td><td></td><td></td><td></td><td></td></tr>';
    g.subcontas.forEach(function(s){
      var centros=s.centros.filter(function(x){return paNoGrupo(x)&&(!b||paNorm(x.nome).indexOf(b)>=0||paNorm(s.nome).indexOf(b)>=0)&&(!paEstado.centroId||String(x.id)===String(paEstado.centroId));});
      if(b&&!centros.length&&paNorm(s.nome).indexOf(b)<0)return;
      if((paEstado.centroId||paEstado.grupoId)&&!centros.length)return;
      html+='<tr class="sub"><td>'+(podeEd?'<input class="pa-in pa-in-txt" value="'+paEsc(s.nome)+'" data-orig="'+paEsc(s.nome)+'" aria-label="Nome da subconta" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paRenomear(this,\'cda_pa_subconta\','+s.id+')">':paEsc(s.nome))+'</td>'+
        '<td style="text-align:center">'+(c.tipo==='DESPESAS'?paNaturezaSubconta(s):'<span style="color:var(--green);font-size:11.5px" title="Contas de receita não têm natureza fixa/variável">Receita</span>')+'</td><td></td><td></td>'+
        '<td style="text-align:center">'+paBadgeAtivo(s.ativo)+'</td><td style="text-align:center">'+paAcoesLinha('cda_pa_subconta',s.id,s.ativo,podeEd,adm)+'</td></tr>';
      if(paEstado.sintetico)return;
      centros.forEach(function(x){
        html+='<tr class="cc'+(x.ativo?'':' inativo')+'"><td>'+(podeEd?'<input class="pa-in pa-in-txt" value="'+paEsc(x.nome)+'" data-orig="'+paEsc(x.nome)+'" aria-label="Nome do centro de custo" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paRenomear(this,\'cda_pa_centro_custo\','+x.id+')">':paEsc(x.nome))+'</td>'+
          '<td style="text-align:center">'+(c.tipo==='DESPESAS'?(paGrupoDe(x)&&paGrupoDe(x).natureza?paRotuloNatureza(paGrupoDe(x).natureza,'do grupo'):paCampoNatureza('cda_pa_centro_custo',x.id,x.natureza,s.natureza,podeEd)):'<span style="color:var(--green);font-size:11.5px" title="Contas de receita não têm natureza fixa/variável">Receita</span>')+'</td>'+
          '<td style="text-align:center">'+paCampoGrupo(x,podeEd)+'</td>'+
          '<td style="text-align:center">'+paCampoVigente(x,c.tipo,podeEd)+'</td>'+
          '<td style="text-align:center">'+paBadgeAtivo(x.ativo)+'</td><td style="text-align:center">'+paAcoesLinha('cda_pa_centro_custo',x.id,x.ativo,podeEd,adm)+'</td></tr>';
      });
    });
  });
  html+='</tbody></table></div>';

  html+=paSecaoVinculos(h,podeEd);
  // Apelidos de importação
  html+='<div class="card" style="margin-top:18px"><div class="card-title">🔁 Apelidos de importação</div><p class="pa-info" style="margin:4px 0 10px">Quando a planilha usa um nome diferente do cadastro, o apelido indica a qual centro de custo o valor pertence. O apelido tem prioridade sobre o nome.</p>';
  if(podeEd)html+='<div class="pa-filtros"><label>Nome na planilha<input id="pa-al-nome" placeholder="Ex.: REVENDA - SHOWROOM / SAC" style="min-width:260px"></label><label>Centro de custo<select id="pa-al-cc">'+h.centros.map(function(x){return '<option value="'+x.id+'">'+paEsc(x.subconta.nome+' › '+x.nome)+'</option>';}).join('')+'</select></label><button class="btn btn-primary btn-sm" onclick="paSalvarAlias()">＋ Adicionar</button></div>';
  html+='<div class="tbl-wrap"><table class="pa-tbl"><thead><tr><th>Nome na planilha</th><th style="text-align:left">Lança em</th><th style="text-align:center">Ações</th></tr></thead><tbody>'+
    (aliases.length?aliases.map(function(a){var cc=h.centros.find(function(x){return x.id===a.centro_custo_id;});return '<tr class="cc"><td>'+paEsc(a.alias)+'</td><td style="text-align:left;font-family:var(--ff-b)">'+paEsc(cc?cc.subconta.nome+' › '+cc.nome:'—')+'</td><td style="text-align:center">'+(podeEd?'<button class="pa-btn-ico" title="Remover apelido" onclick="paRemoverAlias('+a.id+')">🗑</button>':'—')+'</td></tr>';}).join(''):'<tr><td colspan="3" class="pa-mut">Nenhum apelido cadastrado.</td></tr>')+
    '</tbody></table></div></div>';
  document.getElementById('pa-root').innerHTML=html;
}
// ─── Natureza das despesas (variável / fixa / financeira) ───────────
var PA_NATUREZAS={variavel:'Variável',fixa:'Fixa',financeira:'Financeira'};
// Natureza da despesa vem do GRUPO (subetapa 2.3, 28/10/2026); centro sem grupo usa a própria ou a da subconta
function paNaturezaCentro(cc){var g=cc&&cc.grupo_id?paGrupoDe(cc):null;if(g&&g.tipo==='Despesa'&&g.natureza)return g.natureza;return cc.natureza||(cc.subconta&&cc.subconta.natureza)||'fixa';}
function paRotuloNatureza(n,sufixo){var cor={variavel:'var(--blue)',fixa:'var(--gold2)',financeira:'var(--purple)'};return '<span style="color:'+(cor[n]||'inherit')+';font-size:11.5px" title="A natureza vem do grupo — para mudar, troque o grupo do centro (coluna Grupo)">'+(PA_NATUREZAS[n]||n)+(sufixo?' <span class="pa-mut" style="font-size:10px">('+sufixo+')</span>':'')+'</span>';}
function paNaturezaSubconta(s){var ns={};(s.centros||[]).forEach(function(x){ns[paNaturezaCentro(x)]=1;});var k=Object.keys(ns);if(!k.length)return '—';return k.length===1?paRotuloNatureza(k[0],'dos centros'):'<span class="pa-mut" style="font-size:11px" title="Centros desta subconta estão em grupos de naturezas diferentes">mista</span>';}
function paCampoNatureza(tabela,id,valor,herdada,podeEd){
  var cor={variavel:'var(--blue)',fixa:'var(--gold2)',financeira:'var(--purple)'};
  var efetiva=valor||herdada||'';
  if(!podeEd)return efetiva?'<span style="color:'+cor[efetiva]+';font-size:11.5px">'+PA_NATUREZAS[efetiva]+(valor||!herdada?'':' (herda)')+'</span>':'—';
  var ops=(herdada!==null?'<option value="">↳ herda: '+(PA_NATUREZAS[herdada]||'—')+'</option>':(valor?'':'<option value="">—</option>'))+
    Object.keys(PA_NATUREZAS).map(function(k){return '<option value="'+k+'" '+(k===valor?'selected':'')+'>'+PA_NATUREZAS[k]+(herdada!==null?' (exceção)':'')+'</option>';}).join('');
  return '<select class="pa-sel-nat" aria-label="Natureza" style="color:'+(cor[efetiva]||'inherit')+'" onchange="paSalvarNatureza(this,\''+tabela+'\','+id+')">'+ops+'</select>';
}
async function paSalvarNatureza(sel,tabela,id){
  if(!paPodeEditar())return;
  try{await sb.patch(tabela,id,{natureza:sel.value||null});paCache.hier=null;showToast('Natureza atualizada','success');navigatePlanejamento('tabela');}
  catch(e){var m=paMsgErro(e,'Não foi possível salvar a natureza.');showToast(m+(/natureza do grupo/i.test(m)?' Troque antes o grupo do centro (coluna Grupo).':''),'error');navigatePlanejamento('tabela');}
}
// ─── Valor vigente (reprevisão) ─────────────────────────────────────
function paTipoVigente(cc,tipoConta){return tipoConta==='DESPESAS'&&paNaturezaCentro(cc)==='variavel'?'percentual':'valor';}
// % do vigente é sobre a receita dos canais VINCULADOS à despesa (Tabela Contábil › Vínculos); sem vínculo = receita total (28/10/2026)
function paBaseVigente(ccId){
  var h=paCache.hier,cc=h&&h.centros.find(function(x){return String(x.id)===String(ccId);});if(!cc)return 'da receita';
  var lv=paVinculosDe('despesa_centro_id',cc.id);if(!lv.length)lv=paVinculosDe('despesa_subconta_id',cc.subconta_id);
  if(!lv.length)return 'da receita total';
  var nomes=lv.map(function(v){var s=h.subcontas.find(function(x){return String(x.id)===String(v.receita_subconta_id);});return s?s.nome:'?';});
  return 'da receita de '+(nomes.length<=2?nomes.join(' e '):nomes.length+' canais');
}
function paFmtVigente(v){var n=Number(v.valor);return v.tipo==='percentual'?n.toLocaleString('pt-BR',{maximumFractionDigits:2})+'% '+paBaseVigente(v.centro_custo_id):paBRL(n)+'/mês';}
function paMesAno(a,m){return PA_MESES_AB[m-1].toLowerCase()+'/'+String(a).slice(2);}
function paVigentesDoCentro(id){return (paCache.vigentes||[]).filter(function(v){return String(v.centro_custo_id)===String(id);});}
function paVigenteAtual(id,ano,mes){
  var hoje=new Date();ano=ano||hoje.getFullYear();mes=mes||hoje.getMonth()+1;
  return paVigentesDoCentro(id).find(function(v){return v.ano_inicio<ano||(v.ano_inicio===ano&&v.mes_inicio<=mes);})||null;
}
function paCampoVigente(cc,tipoConta,podeEd){
  var lista=paVigentesDoCentro(cc.id),atual=paVigenteAtual(cc.id),futuro=lista.length&&lista[0]!==atual?lista[0]:null;
  var txt=atual?'<span style="font-size:11.5px;white-space:nowrap">'+paFmtVigente(atual)+'</span><span style="display:block;font-size:10.5px;color:var(--muted)">desde '+paMesAno(atual.ano_inicio,atual.mes_inicio)+'</span>':'';
  if(futuro)txt+='<span style="display:block;font-size:10.5px;color:var(--gold2)">'+paMesAno(futuro.ano_inicio,futuro.mes_inicio)+': '+paFmtVigente(futuro)+'</span>';
  if(!txt)txt='<span class="pa-mut" style="font-size:11px">média 3 meses</span>';
  var botao='<button class="pa-btn-ico" title="'+(podeEd?'Cadastrar / ver histórico':'Ver histórico')+'" aria-label="Valor vigente de '+paEsc(cc.nome)+'" onclick="paAbrirVigente('+cc.id+',\''+tipoConta+'\')">'+(lista.length?'🕘':(podeEd?'＋':''))+'</button>';
  return '<div style="display:flex;align-items:center;justify-content:center;gap:6px"><div style="text-align:right">'+txt+'</div>'+(lista.length||podeEd?botao:'')+'</div>';
}
function paConfirmarMudanca(ccId,valor,mes,ano){
  paAbrirVigente(ccId,'DESPESAS');
  var f=function(id,v){var e=document.getElementById(id);if(e)e.value=v;};
  f('pa-vg-mes',mes);f('pa-vg-ano',ano);
  var tipoInput=document.getElementById('pa-vg-valor');if(tipoInput&&!/%/.test(tipoInput.parentNode.textContent))tipoInput.value=Number(valor).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  f('pa-vg-motivo','Mudança detectada em '+PA_MESES_AB[mes-1].toLowerCase()+'/'+String(ano).slice(2));
}
function paAbrirVigente(ccId,tipoConta){
  var h=paCache.hier,cc=h.centros.find(function(x){return String(x.id)===String(ccId);});if(!cc)return;
  var tipo=paTipoVigente(cc,tipoConta),podeEd=paPodeEditar(),lista=paVigentesDoCentro(ccId),atual=paVigenteAtual(ccId),hoje=new Date();
  var expl=tipo==='percentual'?'Despesa <b>variável</b>: informe o <b>% sobre a receita</b> do(s) canal(is) vinculado(s) (ex.: royalty de 10%, comissão de 15%).':
    (tipoConta==='RECEITAS'?'Receita: use só para <b>contratos recorrentes</b> — informe o <b>R$ esperado por mês</b>.':'Despesa <b>'+(PA_NATUREZAS[paNaturezaCentro(cc)]||'fixa').toLowerCase()+'</b>: informe o <b>valor mensal em R$</b> que vale a partir do mês indicado (ex.: contrato renegociado). Para despesa <b>eventual</b> (ex.: rescisão), cadastre <b>0</b> — assim ela não entra na projeção.');
  var hist=lista.length?'<div class="tbl-wrap"><table class="pa-tbl"><thead><tr><th style="text-align:left">A partir de</th><th>Valor</th><th style="text-align:left">Motivo</th><th style="text-align:left">Registro</th>'+(podeEd?'<th></th>':'')+'</tr></thead><tbody>'+
    lista.map(function(v){var st=v===atual?'<span class="pa-badge ok">vigente</span>':((v.ano_inicio>hoje.getFullYear()||(v.ano_inicio===hoje.getFullYear()&&v.mes_inicio>hoje.getMonth()+1))?'<span class="pa-badge pa-st-warn">futuro</span>':'<span class="pa-badge mut">substituído</span>');
      return '<tr class="cc"><td style="text-align:left">'+paMesAno(v.ano_inicio,v.mes_inicio)+' '+st+'</td><td>'+paFmtVigente(v)+'</td><td style="text-align:left;font-family:var(--ff-b);white-space:normal">'+paEsc(v.motivo||'—')+'</td><td style="text-align:left;font-family:var(--ff-b);font-size:11px;color:var(--muted2)">'+paEsc((v.criado_por||'').split('@')[0])+' · '+new Date(v.criado_em).toLocaleDateString('pt-BR')+'</td>'+
        (podeEd?'<td><button class="pa-btn-ico" title="Excluir este registro" onclick="paExcluirVigente('+v.id+','+ccId+',\''+tipoConta+'\')">🗑</button></td>':'')+'</tr>';}).join('')+'</tbody></table></div>':'<p class="pa-mut" style="font-size:12.5px">Nenhum valor cadastrado — o sistema usa a média dos últimos 3 meses.</p>';
  var form=podeEd?'<div class="card-title" style="margin-top:14px;font-size:13px">Novo valor</div><div class="pa-filtros">'+
    '<label>A partir de<select id="pa-vg-mes">'+PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'" '+(i===hoje.getMonth()?'selected':'')+'>'+n+'</option>';}).join('')+'</select></label>'+
    '<label>Ano<input id="pa-vg-ano" inputmode="numeric" value="'+hoje.getFullYear()+'" style="width:80px"></label>'+
    '<label>'+(tipo==='percentual'?'% da receita':'R$ por mês')+'<input id="pa-vg-valor" inputmode="decimal" placeholder="'+(tipo==='percentual'?'10,0':'6.500,00')+'" style="width:120px"></label>'+
    '<label style="flex:1 1 220px">Motivo<input id="pa-vg-motivo" placeholder="Ex.: negociação interna" maxlength="200"></label></div>'+
    '<div id="pa-vg-erro" class="pa-info" style="color:var(--red);min-height:16px" aria-live="polite"></div>':'';
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">🕘 Valor vigente — '+paEsc(cc.nome)+'</div>'+
    '<p class="pa-info" style="margin:6px 0 12px">'+expl+' O <b>Orçado</b> não é alterado: o vigente alimenta projeções, status e a base do ano seguinte. Ao cadastrar um novo valor, o anterior fica no histórico.</p>'+hist+form+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button>'+(podeEd?'<button class="btn btn-primary" onclick="paSalvarVigente('+ccId+',\''+tipo+'\',\''+tipoConta+'\')">Salvar</button>':'')+'</div></div>');
}
async function paSalvarVigente(ccId,tipo,tipoConta){
  var err=document.getElementById('pa-vg-erro');err.textContent='';
  var mes=+document.getElementById('pa-vg-mes').value,ano=+document.getElementById('pa-vg-ano').value,valor=paParseDigitado(document.getElementById('pa-vg-valor').value),motivo=document.getElementById('pa-vg-motivo').value.trim();
  if(!(ano>=2000&&ano<=2100)){err.textContent='Informe um ano válido.';return;}
  if(document.getElementById('pa-vg-valor').value.trim()===''||!(valor>=0)){err.textContent='Informe o valor (use 0 para despesa eventual, não recorrente).';return;}
  if(tipo==='percentual'&&valor>100){err.textContent='O percentual deve ficar entre 0 e 100.';return;}
  if(!motivo){err.textContent='Informe o motivo (ex.: negociação interna).';return;}
  try{
    await paUpsert('cda_pa_valor_vigente','centro_custo_id,ano_inicio,mes_inicio',[{centro_custo_id:ccId,ano_inicio:ano,mes_inicio:mes,tipo:tipo,valor:valor,motivo:motivo,criado_por:(window.cu&&cu.email)||null,criado_em:new Date().toISOString()}]);
    paCache.vigentes=await sb.get('cda_pa_valor_vigente','order=ano_inicio.desc,mes_inicio.desc');
    showToast('Valor vigente salvo','success');paAbrirVigente(ccId,tipoConta);paAtualizarCelulaVigente();
  }catch(e){err.textContent=paMsgErro(e,'Não foi possível salvar.');}
}
async function paExcluirVigente(id,ccId,tipoConta){
  if(!confirm('Excluir este registro do histórico?'))return;
  try{await sb.del('cda_pa_valor_vigente',id);paCache.vigentes=await sb.get('cda_pa_valor_vigente','order=ano_inicio.desc,mes_inicio.desc');showToast('Registro excluído','success');paAbrirVigente(ccId,tipoConta);paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível excluir.'),'error');}
}
function paAtualizarCelulaVigente(){var y=window.scrollY,fn=paEstado.page==='tabela'?paTabelaContabil:paEstado.page==='grupos'?paTabelaGrupos:(paEstado.page==='estrutura'?function(){return paEstruturaCustos('fixa');}:(paEstado.page==='variaveis'?function(){return paEstruturaCustos('variavel');}:null));if(fn)fn().then(function(){window.scrollTo(0,y);});}

// ─── Vínculos Receita × Despesa (despesas variáveis → canais de receita) ──
function paCanaisReceita(h){var c=h.contas.find(function(x){return x.tipo==='RECEITAS';});return c?c.subcontas.filter(function(s){return s.ativo;}):[];}
function paVinculosDe(campo,id){return (paCache.vinculos||[]).filter(function(v){return String(v[campo])===String(id);});}
function paTextoVinculos(h,lista){
  if(!lista.length)return '<span class="pa-mut">Todos os canais (rateio automático)</span>';
  var manual=lista.some(function(v){return v.pct_rateio!==null;});
  return lista.map(function(v){var s=h.subcontas.find(function(x){return String(x.id)===String(v.receita_subconta_id);});return '<span class="pa-chip">'+paEsc(s?s.nome:'?')+(manual&&v.pct_rateio!==null?' · '+String(v.pct_rateio).replace('.',',')+'%':'')+'</span>';}).join(' ')+
    (manual?'':' <span class="pa-mut" style="font-size:11px">(rateio automático pela receita)</span>');
}
// ─── Grupos do ecossistema (cda_grupo) — 27/10/2026 ─────────────────
// Só estrutura: % de grupo = soma dos centros. Marca comum e Motivo ficam por centro (cda_pa_meta_estrutura).
function paGrupoDe(cc){return cc&&cc.grupo_id?(paCache.grupos||[]).find(function(g){return String(g.id)===String(cc.grupo_id);})||null:null;}
function paCampoGrupo(cc,podeEd){
  var rec=cc.conta&&cc.conta.tipo==='RECEITAS',tipoG=rec?'Receita':'Despesa';
  var g=paGrupoDe(cc),conf=g&&g.tipo!==tipoG;
  var aviso=conf?' <span class="pa-badge err" title="'+(rec?'Grupo de despesa num centro de receita':'Grupo de receita num centro de despesa')+'. Troque o grupo.">⚠ tipo</span>':(!g?' <span class="pa-badge pa-st-warn">sem grupo</span>':'');
  if(!podeEd)return '<span style="font-size:11.5px">'+(g?paEsc(g.nome):'—')+'</span>'+aviso;
  var ops=(paCache.grupos||[]).filter(function(x){return x.tipo===tipoG&&(x.ativo||(g&&x.id===g.id));});
  return '<select class="pa-sel-nat pa-sel-grupo" aria-label="Grupo de '+paEsc(cc.nome)+'" onchange="paSalvarGrupoCentro(this,'+cc.id+')"><option value="">— sem grupo —</option>'+
    ops.map(function(x){return '<option value="'+x.id+'" '+(g&&x.id===g.id?'selected':'')+'>'+paEsc(x.nome)+(x.natureza?' ('+(x.natureza==='variavel'?'variável':'fixa')+')':'')+'</option>';}).join('')+'</select>'+aviso;
}
async function paSalvarGrupoCentro(sel,ccId){
  if(!paPodeEditar())return;
  try{await sb.patch('cda_pa_centro_custo',ccId,{grupo_id:sel.value?+sel.value:null});paCache.hier=null;showToast('Grupo atualizado','success');paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível salvar o grupo.'),'error');paAtualizarCelulaVigente();}
}
var paGruposAbertos={},paGruposFechados={};
// Tabela de Grupos: Analítico = grupos abertos (clique fecha); Sintético = fechados (clique abre)
function paGrupoAberto(id){return paEstado.sintetico?!!paGruposAbertos[id]:!paGruposFechados[id];}
function paToggleGrupo(id){if(paEstado.sintetico)paGruposAbertos[id]=!paGruposAbertos[id];else paGruposFechados[id]=!paGruposFechados[id];paAtualizarCelulaVigente();}
function paFiltrandoGrupos(){return !!(paEstado.grupoId||paEstado.subcontaId||paEstado.centroId||(paEstado.busca||'').trim());}
// Centros do grupo que passam nos filtros (Grupo, Subconta, Centro, Buscar — busca pelo nome do centro ou do grupo)
function paCentrosDoGrupoF(h,g){
  var b=paNorm(paEstado.busca||''),gOk=b&&paNorm(g.nome).indexOf(b)>=0;
  if(paEstado.grupoId&&String(paEstado.grupoId)!==String(g.id))return [];
  return h.centros.filter(function(cc){return String(cc.grupo_id)===String(g.id)&&(!paEstado.subcontaId||String(cc.subconta_id)===String(paEstado.subcontaId))&&(!paEstado.centroId||String(cc.id)===String(paEstado.centroId))&&(!b||gOk||paNorm(cc.nome).indexOf(b)>=0);});
}
function paGrupoVisivel(g,cs){return !paFiltrandoGrupos()||cs.length>0;}
// ─── Tabela de Grupos (página própria, 28/10/2026) ───────────────────
async function paTabelaGrupos(){
  var h=await paCarregarHierarquia(true);
  var ex=await Promise.all([sb.get('cda_grupo','order=tipo,ordem,id').catch(function(){return [];}),paDadosAno(paEstado.ano),paMetasEstrutura(paEstado.ano),sb.get('canais','select=id,nome,grupo_id,centro_custo_id&order=nome').catch(function(){return [];})]);
  paCache.grupos=ex[0]||[];var d=ex[1],metas=paMercadoSomado(d,ex[2].m);paCache.metasEstr=metas;
  var podeEd=paPodeEditar(),adm=paIsAdmin(),tipo=paEstado.tipo;
  var html=paFiltroHTML(h,{anos:d.anos,busca:true,centro:true,acoesJunto:true,acoes:'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'grupos\')">ℹ️ Tutorial Informativo</button>'});
  if(tipo!=='DESPESAS')html+=paSecaoGruposReceita(h,d,ex[3]||[],adm,metas);
  if(tipo!=='RECEITAS')html+=paSecaoGrupos(h,d,metas,podeEd,adm);
  document.getElementById('pa-root').innerHTML=html;
}
// Grupos de Receita (28/10/2026): centros do Planejamento + canais do Financeiro (canais.grupo_id)
function paSecaoGruposReceita(h,d,canais,adm,metas){
  // Mix de receita (28/10/2026): Meta Ciclo % (participação no orçado) · Realizado % · Marca comum (por centro; grupo = Σ) · Diferença · Motivo
  var grupos=(paCache.grupos||[]).filter(function(g){return g.tipo==='Receita';});if(!grupos.length)return '';
  var podeEd=paPodeEditar(),ult=d.ultimo||0,totR=0,totO=0,real={},orc={};metas=metas||{};
  h.centros.forEach(function(cc){if(cc.conta&&cc.conta.tipo==='RECEITAS'){real[cc.id]=paRealAte(d,cc.id,ult);orc[cc.id]=d.prev[cc.id]||0;totR+=real[cc.id];totO+=orc[cc.id];}});
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  function f2(v){return tem(v)?(Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';}
  function fd(v,forte){if(!tem(v))return '—';if(Math.abs(v)<0.005)return '0,00';return '<span style="color:'+(Math.abs(v)>=5?'var(--gold2)':'var(--muted2)')+';font-weight:'+(forte||Math.abs(v)>=5?700:400)+'">'+(v>0?'+':'−')+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</span>';}
  var linhas='',T={o:0,r:0,k:0,temK:false},pend=0,semSeg=0;
  grupos.forEach(function(g){
    var cs=paCentrosDoGrupoF(h,g),idsCs=cs.map(function(x){return String(x.id);}),cn=canais.filter(function(c){return String(c.grupo_id)===String(g.id)&&(!paFiltrandoGrupos()||!c.centro_custo_id||idsCs.indexOf(String(c.centro_custo_id))>=0);});
    if(!paGrupoVisivel(g,cs))return;
    var go=0,gr=0,gk=0,temK=false,motivos=[];
    cs.forEach(function(cc){go+=orc[cc.id]||0;gr+=real[cc.id]||0;var mt=metas['cc:'+cc.id]||{};if(tem(mt.marca)){gk+=mt.marca;temK=true;}if(mt.motivo&&motivos.indexOf(mt.motivo)<0)motivos.push(mt.motivo);});
    var gpo=totO?go/totO*100:null,gpr=totR?gr/totR*100:null,gdif=temK&&tem(gpr)?gpr-gk:null,precisa=tem(gdif)&&Math.abs(gdif)>=5&&!motivos.length;if(precisa)pend++;
    T.o+=gpo||0;T.r+=gpr||0;if(temK){T.k+=gk;T.temK=true;}
    var aberto=paGrupoAberto(g.id);
    var nomeG=adm?'<input class="pa-in pa-in-txt" style="min-width:250px" value="'+paEsc(g.nome)+'" data-orig="'+paEsc(g.nome)+'" aria-label="Nome do grupo" onclick="event.stopPropagation()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paRenomearGrupo(this,'+g.id+')">':paEsc(g.nome);
    var acoes=adm?'<button class="pa-btn-ico" title="'+(g.ativo?'Inativar':'Reativar')+'" onclick="event.stopPropagation();paAlternarAtivoGrupo('+g.id+','+(!g.ativo)+')">'+(g.ativo?'⏸':'▶')+'</button>'+(cs.length||cn.length?'':'<button class="pa-btn-ico" title="Excluir grupo (sem centros nem canais)" onclick="event.stopPropagation();paExcluirGrupo('+g.id+')">🗑</button>'):'';
    var segG=g.segmento||'',celSeg=adm?'<select style="background:var(--navy2);color:var(--white);border:1px solid var(--border2);border-radius:6px;padding:3px 6px;font:12px var(--ff-b)" aria-label="Segmento de '+paEsc(g.nome)+'" onclick="event.stopPropagation()" onchange="paSalvarSegmentoGrupo(this,'+g.id+')"><option value=""'+(segG?'':' selected')+'>— definir —</option><option value="varejo"'+(segG==='varejo'?' selected':'')+'>Varejo</option><option value="atacado"'+(segG==='atacado'?' selected':'')+'>Atacado</option></select>':(segG?PA_SEGMENTOS[segG]:'<span class="pa-badge pa-st-warn">definir</span>');
    if(!segG)semSeg++;
    linhas+='<tr class="sub" style="cursor:pointer" onclick="paToggleGrupo('+g.id+')"><td>'+(aberto?'▾ ':'▸ ')+nomeG+'<br><span class="pa-mut" style="font-size:10.5px;padding-left:16px">'+cs.length+' centro'+(cs.length===1?'':'s')+' · '+cn.length+' cana'+(cn.length===1?'l':'is')+'</span>'+(g.ativo?'':' <span class="pa-badge mut">inativo</span>')+'</td>'+
      '<td style="text-align:center">'+celSeg+'</td><td>'+f2(gpo)+'</td><td>'+f2(gpr)+'</td><td>'+(temK?f2(gk)+' Σ':'—')+'</td><td>'+fd(gdif,true)+'</td><td style="text-align:left;font-size:11px;color:var(--muted2);white-space:normal;max-width:300px;font-family:var(--ff-b);line-height:1.3">'+(motivos.length?paEsc(motivos.join(' · ')):(precisa?'<span class="pa-badge pa-st-warn">motivo obrigatório</span>':''))+'</td><td style="text-align:center;white-space:nowrap">'+acoes+'</td></tr>';
    if(!aberto)return;
    cs.slice().sort(function(a,b){return (real[b.id]||0)-(real[a.id]||0)||(orc[b.id]||0)-(orc[a.id]||0);}).forEach(function(cc){
      var mt=metas['cc:'+cc.id]||{},k=tem(mt.marca)?mt.marca:null,pr=totR?(real[cc.id]||0)/totR*100:null,po=totO?(orc[cc.id]||0)/totO*100:null,dif=tem(k)&&tem(pr)?pr-k:null;
      var inpK=adm?'<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="Marca comum de '+paEsc(cc.nome)+'" value="'+(tem(k)?String(Math.round(k*10000)/10000).replace('.',','):'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMarcaComum(this,'+cc.id+',\'marca\')">%':'<b>'+f2(k)+'</b> 🔒';
      var inpM=podeEd?'<input class="pa-in pa-in-txt" style="min-width:220px;width:100%" maxlength="300" aria-label="Motivo da diferença de '+paEsc(cc.nome)+'" title="'+paEsc(mt.motivo||'')+'" value="'+paEsc(mt.motivo||'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMarcaComum(this,'+cc.id+',\'motivo\')">':'<span style="font-size:11px">'+paEsc(mt.motivo||'—')+'</span>';
      linhas+='<tr class="cc'+(cc.ativo?'':' inativo')+'"><td>'+paEsc(cc.nome)+' <span class="pa-mut" style="font-size:10.5px">'+paEsc(cc.subconta.nome)+'</span></td><td></td><td>'+f2(po)+'</td><td>'+f2(pr)+'</td><td style="white-space:nowrap">'+inpK+'</td><td>'+fd(dif)+'</td><td style="text-align:left">'+inpM+'</td><td></td></tr>';
    });
    if(cn.length)linhas+='<tr class="cc"><td colspan="8" style="text-align:left;white-space:normal;font-size:11px;color:var(--muted2)"><b>Canais do Financeiro:</b> '+cn.map(function(c){return paEsc(c.nome);}).join(' · ')+'</td></tr>';
  });
  var semC=canais.filter(function(c){return !c.grupo_id;}),fl=paFiltrandoGrupos();
  return '<div class="card" style="margin-top:18px"><div class="card-title">💰 Grupos de Receita — Mix Ciclo × Marca comum</div>'+
    (semC.length?'<p class="pa-info" style="margin:4px 0 10px;color:var(--gold2)"><b>⚠ '+semC.length+' canal(is) do Financeiro sem grupo: '+semC.map(function(c){return paEsc(c.nome);}).join(', ')+'.</b></p>':'')+
    (pend?'<p class="pa-info" style="margin:4px 0 10px;color:var(--gold2)"><b>⚠ '+pend+' grupo(s) com diferença ≥ 5 p.p. sem motivo.</b></p>':'')+
    (semSeg?'<p class="pa-info" style="margin:4px 0 10px;color:var(--gold2)"><b>⚠ '+semSeg+' grupo(s) de receita sem Segmento — até definir, o Calendário e as Simulações tratam como Varejo.</b></p>':'')+
    '<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><thead><tr><th>Grupo / centro de receita</th><th style="text-align:center" title="Varejo ou Atacado. Os eventos do Calendário e as Simulações herdam o segmento do grupo do canal.">Segmento</th><th title="Participação no orçamento de receita 2026">Meta Ciclo %<br>(orçado)</th><th title="Participação na receita realizada '+(ult?'jan–'+PA_MESES_AB[ult-1].toLowerCase():'')+'">Realizado %</th><th>Marca comum</th><th title="Realizado % − Marca comum %">Diferença<br>Real − Marca</th><th style="text-align:left">Motivo da diferença</th><th></th></tr></thead><tbody>'+linhas+
    '<tr class="conta rec"><td>TOTAL RECEITAS'+(fl?' (filtrado)':'')+'</td><td></td><td>'+f2(T.o)+'</td><td>'+f2(T.r)+'</td><td>'+(T.temK?f2(T.k)+' Σ':'—')+'</td><td></td><td></td><td></td></tr></tbody></table></div></div>';
}
function paSecaoGrupos(h,d,metas,podeEd,adm){
  var podeMerc=podeEd&&adm; // Mercado % (meta Ciclo): definido aqui desde 02/11/2026 (antes na tela de custos); só o administrador altera
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  function f2(v){return tem(v)?(Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';}
  function fdif(v){if(!tem(v))return '—';if(Math.abs(v)<0.005)return '0,00';return '<span style="color:'+(v>0?'var(--red)':'var(--green)')+';font-weight:700">'+(v>0?'+':'−')+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</span>';}
  // Mercado da Produção = custo ideal do Mix distribuído pelo peso realizado de cada centro
  var MIX=paCalcMix(d,metas),ult=d.ultimo||0,prodReal={},prodTot=0;
  h.centros.forEach(function(cc){if(cc.conta&&cc.conta.tipo==='DESPESAS'&&paNaturezaCentro(cc)==='variavel'&&paEhProducao(cc.subconta)){var r=paRealAte(d,cc.id,ult);prodReal[cc.id]=r;prodTot+=r;}});
  function mercDe(cc){if(cc.id in prodReal)return {v:prodTot&&tem(MIX.idealReal)?MIX.idealReal*prodReal[cc.id]/prodTot:null,auto:true};var mt=metas['cc:'+cc.id]||{};return {v:tem(mt.mercado)?mt.mercado:null,auto:false};}
  var grupos=(paCache.grupos||[]).filter(function(g){return g.tipo==='Despesa';});
  var tot={fixa:{m:0,k:0},variavel:{m:0,k:0}},linhas='',pend=0;
  grupos.forEach(function(g){
    var cs=paCentrosDoGrupoF(h,g);
    if(!paGrupoVisivel(g,cs))return;
    var gm=0,gk=0,temM=false;
    var rows=cs.map(function(cc){
      var m=mercDe(cc),mt=metas['cc:'+cc.id]||{},k=tem(mt.marca)?mt.marca:null,dif=tem(m.v)&&tem(k)?m.v-k:null;
      if(tem(m.v)){gm+=m.v;temM=true;}if(tem(k))gk+=k;
      var precisa=tem(dif)&&Math.abs(dif)>=0.5-0.0001&&!(mt.motivo||'').trim();if(precisa)pend++;
      var inpK=adm?'<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="Marca comum de '+paEsc(cc.nome)+'" value="'+(tem(k)?String(Math.round(k*10000)/10000).replace('.',','):'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMarcaComum(this,'+cc.id+',\'marca\')">%':'<b>'+f2(k)+'</b> 🔒';
      var inpM=podeEd?'<input class="pa-in pa-in-txt" style="min-width:260px;width:100%" maxlength="300" aria-label="Motivo da diferença de '+paEsc(cc.nome)+'" title="'+paEsc(mt.motivo||'')+'" placeholder="'+(precisa?'Obrigatório: diferença ≥ 0,5 p.p.':'')+'" value="'+paEsc(mt.motivo||'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMarcaComum(this,'+cc.id+',\'motivo\')">':'<span style="font-size:11px">'+paEsc(mt.motivo||'—')+'</span>';
      var celM=m.auto?f2(m.v)+' <span title="Calculado pelo Mix de Vendas (custo ideal × peso realizado) — não se digita">🔗</span>':
        (podeMerc?'<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="Mercado % (meta Ciclo) de '+paEsc(cc.nome)+'" value="'+(tem(m.v)?String(Math.round(m.v*100)/100).replace('.',','):'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\'cc:'+cc.id+'\',\'mercado\')">%'+(mt.fonte?'<span class="pa-orig" title="'+paEsc(mt.fonte)+'"> ⓘ</span>':''):'<b>'+f2(m.v)+'</b> 🔒');
      return '<tr class="cc'+(cc.ativo?'':' inativo')+'"><td>'+paEsc(cc.nome)+' <span class="pa-mut" style="font-size:10.5px">'+paEsc(cc.subconta.nome)+'</span></td><td style="white-space:nowrap">'+celM+'</td><td style="white-space:nowrap">'+inpK+'</td><td>'+fdif(dif)+'</td><td style="text-align:left">'+inpM+(precisa?' <span class="pa-badge pa-st-warn">motivo obrigatório</span>':'')+'</td></tr>';
    }).join('');
    if(g.natureza&&tot[g.natureza]){tot[g.natureza].m+=gm;tot[g.natureza].k+=gk;}
    var aberto=paGrupoAberto(g.id),nomeG=adm?'<input class="pa-in pa-in-txt" value="'+paEsc(g.nome)+'" data-orig="'+paEsc(g.nome)+'" aria-label="Nome do grupo" onclick="event.stopPropagation()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paRenomearGrupo(this,'+g.id+')">':paEsc(g.nome);
    linhas+='<tr class="sub" style="cursor:pointer" onclick="paToggleGrupo('+g.id+')"><td>'+(aberto?'▾ ':'▸ ')+nomeG+' <span class="pa-mut" style="font-size:11px">'+(PA_NATUREZAS[g.natureza]||'')+' · '+cs.length+' centro'+(cs.length===1?'':'s')+'</span>'+(g.ativo?'':' <span class="pa-badge mut">inativo</span>')+'</td><td>'+(temM?f2(gm)+' Σ':'—')+'</td><td>'+f2(gk)+' Σ</td><td>'+fdif(temM?gm-gk:null)+'</td><td style="text-align:center" onclick="event.stopPropagation()">'+(adm?'<button class="pa-btn-ico" title="'+(g.ativo?'Inativar':'Reativar')+'" onclick="paAlternarAtivoGrupo('+g.id+','+(!g.ativo)+')">'+(g.ativo?'⏸':'▶')+'</button>'+(cs.length?'':'<button class="pa-btn-ico" title="Excluir grupo (sem centros)" onclick="paExcluirGrupo('+g.id+')">🗑</button>'):'')+'</td></tr>'+(aberto?rows:'');
  });
  var mk=metas._marca||{},minOk=!tem(mk.minimo)||mk.lucro>=mk.minimo-0.005;
  var resumo='<tr class="conta desp"><td>TOTAL FIXOS</td><td>'+f2(tot.fixa.m)+' Σ</td><td>'+f2(tot.fixa.k)+' Σ</td><td>'+fdif(tot.fixa.m-tot.fixa.k)+'</td><td></td></tr>'+
    '<tr class="conta desp"><td>TOTAL VARIÁVEIS</td><td>'+f2(tot.variavel.m)+' Σ</td><td>'+f2(tot.variavel.k)+' Σ</td><td>'+fdif(tot.variavel.m-tot.variavel.k)+'</td><td></td></tr>'+
    '<tr class="conta"><td>RESULTADO (100% − variáveis − fixos)</td><td><b style="color:'+(100-tot.fixa.m-tot.variavel.m<0?'var(--red)':'var(--green)')+'">'+f2(100-tot.fixa.m-tot.variavel.m)+'</b></td><td><b style="color:'+(minOk?'var(--green)':'var(--red)')+'">'+f2(100-tot.fixa.k-tot.variavel.k)+'</b>'+(tem(mk.minimo)?' <span class="pa-mut" style="font-size:10.5px">mín. '+f2(mk.minimo)+'</span>':'')+'</td><td></td><td style="text-align:left">'+(minOk?'':'<span class="pa-badge err">Marca comum abaixo do lucro mínimo — revise os centros</span>')+'</td></tr>';
  if(paFiltrandoGrupos())resumo=resumo.replace('TOTAL FIXOS','TOTAL FIXOS (filtrado)').replace('TOTAL VARIÁVEIS','TOTAL VARIÁVEIS (filtrado)').replace(/<tr class="conta"><td>RESULTADO[\s\S]*$/,'');
  var form=adm?'<div class="pa-filtros" style="margin-top:10px"><label>Novo grupo<input id="pa-gr-nome" placeholder="Ex.: Logística" maxlength="80"></label><label>Natureza<select id="pa-gr-nat"><option value="fixa">Despesa fixa</option><option value="variavel">Despesa variável</option><option value="receita">Receita</option></select></label><button class="btn btn-primary btn-sm" onclick="paNovoGrupo()">＋ Criar grupo</button></div>':'';
  return '<div class="card" style="margin-top:18px"><div class="card-title" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>🧩 Grupos de Despesa — Metas: Mercado (meta Ciclo) × Marca comum</span><span><a class="pa-link" onclick="navigatePlanejamento(\'modelo\')">📉 ver resultado → Ciclo × Mercado</a> · <a class="pa-link" onclick="navigatePlanejamento(paEstado.abaTela.ec||\'estrutura\')">🏛 Plano de Redução de Custos</a></span></div>'+
    '<p class="pa-info" style="margin:2px 0 10px">Todas as metas de custo são definidas aqui: <b>Mercado %</b> (meta da Ciclo, '+(podeMerc?'editável pelo administrador':'só o administrador altera')+'; Produção 🔗 vem do Mix de Vendas), <b>Marca comum</b> e o <b>motivo</b> da diferença. O acompanhamento fica em Ciclo × Mercado e no Plano de Redução de Custos.</p>'+
    (pend?'<p class="pa-info" style="margin:4px 0 10px;color:var(--gold2)"><b>⚠ '+pend+' centro(s) sem o motivo obrigatório (diferença Mercado − Marca ≥ 0,5 p.p.).</b></p>':'')+
    '<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><thead><tr><th>Grupo / centro de custo</th><th>Mercado %<br>(meta Ciclo)</th><th>Marca comum</th><th>Diferença<br>Mercado − Marca</th><th style="text-align:left">Motivo da diferença</th></tr></thead><tbody>'+linhas+resumo+'</tbody></table></div>'+form+'</div>';
}
async function paSalvarMarcaComum(inp,ccId,campo){
  if(campo==='marca'&&!paIsAdmin()){showToast('Somente o administrador altera a Marca comum.','error');return;}
  if(!paPodeEditar())return;
  var linha={ano:paEstado.ano,chave:'cc:'+ccId,atualizado_por:(window.cu&&cu.email)||null,atualizado_em:new Date().toISOString()};
  if(campo==='marca'){var t=String(inp.value).trim(),n=t===''?null:paParseDigitado(t);if(n!==null&&(!isFinite(n)||n<0||n>100)){showToast('Informe um percentual entre 0 e 100.','error');return;}linha.pct_marca_comum=n;}
  else linha.motivo_diferenca=String(inp.value).trim()||null;
  try{
    await paUpsert('cda_pa_meta_estrutura','ano,chave',[linha]);
    showToast(campo==='marca'?'Marca comum salva':'Motivo salvo','success');
    await paAtualizarCelulaVigente();
    var mk=(paCache.metasEstr||{})._marca;if(campo==='marca'&&mk&&mk.minimo!==null&&mk.lucro<mk.minimo-0.005)showToast('Atenção: a Marca comum agora fecha com lucro de '+mk.lucro.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%, abaixo do mínimo de '+mk.minimo.toLocaleString('pt-BR')+'%.','error');
  }catch(e){showToast(paMsgErro(e,'Não foi possível salvar.'),'error');}
}
async function paNovoGrupo(){
  var nome=(document.getElementById('pa-gr-nome').value||'').trim(),nat=document.getElementById('pa-gr-nat').value;
  if(!nome){showToast('Informe o nome do grupo.','info');return;}
  var ordem=(paCache.grupos||[]).reduce(function(a,g){return Math.max(a,g.ordem||0);},0)+10;
  try{await sb.post('cda_grupo',[{tipo:nat==='receita'?'Receita':'Despesa',natureza:nat==='receita'?null:nat,nome:nome,ordem:ordem,atualizado_por:(window.cu&&cu.email)||null}]);showToast('Grupo criado','success');paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível criar o grupo.'),'error');}
}
async function paRenomearGrupo(inp,id){
  var n=inp.value.trim();if(!n){inp.value=inp.dataset.orig;showToast('O nome não pode ficar vazio','info');return;}
  try{await sb.patch('cda_grupo',id,{nome:n,atualizado_em:new Date().toISOString(),atualizado_por:(window.cu&&cu.email)||null});showToast('Grupo renomeado','success');paAtualizarCelulaVigente();}
  catch(e){inp.value=inp.dataset.orig;showToast(paMsgErro(e,'Não foi possível renomear.'),'error');}
}
var PA_SEGMENTOS={varejo:'Varejo',atacado:'Atacado'};
async function paSalvarSegmentoGrupo(sel,id){
  if(!paIsAdmin()){showToast('Somente o administrador altera o segmento do grupo.','error');return;}
  try{await sb.patch('cda_grupo',id,{segmento:sel.value||null,atualizado_em:new Date().toISOString(),atualizado_por:(window.cu&&cu.email)||null});showToast('Segmento salvo','success');paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível salvar o segmento.'),'error');}
}
async function paAlternarAtivoGrupo(id,ativo){
  try{await sb.patch('cda_grupo',id,{ativo:ativo,atualizado_em:new Date().toISOString()});showToast(ativo?'Grupo reativado':'Grupo inativado','success');paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível alterar.'),'error');}
}
async function paExcluirGrupo(id){
  if(!confirm('Excluir este grupo? (só é possível sem centros ligados)'))return;
  try{await sb.del('cda_grupo',id);showToast('Grupo excluído','success');paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível excluir.'),'error');}
}
function paSecaoVinculos(h,podeEd){
  var desp=h.contas.find(function(x){return x.tipo==='DESPESAS';});if(!desp)return '';
  var linhas='';
  desp.subcontas.filter(function(s){return s.ativo;}).forEach(function(s){
    var centrosVar=s.centros.filter(function(cc){return cc.ativo&&paNaturezaCentro(cc)==='variavel';});
    if(s.natureza!=='variavel'&&!centrosVar.length)return;
    var vs=paVinculosDe('despesa_subconta_id',s.id);
    linhas+='<tr class="sub"><td>'+paEsc(s.nome)+(s.natureza!=='variavel'?' <span class="pa-mut" style="font-size:11px">(só os centros variáveis)</span>':'')+'</td><td style="text-align:left;font-family:var(--ff-b);white-space:normal">'+paTextoVinculos(h,vs)+'</td><td style="text-align:center">'+(podeEd?'<button class="pa-btn-ico" title="Editar vínculo da subconta" onclick="paAbrirVinculo(\'sub\','+s.id+')">✏️</button>':'')+'</td></tr>';
    if(paEstado.sintetico)return;
    centrosVar.forEach(function(cc){
      var vc=paVinculosDe('despesa_centro_id',cc.id);
      linhas+='<tr class="cc"><td>'+paEsc(cc.nome)+'</td><td style="text-align:left;font-family:var(--ff-b);white-space:normal">'+(vc.length?paTextoVinculos(h,vc)+' <span class="pa-badge pa-st-warn">exceção</span>':'<span class="pa-mut" style="font-size:11.5px">↳ herda da subconta</span>')+'</td><td style="text-align:center">'+(podeEd?'<button class="pa-btn-ico" title="Editar vínculo do centro" onclick="paAbrirVinculo(\'cc\','+cc.id+')">✏️</button>':'')+'</td></tr>';
    });
  });
  return '<div class="card" style="margin-top:18px"><div class="card-title" style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">🔗 Vínculos Receita × Despesa <button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'vinculos\')">ℹ️ Tutorial Informativo</button></div>'+
    '<div class="tbl-wrap"><table class="pa-tbl"><thead><tr><th>Despesa variável</th><th style="text-align:left">Canais de receita vinculados</th><th style="text-align:center">Ações</th></tr></thead><tbody>'+(linhas||'<tr><td colspan="3" class="pa-mut">Nenhuma despesa variável cadastrada (defina a Natureza acima).</td></tr>')+'</tbody></table></div></div>';
}
function paAbrirVinculo(nivel,id){
  var h=paCache.hier,campo=nivel==='sub'?'despesa_subconta_id':'despesa_centro_id';
  var obj=nivel==='sub'?h.subcontas.find(function(x){return String(x.id)===String(id);}):h.centros.find(function(x){return String(x.id)===String(id);});if(!obj)return;
  var atuais=paVinculosDe(campo,id),mapa={};atuais.forEach(function(v){mapa[v.receita_subconta_id]=v;});
  var herda=nivel==='cc'?paVinculosDe('despesa_subconta_id',obj.subconta_id):null;
  var canais=paCanaisReceita(h);
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">🔗 Vínculo — '+paEsc(obj.nome)+'</div>'+
    '<p class="pa-info" style="margin:6px 0 12px">Marque os canais de receita que esta despesa gera. Deixe os percentuais em branco para rateio automático (proporcional à receita de cada canal), ou preencha todos somando 100%.'+(nivel==='cc'?' Sem nenhum canal marcado, o centro <b>herda da subconta</b> ('+(herda.length?herda.length+' canal(is)':'todos os canais')+').':' Sem nenhum canal marcado = <b>todos os canais</b>.')+'</p>'+
    '<div class="tbl-wrap"><table class="pa-tbl"><thead><tr><th>Canal de receita</th><th style="text-align:center">Vincular</th><th>% rateio (opcional)</th></tr></thead><tbody>'+
    canais.map(function(c){var v=mapa[c.id];return '<tr class="cc"><td>'+paEsc(c.nome)+'</td><td style="text-align:center"><input type="checkbox" class="pa-vc-chk" data-id="'+c.id+'" '+(v?'checked':'')+' aria-label="Vincular '+paEsc(c.nome)+'"></td><td><input class="pa-in pa-in-pct pa-vc-pct" data-id="'+c.id+'" inputmode="decimal" value="'+(v&&v.pct_rateio!==null?String(v.pct_rateio).replace('.',','):'')+'" aria-label="% rateio '+paEsc(c.nome)+'"></td></tr>';}).join('')+
    '</tbody></table></div><div id="pa-vc-erro" class="pa-info" style="color:var(--red);min-height:16px" aria-live="polite"></div>'+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" onclick="paSalvarVinculo(\''+nivel+'\','+id+')">Salvar</button></div></div>');
}
async function paSalvarVinculo(nivel,id){
  var campo=nivel==='sub'?'despesa_subconta_id':'despesa_centro_id',err=document.getElementById('pa-vc-erro');err.textContent='';
  var marcados=[].slice.call(document.querySelectorAll('.pa-vc-chk')).filter(function(c){return c.checked;}).map(function(c){
    var t=document.querySelector('.pa-vc-pct[data-id="'+c.dataset.id+'"]').value.trim();return {id:+c.dataset.id,pct:t===''?null:paParseDigitado(t)};});
  var comPct=marcados.filter(function(m){return m.pct!==null;});
  if(comPct.length&&comPct.length!==marcados.length){err.textContent='Preencha o % de todos os canais marcados, ou deixe todos em branco (rateio automático).';return;}
  if(comPct.length){var soma=comPct.reduce(function(a,m){return a+m.pct;},0);if(comPct.some(function(m){return !(m.pct>0);})||Math.abs(soma-100)>0.01){err.textContent='Os percentuais devem ser maiores que zero e somar 100% (hoje: '+soma.toLocaleString('pt-BR')+'%).';return;}}
  try{
    var antigos=paVinculosDe(campo,id);
    for(var i=0;i<antigos.length;i++)await sb.del('cda_pa_vinculo',antigos[i].id);
    if(marcados.length)await sb.post('cda_pa_vinculo',marcados.map(function(m){var o={receita_subconta_id:m.id,pct_rateio:m.pct,criado_por:(window.cu&&cu.email)||null};o[campo]=id;return o;}));
    paCache.vinculos=await sb.get('cda_pa_vinculo','order=id');
    closeModal();showToast('Vínculo salvo','success');paAtualizarCelulaVigente();
  }catch(e){err.textContent=paMsgErro(e,'Não foi possível salvar o vínculo.');}
}

function paBadgeAtivo(a){return a?'<span class="pa-badge ok">ativo</span>':'<span class="pa-badge mut">inativo</span>';}
function paAcoesLinha(tabela,id,ativo,podeEd,adm){
  if(!podeEd)return '—';
  return '<button class="pa-btn-ico" title="'+(ativo?'Inativar':'Reativar')+'" onclick="paAlternarAtivo(\''+tabela+'\','+id+','+(!ativo)+')">'+(ativo?'⏸':'▶')+'</button>'+
    (adm?'<button class="pa-btn-ico" title="Excluir (somente se não houver lançamentos)" onclick="paExcluir(\''+tabela+'\','+id+')">🗑</button>':'');
}
async function paRenomear(inp,tabela,id){
  if(!paPodeEditar())return;
  var n=inp.value.trim();
  if(!n){inp.value=inp.dataset.orig;showToast('O nome não pode ficar vazio','info');return;}
  if(n===inp.dataset.orig)return;
  inp.className='pa-in pa-in-txt salvando';
  try{await sb.patch(tabela,id,{nome:n});inp.dataset.orig=n;inp.className='pa-in pa-in-txt ok';paCache.hier=null;showToast('Nome atualizado','success');}
  catch(e){inp.className='pa-in pa-in-txt err';inp.value=inp.dataset.orig;paErro(e,'Não foi possível renomear');}
}
async function paAlternarAtivo(tabela,id,novo){
  if(!paPodeEditar())return;
  try{await sb.patch(tabela,id,{ativo:novo});paCache.hier=null;showToast(novo?'Reativado':'Inativado','success');navigatePlanejamento('tabela');}
  catch(e){paErro(e,'Não foi possível alterar a situação');}
}
async function paExcluir(tabela,id){
  if(!paIsAdmin())return;
  if(!confirm('Excluir definitivamente? Só é possível se não houver valores lançados. Caso contrário, use Inativar.'))return;
  try{await sb.del(tabela,id);paCache.hier=null;showToast('Excluído','success');navigatePlanejamento('tabela');}
  catch(e){paErro(e,'Não foi possível excluir');}
}
function paFormCadastro(){
  if(!paPodeEditar())return;
  var h=paCache.hier;
  var el=document.getElementById('pa-form');
  el.innerHTML='<div class="card" style="margin-bottom:16px"><div class="card-title">＋ Novo cadastro</div>'+
    '<div class="pa-filtros"><label>Nível<select id="pa-nv" onchange="paFormNivel()"><option value="centro">Centro de Custo</option><option value="subconta">Subconta</option><option value="conta">Conta Contábil</option></select></label>'+
    '<label id="pa-nv-conta-l">Conta<select id="pa-nv-conta" onchange="paFormNivel()">'+h.contas.map(function(c){return '<option value="'+c.id+'">'+paEsc(c.nome)+'</option>';}).join('')+'</select></label>'+
    '<label id="pa-nv-sub-l">Subconta<select id="pa-nv-sub"></select></label>'+
    '<label id="pa-nv-tipo-l" style="display:none">Tipo<select id="pa-nv-tipo"><option>RECEITAS</option><option>DESPESAS</option></select></label>'+
    '<label>Nome<input id="pa-nv-nome" maxlength="160" style="min-width:260px"></label>'+
    '<button class="btn btn-primary btn-sm" onclick="paSalvarCadastro()">Salvar</button><button class="btn btn-ghost btn-sm" onclick="document.getElementById(\'pa-form\').innerHTML=\'\'">Cancelar</button></div>'+
    '<p class="pa-info" style="margin:0">Novos centros de custo já aparecem no Previsto e no Realizado com valor zero.</p></div>';
  paFormNivel();
}
function paFormNivel(){
  var nv=document.getElementById('pa-nv').value,h=paCache.hier;
  document.getElementById('pa-nv-conta-l').style.display=nv==='conta'?'none':'';
  document.getElementById('pa-nv-sub-l').style.display=nv==='centro'?'':'none';
  document.getElementById('pa-nv-tipo-l').style.display=nv==='conta'?'':'none';
  var cid=document.getElementById('pa-nv-conta').value;
  document.getElementById('pa-nv-sub').innerHTML=h.subcontas.filter(function(s){return String(s.conta_id)===cid;}).map(function(s){return '<option value="'+s.id+'">'+paEsc(s.nome)+'</option>';}).join('');
}
async function paSalvarCadastro(){
  if(!paPodeEditar())return;
  var nv=document.getElementById('pa-nv').value,nome=document.getElementById('pa-nv-nome').value.trim();
  if(!nome){showToast('Informe o nome','info');return;}
  try{
    if(nv==='conta')await sb.post('cda_pa_conta',{nome:nome,tipo:document.getElementById('pa-nv-tipo').value,ordem:paCache.hier.contas.length+1});
    else if(nv==='subconta')await sb.post('cda_pa_subconta',{nome:nome,conta_id:+document.getElementById('pa-nv-conta').value,ordem:paCache.hier.subcontas.length+1});
    else{var sid=document.getElementById('pa-nv-sub').value;if(!sid){showToast('Escolha a subconta','info');return;}
      await sb.post('cda_pa_centro_custo',{nome:nome,subconta_id:+sid,ordem:paCache.hier.centros.length+1});}
    paCache.hier=null;showToast('Cadastro incluído','success');navigatePlanejamento('tabela');
  }catch(e){paErro(e,'Não foi possível incluir o cadastro');}
}
async function paSalvarAlias(){
  if(!paPodeEditar())return;
  var n=document.getElementById('pa-al-nome').value.trim(),cc=+document.getElementById('pa-al-cc').value;
  if(!n){showToast('Informe o nome usado na planilha','info');return;}
  try{await sb.post('cda_pa_alias_importacao',{alias:n,centro_custo_id:cc});showToast('Apelido incluído','success');navigatePlanejamento('tabela');}
  catch(e){paErro(e,'Não foi possível incluir o apelido');}
}
async function paRemoverAlias(id){
  if(!paPodeEditar())return;
  if(!confirm('Remover este apelido?'))return;
  try{await sb.del('cda_pa_alias_importacao',id);showToast('Apelido removido','success');navigatePlanejamento('tabela');}
  catch(e){paErro(e,'Não foi possível remover o apelido');}
}

// ════════════════════════════════════════════════════════════════════
// FASE 3 — Provisão Prevista e painéis Previsto vs. Realizado
// Regras do Manus (db.ts / páginas), com as decisões de out/2026:
//  • meses restantes = 12 − último mês realizado (não o calendário);
//  • painéis consideram apenas cadastros ATIVOS (como no Manus);
//  • Provisão "Auto" = Previsto − Realizado (zera o saldo).
// ════════════════════════════════════════════════════════════════════
var PA_MESES_AB = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

// Carga única do ano: previsto, realizado mês a mês, provisão e último mês
async function paDadosAno(ano){
  var r=await Promise.all([
    paCarregarHierarquia(),
    sb.get('cda_pa_orcamento_previsto','ano=eq.'+ano),
    sb.get('cda_pa_realizado_mensal','ano=eq.'+ano+'&select=mes,centro_custo_id,valor_realizado'),
    sb.get('cda_pa_provisao','ano=eq.'+ano),
    paUltimoMes(ano),
    paAnosDisponiveis()
  ]);
  var d={h:r[0],prev:{},mes:{},prov:{},ultimo:r[4],anos:r[5],maxMes:0,mesesComValor:{}};
  r[1].forEach(function(x){d.prev[x.centro_custo_id]=Number(x.valor_previsto)||0;});
  r[2].forEach(function(x){
    var c=x.centro_custo_id,m=x.mes,v=Number(x.valor_realizado)||0;
    if(!d.mes[c])d.mes[c]={};d.mes[c][m]=(d.mes[c][m]||0)+v;
    if(m>d.maxMes)d.maxMes=m;
    if(v!==0){if(!d.mesesComValor[c])d.mesesComValor[c]={};d.mesesComValor[c][m]=1;}
  });
  r[3].forEach(function(x){d.prov[x.centro_custo_id]=Number(x.valor_provisao)||0;});
  if(d.anos.indexOf(ano)<0){d.anos.push(ano);d.anos.sort();}
  d.restantes=Math.max(12-d.ultimo,0);
  return d;
}
function paRealAte(d,cc,ate){var t=0,m=d.mes[cc]||{};for(var i=1;i<=ate;i++)t+=m[i]||0;return t;}
function paSaldoMensal(d,saldo){return d.restantes>0?saldo/d.restantes:saldo;}
// Grupos apenas com cadastros ativos
function paGruposAtivos(h){
  return paContasFiltradas(h).filter(function(g){return g.conta.ativo;}).map(function(g){
    return {conta:g.conta,subcontas:g.subcontas.filter(function(s){return s.ativo;}).map(function(s){
      return {sub:s,centros:s.centros.filter(function(c){return c.ativo&&paNoGrupo(c);})};
    }).filter(function(x){return x.centros.length;})};
  }).filter(function(g){return g.subcontas.length;});
}
function paSomaLinhas(linhas,campos){var t={};campos.forEach(function(k){t[k]=0;});linhas.forEach(function(l){campos.forEach(function(k){t[k]+=Number(l[k])||0;});});return t;}
function paCorProvisao(v){return v<0?'var(--red)':'var(--purple)';}
// Saldo: Receita falta realizar (>0) = vermelho; Despesa estourada (<0) = vermelho
function paCorSaldo(saldo,tipo){if(tipo==='RECEITAS')return saldo>0?'var(--red)':'var(--green)';return saldo>=0?'var(--green)':'var(--red)';}
function paCelula(v,cor,peso){return '<td style="'+(cor?'color:'+cor+';':'')+(peso?'font-weight:'+peso+';':'')+'">'+v+'</td>';}
function paInfoUltimo(d,ano,extra){return '<div class="pa-info">Último mês realizado em '+ano+': <b>'+(d.ultimo?PA_MESES[d.ultimo-1]:'nenhum')+'</b> · Meses restantes: <b>'+d.restantes+'</b>'+(extra?' · '+extra:'')+'</div>';}
function paBadgeStatus(st){
  var c={'OK':'ok','Dentro':'ok','Atenção':'warn','Crítico':'err','Fora de controle':'err','Acima':'err','Intervenção':'int','Sem Dados':'mut','—':'mut'}[st]||'mut';
  return '<span class="pa-badge pa-st-'+c+'">'+st+'</span>';
}
(function(){var s=document.getElementById('pa-estilos');if(s)s.textContent+='\n.pa-badge.pa-st-ok{background:rgba(62,201,122,.15);color:var(--green)}.pa-badge.pa-st-warn{background:rgba(201,148,58,.18);color:var(--gold2)}.pa-badge.pa-st-err{background:rgba(232,51,74,.15);color:var(--red)}.pa-badge.pa-st-int{background:#4c0519;color:#fecdd3;border:1px solid #be123c}.pa-badge.pa-st-mut{background:var(--card2);color:var(--muted2)}\n.pa-bar{display:inline-block;width:70px;height:6px;border-radius:3px;background:var(--card2);vertical-align:middle;margin-left:8px;overflow:hidden}.pa-bar i{display:block;height:100%;border-radius:3px}\n.pa-btn-auto{background:rgba(155,114,207,.15);color:var(--purple);border:1px solid rgba(155,114,207,.35);border-radius:6px;font-size:10.5px;font-weight:700;padding:3px 8px;cursor:pointer;font-family:var(--ff-b);white-space:nowrap}.pa-btn-auto:hover{background:rgba(155,114,207,.28)}\n.pa-in.prov{color:var(--purple)}.pa-in.prov.neg{color:var(--red)}\n.pa-tut h3{font-family:var(--ff-d);font-size:16px;margin:18px 0 6px}.pa-tut p,.pa-tut li{font-size:13px;color:var(--muted2);line-height:1.6}.pa-tut ul{padding-left:20px}.pa-tut b{color:var(--white)}.pa-tut code{font-family:var(--ff-m);font-size:12px;background:var(--card2);padding:1px 6px;border-radius:4px;color:var(--gold2)}';})();
// Abas das telas consolidadas (menu de 02/11/2026)
(function(){var s=document.getElementById('pa-estilos');if(s)s.textContent+='\n.pa-abas-tela{display:inline-flex;gap:2px;background:var(--card2);border:1px solid var(--border2);border-radius:10px;padding:3px;margin:-4px 0 16px}.pa-abas-tela button{background:transparent;border:0;color:var(--muted2);font-family:var(--ff-b);font-size:12.5px;font-weight:600;padding:7px 16px;border-radius:7px;cursor:pointer}.pa-abas-tela button:hover{color:var(--white)}.pa-abas-tela button.on{background:var(--red);color:#fff}';})();

// Bloco de KPIs comum (Receitas, Despesas, Resultado)
function paKpisPrevReal(tot,rotReal,mini){
  var res={prev:tot.RECEITAS.prev-tot.DESPESAS.prev,real:tot.RECEITAS.real-tot.DESPESAS.real};
  var P=mini?'Prev. ':'Previsto ',RR=(rotReal||(mini?'Real.':'Realizado'))+' ';
  return '<div class="pa-kpis'+(mini?' pa-kpis-mini':'')+'">'+
    paKpi('Total Receitas',P+paBRL(tot.RECEITAS.prev),RR+paBRL(tot.RECEITAS.real),'var(--green)')+
    paKpi('Total Despesas',P+paBRL(tot.DESPESAS.prev),RR+paBRL(tot.DESPESAS.real),'var(--red)')+
    paKpi('Resultado (Receita − Despesa)',P+paBRL(res.prev),RR+paBRL(res.real),res.real>=0?'var(--blue)':'var(--red)')+
  '</div>';
}

// Renderizador genérico de tabela hierárquica (conta/subconta/centro)
// cfg: {cols:[{t,title?}], linha(cc,tipo)->obj, celulas(obj,tipo,nivel)->html, campos:[...] para somar, extraSub?, extraConta?}
function paTabelaHier(d,cfg){
  var html='<div class="pa-tbl-wrap"><table class="pa-tbl'+(cfg.classe?' '+cfg.classe:'')+'"><thead><tr><th>Conta / Subconta / Centro de Custo</th>'+cfg.cols.map(function(c){return '<th'+(c.title?' title="'+paEsc(c.title)+'"':'')+(c.cor?' style="color:'+c.cor+'"':'')+'>'+c.t+'</th>';}).join('')+'</tr></thead><tbody>';
  var totTipo={};
  paGruposAtivos(d.h).forEach(function(g){
    var c=g.conta,linhasConta=[];
    var blocoSubs='';
    g.subcontas.forEach(function(gs){
      var linhas=gs.centros.map(function(cc){var o=cfg.linha(cc,c.tipo);o._cc=cc;return o;});
      linhasConta=linhasConta.concat(linhas);
      var ts=cfg.agregar?cfg.agregar(linhas,c.tipo):paSomaLinhas(linhas,cfg.campos);
      blocoSubs+='<tr class="sub"><td>'+paEsc(gs.sub.nome)+(cfg.extraSub?cfg.extraSub(gs,linhas):'')+'</td>'+cfg.celulas(ts,c.tipo,'sub')+'</tr>';
      if(!paEstado.sintetico&&(!cfg.filtroLinha||true))linhas.forEach(function(l){if(cfg.filtroLinha&&!cfg.filtroLinha(l,c.tipo))return;blocoSubs+='<tr class="cc"><td>'+paEsc(l._cc.nome)+'</td>'+cfg.celulas(l,c.tipo,'cc')+'</tr>';});
    });
    var tc=cfg.agregar?cfg.agregar(linhasConta,c.tipo):paSomaLinhas(linhasConta,cfg.campos);
    totTipo[c.tipo]=(totTipo[c.tipo]||[]).concat(linhasConta);
    html+='<tr class="conta '+(c.tipo==='RECEITAS'?'rec':'desp')+'"><td>'+paEsc(c.nome)+(cfg.extraConta?cfg.extraConta(g,linhasConta):'')+'</td>'+cfg.celulas(tc,c.tipo,'conta')+'</tr>'+blocoSubs;
  });
  if(!paEstado.tipo&&!paEstado.subcontaId&&cfg.resultado){
    var r=cfg.resultado(totTipo.RECEITAS||[],totTipo.DESPESAS||[]);if(r)html+=r;
  }
  return html+'</tbody></table></div>';
}

// ─── 4) PROVISÃO PREVISTA ────────────────────────────────────────────
async function paProvisaoPrevista(){
  var ano=paEstado.ano,d=await paDadosAno(ano),podeEd=paPodeEditar();
  var html=paFiltroHTML(d.h,{anos:d.anos,acoes:'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'provisao\')">ℹ️ Tutorial Informativo</button>'});
  html+=paInfoUltimo(d,ano);
  function linha(cc){var p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,12),pv=d.prov[cc.id]||0,sal=p-re-pv;return {prev:p,real:re,saldo:sal,saldoMes:paSaldoMensal(d,sal),prov:pv,auto:p-re};}
  var tot={RECEITAS:{prev:0,real:0},DESPESAS:{prev:0,real:0}},totProv={RECEITAS:0,DESPESAS:0};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);tot[g.conta.tipo].prev+=l.prev;tot[g.conta.tipo].real+=l.real;totProv[g.conta.tipo]+=l.prov;});});});
  html+='<div class="pa-kpis">'+paKpi('Provisão Receitas',paBRL(totProv.RECEITAS),'','var(--purple)')+paKpi('Provisão Despesas',paBRL(totProv.DESPESAS),'','var(--purple)')+paKpi('Realizado + Provisão (Resultado)',paBRL((tot.RECEITAS.real+totProv.RECEITAS)-(tot.DESPESAS.real+totProv.DESPESAS)),'','var(--blue)')+'</div>';
  html+=paTabelaHier(d,{
    cols:[{t:'Previsto Anual'},{t:'Total Realizado'},{t:'Saldo Total a Realizar'},{t:'Saldo Mensal a Realizar',title:'Saldo Total ÷ '+d.restantes+' meses'},{t:'Provisão Prevista',cor:'var(--purple)'},{t:''}],
    campos:['prev','real','saldo','saldoMes','prov','auto'],
    linha:linha,
    celulas:function(l,tipo,nivel){
      var provCel;
      if(nivel==='cc'&&podeEd)provCel='<td><input class="pa-in prov'+(l.prov<0?' neg':'')+'" inputmode="decimal" aria-label="Provisão '+paEsc(l._cc.nome)+'" value="'+paValorInput(l.prov)+'" data-orig="'+l.prov+'" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarProvisao(this,'+l._cc.id+')"></td>';
      else provCel=paCelula(l.prov!==0?paBRL(l.prov):'—',paCorProvisao(l.prov),600);
      var auto=nivel==='cc'&&podeEd?'<td><button class="pa-btn-auto" title="'+paEsc('Hoje: Provisão = Previsto − Realizado. Em breve: contas a pagar/receber em aberto no BLING (Integração API Bling) — este centro: '+paBRL(l.auto))+'" onclick="paProvisaoAuto(['+l._cc.id+'])">⚡ Bling</button></td>':'<td></td>';
      return paCelula(paBRL(l.prev))+paCelula(paBRL(l.real))+paCelula(paBRL(l.saldo),paCorSaldo(l.saldo,tipo),600)+paCelula(paBRL(l.saldoMes),'var(--muted2)')+provCel+auto;
    },
    extraSub:podeEd?function(gs){return ' <button class="pa-btn-auto" style="margin-left:8px" onclick="paProvisaoAuto(['+gs.centros.map(function(c){return c.id;}).join(',')+'],\'esta subconta\')" title="Hoje: Provisão = Previsto − Realizado. Em breve: contas a pagar/receber em aberto no BLING (Integração API Bling)">⚡ Bling Sub</button>';}:null,
    extraConta:podeEd?function(g){var ids=[];g.subcontas.forEach(function(s){s.centros.forEach(function(c){ids.push(c.id);});});return ' <button class="pa-btn-auto" style="margin-left:8px" onclick="paProvisaoAuto(['+ids.join(',')+'],\'toda a conta '+(g.conta.tipo==='RECEITAS'?'Receitas':'Despesas')+'\')" title="Hoje: Provisão = Previsto − Realizado. Em breve: contas a pagar/receber em aberto no BLING (Integração API Bling)">⚡ Bling Conta</button>';}:null
  });
  paEstado._dadosProv=d;
  document.getElementById('pa-root').innerHTML=html;
}
async function paSalvarProvisao(inp,ccId){
  if(!paPodeEditar())return;
  var v=paNum(paParseValor(inp.value));
  if(v===paNum(inp.dataset.orig)){inp.value=paValorInput(v);return;}
  inp.classList.add('salvando');
  try{await paUpsert('cda_pa_provisao','ano,centro_custo_id',[{ano:paEstado.ano,centro_custo_id:ccId,valor_provisao:v}]);showToast('Provisão salva','success');setTimeout(function(){navigatePlanejamento('provisao');},300);}
  catch(e){inp.classList.remove('salvando');inp.classList.add('err');paErro(e,'Não foi possível salvar a provisão');}
}
async function paProvisaoAuto(ids,escopo){
  if(!paPodeEditar())return;
  var d=paEstado._dadosProv;if(!d)return;
  if(escopo&&!confirm('Aplicar Provisão Automática (Previsto − Realizado) em '+escopo+' ('+ids.length+' centros)? Os valores manuais atuais serão substituídos.'))return;
  var linhas=ids.map(function(id){return {ano:paEstado.ano,centro_custo_id:id,valor_provisao:paNum((d.prev[id]||0)-paRealAte(d,id,12))};});
  try{await paUpsert('cda_pa_provisao','ano,centro_custo_id',linhas);showToast('Provisão automática aplicada em '+ids.length+' centro(s)','success');navigatePlanejamento('provisao');}
  catch(e){paErro(e,'Não foi possível aplicar a provisão automática');}
}

// ─── 5) COMPARATIVO MENSAL ───────────────────────────────────────────
// Status do mês: Despesa acima do previsto / Receita abaixo → >10% Atenção, >30% Crítico
function paStatusMensal(varPct,varRS,tipo){
  if(varPct===null){if(!varRS)return '—';return tipo==='DESPESAS'?'Crítico':'OK';}
  if(tipo==='DESPESAS'){if(varPct>30)return 'Crítico';if(varPct>10)return 'Atenção';return 'OK';}
  if(varPct<-30)return 'Crítico';if(varPct<-10)return 'Atenção';return 'OK';
}
function paCorVar(v,tipo){if(!v)return 'var(--muted)';return (tipo==='DESPESAS'?v>0:v<0)?'var(--red)':'var(--green)';}
function paPct(v){return v===null||!isFinite(v)?'—':(v>0?'+':'')+v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';}
async function paComparativoMensal(){
  var ano=paEstado.ano,d=await paDadosAno(ano);
  if(paEstado.mesComp===undefined)paEstado.mesComp=d.ultimo||1;
  var mes=paEstado.mesComp,total=mes===0,futuro=!total&&mes>d.maxMes;
  var mesesReal=d.ultimo||0;
  var sel='<label>Mês<select onchange="paEstado.mesComp=+this.value;navigatePlanejamento(\'comparativo\')"><option value="0" '+(total?'selected':'')+'>Total Meses (jan–'+(mesesReal?PA_MESES_AB[mesesReal-1].toLowerCase():'—')+')</option>'+PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'" '+(i+1===mes?'selected':'')+'>'+n+'</option>';}).join('')+'</select></label>';
  var mesRef=mesesReal,restRef=d.restantes; // sempre o último Orçamento Realizado lançado (mesmo parcial)
  var html=paFiltroHTML(d.h,{anos:d.anos,acoes:'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\''+'comparativo'+'\')">ℹ️ Tutorial Informativo</button>'}).replace('<label>Conta',sel+'<label>Conta');
  html+=paInfoUltimo(d,ano,futuro?'<b>mês sem lançamentos</b>':'');
  function linha(cc){
    var p=d.prev[cc.id]||0,pm,rm,acum;
    if(total){pm=p/12*mesesReal;rm=paRealAte(d,cc.id,12);acum=rm;}
    else{pm=futuro?0:p/12;rm=futuro?0:((d.mes[cc.id]||{})[mes]||0);acum=paRealAte(d,cc.id,Math.min(mes,d.maxMes));}
    var pv=d.prov[cc.id]||0,totReal=paRealAte(d,cc.id,12)+pv,vr=rm-pm,sal=p-totReal;
    return {prev:p,pm:pm,rm:rm,vr:vr,prov:pv,totReal:totReal,saldoMes:restRef>0?sal/restRef:sal};
  }
  var tot={RECEITAS:{prev:0,real:0},DESPESAS:{prev:0,real:0}};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);tot[g.conta.tipo].prev+=l.pm;tot[g.conta.tipo].real+=l.rm;});});});
  html+=paKpisPrevReal(tot).replace(/Previsto R\$/g,(total?'Prev. acumulado':'Previsto mês')+' R$');
  html+=paTabelaHier(d,{
    cols:[{t:'Previsto Ano'},{t:total?'Total Prev. Meses':'Previsto Mês'},{t:'Realizado'},{t:'Variação R$'},{t:'Var %'},{t:'Status'},{t:'Provisão Prev.',cor:'var(--purple)'},{t:'Total Real + Prov',title:'Realizado acumulado até '+(mesRef?PA_MESES[mesRef-1]:'—')+' + Provisão Prevista'},{t:'Saldo Mensal Anual<br>pendente a Real.',title:'(Previsto Ano − Total Real + Prov) ÷ '+restRef+' meses restantes'}],
    campos:['prev','pm','rm','vr','prov','totReal','saldoMes'],linha:linha,
    celulas:function(l,tipo,nivel){
      var pct=l.pm!==0?(l.vr/l.pm)*100:null,cor=paCorVar(l.vr,tipo);
      return paCelula(paBRL(l.prev))+paCelula(paBRL(l.pm),'var(--muted2)')+paCelula(paBRL(l.rm))+paCelula(l.vr?(l.vr>0?'+':'')+paBRL(l.vr):'—',cor,500)+paCelula(paPct(pct),cor,500)+
        '<td style="text-align:center">'+paBadgeStatus(paStatusMensal(pct,l.vr,tipo))+'</td>'+paCelula(l.prov!==0?paBRL(l.prov):'—',paCorProvisao(l.prov),500)+paCelula(paBRL(l.totReal),'',600)+paCelula(paBRL(l.saldoMes),'var(--muted2)');
    }
  });
  html+='<p class="pa-info" style="margin-top:10px">Status: <b>OK</b> dentro de 10% · <b>Atenção</b> desvio desfavorável de 10% a 30% · <b>Crítico</b> acima de 30%. Receita abaixo do previsto e despesa acima do previsto são desfavoráveis.</p>';
  document.getElementById('pa-root').innerHTML=html;
}

// ─── 6) VISÃO TRIMESTRAL ACUMULADA ───────────────────────────────────
async function paVisaoTrimestral(){
  var ano=paEstado.ano,d=await paDadosAno(ano);
  if(!paEstado.trim)paEstado.trim=Math.min(4,Math.max(1,Math.ceil((d.ultimo||1)/3)));
  var t=paEstado.trim,meses=[t*3-2,t*3-1,t*3],fimTri=t*3,rot='até o '+t+'ºT';
  // meses com Orçamento Realizado até o fim do trimestre (ex.: 4ºT com último mês = Outubro → 10)
  var divMedia=Math.min(fimTri,d.ultimo||0);
  var seg='<div class="pa-toggle" role="group" aria-label="Trimestre">'+[1,2,3,4].map(function(i){return '<button class="'+(i===t?'on':'')+'" onclick="paEstado.trim='+i+';navigatePlanejamento(\'trimestral\')">'+i+'ºT</button>';}).join('')+'</div>';
  var html=paFiltroHTML(d.h,{anos:d.anos,acoes:seg+'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'trimestral\')">ℹ️ Tutorial Informativo</button>'});
  function linha(cc){
    var p=d.prev[cc.id]||0,mm=d.mes[cc.id]||{},m1=mm[meses[0]]||0,m2=mm[meses[1]]||0,m3=mm[meses[2]]||0,acum=paRealAte(d,cc.id,fimTri);
    return {prev:p,pm:p/12,prevAte:p/12*fimTri,m1:m1,m2:m2,m3:m3,prevTri:p/12*3,tri:m1+m2+m3,acum:acum,media:divMedia>0?acum/divMedia:0};
  }
  var tot={RECEITAS:{prev:0,real:0},DESPESAS:{prev:0,real:0}};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);tot[g.conta.tipo].prev+=l.prevAte;tot[g.conta.tipo].real+=l.acum;});});});
  var res={prev:tot.RECEITAS.prev-tot.DESPESAS.prev,real:tot.RECEITAS.real-tot.DESPESAS.real};
  html+='<div class="pa-kpis pa-kpis-mini">'+
    paKpi('Total Receitas '+rot,'Prev. '+paBRL(tot.RECEITAS.prev),'Real. '+paBRL(tot.RECEITAS.real),'var(--green)')+
    paKpi('Total Despesas '+rot,'Prev. '+paBRL(tot.DESPESAS.prev),'Real. '+paBRL(tot.DESPESAS.real),'var(--red)')+
    paKpi('Resultado (Receita − Despesa) '+rot,'Prev. '+paBRL(res.prev),'Real. '+paBRL(res.real),res.real>=0?'var(--blue)':'var(--red)')+
  '</div>';
  html+=paTabelaHier(d,{
    classe:'pa-compacta pa-estreita',
    cols:[{t:'Prev.<br>Ano'},{t:'Prev.<br>Mês'}].concat(meses.map(function(m){return {t:PA_MESES_AB[m-1]};})).concat([
      {t:'Prev.<br>Tri',title:'Previsto do trimestre = Prev. Mês × 3 — compare com o Total Trimestral'},
      {t:'Total<br>Trimestral',title:'Soma dos 3 meses exibidos'},
      {t:'Total Real.<br>'+rot,title:'Realizado de janeiro até o fim do '+t+'º trimestre'},
      {t:'Média Mensal<br>Realizada Acum.',title:'Total Real. '+rot+' ÷ '+divMedia+' meses com Orçamento Realizado — compare com o Prev. Mês'}]),
    campos:['prev','pm','prevAte','m1','m2','m3','prevTri','tri','acum','media'],linha:linha,
    celulas:function(l,tipo){
      var ruim=divMedia>0&&l.pm!==0&&(tipo==='RECEITAS'?l.media<l.pm:l.media>l.pm);
      var corMedia=divMedia===0||!l.media?'var(--muted)':(ruim?'var(--red)':'var(--green)');
      // Total Trimestral vs Prev. Tri: só colore quando o trimestre já tem Orçamento Realizado
      var corTri=(d.ultimo||0)<meses[0]||(l.prevTri===0&&!l.tri)?'':((tipo==='RECEITAS'?l.tri<l.prevTri:l.tri>l.prevTri)?'var(--red)':'var(--green)');
      return paCelula(paValor(l.prev))+paCelula(paValor(l.pm),'var(--muted2)')+[l.m1,l.m2,l.m3].map(function(v){return paCelula(v?paValor(v):'—',v?'':'var(--muted)');}).join('')+
        paCelula(paValor(l.prevTri),'var(--muted2)')+paCelula(paValor(l.tri),corTri,600)+paCelula(paValor(l.acum),'',600)+paCelula(divMedia>0?paValor(l.media):'—',corMedia,600);
    }
  });
  document.getElementById('pa-root').innerHTML=html;
}

// ─── 7) VISÃO ANUAL ACUMULADA ────────────────────────────────────────
async function paVisaoAnual(){
  var ano=paEstado.ano,d=await paDadosAno(ano);
  var html=paFiltroHTML(d.h,{anos:d.anos,acoes:'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\''+'anual'+'\')">ℹ️ Tutorial Informativo</button>'});
  html+=paInfoUltimo(d,ano);
  // Tributos do ano renegociados em parcelamento: fora do resultado de caixa (aviso informativo, não entra no saldo)
  try{
    var dv=await sb.get('cda_pa_divida_parcelada','ano_competencia=eq.'+ano+'&select=descricao,valor_original');
    var totDv=(dv||[]).reduce(function(t,x){return t+(+x.valor_original||0);},0);
    if(totDv)html+='<div class="pa-info" style="margin-top:-4px" title="'+paEsc((dv||[]).map(function(x){return x.descricao+': '+paBRL(x.valor_original);}).join(' · '))+'">ℹ️ Tributos de '+ano+' parcelados (fora do resultado de caixa): <b>'+paBRL(totDv)+'</b></div>';
  }catch(eDv){console.warn('[Planejamento] dívidas parceladas',eDv);}
  function linha(cc){var p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,12),pv=d.prov[cc.id]||0,sal=p-re-pv;return {prev:p,real:re,prov:pv,realProv:re+pv,saldo:sal,saldoMes:paSaldoMensal(d,sal)};}
  var tot={RECEITAS:{prev:0,real:0},DESPESAS:{prev:0,real:0}};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);tot[g.conta.tipo].prev+=l.prev;tot[g.conta.tipo].real+=l.real;});});});
  html+=paKpisPrevReal(tot,null,true);
  html+=paTabelaHier(d,{
    classe:'pa-compacta pa-estreita',
    cols:[{t:'Prev.<br>Anual'},{t:'Total<br>Real.'},{t:'Provisão<br>Prev.',cor:'var(--purple)'},{t:'Total Real.<br>com Prov.',title:'Total Real. + Provisão Prev.'},{t:'% Exec.<br>c/ Prov.',title:'Total Real. com Prov. ÷ Prev. Anual'},{t:'Saldo Total<br>a Real.',title:'Prev. Anual − Total Real. com Prov.'},{t:'Saldo Mensal Anual<br>pendente a Real.',title:'Saldo Total ÷ '+d.restantes+' meses'}],
    campos:['prev','real','prov','realProv','saldo','saldoMes'],linha:linha,
    celulas:function(l,tipo){
      var pct=l.prev!==0?l.realProv/l.prev*100:null,w=pct===null?0:Math.min(100,Math.max(0,pct));
      var corBar=pct===null?'var(--muted)':(tipo==='RECEITAS'?(pct>=100?'var(--green)':'var(--gold)'):(pct>100?'var(--red)':'var(--green)'));
      return paCelula(paValor(l.prev))+paCelula(paValor(l.real),'',600)+paCelula(l.prov!==0?paValor(l.prov):'—',paCorProvisao(l.prov),500)+paCelula(paValor(l.realProv),'',600)+
        '<td>'+(pct===null?'—':pct.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%')+'<span class="pa-bar"><i style="width:'+w+'%;background:'+corBar+'"></i></span></td>'+
        paCelula(paValor(l.saldo),paCorSaldo(l.saldo,tipo),600)+paCelula(paValor(l.saldoMes),'var(--muted2)');
    }
  });
  document.getElementById('pa-root').innerHTML=html;
}

// ─── 8) COMPARATIVO DE METAS ─────────────────────────────────────────
function paStatusMetas(desvio,tipo){
  if(desvio===null)return 'Sem Dados';
  var ruim=tipo==='RECEITAS'?desvio<0:desvio>0;
  if(!ruim)return 'OK';
  var a=Math.abs(desvio);if(a===0)return 'Sem Dados';if(a<=10)return 'Atenção';if(a<=20)return 'Crítico';return 'Intervenção';
}
async function paComparativoMetas(){
  var ano=paEstado.ano,d=await paDadosAno(ano);
  if(!paEstado.statusMeta)paEstado.statusMeta='Todos';
  var sel='<label>Status<select onchange="paEstado.statusMeta=this.value;navigatePlanejamento(\'metas\')">'+['Todos','OK','Sem Dados','Atenção','Crítico','Intervenção'].map(function(s){return '<option '+(s===paEstado.statusMeta?'selected':'')+'>'+s+'</option>';}).join('')+'</select></label>';
  var html=paFiltroHTML(d.h,{anos:d.anos,acoes:'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\''+'metas'+'\')">ℹ️ Tutorial Informativo</button>'}).replace('<div class="pa-toggle"',sel+'<div class="pa-toggle"');
  var mPass=d.ultimo||0,mRest=d.restantes;
  html+=paInfoUltimo(d,ano);
  function linha(cc){
    var p=d.prev[cc.id]||0,pm=p/12,re=paRealAte(d,cc.id,12),pv=d.prov[cc.id]||0,sal=p-re-pv;
    var com=mPass,sem=mRest,pa=pm*com; // regra única: meses até o último Orçamento Realizado (todos os centros)
    var proj=sem>0?sal/sem:0;
    return {prev:p,pm:pm,real:re,prov:pv,realProv:re+pv,saldo:sal,prevAcum:pa,com:com,projMes:proj,projAno:re+proj*sem};
  }
  function agregar(linhas,tipo){
    var t=paSomaLinhas(linhas,['prev','pm','real','prov','realProv','saldo','projMes','projAno']);
    t.com=mPass;t.prevAcum=t.pm*t.com;return t;
  }
  var filtro=paEstado.statusMeta;
  function passa(l,tipo){var dv=l.prevAcum!==0?(l.realProv-l.prevAcum)/l.prevAcum*100:null;return filtro==='Todos'||paStatusMetas(dv,tipo)===filtro;}
  var totT={RECEITAS:{prev:0,real:0,proj:0},DESPESAS:{prev:0,real:0,proj:0}};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(s){s.centros.forEach(function(cc){var l=linha(cc);totT[g.conta.tipo].prev+=l.prev;totT[g.conta.tipo].real+=l.real;totT[g.conta.tipo].proj+=l.projAno;});});});
  html+='<div class="pa-kpis pa-kpis-mini">'+
    paKpi('Total Receitas','Prev. '+paBRL(totT.RECEITAS.prev),'Real. '+paBRL(totT.RECEITAS.real)+' · Proj. '+paBRL(totT.RECEITAS.proj),'var(--green)')+
    paKpi('Total Despesas','Prev. '+paBRL(totT.DESPESAS.prev),'Real. '+paBRL(totT.DESPESAS.real)+' · Proj. '+paBRL(totT.DESPESAS.proj),'var(--red)')+
    paKpi('Resultado Líquido','Prev. '+paBRL(totT.RECEITAS.prev-totT.DESPESAS.prev),'Real. '+paBRL(totT.RECEITAS.real-totT.DESPESAS.real)+' · Proj. '+paBRL(totT.RECEITAS.proj-totT.DESPESAS.proj),'var(--blue)')+'</div>';
  // Com filtro de status, subcontas/contas somam só os centros que passam
  var dFiltrado=d;
  if(filtro!=='Todos'){
    dFiltrado=Object.assign({},d,{h:Object.assign({},d.h,{contas:d.h.contas.map(function(c){
      return Object.assign({},c,{subcontas:c.subcontas.map(function(s){return Object.assign({},s,{centros:s.centros.filter(function(cc){return passa(linha(cc),c.tipo);})});})});
    })})});
  }
  html+=paTabelaHier(dFiltrado,{
    classe:'pa-compacta pa-estreita',
    cols:[{t:'Prev.<br>Ano'},{t:'Prev.<br>Mês'},{t:'Total<br>Real.',title:'Soma dos meses realizados no ano (sem provisão)'},{t:'Provisão<br>Prev.',cor:'var(--purple)'},{t:'Total Real.<br>com Prov.',title:'Total Real. + Provisão Prev.'},{t:'Saldo<br>a Real.',title:'Prev. Ano − Total Real. com Prov.'},{t:'% Exec.<br>c/ Prov.',title:'Total Real. com Prov. ÷ Prev. Ano'},{t:'% Desvio<br>c/ Prov.',title:'(Total Real. com Prov. − Prev. Mês × meses realizados) ÷ (Prev. Mês × meses realizados)'},{t:'Status'},{t:'Proj.<br>Mensal'},{t:'Proj.<br>Anual'}],
    linha:linha,agregar:agregar,
    celulas:function(l,tipo){
      var exe=l.prev!==0?(l.real+l.prov)/l.prev*100:null,dv=l.prevAcum!==0?(l.realProv-l.prevAcum)/l.prevAcum*100:null;
      var ruim=dv===null||dv===0?null:(tipo==='RECEITAS'?dv<0:dv>0);
      var cor=ruim===null?'var(--muted2)':(ruim?'var(--red)':'var(--green)');
      return paCelula(paBRL(l.prev))+paCelula(paBRL(l.pm),'var(--muted2)')+paCelula(paBRL(l.real),'',600)+paCelula(l.prov!==0?paBRL(l.prov):'—',paCorProvisao(l.prov),500)+paCelula(paBRL(l.realProv),'',600)+
        paCelula(paBRL(l.saldo),cor,600)+paCelula(exe===null?'—':exe.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%')+paCelula(paPct(dv),cor,600)+
        '<td style="text-align:center">'+paBadgeStatus(paStatusMetas(dv,tipo))+'</td>'+paCelula(paBRL(l.projMes),'var(--muted2)')+paCelula(paBRL(l.projAno));
    }
  });
  html+='<p class="pa-info" style="margin-top:10px">Status: desvio favorável = <b>OK</b> · desfavorável até 10% = <b>Atenção</b> · 10% a 20% = <b>Crítico</b> · acima de 20% = <b>Intervenção</b> · sem previsto acumulado = <b>Sem Dados</b>.</p>';
  document.getElementById('pa-root').innerHTML=html;
}

// ─── 10) ANÁLISES ESTRATÉGICAS · ESTRUTURA DE CUSTOS FIXOS ───────────
// Fixos e financeiros medidos contra a RECEITA TOTAL (não por canal): % sobre a
// Receita Prevista (planejamento) e sobre a Receita Realizada (acompanhamento),
// com referência de mercado e meta interna editáveis (cda_pa_meta_estrutura).
async function paMetasEstrutura(ano){
  var rows=await sb.get('cda_pa_meta_estrutura','ano=lte.'+ano+'&order=ano.desc');
  var m={},anoBase=null;
  rows.forEach(function(r){if(anoBase===null)anoBase=r.ano;if(r.ano===anoBase)m[r.chave]={marca:r.pct_marca_comum===null||r.pct_marca_comum===undefined?null:Number(r.pct_marca_comum),motivo:r.motivo_diferenca||null,mercado:r.pct_mercado===null?null:Number(r.pct_mercado),meta:r.pct_meta===null?null:Number(r.pct_meta),valor:r.valor_mensal===null||r.valor_mensal===undefined?null:Number(r.valor_mensal),fonte:r.fonte||null};});
  return {m:m,anoBase:anoBase};
}
// Mercado da empresa = SOMA dos centros (27/10/2026 — sem totais gravados):
// fixos = Σ Mercado dos centros fixos; margem = 100 − (Σ variáveis + custo ideal da Produção pelo Mix)
function paMercadoSomado(d,metas){
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  var MIX=paCalcMix(d,metas),v=0,f=0,mv=0,mf=0,temV=false,temF=false;
  paGruposCartoes(d.h).forEach(function(g){if(g.conta.tipo==='RECEITAS')return;g.subcontas.forEach(function(gs){gs.centros.forEach(function(cc){
    var mt=metas['cc:'+cc.id]||{},vari=paNaturezaCentro(cc)==='variavel';
    if(tem(mt.marca)){if(vari)mv+=mt.marca;else mf+=mt.marca;}
    if(vari&&paEhProducao(gs.sub))return;
    if(!tem(mt.mercado))return;
    if(vari){v+=mt.mercado;temV=true;}else{f+=mt.mercado;temF=true;}
  });});});
  if(tem(MIX.idealReal)){v+=MIX.idealReal;temV=true;}
  var mc=metas.mc_empresa||{},fx=metas.fixo_empresa||{};
  metas.mc_empresa={mercado:temV?100-v:null,meta:tem(mc.meta)?mc.meta:null,calc:true};
  metas.fixo_empresa={mercado:temF?f:null,meta:tem(fx.meta)?fx.meta:null,calc:true};
  metas._marca={vari:mv,fix:mf,lucro:100-mv-mf,minimo:tem((metas.lucro_minimo_marca||{}).mercado)?metas.lucro_minimo_marca.mercado:null};
  return metas;
}
async function paSalvarMetaEstrutura(inp,chave,campo){
  if(!paPodeEditar())return;
  var bruto=String(inp.value).trim(),n=bruto===''?null:paParseDigitado(bruto);
  if(campo==='valor'){if(n!==null&&!(n>=0)){showToast('Informe um valor em R$ maior ou igual a zero.','error');return;}}
  else if(n!==null&&(!isFinite(n)||n<0||n>100)){showToast('Informe um percentual entre 0 e 100.','error');return;}
  var atual=(paCache.metasEstr&&paCache.metasEstr[chave])||{};
  var valor=atual.valor===undefined?null:atual.valor;
  if(campo==='valor')valor=n;
  if(campo==='metapct'){if(!(paCache.recMesEstr>0)){showToast('Sem receita base para converter o %.','error');return;}valor=n===null?null:Math.round(n/100*paCache.recMesEstr*100)/100;}
  if(atual.calc&&campo==='mercado'){showToast('Este Mercado é a soma dos centros — altere o Mercado de cada centro.','error');return;}
  var linha={ano:paEstado.ano,chave:chave,pct_mercado:campo==='mercado'?n:(atual.calc||atual.mercado===undefined?null:atual.mercado),pct_meta:campo==='meta'?n:(atual.meta===undefined?null:atual.meta),valor_mensal:valor,fonte:atual.fonte||null,atualizado_por:(window.cu&&cu.email)||null,atualizado_em:new Date().toISOString()};
  try{await paUpsert('cda_pa_meta_estrutura','ano,chave',[linha]);showToast('Meta salva','success');navigatePlanejamento(paEstado.page);}
  catch(e){showToast(paMsgErro(e,'Não foi possível salvar a meta.'),'error');}
}
// ─── Resultado anual (painel) e Referências da empresa — comuns à Estrutura e à Margem por Canal ─────
async function paCalcResultado(ano){
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano),sb.get('cda_pa_valor_vigente','order=ano_inicio.desc,mes_inicio.desc')]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m);paCache.vigentes=r[2];paCache.metasEstr=metas;
  var hojeD=new Date(),refMes=ano<hojeD.getFullYear()?12:(ano>hojeD.getFullYear()?1:hojeD.getMonth()+1),ult=d.ultimo||0;
  var R={ano:ano,ult:ult,periodo:ult?'jan–'+PA_MESES_AB[ult-1].toLowerCase():'—',rec:{prev:0,real:0,ultMes:0},vari:{prev:0,real:0},fix:{prev:0,real:0,base:0,merc:0,temMerc:false},ocup:0,nAlertas:0,metas:metas};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(gs){gs.centros.forEach(function(cc){
    var p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,ult),mm=d.mes[cc.id]||{};
    if(g.conta.tipo==='RECEITAS'){R.rec.prev+=p;R.rec.real+=re;R.rec.ultMes+=mm[ult]||0;return;}
    if(paNaturezaCentro(cc)==='variavel'){R.vari.prev+=p;R.vari.real+=re;return;}
    if(/^Predial - (Aluguel|Condom|IPTU|Energia)/i.test(cc.nome))R.ocup+=re;
    var vg=paVigenteAtual(cc.id,ano,refMes),cons=vg&&vg.tipo==='valor'?Number(vg.valor):null,mt=metas['cc:'+cc.id]||{};
    var ultimo=mm[ult]||0,ant3=0;for(var j=Math.max(1,ult-3);j<=ult-1;j++)ant3+=mm[j]||0;ant3=ult>1?ant3/Math.min(3,ult-1):0;
    if(ultimo>0&&ant3>0&&Math.abs(ultimo/ant3-1)>0.2&&!(vg&&vg.ano_inicio===ano&&vg.mes_inicio===ult))R.nAlertas++;
    R.fix.prev+=p;R.fix.real+=re;R.fix.base+=cons!==null?cons:(ult?re/ult:0);
    if(mt.mercado!==null&&mt.mercado!==undefined&&!isNaN(mt.mercado)){R.fix.merc+=Number(mt.mercado);R.fix.temMerc=true;}
  });});});
  var recAberto=(metas.receita_mes_aberto||{}).valor;
  R.recAberto=recAberto;R.simula=recAberto!==null&&recAberto!==undefined&&ult>0&&R.rec.ultMes===0;
  R.recBase=R.rec.real+(R.simula?Number(recAberto):0);R.recMes=ult?R.recBase/ult:0;
  R.mcMerc=(metas.mc_empresa||{}).mercado;R.mcMeta=(metas.mc_empresa||{}).meta;
  R.fxMerc=R.fix.temMerc?R.fix.merc:(metas.fixo_empresa||{}).mercado;R.fxAlvo=(metas.fixo_empresa||{}).mercado;R.fxMeta=(metas.fixo_empresa||{}).meta;
  paCache.recMesEstr=R.recMes;
  return R;
}
function paBarraResultado(R,selos){
  var simul=R.simula?' ('+PA_MESES_AB[R.ult-1].toLowerCase()+' hipotético '+paBRL(Number(R.recAberto))+')':'';
  return '<div class="pa-barra-res"><span>Base: <b>'+R.periodo+'</b> · Receita base <b>'+paBRL(R.recMes)+'/mês</b>'+simul+(selos||'')+'</span></div>';
}
async function paAbrirResultado(){
  var R=await paCalcResultado(paEstado.ano);
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';}
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  var m=R.recMes,ult=R.ult;
  var real={rec:m,vari:ult?R.vari.real/ult:0};real.mc=real.rec-real.vari;real.fix=R.fix.base;real.luc=real.mc-real.fix;
  var orc={rec:R.rec.prev/12,vari:R.vari.prev/12,fix:R.fix.prev/12};orc.mc=orc.rec-orc.vari;orc.luc=orc.mc-orc.fix;
  var merc=tem(R.mcMerc)&&tem(R.fxMerc)?{rec:m,vari:(100-R.mcMerc)/100*m,mc:R.mcMerc/100*m,fix:R.fxMerc/100*m}:null;if(merc)merc.luc=merc.mc-merc.fix;
  function cel(v,base,cor){if(v===null||v===undefined)return '<td>—</td>';var p=base?v/base*100:null;
    return '<td'+(cor?' style="color:'+cor+'"':'')+'>'+paValor(v)+'<small>'+fp(p)+'</small></td>';}
  // Resultado (margem, lucro): Realizado vermelho abaixo do mercado / verde no nível ou acima; Mercado em verde; Orçado vermelho se negativo
  // Diferença Mercado × Realizado = meta a perseguir (custos: reduzir; margem e lucro: aumentar)
  function dif(k,custo){
    if(!merc)return '<td>—</td>';
    if(k==='rec')return '<td></td>';
    var d=merc[k]-real[k],pp=m?d/m*100:0;
    if(Math.abs(d)<0.005)return '<td style="color:var(--green)">no mercado<small>&nbsp;</small></td>';
    var bom=custo?d>0:d<0; // já melhor que o mercado
    if(bom)return '<td style="color:var(--green)">dentro<small>'+paValor(Math.abs(d))+' de folga</small></td>';
    return '<td style="color:var(--gold2)"><b>'+(custo?'↓ reduzir ':'↑ aumentar ')+paValor(Math.abs(d))+'</b><small>'+(pp>0?'+':'−')+Math.abs(pp).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' p.p.</small></td>';
  }
  function linha(rot,exp,k,res){
    var cR=res&&merc?(real[k]/(real.rec||1)<merc[k]/(m||1)-0.0005?'var(--red)':'var(--green)'):(res&&real[k]<0?'var(--red)':'');
    return '<tr'+(res?' class="pa-res-tot"':'')+'><td class="pa-res-l">'+rot+'<small>'+exp+'</small></td>'+cel(orc[k],orc.rec,res&&orc[k]<0?'var(--red)':'')+cel(real[k],real.rec,cR)+(k==='rec'?'<td></td>':(merc?cel(merc[k],m,res?'var(--green)':''):'<td>—</td>'))+dif(k,k==='vari'||k==='fix')+'</tr>';}
  var html='<div class="modal-box pa-modal-res"><div class="modal-title">📊 Resultado anual '+R.ano+'</div>'+
    '<p class="pa-info" style="margin:4px 0 14px">Valores por mês, em R$ e em % da receita. O Mercado (ideal) usa a mesma receita base do Realizado — mostra como a mesma venda deveria se distribuir. Diferença = meta a perseguir. Realizado = '+R.periodo+(R.simula?' com '+PA_MESES_AB[ult-1].toLowerCase()+' hipotético de '+paBRL(Number(R.recAberto))+' (despesas do mês podem estar parciais)':'')+'; custos fixos pelo valor consolidado quando cadastrado, senão pela média.</p>'+
    '<table class="pa-res-tbl"><thead><tr><th>Linha do resultado</th><th>Orçado '+R.ano+'</th><th class="pa-res-r">Realizado</th><th class="pa-res-m">Mercado (ideal)</th><th class="pa-res-d">Diferença<br>Mercado × Realizado</th></tr></thead><tbody>'+
    linha('Receita base','Tudo o que entrou de vendas, em média por mês.','rec')+
    linha('(−) Custos variáveis','Gastos que sobem e descem com a venda: produção, comissões, eventos, anúncios, empréstimos.','vari')+
    linha('(=) Margem de contribuição','O que sobra de cada R$ 100 vendidos para pagar os custos fixos e dar lucro.','mc',true)+
    linha('(−) Custos fixos','Gastos que existem mesmo sem vender: pessoal, aluguel, condomínio, agência…','fix')+
    linha('(=) Lucro operacional','Margem − fixos. Negativo = a operação consome caixa.','luc',true)+
    '</tbody></table>';
  if(merc&&m){
    var pReal=real.luc/m*100,pMerc=merc.luc/m*100,gap=pMerc-pReal,gMc=R.mcMerc-real.mc/m*100,gFx=real.fix/m*100-R.fxMerc;
    html+='<div class="pa-res-concl">'+(gap>0.05?'<b>Para chegar ao lucro de mercado faltam '+fp(gap).replace('%',' p.p.')+' (≈ '+paBRL(merc.luc-real.luc)+'/mês):</b> '+fp(gMc).replace('%',' p.p.')+' vêm da margem e '+fp(gFx).replace('%',' p.p.')+' dos custos fixos.'+(gMc>gFx?' O maior ganho está em reduzir custos variáveis ou subir preço — veja a Margem por Canal.':' O maior ganho está nos custos fixos — veja o Plano de Redução de Custos › Fixos.'):'<b>O lucro realizado está no nível de mercado ou acima.</b>')+'</div>';
  }
  var mcP=m?real.mc/m:0;
  html+='<p class="pa-info" style="margin-top:10px">'+(mcP>0?'Ponto de equilíbrio com a margem atual ('+fp(mcP*100)+'): receita de ≈ <b>'+paBRL(real.fix/mcP)+'/mês</b> para cobrir '+paBRL(real.fix)+' de custos fixos.':'Margem atual negativa: não há ponto de equilíbrio.')+
    (R.ocup?' · Ocupação (aluguel + condomínio + IPTU + energia): <b>'+fp(R.ocup/R.recBase*100)+'</b> da receita — mercado 6% a 10%.':'')+
    ' · Mercado = soma das metas dos centros (Σ).</p>'+
    '<div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>';
  openModal(html);
}
async function paAbrirReferencias(){
  var R=await paCalcResultado(paEstado.ano),M=R.metas,podeEd=paPodeEditar(),adm=paIsAdmin();
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  function campo(chave,c,v,rot){
    if(c==='mercado'&&(chave==='mc_empresa'||chave==='fixo_empresa'))return '<b title="Soma do Mercado % dos centros (não é digitado)">'+(tem(v)?(Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—')+' Σ</b>';
    var trav=c==='mercado'&&!adm;
    if(!podeEd||trav)return '<b>'+(tem(v)?String(v).replace('.',',')+'%':'—')+(trav?' 🔒':'')+'</b>';
    return '<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="'+rot+'" value="'+(tem(v)?String(v).replace('.',','):'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\''+chave+'\',\''+c+'\')"> %';
  }
  var mc=M.mc_empresa||{},fx=M.fixo_empresa||{},ra=R.recAberto;
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">⚙ Referências da empresa — '+R.ano+'</div>'+
    '<p class="pa-info" style="margin:4px 0 14px">Parâmetros usados no Plano de Redução de Custos, na Margem por Canal e no Resultado anual. Mercado % e Marca comum só o administrador altera (🔒). Σ = soma dos centros, calculada (não é digitada).</p>'+
    '<div class="pa-ref-grid">'+
    '<div><b>Receita do mês em aberto (simulação)</b><small>Usada quando o último mês ainda não tem receita lançada.</small>R$ '+(podeEd?'<input class="pa-in" style="width:120px" inputmode="decimal" aria-label="Receita do mês em aberto" value="'+(tem(ra)?paValor(ra):'')+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\'receita_mes_aberto\',\'valor\')">':'<b>'+(tem(ra)?paValor(ra):'—')+'</b>')+'</div>'+
    '<div><b>Margem de contribuição</b><small>Mercado Σ = 100% − soma do Mercado dos centros variáveis (Produção pelo custo ideal do Mix).</small>Mercado '+campo('mc_empresa','mercado',mc.mercado,'Margem de contribuição — referência de mercado')+' · Meta '+campo('mc_empresa','meta',mc.meta,'Margem de contribuição — meta interna')+'</div>'+
    '<div><b>Custo ideal do produto (Mix de Vendas)</b><small>Meta da Ciclo: venda direta 30% do preço (padrão do setor ≈ 25%, markup 4×); atacado/B2B 50% do preço de atacado (markup 2×).</small>Venda direta '+campo('custo_ideal_direta','mercado',(M.custo_ideal_direta||{}).mercado,'Custo ideal venda direta — referência de mercado')+' · Atacado/B2B '+campo('custo_ideal_atacado','mercado',(M.custo_ideal_atacado||{}).mercado,'Custo ideal atacado — referência de mercado')+'</div>'+
    '<div><b>Custos fixos</b><small>Mercado Σ = soma do Mercado dos centros fixos.</small>Mercado '+campo('fixo_empresa','mercado',fx.mercado,'Custos fixos — referência de mercado')+' · Meta '+campo('fixo_empresa','meta',fx.meta,'Custos fixos — meta interna')+'</div>'+
    (function(){var mk=M._marca||{},minOk=!tem(mk.minimo)||mk.lucro>=mk.minimo-0.005,f2=function(v){return (Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';};
      return '<div><b>Marca comum (referência)</b><small>Marca saudável do mesmo porte, sem loja própria. Valores por centro de custo; aqui, a soma.</small>Variáveis <b>'+f2(mk.vari||0)+' Σ</b> · Fixos <b>'+f2(mk.fix||0)+' Σ</b> · Lucro <b style="color:'+(minOk?'var(--green)':'var(--red)')+'">'+f2(mk.lucro||0)+'</b>'+(tem(mk.minimo)?' <small style="display:inline">(mínimo '+campo('lucro_minimo_marca','mercado',mk.minimo,'Lucro mínimo da Marca comum')+(minOk?'':' — <b style="color:var(--red)">abaixo do mínimo: revise a Marca comum dos centros</b>')+')</small>':'')+'</div>';})()+
    '</div><div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>');
}

// ─── Mix de Vendas e Custo Ideal (Análises Estratégicas › Receitas) ─────
// Produção = subcontas "Produção Varejo" / "Produção Atacado" (custo do produto)
function paNumOu(v,padrao){return v===null||v===undefined||v===''||isNaN(v)?padrao:Number(v);}
function paEhProducao(s){return /^Produção (Varejo|Atacado)/i.test((s&&s.nome)||'');}
// Montagem Coleções (01/11/2026, Cardoso): soma na Produção; o ideal da Produção = custo ideal do Mix + meta de Montagem (Σ Mercado dos seus centros)
function paEhMontagem(s){return /^Montagem Cole/i.test((s&&s.nome)||'');}
function paEhProducaoTotal(s){return paEhProducao(s)||paEhMontagem(s);}
// Custo ideal do produto pelo mix: venda direta × custo_ideal_direta + atacado × custo_ideal_atacado
function paCalcMix(d,metas){
  var ult=d.ultimo||0,recMesTot={},canais=[],prod={prev:0,real:0,porMes:{}},mont={prev:0,real:0,porMes:{},meta:0,temMeta:false};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(gs){var s=gs.sub;
    if(g.conta.tipo==='RECEITAS'){
      var c={id:s.id,nome:s.nome,tipo:s.tipo_venda==='atacado'?'atacado':'direta',prev:0,mes:{}};
      gs.centros.forEach(function(cc){c.prev+=d.prev[cc.id]||0;var mm=d.mes[cc.id]||{};for(var m=1;m<=12;m++){if(mm[m]){c.mes[m]=(c.mes[m]||0)+mm[m];recMesTot[m]=(recMesTot[m]||0)+mm[m];}}});
      canais.push(c);
    }else if(paEhProducaoTotal(s)){
      var eM=paEhMontagem(s);
      gs.centros.forEach(function(cc){prod.prev+=d.prev[cc.id]||0;var mm=d.mes[cc.id]||{};for(var m=1;m<=12;m++)if(mm[m])prod.porMes[m]=(prod.porMes[m]||0)+mm[m];
        if(eM){mont.prev+=d.prev[cc.id]||0;for(var m2=1;m2<=12;m2++)if(mm[m2])mont.porMes[m2]=(mont.porMes[m2]||0)+mm[m2];var mt=(metas||{})['cc:'+cc.id]||{};if(mt.mercado!==null&&mt.mercado!==undefined&&!isNaN(mt.mercado)){mont.meta+=Number(mt.mercado);mont.temMeta=true;}}});
    }
  });});
  // Período = meses com receita fechada (até o último mês lançado)
  var ultRec=0;for(var m=1;m<=ult;m++)if((recMesTot[m]||0)>0)ultRec=m;
  var R={ult:ult,ultRec:ultRec,periodo:ultRec?'jan–'+PA_MESES_AB[ultRec-1].toLowerCase():'—',canais:canais,
    cd:paNumOu((metas.custo_ideal_direta||{}).mercado,25),ca:paNumOu((metas.custo_ideal_atacado||{}).mercado,50)};
  var T={prev:0,real:0},G={direta:{prev:0,real:0},atacado:{prev:0,real:0}};
  canais.forEach(function(c){c.real=0;for(var m=1;m<=ultRec;m++)c.real+=c.mes[m]||0;c.orcPer=c.prev*ultRec/12;T.prev+=c.prev;T.real+=c.real;G[c.tipo].prev+=c.prev;G[c.tipo].real+=c.real;});
  T.orcPer=T.prev*ultRec/12;G.direta.orcPer=G.direta.prev*ultRec/12;G.atacado.orcPer=G.atacado.prev*ultRec/12;
  R.T=T;R.G=G;
  // Participações (orçado e realizado) e custo ideal ponderado
  R.partOrc={direta:T.prev?G.direta.prev/T.prev*100:0,atacado:T.prev?G.atacado.prev/T.prev*100:0};
  R.partReal={direta:T.real?G.direta.real/T.real*100:0,atacado:T.real?G.atacado.real/T.real*100:0};
  R.idealOrc=R.partOrc.direta*R.cd/100+R.partOrc.atacado*R.ca/100;
  R.idealReal=R.partReal.direta*R.cd/100+R.partReal.atacado*R.ca/100;
  prod.real=0;for(var k=1;k<=ultRec;k++)prod.real+=prod.porMes[k]||0;prod.orcPer=prod.prev*ultRec/12;
  mont.real=0;for(var k2=1;k2<=ultRec;k2++)mont.real+=mont.porMes[k2]||0;mont.orcPer=mont.prev*ultRec/12;
  // idealOrc/idealReal = custo do produto (VJ + AT); *Tot = + meta de Montagem Coleções (comparação com a Produção total)
  R.mont=mont;R.idealOrcTot=R.idealOrc+mont.meta;R.idealRealTot=R.idealReal+mont.meta;
  R.prod=prod;R.prodPctOrc=T.orcPer?prod.orcPer/T.orcPer*100:null;R.prodPctReal=T.real?prod.real/T.real*100:null;
  return R;
}
async function paMixVendas(){
  var ano=paEstado.ano;
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano)]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m),podeEd=paPodeEditar(),adm=paIsAdmin();paCache.metasEstr=metas;
  var M=paCalcMix(d,metas),T=M.T,ult=M.ultRec,rest=Math.max(12-ult,0);
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function fpp(v){if(Math.abs(v)<0.005)v=0;return (v>0?'+':v<0?'−':'')+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' p.p.';}
  function saldo(v){return '<td style="color:'+(v>=0?'var(--green)':'var(--red)')+';font-weight:600">'+(v>0?'+':v<0?'−':'')+paValor(Math.abs(v))+'</td>';}
  function meta(c){if(!rest)return '<td class="pa-mut">—</td>';var f=c.prev-c.real;return f<=0.005?'<td style="color:var(--green)">atingido</td>':'<td style="font-weight:600">'+paValor(f/rest)+'</td>';}
  function selTipo(c){
    if(!adm)return c.tipo==='atacado'?'Atacado/B2B':'Direta';
    return '<select class="pa-in" style="width:auto;min-width:0;padding:2px 4px" aria-label="Tipo de venda de '+paEsc(c.nome)+'" onchange="paSalvarTipoVenda('+c.id+',this.value)"><option value="direta"'+(c.tipo==='direta'?' selected':'')+'>Direta</option><option value="atacado"'+(c.tipo==='atacado'?' selected':'')+'>Atacado/B2B</option></select>';
  }
  function linha(c,cls,nome,tipoHtml){
    var om=c.prev/12,rm=ult?c.real/ult:0,po=T.orcPer?c.orcPer/T.orcPer*100:null,pr=T.real?c.real/T.real*100:null;
    var corP=cls==='conta rec'||po===null||pr===null||Math.abs(pr-po)<0.005?'':(pr>po?'var(--green)':'var(--red)');
    return '<tr class="'+cls+'"><td>'+nome+'</td><td>'+tipoHtml+'</td>'+
      '<td>'+paValor(c.orcPer)+'</td><td class="pa-mut">'+fp(T.orcPer?c.orcPer/T.orcPer*100:null)+'</td>'+
      '<td class="pa-c-atual">'+paValor(c.real)+'</td><td class="pa-c-atual'+(corP?'':' pa-mut')+'"'+(corP?' style="color:'+corP+';font-weight:600" title="Participação realizada '+(pr>po?'maior':'menor')+' que a orçada ('+fp(po)+')"':'')+'>'+fp(pr)+'</td>'+
      '<td>'+paValor(om)+'</td><td class="pa-c-atual">'+paValor(rm)+'</td>'+saldo(rm-om)+meta(c)+'</tr>';
  }
  var acoes='<button class="btn btn-ghost btn-sm" onclick="paAbrirResultado()">📊 Resultado anual</button>'+(podeEd?'<button class="btn btn-ghost btn-sm" onclick="paAbrirReferencias()">⚙ Referências</button>':'')+
    '<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'mix\')">ℹ️ Tutorial Informativo</button>';
  var html='<div class="pa-filtros"><label>Ano<select onchange="paEstado.ano=+this.value;navigatePlanejamento(paEstado.page)">'+d.anos.map(function(a){return '<option '+(a===paEstado.ano?'selected':'')+'>'+a+'</option>';}).join('')+'</select></label><div class="pa-acoes">'+acoes+'</div></div>';
  html+='<div class="pa-barra-res"><span>Período: <b>'+M.periodo+'</b> ('+ult+' '+(ult===1?'mês':'meses')+' com receita fechada) · Orçado do período = orçamento anual × '+ult+'/12 · Restam <b>'+rest+'</b> '+(rest===1?'mês':'meses')+' no exercício</span></div>';
  html+='<h3 class="pa-h3">1. Mix de vendas por canal</h3>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-estreita pa-reguas"><thead><tr><th>Canal</th><th style="text-align:left">Tipo</th>'+
    '<th title="Orçamento anual × meses do período ÷ 12">Orçado<br>'+M.periodo+'</th><th>Part.</th><th class="pa-c-atual">Realizado<br>'+M.periodo+'</th><th class="pa-c-atual">Part.</th>'+
    '<th title="Orçamento anual ÷ 12">Orçado Mês</th><th class="pa-c-atual" title="Realizado do período ÷ meses">Realizado Mês</th><th title="Realizado Mês − Orçado Mês">Saldo Mês<br>(Real − Orç)</th>'+
    '<th title="(Orçamento anual − Realizado do período) ÷ meses restantes: quanto vender por mês para fechar o orçamento do ano">Meta Mês até<br>Fim Exerc.</th></tr></thead><tbody>';
  ['direta','atacado'].forEach(function(tp){
    var cs=M.canais.filter(function(c){return c.tipo===tp&&(c.prev||c.real);}).sort(function(a,b){return b.real-a.real;});
    cs.forEach(function(c){html+=linha(c,'cc',paEsc(c.nome),selTipo(c));});
    html+=linha(M.G[tp],'sub','Subtotal '+(tp==='direta'?'Venda direta':'Atacado / B2B'),'');
  });
  html+=linha(T,'conta rec','TOTAL RECEITA','');
  html+='</tbody></table></div>';
  // Bloco 2: alvo ideal da Produção
  var P=M.prod,difOrc=M.prodPctOrc-M.idealOrcTot,difReal=M.prodPctReal-M.idealRealTot,excesso=P.real-M.idealRealTot/100*T.real;
  html+='<h3 class="pa-h3">2. Custo ideal da Produção pelo mix</h3>';
  html+='<div class="pa-tbl-wrap" style="max-width:900px"><table class="pa-tbl pa-compacta"><thead><tr><th>Referência (meta da Ciclo)</th><th>Custo ideal</th><th title="Se o mix de vendas saísse como orçado: qual seria o custo ideal do produto, comparado ao custo de produção que foi orçado. Mostra se o orçamento já nasceu acima do ideal.">No orçamento<br><span style="font-weight:400;text-transform:none">o que planejamos</span></th><th class="pa-c-atual" title="Com o mix de vendas que de fato aconteceu: qual seria o custo ideal do produto, comparado ao custo de produção realizado. Mostra onde estamos hoje.">No realizado<br><span style="font-weight:400;text-transform:none">o que aconteceu</span></th></tr></thead><tbody>'+
    '<tr class="cc"><td>Venda direta × custo ideal</td><td>'+fp(M.cd)+' do preço'+(adm?'':' 🔒')+'</td><td>'+fp(M.partOrc.direta)+' × '+fp(M.cd)+' = <b>'+fp(M.partOrc.direta*M.cd/100)+'</b></td><td class="pa-c-atual">'+fp(M.partReal.direta)+' × '+fp(M.cd)+' = <b>'+fp(M.partReal.direta*M.cd/100)+'</b></td></tr>'+
    '<tr class="cc"><td>Atacado / B2B × custo ideal</td><td>'+fp(M.ca)+' do preço'+(adm?'':' 🔒')+'</td><td>'+fp(M.partOrc.atacado)+' × '+fp(M.ca)+' = <b>'+fp(M.partOrc.atacado*M.ca/100)+'</b></td><td class="pa-c-atual">'+fp(M.partReal.atacado)+' × '+fp(M.ca)+' = <b>'+fp(M.partReal.atacado*M.ca/100)+'</b></td></tr>'+
    '<tr class="sub"><td>Custo ideal do produto (Varejo + Atacado ÷ receita)</td><td></td><td><b>'+fp(M.idealOrc)+'</b></td><td class="pa-c-atual"><b>'+fp(M.idealReal)+'</b></td></tr>'+
    '<tr class="cc"><td>(+) Montagem Coleções — meta (Σ Mercado dos centros)</td><td>'+fp(M.mont.meta)+' da receita</td><td>'+fp(M.mont.meta)+'</td><td class="pa-c-atual">'+fp(M.mont.meta)+'</td></tr>'+
    '<tr class="sub"><td>Custo ideal pelo mix (produto + Montagem)</td><td></td><td><b>'+fp(M.idealOrcTot)+'</b></td><td class="pa-c-atual"><b>'+fp(M.idealRealTot)+'</b></td></tr>'+
    '<tr class="cc"><td>Custo de produção (Varejo + Atacado + Montagem Coleções) no período<br><span class="pa-orig">Montagem: '+paValor(M.mont.orcPer)+' orçado · '+paValor(M.mont.real)+' realizado</span></td><td></td><td>'+paValor(P.orcPer)+'</td><td class="pa-c-atual">'+paValor(P.real)+'</td></tr>'+
    '<tr class="cc"><td>÷ Receita do período</td><td></td><td>'+fp(M.prodPctOrc)+'</td><td class="pa-c-atual">'+fp(M.prodPctReal)+'</td></tr>'+
    '<tr class="conta '+(difReal>0?'desp':'rec')+'"><td>'+(difReal>0?'Acima do ideal':'Dentro do ideal')+'</td><td></td><td>'+fpp(difOrc)+'</td><td>'+fpp(difReal)+(ult?'<br><span class="pa-orig">'+(excesso>0?'≈ reduzir ':'folga ')+paBRL(Math.abs(excesso)/ult)+'/mês</span>':'')+'</td></tr>'+
    '</tbody></table></div>';
  html+='<p class="pa-info" style="margin-top:10px">Tipo do canal: <b>Direta</b> = consumidor final (inclui Revendas, comissionadas como vendedores e artistas) · <b>Atacado/B2B</b> = Private Label. '+(adm?'Altere o tipo na coluna Tipo; os % de custo ideal ficam em ⚙ Referências.':'Tipo e % de custo ideal: só o administrador altera.')+' O custo ideal do produto também é o Mercado da Produção (Varejo + Atacado) no Plano de Redução de Custos › Variáveis; Montagem Coleções mantém o Mercado de cada centro. Período só com meses de receita fechada (a receita hipotética do mês em aberto não entra, porque não se divide por canal).</p>';
  document.getElementById('pa-root').innerHTML=html;
}
async function paSalvarTipoVenda(id,tipo){
  try{await sb.patch('cda_pa_subconta',id,{tipo_venda:tipo});await paCarregarHierarquia(true);showToast('Tipo de venda atualizado','success');navigatePlanejamento(paEstado.page);}
  catch(e){showToast(paMsgErro(e,'Não foi possível salvar o tipo de venda.'),'error');}
}

// ─── Saldo de Compras de Produção (Análises Estratégicas › Despesas) ─────
// Quanto ainda comprar de Produção (Varejo + Atacado) até o fim do exercício, sem estourar
// o orçamento nem o custo ideal do Mix, descontando as Provisões já comprometidas.
// Cálculo do Saldo de Compras (compartilhado entre Saldo de Compras Anual R$ e Peças — 02/11/2026)
function paCalcSaldoCompras(d,metas,M){
  var T=M.T,restRec=Math.max(12-M.ultRec,0);
  // Produção por tipo de custo (VJ + AT somados) + Montagem Coleções (cada centro com a sua meta)
  var tipos={},ordemT=[],Tot={prev:0,real:0,prov:0},realProduto=0;
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(gs){if(!paEhProducaoTotal(gs.sub))return;var eM=paEhMontagem(gs.sub);gs.centros.forEach(function(cc){
    var nomeT=eM?cc.nome:cc.nome.replace(/^(VJ|AT)\s*-\s*/i,''),k=(eM?'mc:':'')+paNorm(nomeT),p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,12),pv=d.prov[cc.id]||0;
    if(!tipos[k]){tipos[k]={nome:nomeT,prev:0,real:0,prov:0,orig:[],ids:[],mont:eM};ordemT.push(k);}
    var t=tipos[k];t.ids.push(cc.id);t.prev+=p;t.real+=re;t.prov+=pv;var o=eM?'Montagem':(/^AT/i.test(cc.nome)?'AT':(/^VJ/i.test(cc.nome)?'VJ':''));if(o&&(eM||p||re||pv)&&t.orig.indexOf(o)<0)t.orig.push(o);
    Tot.prev+=p;Tot.real+=re;Tot.prov+=pv;if(!eM)realProduto+=re;
  });});});
  // Ideal de cada tipo (% da receita): produto = custo ideal do Mix × peso no custo do produto; Montagem = Mercado do centro
  ordemT.forEach(function(k){var t=tipos[k];
    if(t.mont){var mk=null;t.ids.forEach(function(id){var x=(metas['cc:'+id]||{}).mercado;if(x!==null&&x!==undefined&&!isNaN(x))mk=(mk||0)+Number(x);});t.idealPct=mk||0;}
    else t.idealPct=realProduto?M.idealReal*t.real/realProduto:0;});
  Tot.idealPct=M.idealRealTot;
  // Receita projetada do ano e teto ideal de produção — 11/11/2026 (Cardoso): o ideal usa a receita PROJETADA
  // (realizado + orçado mensal × meses restantes), mais conservadora; a tela mostra o Saldo receita = Previsto − Realizado só como informação
  var recOrc=T.real+T.prev*restRec/12;
  var tetoOrc=M.idealRealTot/100*recOrc;
  function calc(o){
    o.saldoOrc=o.prev-o.real-o.prov;
    o.saldoIdO=o.idealPct/100*recOrc-o.real-o.prov;
    o.podeO=Math.min(o.saldoOrc,o.saldoIdO);return o;
  }
  calc(Tot);
  ordemT.forEach(function(k){calc(tipos[k]);});
  // Custo do produto (Varejo + Atacado, sem Montagem): base do cálculo de peças
  var Prod={prev:0,real:0,prov:0,idealPct:M.idealReal};ordemT.forEach(function(k){var t=tipos[k];if(t.mont)return;Prod.prev+=t.prev;Prod.real+=t.real;Prod.prov+=t.prov;});calc(Prod);
  return {tipos:tipos,ordemT:ordemT,Tot:Tot,Prod:Prod,realProduto:realProduto,recOrc:recOrc,tetoOrc:tetoOrc,restRec:restRec};
}
async function paSaldoCompras(){
  var ano=paEstado.ano;
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano)]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m),podeEd=paPodeEditar();paCache.metasEstr=metas;
  var M=paCalcMix(d,metas),T=M.T,ultRec=M.ultRec,ultDesp=d.ultimo||0,restRec=Math.max(12-ultRec,0),restCompra=Math.max(12-ultDesp,0);
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function fpp(v){if(Math.abs(v)<0.005)v=0;return (v>0?'+':v<0?'−':'')+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' p.p.';}
  var perDesp=ultDesp?'jan–'+PA_MESES_AB[ultDesp-1].toLowerCase():'—';
  var SC=paCalcSaldoCompras(d,metas,M),tipos=SC.tipos,ordemT=SC.ordemT,Tot=SC.Tot,realProduto=SC.realProduto,recOrc=SC.recOrc,tetoOrc=SC.tetoOrc;
  // Contexto para a janela 🧮 Fórmula do Saldo Ideal (02/11/2026): números calculados na hora, os mesmos da tela
  paCache.comprasCalc={M:M,T:T,recOrc:recOrc,restRec:restRec,restCompra:restCompra,tetoOrc:tetoOrc,Tot:Tot,tipos:tipos,realProduto:realProduto,perDesp:perDesp,ano:ano};
  function cel(v,forte){return '<td style="color:'+(v<-0.005?'var(--red)':'')+';'+(forte?'font-weight:700':'')+'">'+(v<-0.005?'−'+paValor(-v):paValor(v))+'</td>';}
  function pode(v,cls,chave){
    var bt=chave?' <button class="pa-btn-formula" title="🧮 Fórmula do Saldo Ideal — ver o cálculo passo a passo" onclick="paFormulaSaldo(\''+chave+'\')">🧮</button>':'';
    if(v<=0.005)return '<td class="'+cls+'" style="color:var(--red);font-weight:700;white-space:nowrap">já excedido'+bt+'<br><span class="pa-orig">'+paValor(Math.abs(v))+'</span></td>';
    return '<td class="'+cls+'" style="font-weight:700;color:var(--green);white-space:nowrap">'+paValor(v)+bt+(restCompra?'<br><span class="pa-orig">'+paValor(v/restCompra)+'/mês</span>':'')+'</td>';
  }
  var acoes='<button class="btn btn-ghost btn-sm" onclick="navigatePlanejamento(\'pecas\')">📦 Saldo em Peças</button><button class="btn btn-ghost btn-sm" onclick="navigatePlanejamento(\'mix\')">🧩 Mix de Vendas</button><button class="btn btn-ghost btn-sm" onclick="navigatePlanejamento(\'provisao\')">🔮 Provisões</button>'+
    '<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'compras\')">ℹ️ Tutorial Informativo</button>';
  var html='<div class="pa-filtros"><label>Ano<select onchange="paEstado.ano=+this.value;navigatePlanejamento(paEstado.page)">'+d.anos.map(function(a){return '<option '+(a===paEstado.ano?'selected':'')+'>'+a+'</option>';}).join('')+'</select></label><div class="pa-acoes">'+acoes+'</div></div>';
  html+='<div class="pa-barra-res"><span>Receita fechada: <b>'+M.periodo+'</b> · Produção lançada: <b>'+perDesp+'</b> · Restam <b>'+restCompra+'</b> '+(restCompra===1?'mês':'meses')+' para comprar · Custo ideal pelo mix: <b>'+fp(M.idealRealTot)+'</b> da receita <span class="pa-orig">(produto '+fp(M.idealReal)+' + Montagem '+fp(M.mont.meta)+')</span></span></div>';
  // Resumo custo × receita até agora — saiu da tela e virou popup na caixa de receitas (02/11/2026, Cardoso)
  var P=M.prod,difO=M.prodPctOrc-M.idealOrcTot,difR=M.prodPctReal-M.idealRealTot,exc=P.real-M.idealRealTot/100*T.real;
  // 11/11/2026 (Cardoso): popup reescrito em R$ e % explícitos — receita, custo, % gasto, ideal em % e em R$, diferença por coluna
  var recO=T.orcPer||0,recR=T.real||0,idO=M.idealOrcTot/100*recO,idR=M.idealRealTot/100*recR,dO=P.orcPer-idO,dR=P.real-idR;
  function lin(rot,sub,a,b,cls){return '<tr class="'+(cls||'cc')+'"><td>'+rot+(sub?'<br><span class="pa-orig">'+sub+'</span>':'')+'</td><td>'+a+'</td><td class="pa-c-atual">'+b+'</td></tr>';}
  function dif(dv,dp,mes){var ac=dv>0.005;return '<span style="color:'+(ac?'var(--red)':'var(--green)')+';font-weight:700">'+(ac?'Acima':'Abaixo')+' do ideal</span><br>'+(ac?'+':'−')+paValor(Math.abs(dv))+' · '+fpp(dp)+(mes?'<br><span class="pa-orig">'+(ac?'≈ reduzir ':'folga ≈ ')+paValor(Math.abs(dv)/mes)+'/mês</span>':'');}
  var resumo='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><thead><tr><th></th><th>Orçado '+M.periodo+'</th><th class="pa-c-atual">Realizado '+M.periodo+'</th></tr></thead><tbody>'+
    lin('Receita do período','',paValor(recO),paValor(recR))+
    lin('Custo de produção','Varejo + Atacado + Montagem Coleções',paValor(P.orcPer),paValor(P.real))+
    lin('% da receita gasto em produção','Custo de produção ÷ Receita',fp(M.prodPctOrc),fp(M.prodPctReal),'sub')+
    lin('Custo ideal pelo mix (% da receita)','',fp(M.idealOrcTot)+'<br><span class="pa-orig">produto '+fp(M.idealOrc)+' + Montagem '+fp(M.mont.meta)+'</span>',fp(M.idealRealTot)+'<br><span class="pa-orig">produto '+fp(M.idealReal)+' + Montagem '+fp(M.mont.meta)+'</span>')+
    lin('Custo ideal em R$','Receita × Custo ideal %',paValor(idO),paValor(idR))+
    lin('Situação','Custo de produção − Custo ideal em R$ · diferença em pontos percentuais',dif(dO,M.prodPctOrc-M.idealOrcTot,0),dif(dR,M.prodPctReal-M.idealRealTot,ultRec),'conta '+(dR>0.005?'desp':'rec'))+
    '</tbody></table></div>';
  paCache.comprasResumo={html:resumo,periodo:M.periodo};
  // Bloco 2 — receita do ano e teto ideal
  // 02/11/2026 (Cardoso): um cenário só — Pelo Orçamento (meses restantes vendem o orçado)
  // 11/11/2026 (Cardoso): quadro simplificado — Receita (prevista − realizada = saldo) e Compras (orçado − realizado − provisões);
  // apresenta o Saldo pelo orçado e o Saldo pelo ideal lado a lado (sem o "menor entre"); detalhes do ideal no botão 📐
  function saldoLinha(rot,v,btn){var neg=v<-0.005;return '<tr class="conta '+(neg?'desp':'rec')+'"><td>'+rot+(btn||'')+'</td><td style="font-weight:700;white-space:nowrap;color:'+(neg?'var(--red)':'var(--green)')+'">'+(neg?'−'+paValor(-v):paValor(v))+(neg?'<br><span class="pa-orig">já excedido</span>':(restCompra?'<br><span class="pa-orig">'+paValor(v/restCompra)+'/mês</span>':''))+'</td></tr>';}
  var mesesRot=restRec+' '+(restRec===1?'mês restante':'meses restantes');
  html+='<h3 class="pa-h3">1. Receita do ano e quanto ainda podemos comprar</h3>';
  html+='<div class="pa-tbl-wrap" style="max-width:760px"><table class="pa-tbl pa-compacta"><thead><tr><th style="text-align:left">Receita</th><th></th></tr></thead><tbody>'+
    '<tr class="cc"><td>Receita prevista '+ano+'</td><td>'+paValor(T.prev)+'</td></tr>'+
    '<tr class="cc"><td>(−) Receita realizada '+M.periodo+'</td><td>'+paValor(T.real)+'</td></tr>'+
    '<tr class="sub"><td>= Saldo receita orçada dos '+mesesRot+'</td><td>'+(T.prev-T.real<-0.005?'−'+paValor(T.real-T.prev):paValor(T.prev-T.real))+'</td></tr>'+
    '</tbody></table></div>';
  html+='<div class="pa-tbl-wrap" style="max-width:760px;margin-top:10px"><table class="pa-tbl pa-compacta"><thead><tr><th style="text-align:left">Compras de produção</th><th></th></tr></thead><tbody>'+
    '<tr class="cc"><td>Orçado produção '+ano+'</td><td>'+paValor(Tot.prev)+'</td></tr>'+
    '<tr class="cc"><td>(−) Produção realizada '+perDesp+'</td><td>'+paValor(Tot.real)+'</td></tr>'+
    '<tr class="cc"><td>(−) Provisões já comprometidas</td><td>'+paValor(Tot.prov)+'</td></tr>'+
    saldoLinha('= Saldo pelo orçado',Tot.saldoOrc)+
    saldoLinha('= Saldo pelo ideal',Tot.saldoIdO,' <button class="btn btn-ghost btn-sm" style="margin-left:8px;padding:3px 10px;font-size:11px" onclick="paRefIdeal()" title="Ver como o saldo pelo ideal do mix é calculado">📐 Referência pelo ideal do mix</button>')+
    '</tbody></table></div>';
  // Bloco 3 — por tipo de custo. 11/11/2026 (Cardoso): filtro Visão Orçado | Ideal | Orçado × Ideal; sem a coluna "Pode comprar" (menor entre)
  var vis=paEstado.visaoCompras||'orc',vO=vis!=='ideal',vI=vis!=='orc';
  function bV(id,rot){return '<button class="'+(vis===id?'on':'')+'" onclick="paEstado.visaoCompras=\''+id+'\';var y=window.scrollY;navigatePlanejamento(paEstado.page).then(function(){window.scrollTo(0,y);})">'+rot+'</button>';}
  html+='<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:22px 0 10px"><h3 class="pa-h3" style="margin:0">2. Por tipo de custo (Varejo + Atacado + Montagem Coleções)</h3>'+
    '<div class="pa-toggle" role="group" aria-label="Visão"><span style="font-size:11.5px;opacity:.75;padding:0 8px;align-self:center">Visão</span>'+bV('orc','Orçado')+bV('ideal','Ideal')+bV('cmp','Orçado × Ideal')+'</div></div>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-estreita pa-reguas pa-compras3"><thead><tr><th>Tipo de custo</th>'+
    (vO?'<th title="Orçado do ano e % sobre a receita orçada">Orçado ano</th>':'')+
    '<th class="pa-c-atual">Realizado<br>'+perDesp+'</th><th title="Provisão Prevista: valores já comprometidos e ainda não lançados">Provisões</th>'+
    '<th title="Realizado + Provisões: total já gasto ou comprometido, e o % da receita do período. Vermelho = passou o Ideal Ciclo. Em branco quando não há provisão">Tot. Real.<br>+ Prov.</th>'+
    (vI?'<th class="pa-c-merc" title="Ideal da Ciclo = custo ideal do Mix de Vendas × peso do tipo na produção. Marca comum = referência dos centros VJ + AT (Grupos e Metas)">Ideal Ciclo ·<br>Marca comum</th>'+
        '<th class="pa-c-merc" title="Ideal do tipo × receita projetada do ano ('+paValor(recOrc)+')">Teto ideal<br>R$</th>':'')+
    (vis==='cmp'?'<th title="Orçado ano − Teto ideal. Vermelho = o orçamento foi montado acima do ideal">Orçado −<br>Teto ideal</th>':'')+
    (vO?'<th title="Orçado − Realizado − Provisões">Saldo pelo<br>orçado</th>':'')+
    (vI?'<th class="pa-c-merc" title="Teto ideal − Realizado − Provisões">Saldo pelo<br>ideal</th>':'')+
    '</tr></thead><tbody>';
  // % por tipo (28/10/2026): orçado ÷ receita orçada; realizado ÷ receita (mesma base do bloco 1) e peso na produção; ideal Ciclo e marca comum
  var marcaTot=0,temMarca=false;
  function pcts(t,total){
    var peso=total?1:(Tot.real?t.real/Tot.real:0);
    t.pOrc=T.prev?t.prev/T.prev*100:null;t.pReal=M.prodPctReal*peso;t.peso=peso*100;t.pIdeal=t.idealPct;t.teto=t.idealPct/100*recOrc;
    if(!total){var mk=null;t.ids.forEach(function(id){var x=(metas['cc:'+id]||{}).marca;if(x!==null&&x!==undefined&&!isNaN(x))mk=(mk||0)+x;});t.pMarca=mk;if(mk!==null){marcaTot+=mk;temMarca=true;}}
    else t.pMarca=temMarca?marcaTot:null;
    return t;
  }
  function cOrc(t){return '<td>'+paValor(t.prev)+'<br><span class="pa-orig">'+fp(t.pOrc)+' rec.</span></td>';}
  function cReal(t,total){var acima=t.pMarca!==null&&t.pReal>t.pMarca+0.005;return '<td class="pa-c-atual">'+paValor(t.real)+'<br><span class="pa-orig" style="'+(acima?'color:var(--red)':'')+'" title="% da receita do período'+(total?'':' · peso deste tipo na produção')+'">'+fp(t.pReal)+' rec.'+(total?'':'<br>'+fp(t.peso).replace('%','')+'% prod.')+'</span></td>';}
  function cRP(t){if(!t.prov)return '<td></td>';var v=t.real+t.prov,pc=t.real?t.pReal*v/t.real:(M.prodPctReal&&P.real?t.prov/(P.real/M.prodPctReal):null),acima=pc!==null&&t.pIdeal!==null&&pc>t.pIdeal+0.005;
    return '<td style="font-weight:600">'+paValor(v)+'<br><span class="pa-orig" style="'+(acima?'color:var(--red);font-weight:700':'')+'" title="'+(acima?'Acima do Ideal Ciclo ('+fp(t.pIdeal)+')':'Dentro do Ideal Ciclo ('+fp(t.pIdeal)+')')+'">'+fp(pc)+' rec.'+(acima?' ▲':'')+'</span></td>';}
  function cRef(t){return '<td class="pa-c-merc"><span title="Ideal da Ciclo (custo ideal do Mix × peso)">'+fp(t.pIdeal)+'</span><br><span class="pa-orig" title="Marca comum (referência)">marca '+fp(t.pMarca)+'</span></td>';}
  function cTeto(t){return '<td class="pa-c-merc">'+paValor(t.teto)+'</td>';}
  function cDif(t){var d=t.prev-t.teto,ac=d>0.005;return '<td style="color:'+(ac?'var(--red)':'var(--green)')+';font-weight:600">'+(ac?'+':'−')+paValor(Math.abs(d))+'<br><span class="pa-orig">'+(ac?'orçado acima':'orçado abaixo')+'</span></td>';}
  function cSaldo(v,forte,cls,chave){var neg=v<-0.005,bt=chave?' <button class="pa-btn-formula" title="🧮 Fórmula do Saldo Ideal — ver o cálculo passo a passo" onclick="paFormulaSaldo(\''+chave+'\')">🧮</button>':'';
    return '<td class="'+(cls||'')+'" style="white-space:nowrap;font-weight:'+(forte?700:600)+';color:'+(neg?'var(--red)':'var(--green)')+'">'+(neg?'−'+paValor(-v):paValor(v))+bt+'<br><span class="pa-orig">'+(neg?'já excedido':(restCompra?paValor(v/restCompra)+'/mês':''))+'</span></td>';}
  function linhaT(t,total,chave){
    return (vO?cOrc(t):'')+cReal(t,total)+'<td>'+(t.prov?paValor(t.prov):(total?paValor(0):'—'))+'</td>'+cRP(t)+(vI?cRef(t)+cTeto(t):'')+(vis==='cmp'?cDif(t):'')+(vO?cSaldo(t.saldoOrc,total):'')+(vI?cSaldo(t.saldoIdO,total,'pa-c-merc',chave):'');
  }
  var lst=ordemT.filter(function(k){var t=tipos[k];return t.prev||t.real||t.prov;}).sort(function(a,b){return tipos[b].real-tipos[a].real;});
  lst.forEach(function(k){pcts(tipos[k],false);});pcts(Tot,true);
  lst.forEach(function(k){var t=tipos[k];
    html+='<tr class="cc"><td>'+paEsc(t.nome)+(t.orig.length?' <span class="pa-orig">('+t.orig.join(' + ')+')</span>':'')+'</td>'+linhaT(t,false,k)+'</tr>';});
  html+='<tr class="conta desp"><td>TOTAL PRODUÇÃO</td>'+linhaT(Tot,true,'total')+'</tr>';
  html+='</tbody></table></div>';
  var notas={
    orc:'<b>Visão Orçado</b>: Saldo pelo orçado = Orçado ano − Realizado − Provisões — quanto ainda está autorizado comprar de cada tipo de custo; abaixo, o valor por mês nos '+restCompra+' meses restantes.',
    ideal:'<b>Visão Ideal</b>: o Ideal Ciclo de cada tipo de custo do produto é o custo ideal do mix distribuído pelo peso atual desse custo no custo do produto; cada centro de Montagem Coleções usa o seu Mercado (Grupos e Metas). Teto ideal R$ = Ideal Ciclo × receita projetada do ano ('+paValor(recOrc)+' = realizado + orçado mensal dos meses restantes). Saldo pelo ideal = Teto ideal − Realizado − Provisões. 🧮 mostra a conta passo a passo.',
    cmp:'<b>Visão Orçado × Ideal</b>: Orçado − Teto ideal mostra se o orçamento de cada tipo foi montado acima (vermelho) ou abaixo (verde) do ideal. Ao lado, os dois saldos: pelo orçado (o que está autorizado) e pelo ideal (o que cabe sem comprometer a margem).'};
  html+='<p class="pa-info" style="margin-top:10px">'+notas[vis]+' Provisões vêm da tela <a class="pa-link" onclick="navigatePlanejamento(\'provisao\')">Orçamento › Provisões</a> — mantenha-as atualizadas com o que já foi encomendado.</p>';
  document.getElementById('pa-root').innerHTML=html;
}

// ─── 🧮 Fórmula do Saldo Ideal (02/11/2026, Cardoso): passo a passo do "Pode comprar", total ou por tipo de custo ─────
function paResumoCustoReceita(){
  var R=paCache.comprasResumo;if(!R){showToast('Abra o Saldo de Compras Anual (R$) primeiro.','info');return;}
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">📊 Custo × receita até agora ('+R.periodo+')</div><p class="pa-info" style="margin:4px 0 12px">Quanto da receita de '+R.periodo+' foi gasto em produção, comparado ao custo ideal pelo mix de vendas. <b>Orçado</b> = como o orçamento foi planejado para o período; <b>Realizado</b> = o que de fato aconteceu. <b>Acima do ideal</b> = gastou mais do que o ideal permite.</p>'+R.html+'<div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>');
}
// 📐 Referência pelo ideal do mix (11/11/2026, Cardoso): o que saiu do quadro 1 para despoluir a tela
function paRefIdeal(){
  var C=paCache.comprasCalc;if(!C){showToast('Abra o Saldo de Compras Anual (R$) primeiro.','info');return;}
  var M=C.M,Tt=C.Tot;function v(x){return (x<-0.005?'−':'')+paValor(Math.abs(x));}
  function pc(x){return x===null||x===undefined||!isFinite(x)?'—':x.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  var h='<div class="modal-box pa-modal-wide"><div class="modal-title">📐 Referência pelo ideal do mix — '+C.ano+'</div>'+
    '<p class="pa-info" style="margin:4px 0 12px">Quanto a Produção deveria custar no ano para manter o custo ideal pelo mix de vendas, e quanto ainda cabe.</p>'+
    '<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><tbody>'+
    '<tr class="cc"><td>Receita realizada '+M.periodo+'</td><td>'+v(C.T.real)+'</td></tr>'+
    '<tr class="cc"><td>(+) Orçado mensal × '+C.restRec+' '+(C.restRec===1?'mês restante':'meses restantes')+' <span class="pa-orig">('+v(C.T.prev/12)+'/mês)</span></td><td>'+v(C.recOrc-C.T.real)+'</td></tr>'+
    '<tr class="sub"><td>= Receita projetada do ano <span class="pa-orig">(base do ideal — não supõe recuperar o que ficou abaixo da meta)</span></td><td>'+v(C.recOrc)+'</td></tr>'+
    '<tr class="cc"><td>× Custo ideal pelo mix <span class="pa-orig">(produto '+pc(M.idealReal)+' + Montagem '+pc(M.mont.meta)+')</span></td><td>'+pc(M.idealRealTot)+'</td></tr>'+
    '<tr class="sub"><td>= Teto ideal de produção no ano</td><td>'+v(C.tetoOrc)+'</td></tr>'+
    '<tr class="cc"><td>(−) Produção realizada '+C.perDesp+'</td><td>'+v(Tt.real)+'</td></tr>'+
    '<tr class="cc"><td>(−) Provisões já comprometidas</td><td>'+v(Tt.prov)+'</td></tr>'+
    '<tr class="conta '+(Tt.saldoIdO>0?'rec':'desp')+'"><td>= Saldo pelo ideal</td><td style="font-weight:700">'+v(Tt.saldoIdO)+'</td></tr>'+
    '</tbody></table></div>'+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="paResumoCustoReceita()">📊 Custo × receita até agora</button><button class="btn btn-ghost" onclick="paFormulaSaldo(\'total\')">🧮 Fórmula do Saldo Ideal</button><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>';
  openModal(h);
}
function paFormulaSaldo(chave){
  var C=paCache.comprasCalc;if(!C){showToast('Abra o Saldo de Compras Anual (R$) primeiro.','info');return;}
  var M=C.M,T=C.T,G=M.G,t=chave==='total'?C.Tot:C.tipos[chave];if(!t)return;
  function v(x){return (x<-0.005?'−':'')+paValor(Math.abs(x));}
  function pc(x){return x===null||x===undefined||!isFinite(x)?'—':x.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function passo(n,tit,linhas,orig){
    return '<div class="pa-form-passo"><div class="pa-form-tit"><span>'+n+'</span>'+tit+'</div><table class="pa-form-tbl">'+linhas.map(function(l){
      return '<tr class="'+(l[3]||'')+'"><td>'+l[0]+'</td><td class="pa-form-conta">'+(l[1]||'')+'</td><td class="pa-form-val">'+(l[2]||'')+'</td></tr>';}).join('')+'</table>'+(orig?'<div class="pa-form-orig">Fonte: '+orig+'</div>':'')+'</div>';
  }
  var dirR=G.direta.real,atR=G.atacado.real,pD=M.partReal.direta,pA=M.partReal.atacado;
  var restRec=C.restRec,orcMes=T.prev/12,recRest=orcMes*restRec,recAno=C.recOrc,per=M.periodo;
  var ehTot=chave==='total',nome=ehTot?'Total da Produção (Varejo + Atacado + Montagem Coleções)':t.nome+(t.orig&&t.orig.length?' ('+t.orig.join(' + ')+')':'');
  var h='<div class="modal-box pa-modal-wide"><div class="modal-title">🧮 Fórmula do Saldo Ideal — '+paEsc(nome)+'</div>'+
    '<p class="pa-info" style="margin:4px 0 12px">Calculado agora com os mesmos dados da tela ('+C.ano+'). Os % aparecem com 2 casas; a conta usa todas as casas decimais, por isso o resultado bate com a tela.</p>';
  var n=1;
  h+=passo(n++,'Mix de vendas ('+per+')',[
    ['Receita total realizada','',v(T.real)],
    ['Receita atacado / B2B','',v(atR)],
    ['Receita venda direta',v(T.real)+' − '+v(atR),v(dirR)],
    ['% venda direta',v(dirR)+' ÷ '+v(T.real)+' × 100',pc(pD),'forte'],
    ['% atacado',v(atR)+' ÷ '+v(T.real)+' × 100',pc(pA),'forte']],'Orçamento › Realizado (receitas) · tipo de cada canal em Mix de Vendas');
  h+=passo(n++,'Custo ideal pelo mix',[
    ['Venda direta',pc(pD)+' × '+pc(M.cd),pc(pD*M.cd/100)],
    ['Atacado',pc(pA)+' × '+pc(M.ca),pc(pA*M.ca/100)],
    ['Custo ideal do produto',pc(pD*M.cd/100)+' + '+pc(pA*M.ca/100),pc(M.idealReal)],
    ['(+) Montagem Coleções (meta)','',pc(M.mont.meta)],
    ['Custo ideal pelo mix',pc(M.idealReal)+' + '+pc(M.mont.meta),pc(M.idealRealTot),'forte']],'% de custo ideal em Mix de Vendas › ⚙ Referências · meta de Montagem em Grupos e Metas');
  h+=passo(n++,'Receita projetada do ano (base do ideal)',[
    ['Receita realizada '+per,'',v(T.real)],
    ['Orçado por mês',v(T.prev)+' ÷ 12',v(orcMes)],
    ['Orçado dos meses que faltam',v(orcMes)+' × '+restRec,v(recRest)],
    ['Receita projetada do ano',v(T.real)+' + '+v(recRest),v(recAno),'forte']],'Orçamento › Previsto (receitas) e Orçamento › Realizado');
  var idealT=t.idealPct,teto=idealT/100*recAno;
  if(!ehTot){
    if(t.mont)h+=passo(n++,'Ideal deste tipo de custo',[
      ['Meta de Montagem deste centro (Mercado %)','',pc(idealT),'forte']],'Estrutura › Grupos e Metas (Mercado % do centro)');
    else h+=passo(n++,'Ideal deste tipo de custo',[
      ['Realizado deste tipo ('+C.perDesp+')','',v(t.real)],
      ['Realizado do custo do produto (Varejo + Atacado, sem Montagem)','',v(C.realProduto)],
      ['Peso deste tipo no custo do produto',v(t.real)+' ÷ '+v(C.realProduto)+' × 100',pc(C.realProduto?t.real/C.realProduto*100:0)],
      ['Ideal deste tipo',pc(M.idealReal)+' × '+pc(C.realProduto?t.real/C.realProduto*100:0),pc(idealT),'forte']],'O custo ideal do produto é distribuído pelo peso atual de cada tipo de custo');
  }
  h+=passo(n++,'Teto ideal no ano',[
    ['Teto ideal',v(recAno)+' × '+pc(idealT),v(teto),'forte']]);
  h+=passo(n++,'Saldo pelo ideal',[
    ['Teto ideal','',v(teto)],
    ['(−) Realizado '+C.perDesp,'',v(t.real)],
    ['(−) Provisões já comprometidas','',v(t.prov)],
    ['= Saldo pelo ideal',v(teto)+' − '+v(t.real)+' − '+v(t.prov),v(t.saldoIdO),'forte']],'Realizado: Orçamento › Realizado (despesas) · Provisões: Orçamento › Provisões');
  h+=passo(n++,'Saldo pelo orçamento',[
    ['Orçado no ano','',v(t.prev)],
    ['(−) Realizado '+C.perDesp,'',v(t.real)],
    ['(−) Provisões já comprometidas','',v(t.prov)],
    ['= Saldo pelo orçamento',v(t.prev)+' − '+v(t.real)+' − '+v(t.prov),v(t.saldoOrc),'forte']],'Orçamento › Previsto (despesas)');
  var rc=C.restCompra;
  // 11/11/2026: sem o "menor entre" — os dois saldos por mês
  function pm(x){return x>0.005&&rc?v(x/rc):'já excedido';}
  h+=passo(n++,'Por mês até o fim do exercício',[
    ['Saldo pelo orçado por mês',rc?v(t.saldoOrc)+' ÷ '+rc+' '+(rc===1?'mês':'meses'):'',pm(t.saldoOrc),'final'],
    ['Saldo pelo ideal por mês',rc?v(t.saldoIdO)+' ÷ '+rc+' '+(rc===1?'mês':'meses'):'',pm(t.saldoIdO),'final']]);
  h+='<div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>';
  openModal(h);
}
(function(){var s=document.getElementById('pa-estilos');if(s)s.textContent+='\n.pa-btn-formula{background:transparent;border:1px solid var(--border2);border-radius:6px;padding:0 5px;margin-left:6px;cursor:pointer;font-size:12px;line-height:18px;vertical-align:middle}.pa-btn-formula:hover{background:var(--card2)}.pa-form-passo{border:1px solid var(--border2);border-radius:10px;padding:10px 12px;margin-bottom:10px;background:var(--card2)}.pa-form-tit{font-weight:700;font-size:13px;margin-bottom:6px;display:flex;align-items:center;gap:8px}.pa-form-tit span{display:inline-flex;width:22px;height:22px;border-radius:50%;background:var(--red);color:#fff;align-items:center;justify-content:center;font-size:11px}.pa-form-tbl{width:100%;border-collapse:collapse;font-size:12.5px}.pa-form-tbl td{padding:3px 6px;border-bottom:1px dashed var(--border2)}.pa-form-tbl tr:last-child td{border-bottom:0}.pa-form-conta{color:var(--muted2);font-family:var(--ff-m);font-size:11.5px;text-align:right}.pa-form-val{text-align:right;font-family:var(--ff-m);white-space:nowrap;width:130px}.pa-form-tbl tr.forte td{font-weight:700}.pa-form-tbl tr.final td{font-weight:700;color:var(--green);font-size:13.5px}.pa-form-orig{font-size:10.5px;color:var(--muted2);margin-top:4px}';})();

// ─── Saldo de Compras Anual (Peças) — 02/11/2026 (Cardoso) ─────────────────────────────
// Referência: custo-alvo por peça (ticket médio por peça do Histórico × custo ideal do segmento), peças que cabem no
// "Pode comprar" do custo do produto (sem Montagem) e peças necessárias para vender o orçado dos meses restantes.
// 📋 Tabela de Peças a Comprar (cda_pa_pecas_compra): mês, grupo (obrigatório; segmento vem do grupo), centro de
// receita (opcional — "Geral do grupo"), peça, quantidade, valor unitário, status planejada/encomendada.
var paPecas={editId:null};
var PA_SEG_NOME={varejo:'Varejo',atacado:'Atacado'};
async function paPecasComprar(){
  // Reorganizada em 02/11/2026 (Cardoso): 1. Pode comprar (o mesmo da tela em R$) → 2. Previsto por segmento e grupo
  // (receita de nov–dez pelo Calendário nos grupos com eventos, pelo Orçamento nos demais) → 3. Tabela de Peças a Comprar
  var ano=paEstado.ano;
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano),sb.get('cda_v_vendas_canal_mes','select=ano_mes,canal_id,pecas,valor&ano_mes=gte.'+ano+'-01&ano_mes=lte.'+ano+'-12').catch(function(){return [];}),sb.get('canais','select=id,grupo_id,exige_eventos').catch(function(){return [];}),sb.get('cda_pa_pecas_compra','ano=eq.'+ano+'&order=mes,id').catch(function(e){console.warn('[Planejamento] peças a comprar',e);return null;}),sb.get('cda_cal_evento','select=id,evento,inicio,ano,mes,status,projecao,centro_custo_id,grupo_id&ano=eq.'+ano).catch(function(){return [];})]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m),podeEd=paPodeEditar();paCache.metasEstr=metas;
  var M=paCalcMix(d,metas),SC=paCalcSaldoCompras(d,metas,M),ult=M.ultRec,restRec=SC.restRec,ultDesp=d.ultimo||0,restCompra=Math.max(12-ultDesp,0);
  var grupos=(paCache.grupos||[]).filter(function(g){return g.tipo==='Receita';}),grupoDe={};grupos.forEach(function(g){grupoDe[String(g.id)]=g;});
  function segDe(gid){var g=grupoDe[String(gid)];return (g&&g.segmento)==='atacado'?'atacado':'varejo';}
  var pctIdeal={varejo:M.cd,atacado:M.ca},seg=['varejo','atacado'];
  var ccDe={};d.h.centros.forEach(function(cc){ccDe[String(cc.id)]=cc;});
  // Ticket médio de venda por peça (Histórico de Compras, meses de receita fechada, sem notas consolidadas > R$ 1.000/peça), por grupo e por segmento
  var canalGrupo={},grupoEvento={};(r[3]||[]).forEach(function(c){canalGrupo[String(c.id)]=c.grupo_id;if(c.exige_eventos&&c.grupo_id)grupoEvento[String(c.grupo_id)]=1;});
  var VG={},VS={varejo:{pecas:0,valor:0},atacado:{pecas:0,valor:0}};
  (r[2]||[]).forEach(function(x){var m=+String(x.ano_mes).slice(5,7),pc=+x.pecas||0,vl=+x.valor||0;if(!pc||m>ult||vl/pc>1000)return;var gid=canalGrupo[String(x.canal_id)];if(!gid)return;var k=String(gid);
    VG[k]=VG[k]||{pecas:0,valor:0};VG[k].pecas+=pc;VG[k].valor+=vl;VS[segDe(gid)].pecas+=pc;VS[segDe(gid)].valor+=vl;});
  // Receita prevista dos meses restantes por grupo: Calendário (eventos não cancelados) nos grupos de evento — os grupos com canais que
  // "Exigem registro de eventos" (Shows de artistas, Feiras e bazares); nos demais (E-commerce, Private Label…), Orçamento ÷ 12 × meses,
  // porque os eventos deles no Calendário são campanhas, não a receita inteira do mês
  var cal={};(r[5]||[]).forEach(function(e){if(e.status==='Cancelado')return;var m=e.inicio?+String(e.inicio).slice(5,7):+e.mes;if(!m||m<=ult)return;
    var gid=e.grupo_id||(e.centro_custo_id&&ccDe[String(e.centro_custo_id)]?ccDe[String(e.centro_custo_id)].grupo_id:null);if(!gid||!grupoEvento[String(gid)])return;var k=String(gid);cal[k]=cal[k]||{v:0,n:0};cal[k].v+=Number(e.projecao)||0;cal[k].n++;});
  var orc={};d.h.centros.forEach(function(cc){if(!(cc.conta&&cc.conta.tipo==='RECEITAS')||!cc.grupo_id)return;var k=String(cc.grupo_id);orc[k]=(orc[k]||0)+(d.prev[cc.id]||0)*restRec/12;});
  // Tabela de peças
  var linhas=r[4]||[];
  var T0=function(){return {q:0,c:0,rv:0,qp:0,cp:0,rp:0};},porSeg={varejo:T0(),atacado:T0()},porMes={},porGrupo={},tot0=T0();
  function soma(o,l){var q=+l.quantidade||0,c=q*(+l.valor_unitario||0),rv=q*(+l.preco_venda||0);o.q+=q;o.c+=c;o.rv+=rv;if(l.status!=='encomendada'){o.qp+=q;o.cp+=c;o.rp+=rv;}}
  linhas.forEach(function(l){var s=segDe(l.grupo_id),cc=l.centro_custo_id?ccDe[String(l.centro_custo_id)]:null;
    soma(porSeg[s],l);soma(tot0,l);porMes[l.mes]=porMes[l.mes]||T0();soma(porMes[l.mes],l);
    var kg=String(l.grupo_id);porGrupo[kg]=porGrupo[kg]||{t:T0(),c:{}};soma(porGrupo[kg].t,l);var kc=cc?String(cc.id):'geral';porGrupo[kg].c[kc]=porGrupo[kg].c[kc]||T0();soma(porGrupo[kg].c[kc],l);});
  // 1. Saldo (pelo orçado e pelo ideal, da tela em R$) − reserva Montagem = disponível para peças
  // 11/11/2026 (Cardoso): sem o "menor entre" — duas bases, Saldo pelo orçado e Saldo pelo ideal; filtro Visão Orçado | Ideal | Orçado × Ideal
  var vis=paEstado.visaoPecas||'orc';
  function basePecas(campo){var tot=Math.max(SC.Tot[campo],0),res=0;SC.ordemT.forEach(function(k){var t=SC.tipos[k];if(t.mont)res+=Math.max(t[campo],0);});res=Math.min(res,tot);return {podeTot:tot,reservaMont:res,podePecas:tot-res};}
  var BO=basePecas('saldoOrc'),BI=basePecas('saldoIdO'),B=vis==='ideal'?BI:BO;
  var podeTot=B.podeTot,reservaMont=B.reservaMont,podePecas=B.podePecas;
  // 2. Divisão por grupo: custo ideal da receita prevista (receita × % ideal do segmento)
  var G=[],needTot=0;
  grupos.forEach(function(g){var k=String(g.id),sg=segDe(g.id),c=cal[k],rec=c?c.v:(orc[k]||0),pl=porGrupo[k]?porGrupo[k].t:T0();
    if(!rec&&!pl.q)return;
    var need=rec*pctIdeal[sg]/100;needTot+=need;
    var tk=VG[k]&&VG[k].pecas?{v:VG[k].valor/VG[k].pecas,fonte:'grupo',pc:VG[k].pecas}:(VS[sg].pecas?{v:VS[sg].valor/VS[sg].pecas,fonte:'segmento',pc:VS[sg].pecas}:{v:null,fonte:'',pc:0});
    G.push({id:k,nome:g.nome,seg:sg,rec:rec,fonte:c?'cal':'orc',nEv:c?c.n:0,need:need,ticket:tk.v,tkFonte:tk.fonte,tkPc:tk.pc,pl:pl});});
  G.forEach(function(x){x.share=needTot?x.need/needTot:0;x.disp=podePecas*x.share;x.alvo=x.ticket!==null?x.ticket*pctIdeal[x.seg]/100:null;
    x.cmPlano=x.pl.qp?x.pl.cp/x.pl.qp:null;x.custo=x.cmPlano!==null?x.cmPlano:x.alvo;x.custoFonte=x.cmPlano!==null?'plano':'alvo';x.pecas=x.custo?x.disp/x.custo:null;x.saldo=x.disp-x.pl.cp;
    x.dispO=BO.podePecas*x.share;x.pecasO=x.custo?x.dispO/x.custo:null;x.saldoO=x.dispO-x.pl.cp;
    x.dispI=BI.podePecas*x.share;x.pecasI=x.custo?x.dispI/x.custo:null;x.saldoI=x.dispI-x.pl.cp;});
  G.sort(function(a,b){return (a.seg===b.seg?0:(a.seg==='varejo'?-1:1))||b.disp-a.disp;});
  paCache.pecasCalc={vis:vis,BO:BO,BI:BI,M:M,SC:SC,G:G,ult:ult,restRec:restRec,restCompra:restCompra,ano:ano,pctIdeal:pctIdeal,podeTot:podeTot,reservaMont:reservaMont,podePecas:podePecas,needTot:needTot};
  function n0(v){return v===null||v===undefined||!isFinite(v)?'—':Math.round(v).toLocaleString('pt-BR');}
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function pctCusto(c,rv,s){if(!rv)return '<span class="pa-mut">—</span>';var p=c/rv*100,lim=s?pctIdeal[s]:null,ok=lim===null||p<=lim+0.005;return '<span style="font-weight:700;color:'+(lim===null?'inherit':(ok?'var(--green)':'var(--gold2)'))+'" title="'+(lim===null?'':'Ideal do segmento: '+fp(lim))+'">'+fp(p)+(lim===null?'':(ok?' ✓':' ⚠'))+'</span>';}
  function sit(v){return v>=-0.005?'<span style="color:var(--green);font-weight:700">'+paValor(v)+'</span>':'<span style="color:var(--red);font-weight:700">−'+paValor(-v)+'</span><br><span class="pa-orig">excede</span>';}
  var mesesRest=restRec?PA_MESES_AB[12-restRec].toLowerCase()+(restRec>1?'–dez':'')+'/'+String(ano).slice(2):'—';
  var acoes='<button class="btn btn-ghost btn-sm" onclick="paPecasPDF()" title="Gerar arquivo PDF deste relatório">📄 Gerar PDF</button><button class="btn btn-ghost btn-sm" onclick="navigatePlanejamento(\'compras\')">🛒 Saldo de Compras Anual (R$)</button><button class="btn btn-ghost btn-sm" onclick="paFormulaPecas()">🧮 Fórmula das peças</button><button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'pecas\')">ℹ️ Tutorial Informativo</button>';
  function bVP(id,rot){return '<button class="'+(vis===id?'on':'')+'" onclick="paEstado.visaoPecas=\''+id+'\';var y=window.scrollY;navigatePlanejamento(paEstado.page).then(function(){window.scrollTo(0,y);})">'+rot+'</button>';}
  var togVis='<div class="pa-toggle" role="group" aria-label="Visão"><span style="font-size:11.5px;opacity:.75;padding:0 8px;align-self:center">Visão</span>'+bVP('orc','Orçado')+bVP('ideal','Ideal')+bVP('cmp','Orçado × Ideal')+'</div>';
  var html='<div class="pa-filtros"><label>Ano<select onchange="paEstado.ano=+this.value;navigatePlanejamento(paEstado.page)">'+d.anos.map(function(a){return '<option '+(a===paEstado.ano?'selected':'')+'>'+a+'</option>';}).join('')+'</select></label>'+togVis+'<div class="pa-acoes">'+acoes+'</div></div>';
  // Bloco 1
  function vMes(v){return paValor(v)+(restCompra?'<br><span class="pa-orig">'+paValor(v/restCompra)+'/mês</span>':'');}
  var linkRS='<a class="pa-link" onclick="navigatePlanejamento(\'compras\')">Saldo de Compras Anual (R$)</a>';
  html+='<h3 class="pa-h3">1. Disponível para peças até o fim do exercício</h3>';
  if(vis==='cmp')html+='<div class="pa-tbl-wrap" style="max-width:860px"><table class="pa-tbl pa-compacta"><thead><tr><th></th><th>Pelo orçado</th><th class="pa-c-merc">Pelo ideal</th></tr></thead><tbody>'+
    '<tr class="cc"><td>Saldo — '+linkRS+'</td><td>'+vMes(BO.podeTot)+'</td><td class="pa-c-merc">'+vMes(BI.podeTot)+'</td></tr>'+
    '<tr class="cc"><td>(−) Reserva para Montagem Coleções <span class="pa-orig">(o que a Montagem ainda pode comprar)</span></td><td>'+paValor(BO.reservaMont)+'</td><td class="pa-c-merc">'+paValor(BI.reservaMont)+'</td></tr>'+
    '<tr class="conta rec"><td>= DISPONÍVEL PARA PEÇAS</td><td><b>'+vMes(BO.podePecas)+'</b></td><td class="pa-c-merc"><b>'+vMes(BI.podePecas)+'</b></td></tr></tbody></table></div>';
  else html+='<div class="pa-tbl-wrap" style="max-width:760px"><table class="pa-tbl pa-compacta"><tbody>'+
    '<tr class="cc"><td>Saldo pelo '+(vis==='ideal'?'ideal':'orçado')+' — '+linkRS+'</td><td>'+vMes(podeTot)+'</td></tr>'+
    '<tr class="cc"><td>(−) Reserva para Montagem Coleções <span class="pa-orig">(o que a Montagem ainda pode comprar)</span></td><td>'+paValor(reservaMont)+'</td></tr>'+
    '<tr class="conta rec"><td>= DISPONÍVEL PARA PEÇAS</td><td><b>'+vMes(podePecas)+'</b></td></tr></tbody></table></div>';
  // Bloco 2
  var cmp=vis==='cmp';
  function cPec(p){return '<td><b>'+n0(p)+'</b>'+(restCompra&&p?'<br><span class="pa-orig">'+n0(p/restCompra)+'/mês</span>':'')+'</td>';}
  function cPlan(qp,cp){return '<td>'+n0(qp)+' pç<br><span class="pa-orig">'+paValor(cp)+'</span></td>';}
  function linhaG(x){
    var fonte=x.fonte==='cal'?'<span class="pa-badge pa-st-ok" title="Soma da projeção dos eventos do Calendário Comercial">📅 Calendário · '+x.nEv+' evento'+(x.nEv===1?'':'s')+'</span>':'<span class="pa-badge mut" title="Orçamento previsto ÷ 12 × meses restantes">Orçamento</span>';
    var tk='<td>'+(x.ticket===null?'—':paValor(x.ticket)+'<br><span class="pa-orig">'+(x.tkFonte==='grupo'?'do grupo':'do segmento')+'</span>')+'</td><td>'+(x.custo===null?'—':paValor(x.custo)+'<br><span class="pa-orig">'+(x.custoFonte==='plano'?'custo do plano':'ticket × '+fp(pctIdeal[x.seg]))+'</span>')+'</td>';
    var ini='<tr class="cc"><td style="text-align:left;padding-left:18px">'+paEsc(x.nome)+'</td><td>'+paValor(x.rec)+'<br>'+fonte+'</td>';
    if(cmp)return ini+tk+cPec(x.pecasO)+'<td class="pa-c-merc"><b>'+n0(x.pecasI)+'</b>'+(restCompra&&x.pecasI?'<br><span class="pa-orig">'+n0(x.pecasI/restCompra)+'/mês</span>':'')+'</td>'+cPlan(x.pl.qp,x.pl.cp)+'<td>'+sit(x.saldoO)+'</td><td class="pa-c-merc">'+sit(x.saldoI)+'</td></tr>';
    return ini+'<td>'+paValor(x.disp)+'<br><span class="pa-orig">'+fp(x.share*100)+'</span></td>'+tk+cPec(x.pecas)+cPlan(x.pl.qp,x.pl.cp)+'<td>'+sit(x.saldo)+'</td></tr>';}
  function somaG(xs){var t={rec:0,disp:0,pecas:0,pecasO:0,pecasI:0,temP:true,qp:0,cp:0,saldo:0,saldoO:0,saldoI:0};xs.forEach(function(x){t.rec+=x.rec;t.disp+=x.disp;if(x.pecas===null)t.temP=false;else{t.pecas+=x.pecas;t.pecasO+=x.pecasO;t.pecasI+=x.pecasI;}t.qp+=x.pl.qp;t.cp+=x.pl.cp;t.saldo+=x.saldo;t.saldoO+=x.saldoO;t.saldoI+=x.saldoI;});return t;}
  function linhaTot(cls,rot,t){var P=function(v){return '<b>'+(t.temP?n0(v):'—')+'</b>';};
    if(cmp)return '<tr class="'+cls+'"><td style="text-align:left">'+rot+'</td><td>'+paValor(t.rec)+'</td><td></td><td></td><td>'+P(t.pecasO)+'</td><td class="pa-c-merc">'+P(t.pecasI)+'</td>'+cPlan(t.qp,t.cp)+'<td>'+sit(t.saldoO)+'</td><td class="pa-c-merc">'+sit(t.saldoI)+'</td></tr>';
    return '<tr class="'+cls+'"><td style="text-align:left">'+rot+'</td><td>'+paValor(t.rec)+'</td><td>'+paValor(t.disp)+'</td><td></td><td></td><td>'+P(t.pecas)+'</td>'+cPlan(t.qp,t.cp)+'<td>'+sit(t.saldo)+'</td></tr>';}
  var corpoG=seg.map(function(sg){var xs=G.filter(function(x){return x.seg===sg;});if(!xs.length)return '';
    return linhaTot('sub',paSimSegTag(sg)+' <b>'+PA_SEG_NOME[sg].toUpperCase()+'</b> <span class="pa-orig">custo ideal '+fp(pctIdeal[sg])+'</span>',somaG(xs))+xs.map(linhaG).join('');}).join('');
  var TT=somaG(G);TT.temP=true;
  var thIni='<th style="text-align:left">Segmento / Grupo</th><th>Receita prevista<br>'+mesesRest+'</th>',thTk='<th title="Vendas ÷ peças do Histórico de Compras">Ticket médio<br>(venda por peça)</th><th title="Custo médio das peças planejadas do grupo; sem peças planejadas, ticket × custo ideal">Custo<br>por peça</th>',
    thPl='<th title="Só as peças planejadas (as encomendadas já estão nas Provisões)">Planejado<br>na tabela</th>';
  var head=cmp?thIni+thTk+'<th>Peças pelo<br>orçado</th><th class="pa-c-merc">Peças pelo<br>ideal</th>'+thPl+'<th title="R$ disponível pelo orçado − R$ planejado">Saldo pelo<br>orçado (R$)</th><th class="pa-c-merc" title="R$ disponível pelo ideal − R$ planejado">Saldo pelo<br>ideal (R$)</th>'
    :thIni+'<th title="Disponível para peças dividido pelo custo ideal da receita prevista de cada grupo (receita × % ideal do segmento)">R$ disponível<br>'+(vis==='ideal'?'pelo ideal':'pelo orçado')+'</th>'+thTk+'<th>Peças<br>previstas</th>'+thPl+'<th title="R$ disponível − R$ planejado">Saldo<br>(R$)</th>';
  html+='<h3 class="pa-h3">2. Previsto por segmento e grupo — receita de '+mesesRest+'</h3>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-pc-grp"><thead><tr>'+head+'</tr></thead><tbody>'+
    (corpoG||'<tr class="cc"><td colspan="9" class="pa-mut" style="text-align:center">Sem receita prevista para '+mesesRest+'.</td></tr>')+
    linhaTot('conta rec','TOTAL',TT)+'</tbody></table></div>';
  html+='<p class="pa-info" style="margin-top:6px"><b>Receita prevista:</b> 📅 Calendário (soma da projeção dos eventos não cancelados) nos grupos de eventos — Shows de artistas e Feiras e bazares (canais que exigem registro de eventos); nos demais, Orçamento previsto ÷ 12 × meses restantes. <b>R$ disponível</b> = disponível para peças × (receita × custo ideal do grupo) ÷ soma de todos os grupos. <b>Peças previstas</b> = R$ disponível ÷ custo por peça. A diferença entre as peças que a venda pede e as que cabem vem do estoque. <b>Visão</b>: Orçado distribui o Saldo pelo orçado; Ideal distribui o Saldo pelo ideal; Orçado × Ideal mostra as peças e os saldos das duas bases lado a lado.</p>';
  // Bloco 3 — Tabela de Peças a Comprar
  html+='<h3 class="pa-h3">3. 📋 Tabela de Peças a Comprar</h3>';
  if(r[4]===null){html+='<div class="card">A Tabela de Peças a Comprar ainda não está disponível no banco de dados.</div>';document.getElementById('pa-root').innerHTML=html;return;}
  paPecas.linhas=linhas;
  paCache.pecasCalc.mesesRest=mesesRest;
  paCache.pecasCalc.linhasPDF=linhas.map(function(l){var g=grupoDe[String(l.grupo_id)],cc=l.centro_custo_id?ccDe[String(l.centro_custo_id)]:null,sg=segDe(l.grupo_id),q=+l.quantidade||0,ct=q*(+l.valor_unitario||0),rt=q*(+l.preco_venda||0);
    return {mes:PA_MESES_AB[l.mes-1]+'/'+String(l.ano).slice(2),mesN:l.mes,seg:sg,grupo:g?g.nome:'#'+l.grupo_id,grupoId:String(l.grupo_id),centro:cc?cc.nome:'Geral do grupo',peca:l.peca,quantidade:q,valor_unitario:+l.valor_unitario||0,preco_venda:+l.preco_venda||0,q:q,cu:+l.valor_unitario||0,pv:+l.preco_venda||0,ct:ct,rt:rt,status:l.status==='encomendada'?'encomendada':'planejada'};});
  paPecas.centrosRec=d.h.centros.filter(function(cc){return cc.ativo&&cc.conta&&cc.conta.tipo==='RECEITAS'&&cc.grupo_id;});
  paPecas.grupos=grupos.filter(function(g){return g.ativo;});
  if(podeEd)html+=paPecasForm(restCompra?13-restCompra:12);
  var corpo=linhas.map(function(l){
    var g=grupoDe[String(l.grupo_id)],cc=l.centro_custo_id?ccDe[String(l.centro_custo_id)]:null,s=segDe(l.grupo_id),q=+l.quantidade||0,ct=q*(+l.valor_unitario||0),rt=q*(+l.preco_venda||0);
    return '<tr class="cc'+(l.status==='encomendada'?' pa-pc-enc':'')+'"><td>'+PA_MESES_AB[l.mes-1]+'/'+String(l.ano).slice(2)+'</td><td style="text-align:center">'+paSimSegTag(s)+'</td><td>'+paEsc(g?g.nome:'#'+l.grupo_id)+'</td><td>'+(cc?paEsc(cc.nome):'<span class="pa-mut">Geral do grupo</span>')+'</td><td>'+paEsc(l.peca)+'</td><td>'+n0(q)+'</td><td>'+paValor(l.valor_unitario)+'</td><td>'+(+l.preco_venda?paValor(l.preco_venda):'<span class="pa-mut">—</span>')+'</td><td><b>'+paValor(ct)+'</b></td><td><b>'+(rt?paValor(rt):'—')+'</b></td><td>'+pctCusto(ct,rt,s)+'</td>'+
      '<td><span class="pa-badge '+(l.status==='encomendada'?'mut':'pa-st-ok')+'">'+(l.status==='encomendada'?'encomendada':'planejada')+'</span></td><td style="white-space:nowrap">'+(podeEd?'<button class="pa-btn-ico" title="Editar" onclick="paPecasEditar('+l.id+')">✏</button><button class="pa-btn-ico" title="Excluir" onclick="paPecasExcluir('+l.id+')">🗑</button>':'')+'</td></tr>';
  }).join('');
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-pc-tbl"><thead><tr><th>Mês</th><th>Segmento</th><th>Grupo</th><th>Centro de receita</th><th>Peça</th><th>Qtd</th><th>Custo unit.<br>(compra)</th><th>Preço unit.<br>(venda)</th><th>Custo<br>total</th><th>Receita<br>total</th><th title="Custo ÷ preço de venda, comparado ao ideal do segmento">% custo</th><th>Status</th><th></th></tr></thead><tbody>'+
    (corpo||'<tr class="cc"><td colspan="13" class="pa-mut" style="text-align:center;padding:14px">Nenhuma peça lançada para '+ano+'. '+(podeEd?'Use o formulário acima.':'')+'</td></tr>')+'</tbody></table></div>';
  // Totalizadores da tabela
  function tl(rot,o,cls,s){return '<tr class="'+(cls||'cc')+'"><td>'+rot+'</td><td>'+n0(o.q)+'</td><td>'+paValor(o.c)+'</td><td>'+paValor(o.rv)+'</td><td>'+pctCusto(o.c,o.rv,s)+'</td><td>'+n0(o.qp)+'</td><td>'+paValor(o.cp)+'</td><td>'+paValor(o.rp)+'</td></tr>';}
  var th='<thead><tr><th></th><th>Peças</th><th>Custo<br>total</th><th>Receita<br>total</th><th>% custo</th><th title="Só as planejadas (as encomendadas já estão nas Provisões)">Peças<br>planejadas</th><th>Custo<br>planejado</th><th>Receita<br>planejada</th></tr></thead>';
  var tMes=Object.keys(porMes).sort(function(a,b){return a-b;}).map(function(m){return tl(PA_MESES[m-1]+'/'+ano,porMes[m]);}).join('')+tl('<b>TOTAL DO PERÍODO</b>',tot0,'conta rec');
  var tGr=seg.map(function(sg){var ks=Object.keys(porGrupo).filter(function(kg){return segDe(kg)===sg;});if(!ks.length)return '';
    return tl('<b>'+PA_SEG_NOME[sg].toUpperCase()+'</b> '+paSimSegTag(sg),porSeg[sg],'sub',sg)+ks.map(function(kg){var Gx=porGrupo[kg],g=grupoDe[kg];
      return tl('<span style="padding-left:12px;font-weight:600">'+paEsc(g?g.nome:'#'+kg)+'</span>',Gx.t,'cc',sg)+Object.keys(Gx.c).map(function(kc){return tl('<span style="padding-left:28px">'+(kc==='geral'?'<span class="pa-mut">Geral do grupo</span>':paEsc((ccDe[kc]||{}).nome||'#'+kc))+'</span>',Gx.c[kc],'cc',sg);}).join('');}).join('');}).join('')+tl('<b>TOTAL DO PERÍODO</b>',tot0,'conta rec');
  if(linhas.length)html+='<div class="pa-pc-tots"><div style="grid-column:1/-1"><div class="pa-pc-tt">Totais por segmento, grupo e centro de receita</div><table class="pa-tbl pa-compacta">'+th+'<tbody>'+tGr+'</tbody></table></div>'+
    '<div style="grid-column:1/-1"><div class="pa-pc-tt">Totais por mês</div><table class="pa-tbl pa-compacta">'+th+'<tbody>'+tMes+'</tbody></table></div>'+
    '<div style="grid-column:1/-1"><div class="pa-pc-tt" title="Tipo = nome da peça antes do “ — ” (sem o evento ou canal)">Totais por tipo de peça</div><table class="pa-tbl pa-compacta">'+th.replace('<th></th>','<th style="text-align:left">Tipo de peça</th>')+'<tbody>'+paPecasPorTipo(linhas).map(function(o){return tl(paEsc(o.tipo),o);}).join('')+tl('<b>TOTAL DO PERÍODO</b>',tot0,'conta rec')+'</tbody></table></div></div>'+
    '<p class="pa-info" style="margin-top:6px"><b>Receita total é potencial:</b> supõe que todas as peças sejam vendidas no período, pelo preço cheio. Só as peças <b>planejadas</b> entram no saldo do item 2 — as <b>encomendadas</b> já devem estar em <a class="pa-link" onclick="navigatePlanejamento(\'provisao\')">Orçamento › Provisões</a>, já descontadas do Pode comprar.</p>';
  document.getElementById('pa-root').innerHTML=html;
  if(podeEd)paPecasGrupoMudou();
}
// Tipo de peça = texto antes do " — " (ex.: "Short — Feira D Space" → Short); sem " — ", o nome inteiro.
// Agrupa sem diferenciar maiúsculas/minúsculas; ordena por quantidade (maior primeiro). 04/11/2026 (Cardoso).
function paPecasPorTipo(linhas){var m={},ord=[];(linhas||[]).forEach(function(l){var nome=String(l.peca||'').split(' — ')[0].trim()||'(sem nome)',k=nome.toLowerCase(),q=+l.quantidade||0,c=q*(+l.valor_unitario||0),rv=q*(+l.preco_venda||0),pl=l.status!=='encomendada';
  if(!m[k]){m[k]={tipo:nome,q:0,c:0,rv:0,qp:0,cp:0,rp:0};ord.push(k);}var o=m[k];o.q+=q;o.c+=c;o.rv+=rv;if(pl){o.qp+=q;o.cp+=c;o.rp+=rv;}});
  return ord.map(function(k){return m[k];}).sort(function(a,b){return b.q-a.q||a.tipo.localeCompare(b.tipo,'pt-BR');});}
// ─── 📄 PDF do Saldo de Compras Anual (Peças) — 04/11/2026 (Cardoso) ─────
// jsPDF + AutoTable carregados sob demanda (cdnjs); gera e baixa o arquivo com os números que estão na tela.
function paCarregarScript(src){return new Promise(function(ok,erro){if(document.querySelector('script[src="'+src+'"]'))return ok();var e=document.createElement('script');e.src=src;e.onload=function(){ok();};e.onerror=function(){erro(new Error('Não foi possível carregar '+src));};document.head.appendChild(e);});}
async function paPecasPDF(){
  var C=paCache.pecasCalc;if(!C){showToast('Abra a tela primeiro.','info');return;}
  try{
    showToast('Gerando o PDF…','info');
    await paCarregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    await paCarregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
    var J=window.jspdf&&window.jspdf.jsPDF;if(!J)throw new Error('Biblioteca de PDF indisponível');
    var doc=new J({orientation:'landscape',unit:'mm',format:'a4'}),W=doc.internal.pageSize.getWidth();
    function v(x){return x===null||x===undefined||!isFinite(x)?'—':(x<-0.005?'-':'')+Math.abs(Math.round(x*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
    function n0(x){return x===null||x===undefined||!isFinite(x)?'—':Math.round(x).toLocaleString('pt-BR');}
    function pc(x){return x===null||x===undefined||!isFinite(x)?'—':x.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
    var SEG={varejo:'Varejo',atacado:'Atacado'},cor=[200,40,60],cinza=[90,90,90];
    var hoje=new Date(),quando=hoje.toLocaleDateString('pt-BR')+' '+hoje.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('Ciclo da Arte — Saldo de Compras Anual (Peças) '+C.ano+' · Visão '+{orc:'Orçado',ideal:'Ideal',cmp:'Orçado × Ideal'}[C.vis||'orc'],14,15);
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor.apply(doc,cinza);
    doc.text('Planejamento Anual · Análises e Decisões › Compras de Produção · período de compra '+C.mesesRest+' · gerado em '+quando,14,21);doc.setTextColor(0,0,0);
    var y=27;
    function titulo(t){doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor.apply(doc,cor);doc.text(t,14,y);doc.setTextColor(0,0,0);y+=2;}
    var base={theme:'grid',styles:{font:'helvetica',fontSize:8,cellPadding:1.6,lineColor:[210,210,210],lineWidth:0.1},headStyles:{fillColor:[35,38,52],textColor:255,fontStyle:'bold',halign:'center'},margin:{left:14,right:14}};
    // 1
    titulo('1. Disponível para peças até o fim do exercício');
    var rc=C.restCompra||0;
    var cmpP=C.vis==='cmp',bf={fontStyle:'bold'};
    if(cmpP)doc.autoTable(Object.assign({},base,{startY:y,tableWidth:200,head:[['','Pelo orçado','por mês','Pelo ideal','por mês']],body:[
      ['Saldo (Saldo de Compras Anual R$)',v(C.BO.podeTot),rc?v(C.BO.podeTot/rc):'—',v(C.BI.podeTot),rc?v(C.BI.podeTot/rc):'—'],
      ['(-) Reserva para Montagem Coleções',v(C.BO.reservaMont),'',v(C.BI.reservaMont),''],
      [{content:'= Disponível para peças',styles:bf},{content:v(C.BO.podePecas),styles:bf},rc?v(C.BO.podePecas/rc):'—',{content:v(C.BI.podePecas),styles:bf},rc?v(C.BI.podePecas/rc):'—']],
      columnStyles:{1:{halign:'right'},2:{halign:'right'},3:{halign:'right'},4:{halign:'right'}}}));
    else doc.autoTable(Object.assign({},base,{startY:y,tableWidth:150,head:[['','R$','por mês']],body:[
      ['Saldo pelo '+(C.vis==='ideal'?'ideal':'orçado')+' (Saldo de Compras Anual R$)',v(C.podeTot),rc?v(C.podeTot/rc):'—'],
      ['(-) Reserva para Montagem Coleções',v(C.reservaMont),''],
      [{content:'= Disponível para peças',styles:bf},{content:v(C.podePecas),styles:bf},rc?v(C.podePecas/rc):'—']],
      columnStyles:{1:{halign:'right'},2:{halign:'right'}}}));
    y=doc.lastAutoTable.finalY+8;
    // 2
    titulo('2. Previsto por segmento e grupo — receita de '+C.mesesRest);
    var body2=[],KS=['rec','disp','pecas','pecasO','pecasI','qp','cp','saldo','saldoO','saldoI'],TT={};KS.forEach(function(k){TT[k]=0;});
    function cs(val,st){return {content:v(val),styles:Object.assign({},st||{},{textColor:val<-0.005?cor:[20,120,60]})};}
    ['varejo','atacado'].forEach(function(sg){var xs=C.G.filter(function(x){return x.seg===sg;});if(!xs.length)return;
      var t={};KS.forEach(function(k){t[k]=0;});xs.forEach(function(x){t.rec+=x.rec;t.disp+=x.disp;t.pecas+=x.pecas||0;t.pecasO+=x.pecasO||0;t.pecasI+=x.pecasI||0;t.qp+=x.pl.qp;t.cp+=x.pl.cp;t.saldo+=x.saldo;t.saldoO+=x.saldoO;t.saldoI+=x.saldoI;});
      KS.forEach(function(k){TT[k]+=t[k];});
      var st={fontStyle:'bold',fillColor:[238,238,242]},c0={content:SEG[sg].toUpperCase()+' (custo ideal '+pc(C.pctIdeal[sg])+')',styles:st},e={content:'',styles:st};
      if(cmpP)body2.push([c0,{content:v(t.rec),styles:st},e,e,e,{content:n0(t.pecasO),styles:st},{content:n0(t.pecasI),styles:st},{content:n0(t.qp)+' pç / '+v(t.cp),styles:st},cs(t.saldoO,st),cs(t.saldoI,st)]);
      else body2.push([c0,{content:v(t.rec),styles:st},e,{content:v(t.disp),styles:st},e,e,{content:n0(t.pecas),styles:st},{content:n0(t.qp)+' pç / '+v(t.cp),styles:st},cs(t.saldo,st)]);
      xs.forEach(function(x){var org=x.fonte==='cal'?'Calendário ('+x.nEv+')':'Orçamento',cu=v(x.custo)+(x.custoFonte==='plano'?' (plano)':' (alvo)'),pl=n0(x.pl.qp)+' pç / '+v(x.pl.cp);
        if(cmpP)body2.push(['   '+x.nome,v(x.rec),org,v(x.ticket),cu,n0(x.pecasO),n0(x.pecasI),pl,cs(x.saldoO),cs(x.saldoI)]);
        else body2.push(['   '+x.nome,v(x.rec),org,v(x.disp)+' ('+pc(x.share*100)+')',v(x.ticket),cu,n0(x.pecas),pl,cs(x.saldo)]);});});
    if(cmpP){body2.push([{content:'TOTAL',styles:bf},{content:v(TT.rec),styles:bf},'','','',{content:n0(TT.pecasO),styles:bf},{content:n0(TT.pecasI),styles:bf},{content:n0(TT.qp)+' pç / '+v(TT.cp),styles:bf},cs(TT.saldoO,bf),cs(TT.saldoI,bf)]);
      doc.autoTable(Object.assign({},base,{startY:y,head:[['Segmento / Grupo','Receita prevista','Origem','Ticket médio','Custo por peça','Peças pelo orçado','Peças pelo ideal','Planejado','Saldo orçado (R$)','Saldo ideal (R$)']],body:body2,
        columnStyles:{1:{halign:'right'},3:{halign:'right'},4:{halign:'right'},5:{halign:'right'},6:{halign:'right'},7:{halign:'right'},8:{halign:'right'},9:{halign:'right'}}}));}
    else{body2.push([{content:'TOTAL',styles:bf},{content:v(TT.rec),styles:bf},'',{content:v(TT.disp),styles:bf},'','',{content:n0(TT.pecas),styles:bf},{content:n0(TT.qp)+' pç / '+v(TT.cp),styles:bf},cs(TT.saldo,bf)]);
      doc.autoTable(Object.assign({},base,{startY:y,head:[['Segmento / Grupo','Receita prevista','Origem','R$ disponível ('+(C.vis==='ideal'?'ideal':'orçado')+')','Ticket médio','Custo por peça','Peças previstas','Planejado','Saldo (R$)']],body:body2,
        columnStyles:{1:{halign:'right'},3:{halign:'right'},4:{halign:'right'},5:{halign:'right'},6:{halign:'right'},7:{halign:'right'},8:{halign:'right'}}}));}
    y=doc.lastAutoTable.finalY+4;
    doc.setFontSize(7.5);doc.setTextColor.apply(doc,cinza);
    doc.text(doc.splitTextToSize('Receita prevista: Calendário (projeção dos eventos não cancelados) nos grupos de eventos — Shows de artistas e Feiras e bazares; nos demais, Orçamento previsto ÷ 12 × meses restantes. R$ disponível = disponível para peças × (receita × custo ideal do grupo) ÷ soma dos grupos. Peças previstas = R$ disponível ÷ custo por peça (custo médio do plano ou ticket × custo ideal). Saldo = R$ disponível - custo planejado.',W-28),14,y);doc.setTextColor(0,0,0);
    // 3
    doc.addPage();y=15;
    titulo('3. Tabela de Peças a Comprar');
    var L=C.linhasPDF||[],tq=0,tc=0,tr=0,tqp=0,tcp=0;
    var body3=L.map(function(l){tq+=l.q;tc+=l.ct;tr+=l.rt;if(l.status==='planejada'){tqp+=l.q;tcp+=l.ct;}var p=l.rt?l.ct/l.rt*100:null,acima=p!==null&&p>C.pctIdeal[l.seg]+0.005;
      return [l.mes,SEG[l.seg],l.grupo,l.centro,l.peca,n0(l.q),v(l.cu),v(l.pv),v(l.ct),v(l.rt),{content:p===null?'—':pc(p)+(acima?' acima':' ok'),styles:{textColor:acima?cor:[20,120,60]}},l.status];});
    body3.push([{content:'TOTAL DO PERÍODO',colSpan:5,styles:{fontStyle:'bold'}},{content:n0(tq),styles:{fontStyle:'bold'}},'','',{content:v(tc),styles:{fontStyle:'bold'}},{content:v(tr),styles:{fontStyle:'bold'}},{content:tr?pc(tc/tr*100):'—',styles:{fontStyle:'bold'}},'']);
    doc.autoTable(Object.assign({},base,{startY:y,head:[['Mês','Segmento','Grupo','Centro de receita','Peça','Qtd','Custo unit.','Preço unit.','Custo total','Receita total','% custo','Status']],
      body:L.length?body3:[[{content:'Nenhuma peça lançada.',colSpan:12}]],styles:Object.assign({},base.styles,{fontSize:7.2}),
      columnStyles:{5:{halign:'right'},6:{halign:'right'},7:{halign:'right'},8:{halign:'right'},9:{halign:'right'},10:{halign:'right'}}}));
    y=doc.lastAutoTable.finalY+6;
    // Totais por segmento e grupo (tabela)
    if(L.length){
      var agg={},ordem=[];L.forEach(function(l){var k=l.seg+'|'+l.grupo;if(!agg[k]){agg[k]={seg:l.seg,grupo:l.grupo,q:0,ct:0,rt:0};ordem.push(k);}agg[k].q+=l.q;agg[k].ct+=l.ct;agg[k].rt+=l.rt;});
      ordem.sort();var body4=ordem.map(function(k){var a=agg[k];return [SEG[a.seg],a.grupo,n0(a.q),v(a.ct),v(a.rt),a.rt?pc(a.ct/a.rt*100):'—'];});
      body4.push([{content:'TOTAL',colSpan:2,styles:{fontStyle:'bold'}},{content:n0(tq),styles:{fontStyle:'bold'}},{content:v(tc),styles:{fontStyle:'bold'}},{content:v(tr),styles:{fontStyle:'bold'}},{content:tr?pc(tc/tr*100):'—',styles:{fontStyle:'bold'}}]);
      if(y>170){doc.addPage();y=15;}
      titulo('Totais da tabela por segmento e grupo');
      doc.autoTable(Object.assign({},base,{startY:y,tableWidth:180,head:[['Segmento','Grupo','Peças','Custo total','Receita total','% custo']],body:body4,columnStyles:{2:{halign:'right'},3:{halign:'right'},4:{halign:'right'},5:{halign:'right'}}}));
      y=doc.lastAutoTable.finalY+4;doc.setFontSize(7.5);doc.setTextColor.apply(doc,cinza);
      // Totais por tipo de peça
      var body5=paPecasPorTipo(L).map(function(o){return [o.tipo,n0(o.q),v(o.c),v(o.rv),o.rv?pc(o.c/o.rv*100):'—',o.q?v(o.c/o.q):'—',o.q?v(o.rv/o.q):'—'];});
      body5.push([{content:'TOTAL',styles:{fontStyle:'bold'}},{content:n0(tq),styles:{fontStyle:'bold'}},{content:v(tc),styles:{fontStyle:'bold'}},{content:v(tr),styles:{fontStyle:'bold'}},{content:tr?pc(tc/tr*100):'—',styles:{fontStyle:'bold'}},'','']);
      if(y>165){doc.addPage();y=15;}else y+=4;
      titulo('Totais por tipo de peça');
      doc.autoTable(Object.assign({},base,{startY:y,tableWidth:180,head:[['Tipo de peça','Peças','Custo total','Receita total','% custo','Custo médio','Preço médio']],body:body5,columnStyles:{1:{halign:'right'},2:{halign:'right'},3:{halign:'right'},4:{halign:'right'},5:{halign:'right'},6:{halign:'right'}}}));
      y=doc.lastAutoTable.finalY+4;doc.setFontSize(7.5);doc.setTextColor.apply(doc,cinza);
      doc.text(doc.splitTextToSize('Tipo de peça = nome antes do " — " (sem o evento ou canal). Receita total é potencial: supõe que todas as peças sejam vendidas no período, pelo preço cheio. Planejadas: '+n0(tqp)+' pç / R$ '+v(tcp)+' (entram no saldo do item 2); encomendadas já estão nas Provisões.',W-28),14,y);doc.setTextColor(0,0,0);
    }
    // Rodapé
    var np=doc.internal.getNumberOfPages();
    for(var i=1;i<=np;i++){doc.setPage(i);doc.setFontSize(7.5);doc.setTextColor.apply(doc,cinza);doc.text('Ciclo da Arte · Saldo de Compras Anual (Peças) '+C.ano+' · '+quando,14,doc.internal.pageSize.getHeight()-7);doc.text('Página '+i+' de '+np,W-14,doc.internal.pageSize.getHeight()-7,{align:'right'});}
    var nome='Saldo_Compras_Pecas_'+C.ano+'_em_'+hoje.toLocaleDateString('pt-BR').replace(/\//g,'-')+'.pdf';
    doc.save(nome);showToast('PDF gerado: '+nome,'success');
  }catch(e){paErro(e,'Não foi possível gerar o PDF');}
}
function paSimSegTag(s){return '<span class="pa-sim-seg '+(s==='atacado'?'at':'vj')+'">'+(s==='atacado'?'AT':'VJ')+'</span>';}
function paPecasForm(mesPad){
  var g=paPecas.grupos||[];
  return '<div class="card pa-pc-form"><div class="pa-filtros" style="margin:0;align-items:flex-end">'+
    '<label>Mês<select id="pa-pc-mes">'+PA_MESES.map(function(n,i){return '<option value="'+(i+1)+'"'+(i+1===mesPad?' selected':'')+'>'+n+'</option>';}).join('')+'</select></label>'+
    '<label>Segmento *<select id="pa-pc-seg" onchange="paPecasSegMudou()"><option value="">— escolha —</option><option value="varejo">Varejo</option><option value="atacado">Atacado</option></select></label>'+
    '<label>Grupo *<select id="pa-pc-grupo" onchange="paPecasGrupoMudou()"><option value="">— escolha o segmento —</option></select></label>'+
    '<label>Centro de receita<select id="pa-pc-centro"><option value="">— Geral do grupo —</option></select></label>'+
    '<label style="flex:1;min-width:200px">Peça *<input id="pa-pc-peca" maxlength="120" placeholder="Ex.: T-shirt Luedji preta"></label>'+
    '<label>Qtd *<input id="pa-pc-qtd" inputmode="decimal" style="width:80px"></label>'+
    '<label>Custo unit. compra (R$) *<input id="pa-pc-vu" inputmode="decimal" style="width:120px"></label>'+
    '<label>Preço unit. venda (R$) *<input id="pa-pc-pv" inputmode="decimal" style="width:120px"></label>'+
    '<label>Status<select id="pa-pc-st"><option value="planejada">Planejada</option><option value="encomendada">Encomendada</option></select></label>'+
    '<button class="btn btn-primary btn-sm" id="pa-pc-btn" onclick="paPecasSalvar()">＋ Adicionar peça</button>'+
    '<button class="btn btn-ghost btn-sm" id="pa-pc-cancel" style="display:none" onclick="paPecasCancelar()">Cancelar</button>'+
    '</div></div>';
}
// Segmento → grupos daquele segmento (o segmento vem do cadastro do grupo em Grupos e Metas; não é gravado na linha)
function paPecasSegMudou(selGrupo){
  var ss=document.getElementById('pa-pc-seg'),gs=document.getElementById('pa-pc-grupo');if(!ss||!gs)return;
  var sg=ss.value,lst=(paPecas.grupos||[]).filter(function(g){return ((g.segmento==='atacado')?'atacado':'varejo')===sg;});
  gs.innerHTML='<option value="">'+(sg?'— escolha —':'— escolha o segmento —')+'</option>'+lst.map(function(x){return '<option value="'+x.id+'">'+paEsc(x.nome)+'</option>';}).join('');
  if(selGrupo)gs.value=String(selGrupo);
  paPecasGrupoMudou();
}
function paPecasGrupoMudou(sel){
  var gs=document.getElementById('pa-pc-grupo'),cs=document.getElementById('pa-pc-centro');if(!gs||!cs)return;
  var gid=gs.value,lst=(paPecas.centrosRec||[]).filter(function(cc){return String(cc.grupo_id)===String(gid);});
  cs.innerHTML='<option value="">— Geral do grupo —</option>'+lst.map(function(cc){return '<option value="'+cc.id+'">'+paEsc(cc.nome)+'</option>';}).join('');
  if(sel)cs.value=String(sel);
}
function paPecasEditar(id){
  var l=(paPecas.linhas||[]).find(function(x){return String(x.id)===String(id);});if(!l)return;
  paPecas.editId=id;
  var gL=(paPecas.grupos||[]).find(function(g){return String(g.id)===String(l.grupo_id);});
  document.getElementById('pa-pc-mes').value=String(l.mes);document.getElementById('pa-pc-seg').value=(gL&&gL.segmento==='atacado')?'atacado':'varejo';paPecasSegMudou(l.grupo_id);paPecasGrupoMudou(l.centro_custo_id||'');
  document.getElementById('pa-pc-peca').value=l.peca;document.getElementById('pa-pc-qtd').value=paValorInput(l.quantidade).replace(/,00$/,'');document.getElementById('pa-pc-vu').value=paValorInput(l.valor_unitario);document.getElementById('pa-pc-pv').value=+l.preco_venda?paValorInput(l.preco_venda):'';document.getElementById('pa-pc-st').value=l.status;
  document.getElementById('pa-pc-btn').textContent='💾 Salvar alteração';document.getElementById('pa-pc-cancel').style.display='';
  document.querySelector('.pa-pc-form').scrollIntoView({behavior:'smooth',block:'center'});
}
function paPecasCancelar(){paPecas.editId=null;navigatePlanejamento('pecas');}
async function paPecasSalvar(){
  if(!paPodeEditar())return;
  var mes=+document.getElementById('pa-pc-mes').value,gid=document.getElementById('pa-pc-grupo').value,cc=document.getElementById('pa-pc-centro').value,peca=document.getElementById('pa-pc-peca').value.trim();
  var q=paParseValor(document.getElementById('pa-pc-qtd').value),vu=paParseValor(document.getElementById('pa-pc-vu').value),pv=paParseValor(document.getElementById('pa-pc-pv').value),st=document.getElementById('pa-pc-st').value;
  if(!document.getElementById('pa-pc-seg').value){showToast('Escolha o segmento.','error');return;}
  if(!gid){showToast('Escolha o grupo.','error');return;}
  if(!peca){showToast('Informe a peça.','error');return;}
  if(!(q>0)){showToast('Informe a quantidade (maior que zero).','error');return;}
  if(!(vu>0)){showToast('Informe o custo unitário de compra.','error');return;}
  if(!(pv>0)){showToast('Informe o preço unitário de venda.','error');return;}
  var quem=(window.cu&&cu.email)||null,agora=new Date().toISOString();
  var row={ano:paEstado.ano,mes:mes,grupo_id:+gid,centro_custo_id:cc?+cc:null,peca:peca,quantidade:paNum(q),valor_unitario:paNum(vu),preco_venda:paNum(pv),status:st,atualizado_por:quem,atualizado_em:agora};
  try{
    if(paPecas.editId){await sb.patch('cda_pa_pecas_compra',paPecas.editId,row);showToast('Peça atualizada','success');}
    else{row.criado_por=quem;await sb.post('cda_pa_pecas_compra',row);showToast('Peça adicionada','success');}
    paPecas.editId=null;navigatePlanejamento('pecas');
  }catch(e){paErro(e,'Não foi possível salvar a peça');}
}
async function paPecasExcluir(id){
  if(!paPodeEditar())return;
  var l=(paPecas.linhas||[]).find(function(x){return String(x.id)===String(id);});
  if(!confirm('Excluir "'+(l?l.peca:'esta peça')+'" da Tabela de Peças a Comprar?'))return;
  try{await sb.del('cda_pa_pecas_compra',id);showToast('Peça excluída','success');navigatePlanejamento('pecas');}catch(e){paErro(e,'Não foi possível excluir');}
}
function paFormulaPecas(){
  var C=paCache.pecasCalc;if(!C){showToast('Abra a tela primeiro.','info');return;}
  function v(x){return x===null||x===undefined||!isFinite(x)?'—':(x<-0.005?'−':'')+paValor(Math.abs(x));}
  function pc(x){return x===null||x===undefined||!isFinite(x)?'—':x.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function n0(x){return x===null||x===undefined||!isFinite(x)?'—':Math.round(x).toLocaleString('pt-BR');}
  function passo(n,tit,linhas,orig){return '<div class="pa-form-passo"><div class="pa-form-tit"><span>'+n+'</span>'+tit+'</div><table class="pa-form-tbl">'+linhas.map(function(l){return '<tr class="'+(l[3]||'')+'"><td>'+l[0]+'</td><td class="pa-form-conta">'+(l[1]||'')+'</td><td class="pa-form-val">'+(l[2]||'')+'</td></tr>';}).join('')+'</table>'+(orig?'<div class="pa-form-orig">Fonte: '+orig+'</div>':'')+'</div>';}
  var vis=C.vis||'orc',BS=vis==='cmp'?[['orçado',C.BO,'O'],['ideal',C.BI,'I']]:[[vis==='ideal'?'ideal':'orçado',vis==='ideal'?C.BI:C.BO,vis==='ideal'?'I':'O']];
  var h='<div class="modal-box pa-modal-wide"><div class="modal-title">🧮 Fórmula das peças — Saldo de Compras Anual (Peças) · Visão '+{orc:'Orçado',ideal:'Ideal',cmp:'Orçado × Ideal'}[vis]+'</div><p class="pa-info" style="margin:4px 0 12px">Calculado agora com os mesmos dados da tela ('+C.ano+'). A conta usa todas as casas decimais.</p>',n=1;
  BS.forEach(function(b){h+=passo(n++,'Disponível para peças — pelo '+b[0],[
    ['Saldo pelo '+b[0]+' (Saldo de Compras Anual R$)','',v(b[1].podeTot)],
    ['(−) Reserva para Montagem Coleções','',v(b[1].reservaMont)],
    ['= Disponível para peças',v(b[1].podeTot)+' − '+v(b[1].reservaMont),v(b[1].podePecas),'forte']],'Saldo de Compras Anual (R$)');});
  h+=passo(n++,'Custo ideal da receita prevista de cada grupo',C.G.map(function(x){return [paEsc(x.nome)+' <span class="pa-orig">('+(x.fonte==='cal'?'Calendário':'Orçamento')+')</span>',v(x.rec)+' × '+pc(C.pctIdeal[x.seg]),v(x.need)];}).concat([['Total','',v(C.needTot),'forte']]),'Receita: Calendário Comercial (eventos não cancelados) ou Orçamento › Previsto ÷ 12 × meses restantes · % ideal: Mix de Vendas › ⚙ Referências');
  C.G.forEach(function(x){
    var ls=[['Fatia do grupo',v(x.need)+' ÷ '+v(C.needTot),pc(x.share*100)]];
    BS.forEach(function(b){ls.push(['R$ disponível pelo '+b[0],v(b[1].podePecas)+' × '+pc(x.share*100),v(x['disp'+b[2]]),'forte']);});
    ls=ls.concat([['Ticket médio de venda por peça ('+(x.tkFonte==='grupo'?'do grupo':'do segmento')+', '+n0(x.tkPc)+' pç no Histórico)','',v(x.ticket)]]);
    if(x.custoFonte==='plano')ls.push(['Custo por peça (média das peças planejadas)',v(x.pl.cp)+' ÷ '+n0(x.pl.qp)+' pç',v(x.custo)]);
    else ls.push(['Custo por peça (ticket × custo ideal)',v(x.ticket)+' × '+pc(C.pctIdeal[x.seg]),v(x.custo)]);
    BS.forEach(function(b){var D=x['disp'+b[2]];ls.push(['Peças previstas pelo '+b[0],v(D)+' ÷ '+v(x.custo),n0(x['pecas'+b[2]]),'final']);
      ls.push(['Saldo após o planejado (pelo '+b[0]+')',v(D)+' − '+v(x.pl.cp),v(x['saldo'+b[2]])]);});
    h+=passo(n++,paEsc(x.nome)+' · '+PA_SEG_NOME[x.seg],ls);});
  h+='<div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>';
  openModal(h);
}
(function(){var s=document.getElementById('pa-estilos');if(s)s.textContent+='\n.pa-pc-form{margin-bottom:12px;padding:12px}.pa-pc-tbl tr.pa-pc-enc td{opacity:.65}.pa-pc-tbl td:nth-child(3),.pa-pc-tbl td:nth-child(4),.pa-pc-tbl td:nth-child(5),.pa-pc-tbl th:nth-child(3),.pa-pc-tbl th:nth-child(4),.pa-pc-tbl th:nth-child(5){text-align:left;font-family:var(--ff-b)}.pa-pc-grp td:first-child{white-space:normal}.pa-pc-tots{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.pa-pc-tt{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted2);margin:0 0 4px}@media(max-width:900px){.pa-pc-tots{grid-template-columns:1fr}}';})();

// ─── Comparativo de Modelo — Ciclo × Mercado (Previsto vs. Realizado, antes da Visão Anual — 01/11/2026) — 27/10/2026 ─────
// Por grupo do ecossistema e centro: Realizado (base da Estrutura: consolidado ou média), Mercado (meta Ciclo),
// Marca comum (referência). Diferença total = Realizado − Marca = (Mercado − Marca: escolha do modelo, já aceita
// na meta) + (Realizado − Mercado: acima da própria meta, a reduzir).
async function paComparativoModelo(){
  var aba=paEstado.modeloAba==='fixa'||paEstado.modeloAba==='global'?paEstado.modeloAba:'variavel';
  var modos=aba==='global'?['variavel','fixa']:[aba];
  var r=await Promise.all([paCarregarHierarquia(),sb.get('cda_grupo','order=tipo,ordem,id').catch(function(){return [];})].concat(modos.map(function(m){return paEstruturaCustos(m,{soDados:true});})));
  var h=r[0];paCache.grupos=r[1]||[];
  var Es=r.slice(2),E=Es[0];
  var metas=E.metas,recMes=E.recMes,d=E.d;
  function tem(v){return v!==null&&v!==undefined&&!isNaN(v);}
  function pct(v){return recMes?v/recMes*100:null;}
  function fp2(v){return tem(v)?(Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';}
  function fpp(v){if(!tem(v))return '—';if(Math.abs(v)<0.005)return '0,00';return (v>0?'+':'−')+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
  var porId={};h.centros.forEach(function(cc){porId[String(cc.id)]=cc;});
  // Centros (Produção vem somada VJ+AT por tipo de custo, como na Estrutura)
  var b=paNorm(paEstado.busca||''),fSub=paEstado.subcontaId?String(paEstado.subcontaId):'',fCc=paEstado.centroId?String(paEstado.centroId):'',fGr=paEstado.grupoId?String(paEstado.grupoId):'';
  var itens=[];
  Es.forEach(function(E,ix){var natE=modos[ix];E.ordem.forEach(function(k){(E.linhas[k].cs||[]).forEach(function(c){
    var ids=(c.ids||[c.id]).map(String),ccs=ids.map(function(i){return porId[i];}).filter(Boolean);
    var marca=null,motivos=[];
    ids.forEach(function(i){var mt=metas['cc:'+i]||{};if(tem(mt.marca))marca=(marca||0)+mt.marca;if(mt.motivo&&motivos.indexOf(mt.motivo)<0)motivos.push(mt.motivo);});
    var g=null;ccs.some(function(cc){g=paGrupoDe(cc);return !!g;});
    var it={nat:natE,nome:c.nome,ids:ids,subs:ccs.map(function(cc){return String(cc.subconta_id);}),grupo:g,real:c.base,realP:pct(c.base),merc:c.merc,mercAuto:!!c.mercAuto,marca:marca,motivo:motivos.join(' · '),usaCons:c.cons!==null&&c.cons!==undefined};
    if(fSub&&it.subs.indexOf(fSub)<0)return;
    if(fCc&&it.ids.indexOf(fCc)<0)return;
    if(fGr&&!(g&&String(g.id)===fGr))return;
    if(b&&paNorm(it.nome).indexOf(b)<0&&paNorm(g?g.nome:'').indexOf(b)<0)return;
    if(!(Math.abs(it.real)>0.005||tem(it.merc)&&it.merc>0.0001||tem(it.marca)&&it.marca>0.0001))return; // sem valor, sem meta e sem referência
    itens.push(it);
  });});});
  function calc(o){o.dif=tem(o.realP)&&tem(o.marca)?o.realP-o.marca:null;o.modelo=tem(o.merc)&&tem(o.marca)?o.merc-o.marca:null;o.reduzir=tem(o.realP)&&tem(o.merc)?o.realP-o.merc:null;return o;}
  itens.forEach(calc);
  // Agrupa pelos grupos do ecossistema (ordem do cadastro); sem grupo por último
  var blocos=[];
  modos.forEach(function(nat){
    var grupos=paCache.grupos.filter(function(g){return g.tipo==='Despesa'&&g.natureza===nat;}).sort(function(a,b){return (a.ordem||0)-(b.ordem||0);});
    var bl=grupos.map(function(g){return {nat:nat,g:g,nome:g.nome,itens:itens.filter(function(i){return i.nat===nat&&i.grupo&&i.grupo.id===g.id;})};});
    var sem=itens.filter(function(i){return i.nat===nat&&(!i.grupo||i.grupo.natureza!==nat);});if(sem.length)bl.push({nat:nat,g:null,nome:'Sem grupo',itens:sem});
    bl=bl.filter(function(x){return x.itens.length;});
    if(bl.length&&modos.length>1)bl[0].titulo=nat==='variavel'?'DESPESAS VARIÁVEIS':'DESPESAS FIXAS';
    blocos=blocos.concat(bl);
  });
  function soma(lista){var o={real:0,merc:0,marca:0,temM:false,temK:false};lista.forEach(function(i){o.real+=i.real||0;if(tem(i.merc)){o.merc+=i.merc;o.temM=true;}if(tem(i.marca)){o.marca+=i.marca;o.temK=true;}});
    o.realP=pct(o.real);if(!o.temM)o.merc=null;if(!o.temK)o.marca=null;return calc(o);}
  blocos.forEach(function(x){x.s=soma(x.itens);x.itens.sort(function(a,b){return b.real-a.real;});});
  var T=soma(itens),TV=soma(itens.filter(function(i){return i.nat==='variavel';})),TF=soma(itens.filter(function(i){return i.nat==='fixa';}));
  // Células
  function cReal(o){return paValor(o.real)+'<br><span class="pa-orig">'+fp2(o.realP)+'</span>';}
  function cDif(o){if(!tem(o.dif))return '—';var rs=o.dif/100*recMes;return '<b style="color:'+(o.dif>0.005?'var(--red)':'var(--green)')+'">'+fpp(o.dif)+'</b><br><span class="pa-orig">'+(o.dif>0?'+':'−')+paValor(Math.abs(rs))+'</span>';}
  function cModelo(o,motivo){if(!tem(o.modelo))return '—';var cor=o.modelo>0.005?'var(--gold2)':(o.modelo<-0.005?'var(--green)':'');
    return '<span style="color:'+cor+';font-weight:600"'+(motivo?' title="'+paEsc(motivo)+'"':'')+'>'+fpp(o.modelo)+(motivo?' ⓘ':'')+'</span>';}
  function cReduzir(o){if(!tem(o.reduzir))return '<span class="pa-mut" title="Sem Mercado (meta) cadastrado">sem meta</span>';var rs=o.reduzir/100*recMes;
    if(o.reduzir<=0.005)return '<span style="color:var(--green)">dentro</span><br><span class="pa-orig">'+paValor(Math.abs(rs))+' de folga</span>';
    return '<b style="color:var(--red)">↓ '+paValor(rs)+'</b><br><span class="pa-orig">'+fpp(o.reduzir)+' p.p.</span>';}
  var linhasHtml='';
  blocos.forEach(function(x){
    var s=x.s;
    if(x.titulo)linhasHtml+='<tr class="conta desp"><td colspan="8">'+x.titulo+'</td></tr>';
    linhasHtml+='<tr class="sub"><td>'+paEsc(x.nome)+' <span class="pa-mut" style="font-size:10.5px">'+x.itens.length+' centro'+(x.itens.length===1?'':'s')+'</span></td><td>'+cReal(s)+'</td><td>'+fp2(s.merc)+'</td><td>'+fp2(s.marca)+'</td><td>'+cDif(s)+'</td><td>'+cModelo(s)+'</td><td>'+cReduzir(s)+'</td><td></td></tr>';
    if(paEstado.sintetico)return;
    x.itens.forEach(function(i){
      linhasHtml+='<tr class="cc"><td>'+paEsc(i.nome)+'</td><td>'+cReal(i)+(i.usaCons?'<br><span class="pa-orig" title="Base = valor consolidado cadastrado">consolidado</span>':'')+'</td><td>'+fp2(i.merc)+(i.mercAuto?' <span title="Calculado pelo Mix de Vendas">🔗</span>':'')+'</td><td>'+fp2(i.marca)+'</td><td>'+cDif(i)+'</td><td>'+cModelo(i,i.motivo)+'</td><td>'+cReduzir(i)+'</td>'+
        '<td class="pa-mot" title="'+paEsc(i.motivo||'')+'">'+(i.motivo?'<div>'+paEsc(i.motivo)+'</div>':'<span class="pa-mut">—</span>')+'</td></tr>';
    });
  });
  var filtrando=!!(b||fSub||fCc||fGr);
  function linhaTot(rot,o,cls){return '<tr class="'+cls+'"><td>'+rot+'</td><td>'+cReal(o)+'</td><td>'+fp2(o.merc)+'</td><td>'+fp2(o.marca)+'</td><td>'+cDif(o)+'</td><td>'+cModelo(o)+'</td><td>'+cReduzir(o)+'</td><td></td></tr>';}
  function linhaRes(rot,sub,real,merc,marca){var rp=pct(real);
    return '<tr class="conta rec"><td>'+rot+'<br><span class="pa-orig" style="font-weight:400">'+sub+'</span></td><td><span style="color:'+(real<0?'var(--red)':'')+'">'+paValor(real)+'</span><br><span class="pa-orig">'+fp2(rp)+'</span></td><td>'+fp2(merc)+'</td><td>'+fp2(marca)+'</td>'+
      '<td colspan="3" style="text-align:center;font-size:11px">'+(tem(marca)&&tem(rp)?'Ciclo '+(rp-marca>=0?'+':'−')+Math.abs(rp-marca).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' p.p. vs marca comum'+(tem(merc)?' · '+(rp-merc>=0?'+':'−')+Math.abs(rp-merc).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' p.p. vs meta':''):'')+'</td><td></td></tr>';}
  function sub100(v){return tem(v)?100-v:null;}
  var rot=function(t){return filtrando?t+' (filtrado)':t;};
  if(aba==='variavel'){
    linhasHtml+=linhaTot(rot('TOTAL VARIÁVEIS'),T,'conta desp');
    if(!filtrando)linhasHtml+=linhaRes('MARGEM DE CONTRIBUIÇÃO','100% − variáveis · quanto maior, melhor',recMes-T.real,sub100(T.merc),sub100(T.marca));
  }else if(aba==='fixa'){
    linhasHtml+=linhaTot(rot('TOTAL FIXOS'),T,'conta desp');
  }else{
    linhasHtml+=linhaTot(rot('TOTAL VARIÁVEIS'),TV,'conta desp')+linhaTot(rot('TOTAL FIXOS'),TF,'conta desp')+linhaTot(rot('TOTAL GLOBAL (variáveis + fixos)'),T,'conta desp');
    if(!filtrando){
      linhasHtml+=linhaRes('MARGEM DE CONTRIBUIÇÃO','100% − variáveis',recMes-TV.real,sub100(TV.merc),sub100(TV.marca));
      linhasHtml+=linhaRes('RESULTADO OPERACIONAL','100% − variáveis − fixos · negativo = consome caixa',recMes-T.real,tem(TV.merc)&&tem(TF.merc)?100-TV.merc-TF.merc:null,tem(TV.marca)&&tem(TF.marca)?100-TV.marca-TF.marca:null);
    }
  }
  // Abas, filtros e resumo
  function aba_(id,rot,ativo,dica){return '<button class="'+(aba===id?'on':'')+'"'+(ativo?' onclick="paEstado.modeloAba=\''+id+'\';navigatePlanejamento(\'modelo\')"':' disabled style="opacity:.45;cursor:not-allowed"')+' title="'+dica+'">'+rot+'</button>';}
  var abas='<div class="pa-toggle" role="tablist" aria-label="Comparativo">'+aba_('fixa','Despesas Fixas',true,'')+aba_('variavel','Despesas Variáveis',true,'')+aba_('global','Despesas Globais',true,'Variáveis + fixos e resultado operacional')+'</div>';
  var acoes='<button class="btn btn-ghost btn-sm" onclick="navigatePlanejamento(\'grupos\')" title="As metas (Mercado % e Marca comum) são definidas em Estrutura › Grupos e Metas">✏ editar metas → Grupos e Metas</button><button class="btn btn-ghost btn-sm" onclick="paAbrirInfoModelo()">💡 Informações importantes</button><button class="btn btn-ghost btn-sm" onclick="paAbrirResultado()">📊 Resultado anual</button>'+(paPodeEditar()?'<button class="btn btn-ghost btn-sm" onclick="paAbrirReferencias()">⚙ Referências</button>':'')+
    '<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'modelo\')">ℹ️ Tutorial Informativo</button>';
  var html='<div style="margin-bottom:12px">'+abas+'</div>'+paFiltroHTML(d.h,{anos:d.anos,busca:true,centro:true,centroNat:function(n,t){return t!=='RECEITAS'&&(aba==='global'?(n==='variavel'||n==='fixa'):n===aba);},acoes:acoes});
  var info=paBarraResultado({periodo:E.periodo,recMes:recMes,simula:E.simula,recAberto:E.recAberto,ult:E.ult},'');
  // Conclusão
  var rsDif=tem(T.dif)?T.dif/100*recMes:null,rsMod=tem(T.modelo)?T.modelo/100*recMes:null,rsRed=tem(T.reduzir)?T.reduzir/100*recMes:null;
  var top=itens.filter(function(i){return tem(i.reduzir)&&i.reduzir>0.005;}).sort(function(a,b){return b.reduzir-a.reduzir;}).slice(0,5);
  info+='<div class="pa-res-concl" style="margin:10px 0 0">'+(tem(T.dif)?(T.dif>0.005?'<b>A Ciclo gasta '+fpp(T.dif).replace('+','')+' p.p. da receita a mais que a marca comum (≈ '+paBRL(rsDif)+'/mês).</b> ':'<b>A Ciclo gasta '+fpp(-T.dif).replace('+','')+' p.p. a menos que a marca comum.</b> ')+
    (tem(T.modelo)?'Desses, <b style="color:var(--gold2)">'+fpp(T.modelo)+' p.p. ('+(rsMod>=0?'':'−')+paBRL(Math.abs(rsMod))+')</b> são escolhas do modelo da Ciclo, já aceitas na meta (Mercado − Marca, ver Motivo); ':'')+
    (tem(T.reduzir)?'<b style="color:'+(T.reduzir>0.005?'var(--red)':'var(--green)')+'">'+fpp(T.reduzir)+' p.p. ('+(rsRed>=0?'':'−')+paBRL(Math.abs(rsRed))+')</b> '+(T.reduzir>0.005?'estão acima da própria meta — a reduzir.':'de folga em relação à meta.'):'')
    :'Sem referência de marca comum para comparar.')+
    (function(){var ac=0,fo=0;itens.forEach(function(i){if(!tem(i.reduzir))return;if(i.reduzir>0)ac+=i.reduzir;else fo-=i.reduzir;});
      return ac>0.005||fo>0.005?'<br><span style="font-size:12px">O "a reduzir" do total é líquido: centros <b style="color:var(--red)">acima da meta somam '+paBRL(ac/100*recMes)+'/mês</b> e centros <b style="color:var(--green)">abaixo da meta (folga) somam '+paBRL(fo/100*recMes)+'/mês</b> — a redução se faz centro a centro.</span>':'';})()+
    (top.length?'<br><span style="font-size:12px">Maiores valores a reduzir: '+top.map(function(i){return paEsc(i.nome)+' <b>'+paBRL(i.reduzir/100*recMes)+'</b>';}).join(' · ')+'</span>':'')+'</div>';
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-estreita pa-modelo"><thead><tr><th>Grupo / centro de custo</th>'+
    '<th title="Base de comparação da Estrutura: valor consolidado quando cadastrado, senão a média jan–último mês">Realizado Ciclo<br>R$/mês · %</th>'+
    '<th title="Meta da Ciclo (Mercado %), definida em Grupos e Metas. Produção 🔗 = custo ideal do Mix de Vendas">Mercado<br>(meta Ciclo)</th>'+
    '<th title="Referência: marca saudável do mesmo porte, sem loja própria (Grupos e Metas)">Marca<br>comum</th>'+
    '<th title="Realizado − Marca comum, em p.p. da receita e R$/mês">Diferença total<br>Ciclo − Marca</th>'+
    '<th title="Mercado − Marca comum: parte da diferença que é escolha do modelo da Ciclo, já aceita na meta (ver Motivo)">Parte do<br>modelo (p.p.)</th>'+
    '<th title="Realizado − Mercado: quanto a Ciclo está acima da própria meta">A reduzir<br>(acima da meta)</th>'+
    '<th style="text-align:left">Motivo da diferença<br>Mercado × Marca</th></tr></thead><tbody>'+(linhasHtml||'<tr><td colspan="8" class="pa-mut">Nenhum centro com valores para os filtros escolhidos.</td></tr>')+'</tbody></table></div>';
  paCache.infoModelo=info;
  document.getElementById('pa-root').innerHTML=html;
}
function paAbrirInfoModelo(){
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">💡 Informações importantes — Comparativo de Modelo</div>'+(paCache.infoModelo||'<p class="pa-info">Sem dados.</p>')+
    '<p class="pa-info" style="margin-top:10px">Os valores seguem os filtros aplicados na tela.</p><div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button></div></div>');
}
async function paEstruturaCustos(modo,opts){
  modo=modo==='variavel'?'variavel':'fixa';var VAR=modo==='variavel',pg=VAR?'variaveis':'estrutura';
  var ano=paEstado.ano;
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano),paRealizadoAnualMapa(ano-1),sb.get('cda_pa_valor_vigente','order=ano_inicio.desc,mes_inicio.desc'),sb.get('cda_pa_plano_acao','ano=eq.'+ano+'&order=criado_em.desc'),sb.get('cda_pa_vinculo','select=*')]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m),anoBaseMeta=r[1].anoBase,ant=r[2],podeEd=paPodeEditar(),podeMerc=podeEd&&paIsAdmin();
  paCache.vinculos=r[5];
  // Variáveis: mix de vendas (custo ideal da Produção) e receita mensal por canal (para converter consolidados em % de canal)
  var MIX=VAR?paCalcMix(d,metas):null,chanMes={};
  if(MIX)MIX.canais.forEach(function(c){chanMes[String(c.id)]=MIX.ultRec?c.real/MIX.ultRec:0;});
  function recCanaisDe(cc){
    var lv=paVinculosDe('despesa_centro_id',cc.id);if(!lv.length)lv=paVinculosDe('despesa_subconta_id',cc.subconta_id);
    if(!lv.length)return Object.keys(chanMes).reduce(function(a,k){return a+chanMes[k];},0);
    return lv.reduce(function(a,v){return a+(chanMes[String(v.receita_subconta_id)]||0);},0);
  }
  paCache.vigentes=r[3];paCache.metasEstr=metas;paCache.planos=r[4];
  var hojeD=new Date(),refMes=ano<hojeD.getFullYear()?12:(ano>hojeD.getFullYear()?1:hojeD.getMonth()+1);
  var ult=d.ultimo||0,periodo=ult?'jan–'+PA_MESES_AB[ult-1].toLowerCase():'—';
  var restantes=Math.max(12-ult,0),nAlertas=0;
  var soFora=!!paEstado.soFora;
  var acoes='<div class="pa-toggle" role="group" aria-label="Exibição"><button class="'+(soFora?'':'on')+'" onclick="paEstado.soFora=false;navigatePlanejamento(\''+pg+'\')">Todos</button><button class="'+(soFora?'on':'')+'" onclick="paEstado.soFora=true;navigatePlanejamento(\''+pg+'\')">Só acima do mercado</button></div>'+
    '<button class="btn btn-ghost btn-sm" onclick="paAbrirResultado()">📊 Resultado anual</button>'+(podeEd?'<button class="btn btn-ghost btn-sm" onclick="paAbrirReferencias()">⚙ Referências</button>':'')+
    '<button class="btn btn-ghost btn-sm" onclick="paEstado.verEstat=!paEstado.verEstat;navigatePlanejamento(\''+pg+'\')">'+(paEstado.verEstat?'📊 Ocultar estatísticas':'📊 Mostrar estatísticas')+'</button>'+
    '<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\''+pg+'\')">ℹ️ Tutorial Informativo</button>';
  var html=paFiltroHTML(d.h,{anos:d.anos,busca:true,centro:true,centroNat:function(n,t){return t==='DESPESAS'&&(VAR?n==='variavel':n!=='variavel');},acoes:acoes});
  var fSub=paEstado.subcontaId?String(paEstado.subcontaId):'',fCc=paEstado.centroId?String(paEstado.centroId):'',fBusca=paNorm(paEstado.busca||''),fGr=paEstado.grupoId?String(paEstado.grupoId):'';
  var filtrando=!!(fSub||fCc||fBusca||fGr||paEstado.tipo);
  function pct(v,base){return base?v/base*100:null;}
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';}
  function fp2(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  function fpp(v){return v===null||!isFinite(v)?'—':(v>0?'+':'')+v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});}
  function tem(v){return v!==null&&v!==undefined&&!(typeof v==='number'&&isNaN(v));}
  // Receita, variáveis e linhas de fixos/financeiros (sempre total geral)
  var rec={prev:0,real:0,ant:0,ultMes:0},vari={prev:0,real:0},linhas={},ordem=[],ocup={real:0};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(gs){var s=gs.sub;gs.centros.forEach(function(cc){
    var p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,ult),an=ant[cc.id]||0,mm=d.mes[cc.id]||{};
    if(g.conta.tipo==='RECEITAS'){rec.prev+=p;rec.real+=re;rec.ant+=an;rec.ultMes+=mm[ult]||0;return;}
    var nat=paNaturezaCentro(cc);
    if(nat==='variavel'){vari.prev+=p;vari.real+=re;}
    if(VAR!==(nat==='variavel'))return;
    if(!VAR&&/^Predial - (Aluguel|Condom|IPTU|Energia)/i.test(cc.nome))ocup.real+=re;
    var prodG=VAR&&paEhProducaoTotal(s),montG=prodG&&paEhMontagem(s);
    var chave=prodG?'producao':(nat==='financeira'?'financeira':'sub:'+s.id);
    if(!linhas[chave]){linhas[chave]={chave:chave,nome:prodG?'Produção (Varejo + Atacado + Montagem Coleções)':(nat==='financeira'?'Financeiras (bancos, juros, empréstimos)':s.nome),prev:0,real:0,ant:0,centros:[]};ordem.push(chave);}
    // Consolidado = valor mensal cadastrado (vigente da Tabela Contábil); em % do canal → convertido em R$ pela receita média dos canais vinculados
    var vg=paVigenteAtual(cc.id,ano,refMes),cons=vg&&vg.tipo==='valor'?Number(vg.valor):null,consPctCanal=null;
    if(VAR&&vg&&vg.tipo==='percentual'){consPctCanal=Number(vg.valor);cons=consPctCanal/100*recCanaisDe(cc);}
    var alerta=null;
    if(!VAR){var ultimo=mm[ult]||0,ant3=0;for(var j=Math.max(1,ult-3);j<=ult-1;j++)ant3+=mm[j]||0;ant3=ult>1?ant3/Math.min(3,ult-1):0;
      alerta=ultimo>0&&ant3>0&&Math.abs(ultimo/ant3-1)>0.2&&!(vg&&vg.ano_inicio===ano&&vg.mes_inicio===ult)?{ultimo:ultimo,media:ant3}:null;}
    if(alerta)nAlertas++;
    var L=linhas[chave];L.prev+=p;L.real+=re;L.ant+=an;
    if(montG){L.centros.push({id:cc.id,subId:s.id,chave:'cc:'+cc.id,nome:'Montagem Coleções › '+cc.nome,prev:p,real:re,ant:an,cons:cons,vg:vg,consPctCanal:consPctCanal,alerta:alerta});return;} // Montagem: cada centro com o seu Mercado
    if(prodG){ // Produção: VJ e AT somados por tipo de custo (tecidos, fábricas, facção…)
      var nomeT=cc.nome.replace(/^(VJ|AT)\s*-\s*/i,''),kT='prod:'+paNorm(nomeT),ex=L.centros.find(function(x){return x.chave===kT;});
      var orig=/^AT/i.test(cc.nome)?'AT':(/^VJ/i.test(cc.nome)?'VJ':'');
      var temValor=p||re||an;
      if(ex){ex.prev+=p;ex.real+=re;ex.ant+=an;ex.ids.push(cc.id);if(orig&&temValor&&ex.origens.indexOf(orig)<0)ex.origens.push(orig);}
      else L.centros.push({id:cc.id,ids:[cc.id],origens:orig&&temValor?[orig]:[],nomeBase:nomeT,subId:s.id,chave:kT,tipoProd:true,prev:p,real:re,ant:an,cons:null,vg:null,alerta:null});
      return;
    }
    L.centros.push({id:cc.id,subId:s.id,chave:'cc:'+cc.id,nome:(nat==='financeira'?s.nome+' › ':'')+cc.nome,prev:p,real:re,ant:an,cons:cons,vg:vg,consPctCanal:consPctCanal,alerta:alerta});
  });});});
  ordem.sort(function(a,b){return a==='financeira'?1:b==='financeira'?-1:linhas[b].prev-linhas[a].prev;});
  var prodRealTot=0;
  if(linhas.producao)linhas.producao.centros.forEach(function(c){if(!c.tipoProd)return;c.nome=c.nomeBase+(c.origens.length>1?' (VJ + AT)':(c.origens.length?' ('+c.origens[0]+')':''));prodRealTot+=c.real;});
  // Receita base do período: realizada + receita hipotética do mês em aberto (quando o último mês ainda não tem receita)
  var recAberto=(metas.receita_mes_aberto||{}).valor,simula=tem(recAberto)&&ult>0&&rec.ultMes===0;
  var recBase=rec.real+(simula?Number(recAberto):0),recMes=ult?recBase/ult:0;
  paCache.recMesEstr=recMes;
  var temAnt=rec.ant>0;
  var planosPor={};(paCache.planos||[]).forEach(function(p){var k=String(p.centro_custo_id);(planosPor[k]=planosPor[k]||[]).push(p);});
  // Base de comparação = Consolidado (se preenchido) ou Realizado Mês (média). Status e redução: base × Mercado.
  function statusDe(base,merc){if(merc===null)return base>0.005?'Sem Dados':'—';var mR=merc/100*recMes;return base<=mR+0.005?'Dentro':(mR>0&&base<=mR*1.10?'Atenção':'Acima');}
  function avaliaCentro(c){
    var mt=metas[c.chave]||{};
    if(c.tipoProd&&MIX){ // Mercado da Produção = custo ideal do Mix de Vendas, distribuído pelo peso atual de cada tipo de custo
      mt={mercado:prodRealTot?MIX.idealReal*c.real/prodRealTot:null,fonte:'Custo ideal do Mix de Vendas: '+String(Math.round(MIX.idealReal*100)/100).replace('.',',')+'% da receita (venda direta × '+MIX.cd+'% + atacado × '+MIX.ca+'%), distribuído pelo peso atual deste custo'};c.mercAuto=true;}
    c.orc=c.prev/12;c.orcP=pct(c.orc,recMes);
    c.pr=pct(c.real,recBase);c.pp=pct(c.prev,rec.prev);c.pa=temAnt?pct(c.ant,rec.ant):null;c.var=c.pr!==null&&c.pa!==null&&(c.ant||c.real)?c.pr-c.pa:null;
    c.media=ult?c.real/ult:0;c.mediaP=pct(c.media,recMes);
    c.consP=c.cons!==null?pct(c.cons,recMes):null;
    c.base=c.cons!==null?c.cons:c.media;c.baseP=pct(c.base,recMes);
    c.merc=tem(mt.mercado)?mt.mercado:null;c.fonte=mt.fonte||'';c.mercRS=c.merc!==null?c.merc/100*recMes:null;
    c.red=c.mercRS!==null?c.base-c.mercRS:null;
    c.proj=c.real+c.base*restantes;
    c.st=statusDe(c.base,c.merc);
    c.planos=planosPor[String(c.id)]||[];
    return c;
  }
  // Subconta / grupo: soma dos centros (congelado)
  function avaliaGrupo(L,legado){
    var cs=L.centros.map(avaliaCentro),soma=function(f){return cs.reduce(function(a,c){return a+(c[f]||0);},0);};
    var temMerc=cs.some(function(c){return c.merc!==null;});
    L.orc=L.prev/12;L.orcP=pct(L.orc,recMes);
    L.pr=pct(L.real,recBase);L.pp=pct(L.prev,rec.prev);L.pa=temAnt?pct(L.ant,rec.ant):null;L.var=L.pr!==null&&L.pa!==null&&(L.ant||L.real)?L.pr-L.pa:null;
    L.media=soma('media');L.mediaP=pct(L.media,recMes);
    L.temCons=cs.some(function(c){return c.cons!==null;});L.cons=L.temCons?soma('cons'):null;L.consP=L.cons!==null?pct(L.cons,recMes):null;
    L.base=soma('base');L.baseP=pct(L.base,recMes);
    L.merc=temMerc?soma('merc'):(legado&&tem(legado.mercado)?legado.mercado:null);L.mercProv=!temMerc&&L.merc!==null;
    L.mercRS=L.merc!==null?L.merc/100*recMes:null;L.red=L.mercRS!==null?L.base-L.mercRS:null;L.proj=L.real+L.base*restantes;
    L.st=statusDe(L.base,L.merc);L.cs=cs;
    // Mercado parcial: algum centro com valor ainda sem Mercado → soma não é comparável (sem redução/status no grupo)
    L.parcial=temMerc&&cs.some(function(c){return c.merc===null&&(c.base>0.005||c.prev>0.005);});
    if(L.parcial){L.red=null;L.st='Sem Dados';}
    return L;
  }
  var T={prev:0,real:0,ant:0,media:0,cons:0,temCons:false,base:0,merc:0,temMerc:false,mercProv:false};
  ordem.forEach(function(k){var L=avaliaGrupo(linhas[k],VAR?null:metas[k]);T.prev+=L.prev;T.real+=L.real;T.ant+=L.ant;T.media+=L.media;T.base+=L.base;
    if(L.cons!==null){T.cons+=L.cons;T.temCons=true;}
    if(L.merc!==null){T.merc+=L.merc;T.temMerc=true;if(L.mercProv)T.mercProv=true;}
    if(L.parcial||(L.merc===null&&(L.base>0.005||L.prev>0.005)))T.parcial=true;});
  T.orc=T.prev/12;T.orcP=pct(T.orc,recMes);T.pr=pct(T.real,recBase);T.pp=pct(T.prev,rec.prev);T.pa=temAnt?pct(T.ant,rec.ant):null;T.var=T.pr!==null&&T.pa!==null?T.pr-T.pa:null;
  T.mediaP=pct(T.media,recMes);T.cons=T.temCons?T.cons:null;T.consP=T.cons!==null?pct(T.cons,recMes):null;T.baseP=pct(T.base,recMes);
  T.merc=T.temMerc?T.merc:null;T.mercRS=T.merc!==null?T.merc/100*recMes:null;T.red=T.mercRS!==null?T.base-T.mercRS:null;T.proj=T.real+T.base*restantes;T.st=statusDe(T.base,T.merc);
  if(T.parcial&&T.temMerc){T.red=null;T.st='Sem Dados';}
  if(opts&&opts.soDados)return {d:d,metas:metas,linhas:linhas,ordem:ordem,T:T,recMes:recMes,recBase:recBase,periodo:periodo,ult:ult,simula:simula,recAberto:recAberto};
  // Réguas da empresa
  var mcR=metas.mc_empresa||{},fxR=metas.fixo_empresa||{};
  var mcPrev=rec.prev?100-vari.prev/rec.prev*100:null,mcReal=rec.real?100-vari.real/rec.real*100:null;
  var fixReal=pct(T.real,recBase),mcRegua=tem(mcR.meta)?mcR.meta:mcR.mercado;
  var fxAlvo=tem(fxR.meta)?fxR.meta:fxR.mercado;
  var stFx=!tem(fxAlvo)||T.baseP===null?'Sem Dados':(T.baseP<=fxAlvo?'Dentro':(T.baseP<=fxAlvo+2?'Atenção':'Acima'));
  var stMc=!tem(mcRegua)||mcReal===null?'Sem Dados':(mcReal>=mcRegua?'Dentro':(mcReal>=mcRegua-5?'Atenção':'Acima'));
  function corDe(st){return st==='Dentro'?'var(--green)':st==='Atenção'?'var(--gold2)':st==='Acima'?'var(--red)':'var(--blue)';}
  var lucroHoje=mcReal!==null&&fixReal!==null?mcReal-fixReal:null;
  var lucroMerc=tem(mcR.mercado)&&T.merc!==null?mcR.mercado-T.merc:null;
  var lucroOrc=mcPrev!==null&&T.orcP!==null?mcPrev-pct(T.prev,rec.prev):null;
  var selos=(nAlertas?' <button class="pa-selo" title="Valores do último mês que mudaram mais de 20% contra a média dos 3 meses anteriores — confirme o consolidado na linha (⚠ mudou?)" onclick="paEstado.soFora=false;showToast(\'Procure as linhas com ⚠ mudou? na coluna Consolidado\',\'info\')">⚠ '+nAlertas+' mudança'+(nAlertas>1?'s':'')+'</button>':'')+(T.mercProv?' <span class="pa-selo" title="Linhas com provisório ainda usam a referência antiga da subconta">provisório</span>':'');
  html+=paBarraResultado({periodo:periodo,recMes:recMes,simula:simula,recAberto:recAberto,ult:ult},selos);
  function corSt(st){return st==='Acima'?'var(--red)':st==='Atenção'?'var(--gold2)':st==='Dentro'?'var(--green)':'';}
  function inpMerc(c){
    return '<input class="pa-in pa-in-pct" style="width:46px!important;margin-top:2px" inputmode="decimal" aria-label="Mercado % '+paEsc(c.nome)+'" value="'+(c.merc===null?'':String(Math.round(c.merc*100)/100).replace('.',','))+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\''+c.chave+'\',\'mercado\')">';
  }
  var verEstat=!!paEstado.verEstat,nCol=verEstat?10:8;
  function celulas(o,tipo){
    var centro=tipo==='cc',forte=centro?'':'font-weight:600;',cong=centro?'':' pa-cong';
    var cOrc=paValor(o.orc)+'<br><span class="pa-orig">'+fp2(o.orcP)+'</span>';
    var cMerc=(o.mercRS!==null?paValor(o.mercRS):'—')+'<br>'+
      ('<span class="pa-orig"'+(centro?' title="'+(o.mercAuto?'Calculado pelo Mix de Vendas e Custo Ideal.':'Meta da Ciclo definida em Estrutura › Grupos e Metas'+(podeMerc?' (clique em ✏ para editar).':' — só o administrador altera.'))+(o.fonte?' Fonte: '+paEsc(o.fonte):'')+'"':'')+'>'+fp2(o.merc)+(o.mercProv?' prov.':'')+(!centro&&(o.parcial||(tipo==='total'&&T.parcial&&T.temMerc))?' <span title="Mercado parcial: há centros com valor e ainda sem Mercado — a soma não é comparável">parcial</span>':'')+(centro&&o.merc!==null?(o.mercAuto?' 🔗':(podeMerc?'':' 🔒')):'')+'</span>'+(centro&&podeMerc&&!o.mercAuto&&String(o.chave||'').indexOf('cc:')===0?' <a class="pa-link" style="font-size:11px" title="Editar a meta em Grupos e Metas" onclick="navigatePlanejamento(\'grupos\')">✏</a>':''));
    var usaMedia=o.cons===null||(!centro&&o.cons!==null&&Math.abs(o.cons-o.base)>0.005);
    var cMedia='<span'+(centro&&o.cons===null?' class="pa-base"':'')+'>'+paValor(o.media)+'</span><br><span class="pa-orig">'+fp2(o.mediaP)+'</span>';
    var alerta=centro&&o.alerta?'<br><button class="pa-alerta" title="Último mês ('+PA_MESES_AB[ult-1]+') R$ '+paValor(o.alerta.ultimo)+' × média anterior R$ '+paValor(o.alerta.media)+'. Clique para registrar como valor consolidado." onclick="paConfirmarMudanca('+o.id+','+Math.round(o.alerta.ultimo*100)/100+','+ult+','+ano+')">⚠ mudou?</button>':'';
    var cCons;
    if(centro){
      cCons=(o.cons!==null?'<span class="pa-base">'+paValor(o.cons)+'</span><br><span class="pa-orig">'+fp2(o.consP)+' · desde '+paMesAno(o.vg.ano_inicio,o.vg.mes_inicio)+(o.consPctCanal!==null&&o.consPctCanal!==undefined?' · '+fp2(o.consPctCanal)+' do canal':'')+'</span>':'<span class="pa-mut">—</span>')+
        '<button class="pa-btn-ico" title="'+(podeEd?'Cadastrar / ver histórico do consolidado':'Ver histórico')+'" aria-label="Consolidado de '+paEsc(o.nome)+'" onclick="paAbrirVigente('+o.id+',\'DESPESAS\')">'+(o.cons!==null?'🕘':(podeEd?'＋':'🕘'))+'</button>'+alerta;
    }else cCons=o.cons!==null?'<span title="Soma das bases dos centros: consolidado onde cadastrado, Realizado Mês nos demais">'+paValor(o.base)+'<br><span class="pa-orig">'+fp2(o.baseP)+' · base</span></span>':'<span class="pa-mut">—</span>';
    var tipRed=' title="Base usada: '+(o.cons!==null&&centro?'Consolidado':(centro?'Realizado Mês (média)':'soma das bases dos centros'))+' '+paBRL(o.base)+'/mês · Projeção '+ano+': '+paBRL(o.proj)+'"';
    var cRed=o.red===null?'—':(o.red<=0.005?'<span style="color:var(--green)">dentro</span><br><span class="pa-orig">'+paValor(o.red)+'</span>':'<b style="color:var(--red)">'+paValor(o.red)+'</b><br><span class="pa-orig">'+fpp(pct(o.red,recMes))+' p.p.</span>');
    var cPlano='';
    if(centro){var ult1=o.planos[0];
      cPlano='<div class="pa-plano">'+(ult1?'<span title="'+paEsc(ult1.texto)+'">'+paEsc(ult1.texto.length>70?ult1.texto.slice(0,70)+'…':ult1.texto)+'</span>':'')+
        '<button class="pa-btn-ico" title="Plano de ação — histórico'+(o.planos.length?' ('+o.planos.length+')':'')+'" aria-label="Plano de ação de '+paEsc(o.nome)+'" onclick="paAbrirPlano('+o.id+')">'+(o.planos.length?'📝'+(o.planos.length>1?'<sup>'+o.planos.length+'</sup>':''):(podeEd?'＋':''))+'</button></div>';}
    var estat=verEstat?('<td style="'+forte+'">'+paValor(o.prev)+'<br><span class="pa-orig">'+fp(o.pp)+'</span></td>'+
      '<td title="% em '+(ano-1)+': '+fp(o.pa)+' · Var. '+fpp(o.var)+' p.p." style="'+forte+'">'+paValor(o.real)+'<br><span class="pa-orig">'+fp(o.pr)+'</span></td>'):'';
    return '<td class="pa-c-orc'+cong+'" style="'+forte+'">'+cOrc+'</td>'+estat+
      '<td class="pa-c-atual'+cong+'" style="'+forte+'">'+cMedia+'</td>'+
      '<td class="pa-c-cons'+cong+'" style="'+forte+'">'+cCons+'</td>'+
      '<td class="pa-c-merc'+cong+'">'+cMerc+'</td>'+
      '<td'+tipRed+' style="'+forte+'">'+cRed+'</td>'+
      '<td style="text-align:center">'+paBadgeStatus(o.st)+'</td>'+
      '<td class="pa-c-plano">'+cPlano+'</td>';
  }
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-estreita pa-reguas'+(verEstat?' pa-mini':'')+'"><thead><tr><th>'+(VAR?'Custo variável':'Custo fixo')+'</th>'+
    '<th class="pa-c-orc" title="Previsto do exercício (Orçamento Anual) ÷ 12, e % da receita base mensal">Orçado Mês<br>Ano Exerc. / 12</th>'+
    (verEstat?'<th title="Previsto no ano e % sobre a Receita Prevista">Previsto '+ano+'<br>R$ · % rec.</th><th title="Realizado no período e % sobre a Receita base. Passe o mouse para ver a variação contra '+(ano-1)+'.">Realizado '+periodo+'<br>R$ · % rec.</th>':'')+
    '<th class="pa-c-atual" title="Realizado de jan até o último mês ÷ nº de meses ('+(ult||0)+') — e % da receita base mensal">Realizado Mês<br>Média '+periodo+'</th>'+
    '<th class="pa-c-cons" title="Valor mensal consolidado que vale hoje, cadastrado (com data e motivo). Quando preenchido, prevalece sobre o Realizado Mês na comparação com o mercado.">Realizado Mensal<br>Consolidado</th>'+
    '<th class="pa-c-merc" title="Quanto o mercado gasta: % da receita (editável no centro; subconta e total = soma) e o equivalente em R$/mês">Mercado (ideal)<br>R$/mês · %</th>'+
    '<th title="Base − Mercado (base = Consolidado, se preenchido; senão, Realizado Mês): quanto reduzir por mês para chegar ao mercado">Meta mensal<br>de redução</th><th style="text-align:center">Status</th>'+
    '<th class="pa-c-plano" style="text-align:left" title="Histórico em texto livre: ações, metas intermediárias, decisões">Plano de ação</th></tr></thead><tbody>';
  var mostrou=0;
  ordem.forEach(function(k){
    var L=linhas[k],vis=soFora?L.cs.filter(function(c){return c.st==='Acima'||c.st==='Atenção';}):L.cs.filter(function(c){return c.prev||c.real||c.ant||c.vg||c.merc!==null||c.planos.length;});
    if(paEstado.tipo==='RECEITAS')return;
    if(fSub||fCc||fBusca||fGr){
      var nomeOk=fBusca&&paNorm(L.nome).indexOf(fBusca)>=0;
      vis=vis.filter(function(c){return (!fSub||String(c.subId)===fSub)&&(!fCc||String(c.id)===fCc||(c.ids||[]).map(String).indexOf(fCc)>=0)&&(!fGr||(c.ids||[c.id]).some(paNoGrupoId))&&(!fBusca||nomeOk||paNorm(c.nome).indexOf(fBusca)>=0);});
      if(!vis.length&&!(nomeOk&&!fSub&&!fCc&&!fGr))return;
    }
    if(soFora&&L.st!=='Acima'&&L.st!=='Atenção'&&!vis.length)return;
    if(!vis.length&&!L.prev&&!L.real&&!L.ant&&!L.base)return; // subconta sem valores (ex.: SEM CATEGORIA zerada)
    mostrou++;
    // Financeiras reúne centros de várias subcontas: com filtro, a linha soma só os centros da seleção
    if(k==='financeira'&&(fSub||fCc||fBusca||fGr)){
      var Lf={chave:k,nome:L.nome+' — da seleção',prev:0,real:0,ant:0,centros:vis};
      vis.forEach(function(c){Lf.prev+=c.prev;Lf.real+=c.real;Lf.ant+=c.ant;});
      L=avaliaGrupo(Lf,null); // sem a referência provisória do grupo inteiro (5% valeria para todas as financeiras, não só a seleção)
    }
    html+='<tr class="sub"><td>'+paEsc(L.nome)+'</td>'+celulas(L,'sub')+'</tr>';
    if(!paEstado.sintetico)vis.sort(function(a,b){return b.base-a.base;}).forEach(function(c){html+='<tr class="cc"><td>'+paEsc(c.nome)+'</td>'+celulas(c,'cc')+'</tr>';});
  });
  if(!mostrou)html+='<tr><td colspan="'+nCol+'" class="pa-mut" style="text-align:center">'+(paEstado.tipo==='RECEITAS'?'Esta tela mostra custos '+(VAR?'variáveis':'fixos')+' — escolha Conta: Despesas ou Todas.':(filtrando?'Nenhum custo '+(VAR?'variável':'fixo')+' para o filtro escolhido.':'Nenhum custo acima do mercado.'))+'</td></tr>';
  if(filtrando)html+='<tr><td colspan="'+nCol+'" class="pa-info" style="text-align:left;white-space:normal">Filtro ativo — a subconta mostra a soma de todos os seus centros; o total da empresa abaixo não muda com o filtro.</td></tr>';
  html+='<tr class="conta desp"><td>'+(VAR?'TOTAL VARIÁVEIS':'TOTAL FIXOS')+'</td>'+celulas(T,'total')+'</tr>';
  html+='</tbody></table></div>';
  html+='<p class="pa-info" style="margin-top:10px">Tabela em R$/mês. <b>Base de comparação</b> = Realizado Mensal Consolidado (quando cadastrado — valor em destaque) ou, sem cadastro, Realizado Mês (média). <b>Meta mensal de redução</b> = Base − Mercado. Status: <b>Dentro</b> do mercado · <b>Atenção</b> até 10% acima · <b>Acima</b>. Mercado % (meta Ciclo): definido em <a class="pa-link" onclick="navigatePlanejamento(\'grupos\')">Estrutura › Grupos e Metas</a> (só o administrador altera); subcontas e total somam.'+(VAR?' <b>Produção</b>: Varejo e Atacado somados por tipo de custo; Mercado 🔗 calculado pelo <a class="pa-link" onclick="navigatePlanejamento(\'mix\')">Mix de Vendas e Custo Ideal</a>. Consolidados em % de canal convertidos em R$ pela receita média dos canais vinculados.':'')+' Natureza das despesas na <a class="pa-link" onclick="navigatePlanejamento(\'tabela\')">Tabela Contábil</a>.</p>';
  document.getElementById('pa-root').innerHTML=html;
}

// ─── Plano de ação: histórico em texto livre por centro de custo ─────
function paAbrirPlano(ccId){
  var h=paCache.hier,cc=h.centros.find(function(x){return String(x.id)===String(ccId);});if(!cc)return;
  var podeEd=paPodeEditar(),adm=paIsAdmin();
  var lista=(paCache.planos||[]).filter(function(p){return String(p.centro_custo_id)===String(ccId);});
  var hist=lista.length?'<div class="pa-plano-hist">'+lista.map(function(p){
    return '<div class="pa-plano-item"><div class="pa-orig">'+new Date(p.criado_em).toLocaleDateString('pt-BR')+' · '+paEsc((p.criado_por||'').split('@')[0])+(adm?' <button class="pa-btn-ico" title="Excluir anotação (administrador)" onclick="paExcluirPlano('+p.id+','+ccId+')">🗑</button>':'')+'</div><div>'+paEsc(p.texto)+'</div></div>';}).join('')+'</div>':'<p class="pa-mut" style="font-size:12.5px">Nenhuma anotação ainda.</p>';
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">📝 Plano de ação — '+paEsc(cc.nome)+'</div>'+
    '<p class="pa-info" style="margin:6px 0 12px">Histórico em texto livre: metas intermediárias, ações e decisões. Cada anotação fica registrada com data e autor; uma nova anotação não apaga as anteriores.</p>'+hist+
    (podeEd?'<label style="display:block;margin-top:12px;font-size:12px;color:var(--muted2)">Nova anotação<textarea id="pa-pl-txt" rows="3" maxlength="1000" style="width:100%;margin-top:4px" placeholder="Ex.: Meta intermediária R$ 1.800/mês até mar/27 — renegociar na renovação do contrato"></textarea></label><div id="pa-pl-erro" class="pa-info" style="color:var(--red);min-height:16px" aria-live="polite"></div>':'')+
    '<div class="modal-actions" style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn btn-ghost" onclick="closeModal()">Fechar</button>'+(podeEd?'<button class="btn btn-primary" onclick="paSalvarPlano('+ccId+')">Registrar</button>':'')+'</div></div>');
}
async function paSalvarPlano(ccId){
  var t=document.getElementById('pa-pl-txt').value.trim(),err=document.getElementById('pa-pl-erro');err.textContent='';
  if(!t){err.textContent='Escreva a anotação.';return;}
  try{await sb.post('cda_pa_plano_acao',[{ano:paEstado.ano,centro_custo_id:ccId,texto:t,criado_por:(window.cu&&cu.email)||null}]);
    paCache.planos=await sb.get('cda_pa_plano_acao','ano=eq.'+paEstado.ano+'&order=criado_em.desc');showToast('Anotação registrada','success');paAbrirPlano(ccId);paAtualizarCelulaVigente();}
  catch(e){err.textContent=paMsgErro(e,'Não foi possível registrar.');}
}
async function paExcluirPlano(id,ccId){
  if(!confirm('Excluir esta anotação do histórico?'))return;
  try{await sb.del('cda_pa_plano_acao',id);paCache.planos=await sb.get('cda_pa_plano_acao','ano=eq.'+paEstado.ano+'&order=criado_em.desc');showToast('Anotação excluída','success');paAbrirPlano(ccId);paAtualizarCelulaVigente();}
  catch(e){showToast(paMsgErro(e,'Não foi possível excluir.'),'error');}
}

// ─── 11) ANÁLISES ESTRATÉGICAS · MARGEM POR CANAL ────────────────────
// Cada despesa VARIÁVEL é rateada entre os canais de receita a que está
// vinculada (Tabela Contábil › Vínculos): centro com vínculo próprio > vínculo
// da subconta > todos os canais. Rateio pelos % informados ou, sem %,
// proporcional à receita de cada canal no mesmo período (previsto ou realizado).
async function paMargemCanal(){
  var ano=paEstado.ano;
  var r=await Promise.all([paDadosAno(ano),paMetasEstrutura(ano),sb.get('cda_pa_vinculo','order=id'),sb.get('canais','select=id,nome,grupo_id,centro_custo_id,comissao_centro_id,comissao,pct_imp,pct_op,pct_cs&order=nome').catch(function(){return [];})]);
  var d=r[0],metas=paMercadoSomado(r[0],r[1].m),podeEd=paPodeEditar();paCache.metasEstr=metas;paCache.vinculos=r[2];var canaisFin=r[3]||[];
  var ult=d.ultimo||0,periodo=ult?'jan–'+PA_MESES_AB[ult-1].toLowerCase():'—';
  var html=paFiltroHTML(d.h,{anos:d.anos,busca:true,centro:true,centroNat:function(n,t){return t==='RECEITAS'||n==='variavel';},acoes:'<button class="btn btn-ghost btn-sm" onclick="paAbrirResultado()">📊 Resultado anual</button>'+(paPodeEditar()?'<button class="btn btn-ghost btn-sm" onclick="paAbrirReferencias()">⚙ Referências</button>':'')+'<button class="btn btn-ghost btn-sm" onclick="paTutorialInformativo(\'margem\')">ℹ️ Tutorial Informativo</button>'});
  function pct(v,b){return b?v/b*100:null;}
  // Filtros: Receitas (canal / centro de receita) recortam os canais; Despesas (subconta / centro) recortam as despesas dentro de cada canal
  var fSub=paEstado.subcontaId?d.h.subcontas.find(function(x){return String(x.id)===String(paEstado.subcontaId);}):null;
  var fCc=paEstado.centroId?d.h.centros.find(function(x){return String(x.id)===String(paEstado.centroId);}):null;
  var fTipoSub=fSub?(fSub.conta||d.h.contas.find(function(c){return String(c.id)===String(fSub.conta_id);})||{}).tipo:null;
  var fTipoCc=fCc?(fCc.conta||{}).tipo:null;
  var fGr=paEstado.grupoId?(paCache.grupos||[]).find(function(g){return String(g.id)===String(paEstado.grupoId);}):null;
  var fTipo=fTipoCc||fTipoSub||(fGr?(fGr.tipo==='Receita'?'RECEITAS':'DESPESAS'):'')||paEstado.tipo||'';
  var fGrRec=fGr&&fGr.tipo==='Receita';
  var busca=paNorm(paEstado.busca||'');
  var filtrando=!!(fSub||fCc||fGr||busca||paEstado.tipo);
  function fp(v){return v===null||v===undefined||!isFinite(v)?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';}
  function fpp(v){return v===null||!isFinite(v)?'—':(v>0?'+':'')+v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});}
  // Canais (subcontas de receita ativas) e despesas, sempre sem filtro de conta
  var canais=[],porId={},variaveis=[],fixos={prev:0,real:0};
  paGruposCartoes(d.h).forEach(function(g){g.subcontas.forEach(function(gs){var s=gs.sub;
    if(g.conta.tipo==='RECEITAS'){var c={id:s.id,nome:s.nome,prev:0,real:0,itens:{},varPrev:0,varReal:0,centros:{}};gs.centros.forEach(function(cc){var p0=d.prev[cc.id]||0,r0=paRealAte(d,cc.id,ult);c.prev+=p0;c.real+=r0;c.centros[String(cc.id)]={nome:cc.nome,prev:p0,real:r0};});canais.push(c);porId[String(s.id)]=c;return;}
    gs.centros.forEach(function(cc){var p=d.prev[cc.id]||0,re=paRealAte(d,cc.id,ult);
      if(paNaturezaCentro(cc)==='variavel')variaveis.push({cc:cc,sub:s,prev:p,real:re});else{fixos.prev+=p;fixos.real+=re;}});
  });});
  function alvos(cc){
    var vs=paVinculosDe('despesa_centro_id',cc.id);if(!vs.length)vs=paVinculosDe('despesa_subconta_id',cc.subconta_id);
    vs=vs.filter(function(v){return porId[String(v.receita_subconta_id)];});
    return vs.length?vs:canais.map(function(c){return {receita_subconta_id:c.id,pct_rateio:null};});
  }
  function pesos(vs,campo){
    var manual=vs.every(function(v){return v.pct_rateio!==null&&v.pct_rateio!==undefined;});
    if(manual)return vs.map(function(v){return Number(v.pct_rateio)/100;});
    var base=vs.map(function(v){return Math.max(porId[String(v.receita_subconta_id)][campo],0);}),t=base.reduce(function(a,b){return a+b;},0);
    return t>0?base.map(function(b){return b/t;}):vs.map(function(){return 1/vs.length;});
  }
  variaveis.forEach(function(x){
    var vs=alvos(x.cc),wp=pesos(vs,'prev'),wr=pesos(vs,'real');
    vs.forEach(function(v,i){var c=porId[String(v.receita_subconta_id)],k=String(x.cc.id);
      if(!c.itens[k])c.itens[k]={nome:x.sub.nome+' › '+x.cc.nome,subId:x.sub.id,ccId:x.cc.id,prev:0,real:0};
      c.itens[k].prev+=x.prev*wp[i];c.itens[k].real+=x.real*wr[i];c.varPrev+=x.prev*wp[i];c.varReal+=x.real*wr[i];});
  });
  var tot={prev:0,real:0,varPrev:0,varReal:0};
  canais.forEach(function(c){c.mcPrev=c.prev-c.varPrev;c.mcReal=c.real-c.varReal;c.mpPrev=pct(c.mcPrev,c.prev);c.mpReal=pct(c.mcReal,c.real);
    tot.prev+=c.prev;tot.real+=c.real;tot.varPrev+=c.varPrev;tot.varReal+=c.varReal;});
  tot.mcPrev=tot.prev-tot.varPrev;tot.mcReal=tot.real-tot.varReal;
  canais.sort(function(a,b){return b.mcReal-a.mcReal;});
  function status(c,meta){
    if(!c.real&&!c.varReal)return 'Sem Dados';
    if(meta===null||meta===undefined)return c.mcReal<0?'Fora de controle':'Sem Dados';
    if(c.mpReal===null)return c.mcReal<0?'Fora de controle':'Sem Dados';
    return c.mpReal>=meta?'OK':(c.mpReal>=meta-5?'Atenção':'Fora de controle');
  }
  // Régua da empresa: margem de contribuição de referência (mercado) e meta interna — editáveis (chave 'mc_empresa')
  var mcRef=metas.mc_empresa||{},mcEmp=pct(tot.mcReal,tot.real),regua=mcRef.meta!==null&&mcRef.meta!==undefined?mcRef.meta:mcRef.mercado;
  var stEmp=regua===null||regua===undefined||mcEmp===null?'Sem Dados':(mcEmp>=regua?'OK':(mcEmp>=regua-5?'Atenção':'Fora de controle'));
  var corEmp=stEmp==='OK'?'var(--green)':stEmp==='Atenção'?'var(--gold2)':stEmp==='Fora de controle'?'var(--red)':'var(--blue)';
  html+=paInfoUltimo(d,ano,'Realizado = '+periodo+' · Despesas variáveis rateadas pelos <a class="pa-link" onclick="navigatePlanejamento(\'tabela\')">vínculos da Tabela Contábil</a> (sem vínculo = todos os canais; sem % = proporcional à receita)');
  // Cartões: a conta da margem, Realizado × Ideal de mercado (e × Meta interna)
  var mMerc=mcRef.mercado,mMeta=mcRef.meta,temMerc=mMerc!==null&&mMerc!==undefined,temMeta=mMeta!==null&&mMeta!==undefined;
  var prevPer=ult?tot.prev*ult/12:0,vPct=pct(tot.varReal,tot.real),resReal=tot.mcReal-fixos.real;
  function linhaIdeal(rot,valPct,base,extra){return rot+' '+fp(valPct)+' = '+paBRL(valPct/100*base)+(extra||'');}
  var sub1='Prevista no período (Prev. ano × '+ult+'/12) '+paBRL(prevPer)+(prevPer?' · '+fp(pct(tot.real,prevPer))+' atingido':'');
  var sub2=(temMerc?linhaIdeal('Ideal mercado',100-mMerc,tot.real,' · excesso '+paBRL(tot.varReal-(100-mMerc)/100*tot.real)):'Ideal mercado: defina a referência abaixo')+(temMeta?' · Meta '+fp(100-mMeta):'');
  var sub3=(temMerc?linhaIdeal('Ideal mercado',mMerc,tot.real,' · falta '+paBRL(mMerc/100*tot.real-tot.mcReal)):'Ideal mercado: defina a referência abaixo')+(temMeta?' · '+linhaIdeal('Meta',mMeta,tot.real):'');
  var resIdeal=temMerc?mMerc/100*tot.real-fixos.real:null;
  var sub4=(resIdeal!==null?'Com a margem ideal ('+fp(mMerc)+'): '+paBRL(resIdeal):'')+' · Fixos e financeiros '+paBRL(fixos.real);
  function campoPctEmp(campo,v){
    if(!podeEd||(campo==='mercado'&&!paIsAdmin()))return ' <b title="'+(campo==='mercado'?'Mercado congelado — só o administrador altera':'')+'">'+fp(v)+(campo==='mercado'?' 🔒':'')+'</b>';
    return '<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="Margem de contribuição empresa — '+(campo==='meta'?'meta interna':'referência de mercado')+'" value="'+(v===null||v===undefined?'':String(v).replace('.',','))+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\'mc_empresa\',\''+campo+'\')">';
  }
  function campoMeta(chave,v){
    if(!podeEd)return fp(v);
    return '<input class="pa-in pa-in-pct" inputmode="decimal" aria-label="Meta de margem '+chave+'" value="'+(v===null||v===undefined?'':String(v).replace('.',','))+'" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="paSalvarMetaEstrutura(this,\''+chave+'\',\'meta\')">';
  }
  html+='<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta pa-estreita"><thead><tr><th>Canal de receita / despesa variável</th>'+
    '<th>Receita<br>prevista</th><th title="Margem prevista ÷ receita prevista">Margem<br>prev. %</th>'+
    '<th>Receita<br>'+periodo+'</th><th>Custos<br>variáveis</th><th>Margem<br>R$</th><th title="Margem realizada ÷ receita realizada">Margem<br>real. %</th><th title="Margem real. % − Margem prev. %">Var.<br>p.p.</th>'+
    '<th title="Participação do canal na margem total realizada">Part. na<br>margem</th><th title="Margem mínima desejada para o canal (%)">Meta<br>margem %</th><th style="text-align:center">Status</th></tr></thead><tbody>';
  var visiveis=canais.filter(function(c){
    if(fTipo==='RECEITAS'&&fSub&&String(c.id)!==String(fSub.id))return false;
    if(fTipo==='RECEITAS'&&fCc&&!c.centros[String(fCc.id)])return false;
    if(fGrRec&&!Object.keys(c.centros).some(paNoGrupoId))return false;
    return true;
  }).map(function(c){
    // Centro de receita: recorta o canal para o centro, despesas proporcionais à receita do centro
    if(fTipo==='RECEITAS'&&fCc){var ce=c.centros[String(fCc.id)],kp=c.prev?ce.prev/c.prev:0,kr=c.real?ce.real/c.real:0,n={id:c.id,nome:c.nome+' › '+ce.nome,prev:ce.prev,real:ce.real,itens:{},varPrev:c.varPrev*kp,varReal:c.varReal*kr};
      Object.keys(c.itens).forEach(function(k){var i=c.itens[k];n.itens[k]={nome:i.nome,subId:i.subId,ccId:i.ccId,prev:i.prev*kp,real:i.real*kr};});
      n.mcPrev=n.prev-n.varPrev;n.mcReal=n.real-n.varReal;n.mpPrev=pct(n.mcPrev,n.prev);n.mpReal=pct(n.mcReal,n.real);n.proporcional=true;return n;}
    // Grupo de receita: recorta o canal para os centros do grupo (despesas proporcionais)
    if(fGrRec&&!fCc){var ks=Object.keys(c.centros).filter(paNoGrupoId);if(ks.length<Object.keys(c.centros).length){
      var pr=0,re=0;ks.forEach(function(k){pr+=c.centros[k].prev;re+=c.centros[k].real;});var kp2=c.prev?pr/c.prev:0,kr2=c.real?re/c.real:0;
      var n2={id:c.id,nome:c.nome+' › '+(ks.length<=2?ks.map(function(k){return c.centros[k].nome;}).join(', '):ks.length+' centros do grupo'),prev:pr,real:re,itens:{},varPrev:c.varPrev*kp2,varReal:c.varReal*kr2};
      Object.keys(c.itens).forEach(function(k){var i=c.itens[k];n2.itens[k]={nome:i.nome,subId:i.subId,ccId:i.ccId,prev:i.prev*kp2,real:i.real*kr2};});
      n2.mcPrev=n2.prev-n2.varPrev;n2.mcReal=n2.real-n2.varReal;n2.mpPrev=pct(n2.mcPrev,n2.prev);n2.mpReal=pct(n2.mcReal,n2.real);n2.proporcional=true;return n2;}}
    return c;
  });
  function itemPassa(i){
    if(fTipo==='DESPESAS'&&fCc&&String(i.ccId)!==String(fCc.id))return false;
    if(fTipo==='DESPESAS'&&fSub&&String(i.subId)!==String(fSub.id))return false;
    if(fGr&&!fGrRec&&!paNoGrupoId(i.ccId))return false;
    return true;
  }
  var mostrou=0;
  visiveis.forEach(function(c){
    var itens=Object.keys(c.itens).map(function(k){return c.itens[k];}).filter(itemPassa);
    if(fTipo==='DESPESAS'&&(fSub||fCc||(fGr&&!fGrRec))&&!itens.some(function(i){return Math.abs(i.real)>=0.005||Math.abs(i.prev)>=0.005;}))return;
    if(busca){var nomeOk=paNorm(c.nome).indexOf(busca)>=0;itens=nomeOk?itens:itens.filter(function(i){return paNorm(i.nome).indexOf(busca)>=0;});if(!nomeOk&&!itens.length)return;}
    mostrou++;
    var mt=(metas['canal:'+c.id]||{}).meta,st=status(c,mt),cor=st==='Fora de controle'?'var(--red)':st==='Atenção'?'var(--gold2)':st==='OK'?'var(--green)':'';
    html+='<tr class="sub"><td>'+paEsc(c.nome)+'</td>'+paCelula(paValor(c.prev))+paCelula(fp(c.mpPrev),'var(--muted2)')+paCelula(paValor(c.real),'',600)+paCelula(paValor(c.varReal))+
      paCelula(paValor(c.mcReal),c.mcReal<0?'var(--red)':'',600)+paCelula(fp(c.mpReal),cor,600)+paCelula(fpp(c.mpReal!==null&&c.mpPrev!==null?c.mpReal-c.mpPrev:null),(c.mpReal||0)<(c.mpPrev||0)?'var(--red)':'var(--green)')+
      paCelula(fp(pct(c.mcReal,tot.mcReal)),'var(--muted2)')+'<td>'+campoMeta('canal:'+c.id,mt)+'</td><td style="text-align:center">'+paBadgeStatus(st)+'</td></tr>';
    if(paEstado.sintetico)return;
    itens.filter(function(i){return Math.abs(i.real)>=0.005||Math.abs(i.prev)>=0.005;}).sort(function(a,b){return b.real-a.real;}).forEach(function(i){
      html+='<tr class="cc"><td>(−) '+paEsc(i.nome)+'</td>'+paCelula(paValor(i.prev),'var(--muted2)')+paCelula(fp(pct(i.prev,c.prev)),'var(--muted2)')+'<td></td>'+paCelula(paValor(i.real))+'<td></td>'+paCelula(fp(pct(i.real,c.real)),'var(--muted2)')+'<td></td><td></td><td></td><td></td></tr>';
    });
  });
  if(!mostrou)html+='<tr><td colspan="11" class="pa-mut" style="text-align:center">Nenhum canal para o filtro escolhido.</td></tr>';
  var res={prev:tot.mcPrev-fixos.prev,real:tot.mcReal-fixos.real};
  if(filtrando)html+='<tr><td colspan="11" class="pa-info" style="text-align:left;white-space:normal">Filtro ativo'+(fTipo==='DESPESAS'&&(fSub||fCc||(fGr&&!fGrRec))?' — dentro de cada canal aparecem só as despesas de <b>'+paEsc(fCc?fCc.nome:(fSub?fSub.nome:'grupo '+fGr.nome))+'</b>; a margem do canal continua considerando todas as despesas variáveis':'')+(fGrRec?' — grupo de receita <b>'+paEsc(fGr.nome)+'</b>: canais recortados para os centros do grupo, despesas rateadas proporcionalmente':'')+(fTipo==='RECEITAS'&&fCc?' — centro de receita: despesas do canal rateadas <b>proporcionalmente à receita do centro</b>':'')+'. Os totais da empresa abaixo não mudam com o filtro.</td></tr>';
  html+='<tr class="conta rec"><td>= MARGEM DE CONTRIBUIÇÃO TOTAL (EMPRESA)</td>'+paCelula(paValor(tot.prev))+paCelula(fp(pct(tot.mcPrev,tot.prev)))+paCelula(paValor(tot.real))+paCelula(paValor(tot.varReal))+paCelula(paValor(tot.mcReal),'',600)+paCelula(fp(pct(tot.mcReal,tot.real)),'',600)+paCelula(fpp(pct(tot.mcReal,tot.real)-pct(tot.mcPrev,tot.prev)))+paCelula('100%')+paCelula(fp(regua),'',600)+'<td style="text-align:center">'+paBadgeStatus(stEmp)+'</td></tr>';
  html+='<tr class="conta desp"><td>(−) CUSTOS FIXOS</td>'+paCelula(paValor(fixos.prev))+paCelula(fp(pct(fixos.prev,tot.prev)))+'<td></td>'+paCelula(paValor(fixos.real))+'<td></td>'+paCelula(fp(pct(fixos.real,tot.real)))+'<td></td><td></td><td></td><td></td></tr>';
  html+='<tr class="conta '+(res.real>=0?'rec':'desp')+'"><td>= RESULTADO</td>'+paCelula(paValor(res.prev),res.prev<0?'var(--red)':'var(--green)')+paCelula(fp(pct(res.prev,tot.prev)))+'<td></td><td></td>'+paCelula(paValor(res.real),res.real<0?'var(--red)':'var(--green)',600)+paCelula(fp(pct(res.real,tot.real)),res.real<0?'var(--red)':'var(--green)',600)+'<td></td><td></td><td></td><td></td></tr>';
  html+='</tbody></table></div>';
  html+='<p class="pa-info" style="margin-top:10px">Tabela em R$. Margem do canal = Receita do canal − despesas variáveis rateadas para ele. Status: com meta de margem — atingida = <b>OK</b> · até 5 p.p. abaixo = <b>Atenção</b> · mais de 5 p.p. abaixo = <b>Fora de controle</b>; sem meta, só acusa margem negativa. Canais ordenados pela margem em R$. Os custos fixos não são rateados entre canais (veja a <a class="pa-link" onclick="navigatePlanejamento(\'estrutura\')">Plano de Redução de Custos › Fixos</a>).</p>';
  html+=paBlocoComissoes(d,canaisFin,ult,fGr);
  document.getElementById('pa-root').innerHTML=html;
}
// ─── Comissões: contratado (canais do Financeiro) × lançado (Planejamento) — subetapa 2.2, 28/10/2026 ─────
// % efetivo = Comissão × (1 − Imposto − Operacional − Royalties) sobre a venda líquida (glossário do Financeiro;
// o frete entra e sai da base, então não muda a comissão). Contratado = receita realizada do centro × % efetivo.
function paPctEfetivo(k){var n=function(v){return v===null||v===undefined||v===''||isNaN(v)?0:Number(v);};return n(k.comissao)*(1-(n(k.pct_imp)+n(k.pct_op)+n(k.pct_cs))/100);}
function paBlocoComissoes(d,canais,ult,fGr){
  if(!canais.length||!canais.some(function(k){return k.centro_custo_id;}))return '';
  var h=d.h,porCc={};h.centros.forEach(function(cc){porCc[String(cc.id)]=cc;});
  function fp(v){return (Math.round(v*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';}
  var centros={};
  canais.forEach(function(k){if(!k.centro_custo_id)return;var id=String(k.centro_custo_id),cc=porCc[id];if(!cc||!cc.conta||cc.conta.tipo!=='RECEITAS')return; // canal sem valor comercial (ligado a despesa) fica fora
    var c=centros[id]||(centros[id]={cc:cc,canais:[],pct:0,destino:null,diverge:false,real:paRealAte(d,cc.id,ult)});
    c.canais.push(k);var pe=paPctEfetivo(k);
    if(pe>0){if(c.pct>0&&Math.abs(c.pct-pe)>0.005)c.diverge=true;if(pe>c.pct){c.pct=pe;c.destino=k.comissao_centro_id;}}});
  var lista=Object.keys(centros).map(function(k){var c=centros[k];c.contr=c.real*c.pct/100;c.grupo=paGrupoDe(c.cc);return c;});
  if(fGr&&fGr.tipo==='Receita')lista=lista.filter(function(c){return c.grupo&&String(c.grupo.id)===String(fGr.id);});
  var dest={};lista.forEach(function(c){if(!c.destino||c.contr<=0)return;var k=String(c.destino);(dest[k]=dest[k]||{id:k,contr:0}).contr+=c.contr;});
  var soContrato={'60001':1,'30011':1}; // Artistas e Revendas: o centro só recebe comissão de canal → comparação direta
  var T={contr:0,lanc:0,prov:0};
  var resumo=Object.keys(dest).sort(function(a,b){return dest[b].contr-dest[a].contr;}).map(function(k){var x=dest[k],cc=porCc[k]||{nome:'centro '+k},lanc=paRealAte(d,+k,ult),prov=d.prov[k]||0,dir=!!soContrato[k];
    var dif=lanc+prov-x.contr;if(dir){T.contr+=x.contr;T.lanc+=lanc;T.prov+=prov;}
    return '<tr class="sub"><td>'+paEsc(cc.nome)+(dir?'':' <span class="pa-mut" style="font-size:10.5px" title="Este centro também recebe outros custos (diárias, taxas fixas): o lançado não é só comissão de canal">· inclui outros custos</span>')+'</td><td>'+paValor(x.contr)+'</td><td>'+paValor(lanc)+'</td><td>'+(prov?paValor(prov):'—')+'</td>'+
      '<td>'+(dir?'<b style="color:'+(Math.abs(dif)<1?'':(dif<0?'var(--red)':'var(--gold2)'))+'">'+(dif<0?'−':'+')+paValor(Math.abs(dif))+'</b><br><span class="pa-orig">'+(dif<-0.5?'falta lançar/provisionar':(dif>0.5?'lançado acima do contrato':'em dia'))+'</span>':'<span class="pa-mut" title="Comparação não direta: o centro mistura outros custos">—</span>')+'</td></tr>';}).join('');
  if(T.contr){var dT=T.lanc+T.prov-T.contr;resumo+='<tr class="conta desp"><td>ARTISTAS + REVENDAS</td><td>'+paValor(T.contr)+'</td><td>'+paValor(T.lanc)+'</td><td>'+paValor(T.prov)+'</td><td><b>'+(dT<0?'−':'+')+paValor(Math.abs(dT))+'</b></td></tr>';}
  var grupos={};lista.forEach(function(c){var g=c.grupo?c.grupo.nome:'Sem grupo';(grupos[g]=grupos[g]||{ordem:c.grupo?c.grupo.ordem:999,itens:[]}).itens.push(c);});
  var det='';Object.keys(grupos).sort(function(a,b){return grupos[a].ordem-grupos[b].ordem;}).forEach(function(g){
    var it=grupos[g].itens.sort(function(a,b){return b.contr-a.contr||b.real-a.real;}),rt=0,ct=0;it.forEach(function(c){rt+=c.real;ct+=c.contr;});
    det+='<tr class="sub"><td>'+paEsc(g)+'</td><td>'+paValor(rt)+'</td><td>'+(rt?fp(ct/rt*100):'—')+'</td><td>'+(ct?paValor(ct):'—')+'</td><td></td></tr>';
    if(paEstado.sintetico)return;
    it.forEach(function(c){var dcc=c.destino?porCc[String(c.destino)]:null;
      det+='<tr class="cc"><td>'+paEsc(c.cc.nome)+'<br><span class="pa-orig" style="white-space:normal">'+c.canais.map(function(k){var pe=paPctEfetivo(k);return paEsc(k.nome)+(Number(k.comissao)?' ('+String(Number(k.comissao)).replace('.',',')+'%'+(Math.abs(pe-Number(k.comissao))>0.005?' → '+fp(pe):'')+')':'');}).join(' · ')+'</span></td><td>'+paValor(c.real)+'</td><td>'+(c.pct?fp(c.pct):'<span class="pa-mut">sem comissão</span>')+(c.diverge?' <span class="pa-badge pa-st-warn" title="Os canais deste centro têm % diferentes; usado o maior">⚠</span>':'')+'</td><td>'+(c.contr?paValor(c.contr):'—')+'</td><td style="text-align:left;font-size:11px">'+(dcc?paEsc(dcc.nome):'—')+'</td></tr>';});
  });
  return '<div class="card" style="margin-top:18px"><div class="card-title">🤝 Comissões — contratado × lançado</div>'+
    '<p class="pa-info" style="margin:4px 0 10px">Comissão <b>contratada</b> = receita realizada ('+(ult?'jan–'+PA_MESES_AB[ult-1].toLowerCase():'—')+') do centro × <b>% efetivo</b> do canal do Financeiro, onde % efetivo = Comissão × (1 − Imposto − Operacional − Royalties). <b>Lançada</b> = realizado do centro de despesa de destino; <b>Provisão</b> = Provisão Prevista. Diferença = lançado + provisão − contratado (negativo = falta lançar ou provisionar). Vendedores e Royalties/Taxas recebem também outros custos, por isso não têm diferença.</p>'+
    '<div class="pa-tbl-wrap"><table class="pa-tbl pa-compacta"><thead><tr><th>Destino da comissão</th><th>Contratado R$</th><th>Lançado R$</th><th>Provisão R$</th><th>Diferença</th></tr></thead><tbody>'+(resumo||'<tr><td colspan="5" class="pa-mut">Nenhuma comissão contratada no filtro.</td></tr>')+'</tbody></table></div>'+
    '<div class="pa-tbl-wrap" style="margin-top:12px"><table class="pa-tbl pa-compacta"><thead><tr><th>Grupo / centro de receita · canais do Financeiro</th><th>Receita realizada</th><th>% efetivo</th><th>Contratado R$</th><th style="text-align:left">Destino</th></tr></thead><tbody>'+det+'</tbody></table></div></div>';
}

// ─── 9) TUTORIAL ─────────────────────────────────────────────────────
function paTutorial(){
  document.getElementById('pa-root').innerHTML='<div class="card pa-tut" style="max-width:900px">'+
  '<p>O <b>Planejamento Anual</b> organiza o orçamento de <b>Receitas e Despesas</b> da Ciclo da Arte em três níveis: <b>Conta</b> (Receitas/Despesas) → <b>Subconta</b> → <b>Centro de Custo</b>. Os valores do <b>Ano Anterior</b> servem de base; o <b>Ano Exercício</b> é planejado (previsto) e acompanhado mês a mês (realizado).</p>'+
  '<h3>1. Rotina mensal recomendada</h3><ul><li>Feche o mês e gere a planilha de Receitas e de Despesas (uma aba para cada, com "Receita" ou "Despesa" no nome da aba).</li><li>Em <b>Orçamento › Realizado</b>, clique em <b>⬆ Importar Excel</b>, escolha o mês e clique em <b>Pré-visualizar</b>.</li><li>Se aparecer <b>centro não encontrado</b>, nada é gravado: cadastre o centro no <b>Plano de Contas</b> ou crie um <b>apelido</b> e pré-visualize de novo.</li><li>Confirme. A planilha <b>substitui o mês inteiro</b> daquela conta — reimportar é seguro.</li><li>Revise as <b>Provisões</b> e consulte o <b>Acompanhamento</b>.</li></ul>'+
  '<h3>2. Menu — o ciclo de gestão</h3><p>O menu segue o ciclo do orçamento: montar a estrutura e definir as metas, orçar, acompanhar e decidir. Telas com o mesmo cálculo em recortes diferentes ficam numa entrada só, com <b>abas</b> no topo (cada uma reabre na última aba usada).</p><ul>'+
  '<li><b>⚙️ Estrutura</b> — <i>como o orçamento é organizado e onde as metas são definidas</i> (configuração, muda pouco).<ul>'+
    '<li><b>Plano de Contas</b> — cadastro da hierarquia Conta → Subconta → Centro de Custo. Renomeie direto na linha; use <b>Inativar</b> em vez de excluir quando já houver valores. Apelidos de importação ficam no fim da página. Nas despesas, a coluna <b>Natureza</b> define se o custo é variável, fixo ou financeiro. A coluna <b>Vigente</b> guarda o valor que vale hoje, com data e motivo — o Orçado não muda. No fim da página, <b>Vínculos Receita × Despesa</b> liga cada despesa variável aos canais de receita.</li>'+
    '<li><b>Grupos e Metas</b> — <b>todas as metas de custo</b>: Mercado % (meta da Ciclo, só o administrador altera; Produção 🔗 vem do Mix de Vendas), Marca comum e o motivo da diferença, por grupo e centro. Em Grupos de Receita, a coluna <b>Segmento</b> (Varejo / Atacado); o Calendário Comercial e a Simulação por Campanha herdam o segmento pelo grupo do canal (regra: tudo é Varejo, menos Atacado / Private Label).</li></ul></li>'+
  '<li><b>🎯 Orçamento</b> — <i>o que planejamos, o que aconteceu e o que já está comprometido</i>; abas <b>Previsto</b> (Realizado do ano anterior, Previsto do exercício editável, Previsto do mês, Realizado acumulado e Saldo Mensal a Realizar), <b>Realizado</b> (valores de cada mês por centro; edição manual, importação Excel e Limpar Período, somente administradores) e <b>Provisões</b> (quanto ainda se espera realizar até o fim do ano; digite ou use ⚡ Bling; roxo = positiva, vermelho = negativa).</li>'+
  '<li><b>📉 Acompanhamento</b> — <i>estamos dentro do plano e das metas?</i> (reunião mensal de resultado).<ul>'+
    '<li><b>Previsto × Realizado</b> — o realizado contra o orçamento, em R$; abas <b>Mês</b> (um mês ou o total de meses, com variação e status), <b>Trimestre</b> (os três meses lado a lado, com totais do ano), <b>Ano acumulado</b> (previsto anual, total realizado e % executado) e <b>Desvios e Projeção</b> (desvio sobre o previsto proporcional aos meses, status e projeção de fechamento do ano; filtre por status).</li>'+
    '<li><b>Ciclo × Mercado</b> — o realizado contra as metas, em % da receita: meta da Ciclo e marca comum, por grupo e centro, com a diferença separada em parte do modelo e a reduzir. Botão ✏ leva às metas em Grupos e Metas.</li></ul></li>'+
  '<li><b>🧭 Análises e Decisões</b> — <i>o que fazer daqui para frente</i>.<ul>'+
    '<li><b>Receitas e Canais › Mix de Vendas e Custo Ideal</b> — de onde vem a venda e qual deveria ser o custo da Produção para esse mix.</li>'+
    '<li><b>Receitas e Canais › Margem por Canal</b> — margem de contribuição de cada canal, com as despesas variáveis rateadas pelos vínculos, meta de margem e o resultado (margens − fixos).</li>'+
    '<li><b>Custos › Plano de Redução de Custos</b> — abas <b>Fixos</b> (fixos e financeiros) e <b>Variáveis</b>: realizado e consolidado como % da receita contra a meta (só leitura, ✏ edita em Grupos e Metas), redução mensal, status e plano de ação por centro.</li>'+
    '<li><b>Compras de Produção › Saldo de Compras Anual (R$)</b> e <b>Simulação por Campanha</b> — quanto ainda se pode comprar de Produção (Varejo, Atacado e Montagem Coleções) no ano e numa campanha do Calendário, sem estourar orçamento nem custo ideal.</li>'+
    '<li><b>Compras de Produção › Saldo de Compras Anual (Peças)</b> — o mesmo saldo em peças (custo-alvo por peça = ticket médio por peça × custo ideal), as peças necessárias para a meta e a <b>📋 Tabela de Peças a Comprar</b> (mês, grupo, centro de receita opcional, peça, quantidade, valor unitário, planejada/encomendada), com totais e o confronto com o saldo.</li></ul></li></ul>'+
  '<h3>3. Fórmulas</h3><ul><li><code>Previsto Mês = Previsto Anual ÷ 12</code></li><li><code>Saldo Total a Realizar = Previsto − (Realizado + Provisão)</code></li><li><code>Meses restantes = 12 − último mês realizado</code></li><li><code>Saldo Mensal a Realizar = Saldo Total ÷ meses restantes</code></li><li><code>% Desvio (Metas) = (Realizado − Previsto Mês × meses com lançamento) ÷ previsto acumulado</code></li><li><code>Projeção Anual = Realizado + Saldo ÷ meses sem lançamento × meses sem lançamento</code></li></ul>'+
  '<h3>4. Cores e status</h3><ul><li><b>Receitas</b>: realizar abaixo do previsto é desfavorável (vermelho). <b>Despesas</b>: gastar acima do previsto é desfavorável (vermelho).</li><li>Previsto × Realizado (Mês): <b>OK</b> até 10% · <b>Atenção</b> 10–30% · <b>Crítico</b> acima de 30%.</li><li>Previsto × Realizado (Desvios e Projeção): <b>OK</b> favorável · <b>Atenção</b> até 10% · <b>Crítico</b> 10–20% · <b>Intervenção</b> acima de 20%.</li></ul>'+
  '<h3>5. Filtros</h3><p>Todas as telas têm <b>Ano</b>, <b>Conta</b>, <b>Subconta</b> e o modo <b>Analítico/Sintético</b> (Sintético mostra só os totais por subconta). Os painéis consideram apenas cadastros <b>ativos</b>.</p>'+
  '<h3>6. Acesso</h3><p>Liberado em <b>Credenciamento</b> marcando o projeto <b>Planejamento Anual</b>. Usuários "somente leitura" consultam sem editar. Exclusões e limpeza de período são exclusivas de administradores.</p></div>';
}

// ─── Tutorial Informativo (popup) dos painéis Previsto vs. Realizado ──
var PA_TUT_COMUM=[
 ['Ano','Exercício analisado. Os valores previstos e realizados são sempre deste ano.'],
 ['Conta / Subconta','Filtram a tabela por Receitas/Despesas e por subconta. Os cartões do topo sempre mostram o total geral (Receitas, Despesas e Resultado), mesmo com filtro.'],
 ['Analítico / Sintético','Analítico mostra cada centro de custo; Sintético mostra só os totais por subconta e conta.'],
 ['Cores','Receitas: abaixo do previsto é desfavorável (vermelho). Despesas: acima do previsto é desfavorável (vermelho). Provisão: roxo se positiva, vermelho se negativa.'],
 ['Cadastros considerados','Somente contas, subcontas e centros de custo ATIVOS na Tabela Contábil.']
];
var PA_TUT={
 realizado:{t:'Orçamento › Realizado',d:'Valores realizados mês a mês, por centro de custo. Os dados vêm do sistema ERP BLING, exportados em planilha Excel e importados aqui. Em breve a planilha será substituída por integração direta (API) com o BLING.',c:[
  ['Origem dos dados — Receitas','BLING › Relatório de Vendas. Na planilha, a coluna "Vendedor" é o canal de venda (centro de receita) e "Total Venda" é o valor. Também aceita a exportação detalhada de vendas do BLING (uma linha por item, colunas "Nome" e "Valor total"): o sistema soma o Valor total por Nome (vendedor) e considera só pedidos com Situação = Atendido.'],
  ['Origem dos dados — Despesas','BLING › Relatório de Pagamentos. 1ª coluna = centro de custo (categoria do BLING), 2ª coluna = valor pago no mês.'],
  ['Importação (Integração Bling)','Desde 07/12/2026 o Realizado é atualizado somente em Financeiro › Integração Bling: "1 – Receitas no Período" (planilha de vendas do BLING — atualiza também Prestações e Histórico de Compras) e "2 – Despesas no Período" (Relatório de Pagamentos). Esta tela não importa mais. Cada importação substitui o mês inteiro daquela conta; antes de gravar aparece a prévia com centros reconhecidos, apelidos e nomes não encontrados.'],
  ['Apelidos de importação','Quando o nome no BLING é diferente do cadastro, o apelido (Tabela Contábil › Apelidos de importação) indica o centro certo. Ex.: "Impostos Parcelamento sobre Vendas" → Impostos - Parcelamento; "Brindes" → Brindes / Permutas.'],
  ['Mês','Mês exibido na tabela. "Último mês realizado" (acima da tabela) é o último mês com lançamentos no ano.'],
  ['Realizado do mês','Valor do centro no mês. Campos com borda dourada podem ser corrigidos (digite e tecle Enter) por quem tem permissão de edição — uso só para ajustes pontuais; o normal é importar do BLING.'],
  ['Origem','De onde veio o valor: Excel (importação da planilha do BLING), Manual (corrigido na tela ou ajuste registrado, ex.: separações de VT, Uber, Impostos/Parcelamento), Manus (migração do sistema antigo, já desativado).'],
  ['🗑 Limpar Período','Administrador: apaga os lançamentos de um período para reimportar. Use com cuidado.'],
  ['Integração futura','A importação por planilha será substituída por API direta com o BLING (Receitas e Pagamentos), sem precisar exportar Excel.']]},
 provisao:{t:'Orçamento › Provisões',d:'Valor ainda a realizar no ano que já está comprometido ou esperado por centro de custo (ex.: impostos e comissões a pagar, receitas contratadas). A provisão entra no Saldo Total e nos relatórios "com Provisão".',c:[
  ['Último mês realizado / Meses restantes','Acima da tabela: o último mês com lançamentos no ano e quantos meses faltam até dezembro. Os meses restantes dividem o Saldo Total no Saldo Mensal.','Meses restantes = 12 − último mês realizado'],
  ['Previsto Anual','Orçamento do ano do centro de custo (Orçamento Anual).'],
  ['Total Realizado','Soma dos meses já lançados no ano (Orçamento Realizado).'],
  ['Saldo Total a Realizar','Quanto do previsto ainda falta, descontando o realizado e a provisão.','Saldo Total = Previsto − (Realizado + Provisão)'],
  ['Saldo Mensal a Realizar','Saldo Total distribuído pelos meses que faltam.','Saldo Total ÷ meses restantes'],
  ['Provisão Prevista','Valor provisionado do centro (roxo se positivo, vermelho se negativo). ✏️ Campos com borda dourada são editáveis por quem tem permissão — digite e tecle Enter.'],
  ['O que é provisão','Compromisso já assumido e ainda não pago (ou venda feita e ainda não recebida): compras feitas, comissões devidas, impostos a recolher — mesmo que o pagamento caia nos meses seguintes. Entra no Total Real. com Prov., no % Exec. c/ Prov., no % Desvio c/ Prov. e no Saldo. Não use provisão para compras apenas planejadas.'],
  ['Revisão no fechamento do mês','Ao fechar o mês (Orçamento Realizado definitivo), refaça as provisões: tire o que foi pago no mês (já está no Realizado — senão conta duas vezes), some os novos compromissos e mantenha o que continua em aberto.'],
  ['⚡ Bling (antes ⚡ Auto)','O rótulo "Bling" lembra que a provisão será automatizada pela Integração API Bling: provisão de despesas = contas a pagar em aberto no BLING; de receitas = contas a receber em aberto; ao pagar/receber, sai da provisão e entra no Realizado. HOJE o botão ainda grava Provisão = Previsto − Realizado (previsão do resto do ano) e substitui o valor manual — use com cuidado, pois isso não é compromisso assumido.','Hoje: Provisão = Previsto − Realizado'],
  ['⚡ Bling Sub / ⚡ Bling Conta','Aplicam o mesmo cálculo em todos os centros da subconta ou da conta inteira, após confirmação. Os valores manuais são substituídos.'],
  ['Cartões do topo','Provisão Receitas, Provisão Despesas e Realizado + Provisão (Resultado) = (Receitas realizadas + provisão) − (Despesas realizadas + provisão).'],
  ['Integração futura','Etapa prevista na Integração API Bling (Financeiro): provisão automática pelas contas a pagar/receber em aberto. Impostos e comissões calculados, que não viram conta no BLING antes do vencimento, continuam manuais.']]},
 orcamento:{t:'Orçamento › Previsto',d:'Previsto do ano por conta, subconta e centro de custo, comparado ao realizado do ano anterior e ao realizado do ano até o último mês lançado. O período do exercício (janeiro até o último mês realizado) aparece acima da tabela.',c:[
  ['Realizado ano anterior?','Filtro Sim/Não na barra de filtros. Ao abrir a tela fica em Não: a coluna e o cartão Realizado do ano anterior ficam ocultos para a tela ficar mais limpa. Escolha Sim para ver (e editar) o realizado do ano anterior.'],
  ['Realizado ano anterior','Realizado do ano anterior (visível com o filtro em Sim). Quando vem dos lançamentos mensais, é editado no Orçamento Realizado; senão, é o valor anual legado (editável aqui).'],
  ['Previsto ano','Orçamento do ano. ✏️ Campos com borda dourada são editáveis — digite e tecle Enter. Também pode ser carregado pelo ⬆ Importar Excel.'],
  ['🔗 Buscar no Bling','Lê no Bling as contas a pagar em aberto com vencimento no ano, soma por categoria (= centro de custo) e mostra a prévia do Previsto anual das despesas. Ficam de fora a Produção (Varejo e Atacado), que sai da receita, e as receitas. Ao gravar, o previsto anterior vai para o histórico e os centros de despesa sem conta no Bling ficam com zero. Contas sem categoria no Bling bloqueiam a gravação e aparecem listadas para correção. A diferença compara o Previsto Bling com o realizado do ano anterior anualizado (até o último mês lançado ÷ meses × 12). Pode repetir sempre que ajustar os títulos no Bling.'],
  ['Previsto Mês','Previsto do ano dividido por 12.','Previsto ano ÷ 12'],
  ['Realizado ano','Soma dos meses já lançados no ano. Clique no valor para abrir o detalhe mês a mês.','Soma de jan até o último mês realizado'],
  ['Saldo Total sem Provisão','Quanto do previsto ainda não foi realizado.','Previsto − Realizado'],
  ['Total Provisão','Provisão Prevista acumulada do centro, somada nas subcontas, contas e totais (cadastrada em Orçamento › Provisões). Preenchido só onde há provisão.','Soma da Provisão Prevista'],
  ['Saldo Total com Provisão','Saldo descontando também o que já está comprometido na Provisão Prevista. Preenchido só onde há provisão.','Previsto − (Realizado + Provisão)'],
  ['Filtros','Ano, Conta, Grupo, Subconta, Analítico/Sintético e Realizado ano anterior (Sim/Não). Se o filtro seguinte ficar com uma única opção, ele é preenchido sozinho.']]},
 vinculos:{t:'Vínculos Receita × Despesa',d:'Liga cada despesa variável ao(s) canal(is) de receita que ela gera. É a base da Margem por Canal (rateio das despesas variáveis entre os canais) e do % do valor vigente das despesas variáveis (que incide sobre a receita dos canais vinculados).',c:[
  ['Despesa variável','Subcontas com natureza variável e, dentro delas, só os centros variáveis. A natureza vem do grupo do centro.'],
  ['Canais de receita vinculados','Subcontas de receita (canais) que a despesa gera. Sem vínculo = todos os canais.'],
  ['Subconta × centro (exceção)','A subconta define o padrão para todos os seus centros; um centro de custo pode ter vínculo próprio, marcado como exceção, que substitui o da subconta.'],
  ['Rateio entre canais','Automático, proporcional à receita de cada canal vinculado. Se preferir, informe o % de cada canal — todos preenchidos e somando 100%.','Parte do canal = despesa × receita do canal ÷ receita dos canais vinculados'],
  ['✏️ Ações','Abre a janela para marcar os canais e, se quiser, os percentuais de rateio.']]},
 grupos:{t:'Grupos e Metas',d:'Grupos do ecossistema (o mesmo cadastro vale para o Planejamento e o Financeiro). Cada centro de custo — e cada canal de venda do Financeiro — pertence a um grupo. O grupo não guarda percentual: os valores do grupo são sempre a soma dos centros (Σ). O grupo de um centro se troca em Tabela Contábil › coluna Grupo.',c:[
  ['Geral — Filtros','Conta (Receitas mostra só os grupos de receita; Despesas, só os de despesa) · Grupo · Subconta · Centro · Buscar (nome do centro ou do grupo). Com filtro, os totais aparecem como "(filtrado)" e a linha Resultado não aparece. Se o filtro seguinte ficar com uma única opção, ele é preenchido sozinho.'],
  ['Geral — Analítico / Sintético','Analítico: grupos abertos com os centros (clique no grupo fecha). Sintético: só a linha de cada grupo (clique abre).'],
  ['Geral — Avisos','Aparecem na tela só quando há algo a corrigir: canal do Financeiro sem grupo, ou centro sem o motivo obrigatório.'],
  ['Geral — Novo grupo / ⏸ / 🗑','Administrador: cria grupo (despesa fixa, despesa variável ou receita), renomeia clicando no nome, inativa/reativa (⏸ ▶) e exclui (🗑, só grupo sem centros nem canais). A natureza (fixa/variável) dos centros vem do grupo.'],
  ['Receita — Grupos por tipo de canal','Atacado, Shows de artistas, Revendas, E-commerce, Misto, Feiras e bazares, Venda direta Ciclo, Vendas subsidiadas, Market Place e Canais inativos. Cada centro de receita do Planejamento e cada canal de venda do Financeiro ficam ligados a um deles. O canal CICLO BRINDES / PERMUTAS (sem valor comercial) é despesa: fica no grupo Marketing, centro Brindes / Permutas.'],
  ['Receita — Centros · canais','Ao lado do nome do grupo: quantos centros de receita do Planejamento e canais do Financeiro ele tem. Aberto, o grupo lista os centros e, abaixo, os canais do Financeiro. Os valores em R$ ficam no Mix de Vendas.'],
  ['Receita — Meta Ciclo % (orçado)','Participação do grupo (ou centro) no orçamento de receita do ano.','Orçado do grupo ÷ orçado total'],
  ['Receita — Realizado %','Participação do grupo (ou centro) na receita realizada de janeiro até o último mês lançado.','Realizado do grupo ÷ realizado total'],
  ['Receita — Marca comum (mix)','Mix de referência de uma marca saudável do mesmo porte, sem loja própria. Definido por centro (só o administrador altera); o grupo é a soma (Σ) e o total fecha em 100%.'],
  ['Receita — Diferença e Motivo','Realizado − Marca comum, em p.p. Sem verde/vermelho: estar acima nem sempre é bom (ex.: concentração no Private Label). A partir de 5 p.p. no grupo, o motivo é obrigatório.','Realizado % − Marca comum %'],
  ['Despesa — Mercado % (meta Ciclo)','Meta da Ciclo para o centro, em % da receita, editada em Grupos e Metas (🔒 só o administrador). Produção 🔗: calculada pelo custo ideal do Mix de Vendas × peso realizado do centro.'],
  ['Despesa — Marca comum','Referência de uma marca saudável do mesmo porte, sem loja própria (vende em feiras, shows, casas de show e lojas parceiras). Definida por centro; só o administrador altera.'],
  ['Despesa — Diferença Mercado − Marca','Quanto a meta da Ciclo aceita a mais (vermelho) ou a menos (verde) que a marca comum. A partir de 0,5 p.p. o motivo é obrigatório.','Mercado % − Marca comum %'],
  ['Despesa — Motivo da diferença','Explica por que a Ciclo difere da referência (ex.: modelo de negócio, ajuste do Cardoso com o % proposto antes). Aparece também no Comparativo de Modelo (ⓘ).'],
  ['Despesa — Totais e Resultado','Total Fixos e Total Variáveis (Σ dos centros) e o Resultado = 100% − variáveis − fixos, na meta da Ciclo e na marca comum. A marca comum precisa fechar com lucro de pelo menos o mínimo definido em ⚙ Referências (hoje 0%).','Resultado = 100% − Σ variáveis − Σ fixos']]},
 modelo:{t:'Ciclo × Mercado',d:'Compara, por grupo e centro de custo, quanto a Ciclo gasta (Realizado) com a sua própria meta (Mercado) e com uma marca saudável do mesmo porte, sem loja própria (Marca comum). Separa a diferença em duas partes: o que é escolha do modelo da Ciclo (já aceito na meta) e o que está acima da meta (a reduzir). Tudo em % da receita base e em R$ por mês.',c:[
  ['Abas','Despesas Fixas, Despesas Variáveis e Despesas Globais (variáveis + fixos, com Margem de contribuição e Resultado operacional nas três visões).'],
  ['Grupo','Grupo do ecossistema ao qual o centro está ligado (Plano de Contas › coluna Grupo). Os valores do grupo são a soma dos centros.'],
  ['Realizado Ciclo','Mesma base do Plano de Redução de Custos: valor consolidado quando cadastrado, senão a média de janeiro até o último mês lançado.','Base ÷ receita base do mês'],
  ['Mercado (meta Ciclo)','Meta definida pela Ciclo para o centro (Grupos e Metas). Produção 🔗 = custo ideal do Mix de Vendas, distribuído pelo peso de cada tipo de custo.'],
  ['Marca comum','Referência de uma marca saudável do mesmo porte, sem loja própria, que vende em feiras, shows, casas de show e lojas parceiras. Definida por centro em Grupos e Metas.'],
  ['Diferença total','Quanto a Ciclo gasta a mais (vermelho) ou a menos (verde) que a marca comum.','Realizado % − Marca comum %'],
  ['Parte do modelo','Parte da diferença que a própria meta da Ciclo já aceita — escolhas do modelo de negócio, explicadas no Motivo (ⓘ).','Mercado % − Marca comum %'],
  ['A reduzir','Quanto a Ciclo está acima da própria meta, em R$/mês e p.p. "dentro" = abaixo da meta (folga).','Realizado % − Mercado %'],
  ['Conta da diferença','A diferença total é sempre a soma das duas partes.','Diferença total = Parte do modelo + A reduzir'],
  ['Margem de contribuição','O que sobra da receita depois dos custos variáveis, nas três visões (Ciclo, meta e marca comum).','100% − Total variáveis'],
  ['Filtros','Ano, Conta, Subconta, Centro, Buscar (nome do centro ou do grupo) e Analítico/Sintético (Sintético mostra só os grupos).']]},
 comparativo:{t:'Previsto × Realizado › Mês',d:'Compara, centro a centro, o previsto e o realizado de um mês (ou do total de meses já realizados) e mostra quanto falta realizar por mês até o fim do ano.',c:[
  ['Mês','Mês analisado nas colunas Previsto Mês, Realizado, Variação e Status. "Total Meses" soma de janeiro até o último mês com lançamentos.'],
  ['Previsto Ano','Valor previsto para o ano inteiro no Orçamento Anual.'],
  ['Previsto Mês / Total Prev. Meses','Previsto Ano ÷ 12. Em "Total Meses": (Previsto Ano ÷ 12) × meses já realizados.','Previsto Ano ÷ 12'],
  ['Realizado','Valor lançado no mês escolhido. Em "Total Meses": soma de todos os meses realizados.'],
  ['Variação R$','Diferença entre o realizado e o previsto do período. Em "Total Meses" compara com o previsto acumulado.','Variação = Realizado do mês − Previsto Mês · Total Meses: Previsto acumulado = Previsto Mês × meses realizados'],
  ['Var %','Variação em percentual do previsto do período.','(Realizado − Previsto Mês) ÷ Previsto Mês × 100'],
  ['Status','Situação do desvio desfavorável: OK até 10% · Atenção de 10% a 30% · Crítico acima de 30%.'],
  ['Provisão Prev.','Valor ainda esperado até o fim do ano, lançado em Orçamento › Provisões.'],
  ['Total Real + Prov','Tudo o que já foi realizado no ano até o último Orçamento Realizado lançado (mesmo parcial), somado ao que está provisionado. Não muda com o mês filtrado.','Realizado acumulado (jan até o último mês realizado) + Provisão Prevista'],
  ['Saldo Mensal Anual pendente a Real.','Quanto precisa ser realizado por mês, nos meses que faltam após o último Orçamento Realizado lançado (exibido acima da tabela, com os meses restantes), para atingir o previsto do ano. Não muda com o mês filtrado.','Saldo Mensal = (Previsto Ano − Total Real + Prov) ÷ meses restantes (12 − último mês realizado)'],
  ['Mês sem lançamentos','Se escolher um mês posterior ao último realizado, aparece o aviso "mês sem lançamentos" e Previsto Mês/Realizado ficam zerados.']]},
 trimestral:{t:'Previsto × Realizado › Trimestre',d:'Mostra os três meses do trimestre lado a lado e o acumulado do ano até o fim do trimestre, com a média mensal realizada para comparar com o previsto mensal.',c:[
  ['1ºT a 4ºT','Escolhe o trimestre (1ºT = jan–mar … 4ºT = out–dez) — a tabela exibe os três meses dele (ex.: 2ºT = Abril a Junho). Abre no trimestre do último mês realizado. Valores da tabela em R$.'],
  ['Último mês realizado','Último mês com Orçamento Realizado no ano (hoje aparece no Orçamento Realizado e nas demais telas). Define quantos meses entram na Média Mensal Realizada.'],
  ['Cartões "até o nºT"','Prev. (previsto) e Real. (realizado) acumulados de janeiro até o fim do trimestre escolhido, por Receitas e Despesas, e o Resultado (Receitas − Despesas).','Previsto = Prev. Mês × meses até o fim do trimestre · Realizado = soma de jan até o fim do trimestre'],
  ['Prev. Ano','Valor previsto para o ano inteiro.'],
  ['Prev. Mês','Previsto Ano dividido por 12.','Previsto Ano ÷ 12'],
  ['Meses do trimestre','Realizado lançado em cada mês do trimestre escolhido.'],
  ['Prev. Tri','Previsto para os três meses do trimestre — para comparar com o Total Trimestral.','Prev. Mês × 3'],
  ['Total Trimestral','Soma dos três meses exibidos. Verde = dentro do Prev. Tri; vermelho = Receitas abaixo ou Despesas acima (só colore quando o trimestre já tem Orçamento Realizado).','Mês 1 + Mês 2 + Mês 3'],
  ['Total Real. até o nºT','Tudo o que foi realizado de janeiro até o fim do trimestre (mesmo valor do cartão).','Soma de jan até o último mês do trimestre'],
  ['Média Mensal Realizada Acum.','Média mensal do que foi realizado até o trimestre, para comparar com o Prev. Mês. Divide só pelos meses que já têm Orçamento Realizado (ex.: 4ºT com outubro lançado → 10 meses). Verde = dentro do previsto; vermelho = Receitas abaixo ou Despesas acima do Prev. Mês.','Total Real. até o nºT ÷ meses com Orçamento Realizado até o trimestre']]},
 anual:{t:'Previsto × Realizado › Ano acumulado',d:'Resumo do ano: quanto do previsto já foi executado e quanto falta. Valores da tabela em R$. Acima da tabela: último mês realizado e meses restantes.',c:[
  ['Cartões do topo','Total Receitas, Total Despesas e Resultado: Prev. (previsto anual) e Real. (realizado no ano, sem provisão — a provisão aparece na tabela).'],
  ['Tributos parcelados (aviso)','Tributos do ano renegociados em parcelamento de longo prazo (ex.: 2026, mar–out, 60 meses). Não são provisão nem saem do caixa no ano — as parcelas entram mês a mês no centro "Impostos - Parcelamento". O aviso mostra o valor porque, economicamente, é custo das vendas do ano: sem ele a margem parece melhor do que foi. Não entra no saldo nem nos cartões.'],
  ['Prev. Anual','Valor previsto para o ano inteiro.'],
  ['Total Real.','Soma de todos os meses realizados no ano.'],
  ['Provisão Prev.','Valor ainda esperado até o fim do ano.'],
  ['Total Real. com Prov.','O que já foi realizado mais o que ainda está provisionado — é o valor que o Saldo Total desconta do previsto.','Total Real. + Provisão Prev.'],
  ['% Exec. c/ Prov.','Quanto do previsto já foi realizado ou comprometido (provisão = compromisso já assumido e ainda não pago). Mesmo cálculo da aba Desvios e Projeção. A barra mostra o progresso (verde = meta atingida em Receitas ou dentro do previsto em Despesas).','Total Real. com Prov. ÷ Previsto Anual × 100'],
  ['Saldo Total a Real.','Quanto ainda falta para atingir o previsto.','Previsto Anual − Total Real. com Prov.'],
  ['Saldo Mensal Anual pendente a Real.','Saldo total distribuído pelos meses que faltam.','Saldo Total ÷ (12 − último mês realizado)']]},
 margem:{t:'Margem por Canal',d:'Mostra quanto cada canal de receita deixa de margem de contribuição depois das despesas variáveis que ele gera. A soma das margens paga os custos fixos; o que sobra é o resultado.',c:[
  ['Filtros','Conta / Subconta / Centro de Custo / Buscar. Em Receitas, recortam os canais (um centro de receita mostra o canal recortado para aquele centro, com as despesas proporcionais à receita dele). Em Despesas, mostram dentro de cada canal só a despesa escolhida — útil para ver como uma despesa se distribui entre os canais; a margem do canal continua com todas as despesas. Os totais da empresa não mudam com filtro.'],
  ['Rateio','Cada despesa variável vai para os canais vinculados na Tabela Contábil (vínculo do centro de custo; se não houver, o da subconta; se não houver, todos os canais). Entre os canais, divide pelos % informados ou, sem %, proporcionalmente à receita de cada canal no período.'],
  ['Receita prevista / Margem prev. %','Receita prevista do canal e a margem prevista em % (receita − variáveis previstas rateadas).','(Receita prevista − Variáveis previstas) ÷ Receita prevista'],
  ['Receita / Custos variáveis / Margem R$','Valores realizados de janeiro até o último mês lançado.','Margem = Receita − Custos variáveis rateados'],
  ['Margem real. % / Var. p.p.','Margem realizada em % da receita do canal e a diferença para a prevista.','Margem ÷ Receita do canal × 100'],
  ['Part. na margem','Quanto o canal representa da margem total da empresa.','Margem do canal ÷ Margem total'],
  ['Resultado anual (📊)','Painel com o resultado em cascata, por mês: Receita base → Custos variáveis → Margem de contribuição → Custos fixos → Lucro, comparando Realizado, Mercado (ideal) e Orçado, com a explicação de cada linha, o quanto falta para o lucro de mercado e o ponto de equilíbrio.','Lucro = Receita − Variáveis − Fixos'],
  ['Referências (⚙)','Receita do mês em aberto (simulação), Margem de contribuição (mercado/meta) e Alvo de custos fixos (mercado/meta). Mercado % só o administrador altera (🔒).'],
  ['Meta margem %','Margem mínima que você quer para o canal (editável).'],
  ['Status','Com meta: OK atingida · Atenção até 5 p.p. abaixo · Fora de controle mais de 5 p.p. abaixo. Sem meta: só acusa margem negativa.'],
  ['Resultado','Margem total − custos fixos e financeiros (os fixos não são rateados entre canais).','Σ Margens − Fixos']]},
 mix:{t:'Mix de Vendas e Custo Ideal',d:'Mostra de onde vem a venda (canais de venda direta e de atacado/B2B), o orçado e o realizado de cada canal no período, quanto falta por mês para fechar o orçamento do ano e qual deveria ser o custo do produto (Produção) para esse mix, pelo padrão do setor.',c:[
  ['Período','Meses com receita fechada (de janeiro até o último mês com receita lançada). A receita hipotética do mês em aberto não entra, porque não se divide por canal.'],
  ['Tipo','Direta = venda ao consumidor final (inclui Revendas, comissionadas como vendedores e artistas). Atacado/B2B = Private Label. Só o administrador altera.'],
  ['Orçado / Realizado do período e Part.','Orçado do período = orçamento anual × meses ÷ 12. Part. = participação do canal na receita do período.','Part. = Receita do canal ÷ Receita total'],
  ['Orçado Mês / Realizado Mês','Orçamento anual ÷ 12 e realizado do período ÷ nº de meses.'],
  ['Saldo Mês','Quanto o canal vende acima (verde) ou abaixo (vermelho) do orçado, em média por mês.','Realizado Mês − Orçado Mês'],
  ['Meta Mês até Fim Exerc.','Quanto o canal precisa vender por mês, nos meses que faltam, para fechar o orçamento do ano.','(Orçamento anual − Realizado do período) ÷ meses restantes'],
  ['Custo ideal da Produção','Meta da Ciclo: venda direta 30% do preço (padrão do setor ≈ 25%, "keystone"); atacado 50% do preço de atacado. Ajustável em ⚙ Referências (admin). Ponderado pelo mix, dá o % ideal do custo do produto sobre a receita — que vira o Mercado da Produção no Plano de Redução de Custos › Variáveis.','Part. direta × 30% + Part. atacado × 50%'],
  ['No orçamento × No realizado','No orçamento: com o mix de vendas planejado, qual seria o custo ideal do produto, comparado ao custo de produção orçado (o orçamento já nasceu acima do ideal?). No realizado: com o mix que de fato aconteceu, comparado ao custo de produção gasto (onde estamos hoje).'],
  ['Montagem Coleções na Produção','Desde 01/11/2026 a Produção soma Montagem Coleções (telas, designer, fotos, modelos, pilotagem). O ideal da Produção = custo ideal do produto pelo mix + a meta de Montagem (soma do Mercado dos seus centros, definido em Grupos e Metas; 2,5% aprovado em 27/10/2026).','Produção ideal = custo ideal do produto + meta de Montagem'],
  ['Acima / Dentro do ideal','Custo de produção (Varejo + Atacado + Montagem Coleções) do período ÷ receita, comparado com a Produção ideal. Em R$/mês: quanto reduzir o custo do produto (ou subir preço) para chegar ao padrão.']]},
 variaveis:{t:'Plano de Redução de Custos › Variáveis',d:'Mesmo layout e cálculos da aba Fixos, para as despesas de natureza variável, sobre a receita total: orçado, realizado médio, consolidado, mercado (ideal), meta mensal de redução, status e plano de ação.',c:[
  ['Base','Receita base mensal da empresa (a mesma dos fixos e do Resultado anual). Todos os % são sobre ela.'],
  ['Produção (Varejo + Atacado + Montagem Coleções)','Os centros VJ e AT são somados por tipo de custo (tecidos, fábricas, facção, silk…), porque o custo é o mesmo para varejo e atacado. O cadastro na Tabela Contábil continua separado. Os centros de Montagem Coleções entram na mesma linha, cada um com o seu Mercado.'],
  ['Mercado da Produção 🔗','Calculado pelo Mix de Vendas e Custo Ideal (venda direta × 30% + atacado × 50%) e distribuído pelo peso atual de cada tipo de custo. Não se digita.'],
  ['Consolidado em % de canal','Quando o consolidado é um % do canal (ex.: Anúncios = 40,85% do E-commerce), a tela converte em R$ pela receita média dos canais vinculados e mostra o % original.'],
  ['Mercado (ideal)','% da receita total por centro (admin). Para custos de um canal, converta: % do canal × participação do canal (ex.: 25% do E-commerce × 16,2% = 4,05%).'],
  ['Rateio do Uber (conta única)','O Uber é pago numa conta só e cai em Eventos - Transporte Uber/Outros. Regra combinada em 27/10/2026: a cada mês, R$ 500 (ou o valor do mês, se menor) vão para Produção - Transporte (Combustíveis, Uber), em Administrativas (Uber de fábricas, facções, lavanderia, aviamentos); o restante fica em Eventos (Uber dos vendedores). Aplicado em jan–out/2026 e a cada nova importação, até o Uber ser separado na origem (Uber Empresas com códigos de despesa ou cartões distintos).','Produção = mín(R$ 500; Uber do mês) · Eventos = Uber do mês − Produção'],
  ['Meta mensal de redução / Status / Plano de ação','Iguais aos dos custos fixos.','Base − Mercado']]},
 compras:{t:'Saldo de Compras Anual (R$)',d:'Quanto ainda se pode comprar de Produção (Varejo + Atacado + Montagem Coleções) até o fim do exercício sem estourar o orçamento nem o custo ideal do Mix de Vendas, descontando as Provisões já comprometidas.',c:[
  ['📐 Referência pelo ideal do mix','Botão na linha Saldo pelo ideal (quadro 1): abre em janela a receita projetada do ano (realizado + orçado mensal × meses restantes), o custo ideal pelo mix, o teto ideal de produção (receita projetada × custo ideal), o saldo pelo ideal e os atalhos 📊 Custo × receita e 🧮 Fórmula.'],
  ['📊 Custo × receita até agora','Botão na janela 📐 Referência pelo ideal do mix: custo de produção orçado e realizado no período de receita fechada, ÷ receita, comparado ao custo ideal pelo mix — acima ou dentro do ideal, e quanto reduzir por mês.'],
  ['1. Receita do ano e quanto ainda podemos comprar','Receita: Receita prevista do ano − Receita realizada até o último mês fechado = Saldo receita orçada dos meses restantes (o que falta vender para bater a meta). Compras de produção: Orçado − Produção realizada − Provisões = Saldo pelo orçado; e, ao lado, o Saldo pelo ideal do mix. Os dois saldos aparecem juntos, com o valor por mês nos meses restantes, para a decisão de compra.','Saldo receita = Receita prevista − Receita realizada'],
  ['Saldo pelo ideal','Quanto ainda cabe dentro do teto ideal. Teto ideal = Receita projetada do ano × Custo ideal pelo mix (produto + Montagem Coleções). A receita projetada é o realizado + o orçado mensal dos meses restantes — não supõe recuperar o que ficou abaixo da meta, por isso é mais conservadora que a Receita prevista.','(Receita realizada + orçado mensal × meses restantes) × Custo ideal % − Produção realizada − Provisões'],
  ['Saldo pelo orçamento','Quanto ainda cabe dentro do orçado.','Orçado ano − Realizado − Provisões'],
  ['% no Orçado e no Realizado (bloco 2)','Abaixo do valor: Orçado ÷ receita orçada do ano; Realizado ÷ receita do período (mesma base do 📊 Custo × receita) e o peso do tipo na produção. Em vermelho quando o realizado passa a marca comum.'],
  ['Tot. Real. + Prov. (bloco 2)','Total já gasto ou comprometido (realizado + provisões) e o seu % da receita do período. Vermelho com ▲ = ultrapassou o Ideal Ciclo, o limite de compras daquele tipo. Fica em branco quando o tipo não tem provisão.','(Realizado + Provisões) ÷ receita do período'],
  ['Ideal Ciclo · Marca comum (bloco 2)','Ideal da Ciclo = custo ideal do Mix de Vendas × peso do tipo na produção. Marca comum = referência de uma marca saudável do mesmo porte, somando os centros VJ + AT (Grupos e Metas).','Ideal = custo ideal % × (realizado do tipo ÷ produção total)'],
  ['🧮 Fórmula do Saldo Ideal','Botão na janela 📐 e o 🧮 ao lado do Saldo pelo ideal de cada tipo de custo: abre a conta passo a passo com os números do momento — mix de vendas, custo ideal, receita do ano, teto, saldos e pode comprar.'],
  ['Visão (bloco 2)','Filtro Orçado | Ideal | Orçado × Ideal (abre em Orçado). Orçado: Orçado ano e Saldo pelo orçado. Ideal: Ideal Ciclo · Marca comum, Teto ideal R$ e Saldo pelo ideal. Orçado × Ideal: as duas, mais a coluna Orçado − Teto ideal (vermelho = orçamento montado acima do ideal). Os saldos mostram o valor por mês nos meses restantes; negativo = já excedido.'],
  ['Teto ideal R$ (bloco 2)','Quanto aquele tipo de custo deveria custar no ano inteiro para manter o ideal.','Ideal Ciclo % × receita projetada do ano'],
  ['2. Por tipo de custo','Tecidos, Fábricas, Silk, Facção… com VJ e AT somados: o ideal de cada tipo é o custo ideal do mix distribuído pelo peso atual desse custo no custo do produto. Os centros de Montagem Coleções aparecem um a um, com o ideal = o seu Mercado (Grupos e Metas).'],
  ['Provisões','Vêm de Orçamento › Provisões: o que já foi encomendado e ainda não foi lançado. Mantenha atualizado para o saldo ser real.']]},
 pecas:{t:'Saldo de Compras Anual (Peças)',d:'O Saldo de Compras em quantidade: quanto pode ser comprado, como isso se divide entre os grupos pela receita que cada um ainda vai vender, quantas peças isso dá e o plano de compra peça a peça.',c:[
  ['Visão','Filtro Orçado | Ideal | Orçado × Ideal (abre em Orçado). Orçado distribui o Saldo pelo orçado; Ideal distribui o Saldo pelo ideal; Orçado × Ideal mostra as duas bases lado a lado (peças e saldos). O 📄 PDF e a 🧮 Fórmula seguem a visão escolhida.'],
  ['1. Disponível para peças','O Saldo pelo orçado (ou pelo ideal, conforme a visão) do Saldo de Compras Anual (R$), menos a reserva da Montagem Coleções (o que ela ainda pode comprar pela mesma base; zero quando já passou) = disponível para peças.','Saldo − reserva Montagem'],
  ['2. Receita prevista do grupo','📅 Calendário: soma da projeção dos eventos não cancelados dos meses restantes, nos grupos de eventos (canais que exigem registro de eventos: Shows de artistas, Feiras e bazares). Orçamento: previsto ÷ 12 × meses restantes, nos demais — E-commerce, Private Label e outros têm no Calendário só as campanhas, não a receita inteira do mês.'],
  ['R$ disponível do grupo','O disponível para peças dividido pelo custo ideal da receita prevista de cada grupo (receita × 30% no Varejo, × 50% no Atacado). Não depende de onde a Produção foi lançada (Varejo ou Atacado).','Disponível × (receita do grupo × % ideal) ÷ soma dos grupos'],
  ['Ticket médio','Vendas ÷ peças do Histórico de Compras do grupo nos meses de receita fechada (sem notas consolidadas). Grupo sem vendas no Histórico usa o ticket do segmento.'],
  ['Custo por peça','Custo médio das peças planejadas do grupo na tabela; sem peças planejadas, ticket × custo ideal do segmento.'],
  ['Peças previstas','Quantas peças o R$ disponível do grupo compra.','R$ disponível ÷ custo por peça'],
  ['Planejado e saldo','Peças planejadas do grupo na tabela (as encomendadas já estão nas Provisões) e o saldo em R$ (vermelho = excede).','R$ disponível − R$ planejado'],
  ['3. 📋 Tabela de Peças a Comprar','Uma linha por peça: mês, segmento (filtra os grupos), grupo, centro de receita (opcional — em branco = Geral do grupo), peça, quantidade, custo unitário de compra, preço unitário de venda e status planejada/encomendada. Custo total, receita total (potencial) e % custo ✓/⚠ contra o ideal do segmento.'],
  ['🧮 Fórmula das peças','Abre a conta passo a passo com os números do momento, grupo a grupo.'],
  ['📄 Gerar PDF','Baixa um arquivo PDF (A4 deitado) com os três blocos da tela, na visão escolhida — disponível para peças, previsto por segmento e grupo, e a Tabela de Peças a Comprar com os totais — com os números do momento.']]},
 estrutura:{t:'Plano de Redução de Custos › Fixos',d:'Estrutura anual dos custos fixos e financeiros contra a receita: o orçado, a referência de mercado (ideal), o realizado médio do ano e o valor mensal consolidado, com a redução mensal necessária para chegar ao mercado e o plano de ação de cada centro.',c:[
  ['Filtros','Ano · Conta · Subconta · Centro de Custo · Buscar · Analítico/Sintético (os mesmos da Margem por Canal). Recortam as linhas; o total da empresa e o Resultado anual não mudam.'],
  ['Receita base','Receita realizada no período. Se o último mês ainda não tem receita lançada, soma a "Receita do mês em aberto (simulação)". Receita base ÷ meses = receita base mensal, usada para todos os % da tabela.','Receita realizada + receita hipotética do mês em aberto'],
  ['Orçado Mês','Previsto do exercício (Orçamento Anual) dividido por 12.','Ano Exerc. ÷ 12'],
  ['Mercado (ideal)','Referência de mercado em % da receita, digitada no centro de custo (ⓘ mostra a fonte). Subconta e total mostram a soma, congelada.','Mercado % × receita base mensal'],
  ['Realizado Mês — Média jan–último mês','O que de fato se gastou, em média, por mês no ano. O rótulo acompanha o fechamento: jan–out ÷ 10, jan–nov ÷ 11, jan–dez ÷ 12.','Realizado jan–último mês ÷ nº de meses'],
  ['Realizado Mensal Consolidado','Valor mensal que vale hoje, cadastrado (＋/🕘) com data e motivo — ex.: contrato renegociado. Quando preenchido, prevalece sobre o Realizado Mês (valor sublinhado = base usada). Despesa eventual: cadastre 0.'],
  ['Meta mensal de redução','Quanto reduzir por mês para chegar ao mercado. "dentro" quando a base já está abaixo do mercado. Passe o mouse para ver a base usada e a projeção do ano.','Base − Mercado R$/mês'],
  ['Plano de ação','Histórico em texto livre por centro (📝): metas intermediárias, ações, decisões. Cada anotação guarda data e autor; exclusão só pelo administrador.'],
  ['Status','Base × Mercado: Dentro · Atenção até 10% acima · Acima. "Só acima do mercado" filtra a tabela.'],
  ['Rateio do Uber (conta única)','O Uber é pago numa conta só e cai em Eventos - Transporte Uber/Outros. Regra combinada em 27/10/2026: a cada mês, R$ 500 (ou o valor do mês, se menor) vão para Produção - Transporte (Combustíveis, Uber), em Administrativas (Uber de fábricas, facções, lavanderia, aviamentos); o restante fica em Eventos (Uber dos vendedores). Aplicado em jan–out/2026 e a cada nova importação, até o Uber ser separado na origem (Uber Empresas com códigos de despesa ou cartões distintos).','Produção = mín(R$ 500; Uber do mês) · Eventos = Uber do mês − Produção'],
  ['Estatísticas','O botão "Mostrar estatísticas" exibe Previsto anual e Realizado do período (com a variação contra o ano anterior).'],
  ['Resultado anual (📊)','Painel com o resultado em cascata, por mês: Receita base → Custos variáveis → Margem de contribuição → Custos fixos → Lucro, comparando Realizado, Mercado (ideal) e Orçado, com a explicação de cada linha, o quanto falta para o lucro de mercado e o ponto de equilíbrio.','Lucro = Receita − Variáveis − Fixos'],
  ['Referências (⚙)','Receita do mês em aberto (simulação), Margem de contribuição (mercado/meta) e Alvo de custos fixos (mercado/meta). Mercado % só o administrador altera (🔒).']]},
 metas:{t:'Previsto × Realizado › Desvios e Projeção',d:'Mede o desvio contra o previsto proporcional aos meses já passados e projeta o fechamento do ano. Sempre parte do último Orçamento Realizado lançado, mesmo parcial (ex.: outubro → 10 meses passados, 2 restantes), igual para todos os centros de custo.',c:[
  ['Status (filtro)','Mostra apenas os centros com o status escolhido.'],
  ['Prev. Ano','Valor previsto para o ano inteiro.'],
  ['Prev. Mês','Previsto Ano dividido por 12.','Previsto Ano ÷ 12'],
  ['Total Real.','Soma de todos os meses com Orçamento Realizado no ano, de janeiro até o último mês lançado (mesmo parcial). Não inclui a provisão. Mesmo valor do Total Real. de Previsto × Realizado › Ano acumulado.','Realizado jan + … + último mês realizado'],
  ['Provisão Prev.','Valor ainda esperado até o fim do ano, lançado em Orçamento › Provisões.'],
  ['Total Real. com Prov.','O que já foi realizado mais o que ainda está provisionado.','Total Real. + Provisão Prev.'],
  ['Saldo a Real.','Quanto ainda falta para atingir o previsto.','Previsto Ano − Total Real. com Prov.'],
  ['% Exec. c/ Prov.','Quanto do previsto já está realizado ou provisionado. Atenção: em Previsto × Realizado › Ano acumulado o % Exec. é calculado sem a provisão.','Total Real. com Prov. ÷ Previsto Ano × 100'],
  ['Último mês realizado / Meses restantes','Acima da tabela. Os meses realizados (ex.: outubro → 10) formam o previsto acumulado do % Desvio; os meses restantes dividem o Saldo na Proj. Mensal.'],
  ['% Desvio c/ Prov.','Desvio do que já foi realizado ou comprometido (provisão = compromisso já assumido e ainda não pago) contra o previsto proporcional aos meses já passados. Ex. Despesas 29/10/2026: (1.416.147,31 − 1.352.250,00) ÷ 1.352.250,00 = +4,7% → gastamos/comprometemos 4,7% acima do previsto para jan–out.','% Desvio c/ Prov. = (Total Real. com Prov. − Prev. Mês × meses realizados) ÷ (Prev. Mês × meses realizados) × 100'],
  ['Status','Calculado sobre o % Desvio c/ Prov. Desvio favorável = OK · desfavorável até 10% = Atenção · 10% a 20% = Crítico · acima de 20% = Intervenção · sem previsto acumulado = Sem Dados.'],
  ['Proj. Mensal','Quanto realizar por mês nos meses que faltam no ano.','Saldo a Real. ÷ meses restantes (12 − último mês realizado)'],
  ['Proj. Anual','Fechamento esperado do ano se a projeção mensal for cumprida.','Total Real. + Proj. Mensal × meses restantes'],
  ['Cartões do topo','Total Receitas, Total Despesas e Resultado Líquido: Prev. (previsto do ano), Real. (realizado, sem provisão) e Proj. (projeção de fechamento do ano).'],
  ['Tabela','Valores em R$. Tabela compacta (11 colunas): em telas menores, role para o lado.']]}
};
function paTutorialInformativo(chave){
  var t=PA_TUT[chave];if(!t)return;
  function lista(itens){return '<table class="pa-tbl" style="margin-top:6px"><thead><tr><th style="text-align:left;min-width:150px">Campo</th><th style="text-align:left">Para que serve</th><th style="text-align:left">Fórmula</th></tr></thead><tbody>'+
    itens.map(function(i){return '<tr><td style="font-weight:600">'+paEsc(i[0])+'</td><td style="text-align:left;white-space:normal;font-family:var(--ff-b);font-size:12.5px;color:var(--muted2)">'+paEsc(i[1])+'</td><td style="text-align:left;white-space:normal;font-size:11.5px;color:var(--gold2)">'+(i[2]?paEsc(i[2]):'—')+'</td></tr>';}).join('')+'</tbody></table>';}
  openModal('<div class="modal-box pa-modal-wide"><div class="modal-title">ℹ️ Tutorial Informativo — '+paEsc(t.t)+'</div><p class="pa-info" style="margin:6px 0 10px">'+paEsc(t.d)+'</p>'+
    '<div class="card-title" style="margin-top:6px">Colunas</div><div class="tbl-wrap">'+lista(t.c)+'</div>'+
    '<div class="card-title" style="margin-top:16px">Filtros e convenções</div><div class="tbl-wrap">'+lista(PA_TUT_COMUM)+'</div>'+
    '<div class="modal-actions" style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-primary" onclick="closeModal()">Entendi</button></div></div>');
}
