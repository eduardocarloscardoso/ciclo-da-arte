// Cabeçalhos para as Edge Functions do Marketing (out/2026): envia o token
// de sessão do usuário logado — as funções exigem login de membro da equipe.
function cdaMktHeadersFuncao() {
  return { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': (sb && sb.headers && sb.headers.Authorization) || ('Bearer ' + SUPABASE_KEY) };
}
// ════════════════════════════════════════════════════════════════════
// cda-modulo-marketing.js
// Módulo Marketing — Mídia paga, orçamento e calendário editorial.
// Migrado do sistema Manus (React/tRPC/MySQL) → reescrito em vanilla JS
// no padrão cda-modulo-*.js, usando as tabelas cda_marketing_*.
//
// Submódulos: Campanhas, Integração Meta Ads, Orçamento, Analytics,
// Calendário Editorial, Simulações IA (placeholder), Tutorial (reusa
// montarModuloTutorial de cda-modulo-tutorial.js).
//
// Não confundir com cda_campanhas (campanhas de nutrição de lead do
// Comercial/Pipeline B2C) — são domínios diferentes.
// ════════════════════════════════════════════════════════════════════

var MKT_OBJETIVOS = { awareness: 'Awareness', trafego: 'Tráfego', engajamento: 'Engajamento', leads: 'Leads', vendas: 'Vendas', retargeting: 'Retargeting' };
var MKT_STATUS = { rascunho: 'Rascunho', ativa: 'Ativa', pausada: 'Pausada', concluida: 'Concluída', arquivada: 'Arquivada' };
var MKT_PLATAFORMAS = { facebook: 'Facebook', instagram: 'Instagram', ambas: 'Facebook + Instagram' };
var MKT_STATUS_BADGE = { rascunho: 'pending', ativa: 'done', pausada: 'alert', concluida: 'interno', arquivada: 'pending' };

function mktFmtMoeda(v) { v = Number(v || 0); return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function mktFmtData(d) { if (!d) return '—'; var dt = new Date(d); if (isNaN(dt)) return '—'; return dt.toLocaleDateString('pt-BR'); }
function mktFmtNum(v) { return Number(v || 0).toLocaleString('pt-BR'); }

async function mktCarregarCanais() {
  try { return await sb.get('canais', 'select=id,nome,tipo,escopo&order=nome'); }
  catch (e) { console.error(e); return []; }
}

// ────────────────────────────────────────────────────────────────
// 1) CAMPANHAS
// ────────────────────────────────────────────────────────────────
async function montarModuloMktCampanhas(containerId, opts) {
  var editavel = !opts || opts.editavel !== false;
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando campanhas...</p>';

  var ST = { campanhas: [], canais: [], metricas: [], ultimaSinc: null };
  try {
    var res = await Promise.all([
      sb.get('cda_marketing_campanhas', 'select=*&order=data_inicio.desc.nullslast'),
      mktCarregarCanais(),
      sb.get('cda_marketing_metricas', 'select=campanha_id,data,investimento,receita'),
      sb.get('cda_marketing_meta_config', 'select=ultima_sincronizacao&id=eq.1')
    ]);
    ST.campanhas = res[0]; ST.canais = res[1]; ST.metricas = res[2];
    ST.ultimaSinc = res[3] && res[3][0] ? res[3][0].ultima_sincronizacao : null;
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar campanhas: ' + (err.message || err) + '</p>';
    return;
  }
  var canalPorId = {}; ST.canais.forEach(function (c) { canalPorId[c.id] = c; });

  function diasNoMes(ano, mes) { return new Date(ano, mes, 0).getDate(); }
  var hojeObj = new Date();
  var mesAtualStr = hojeObj.getFullYear() + '-' + String(hojeObj.getMonth() + 1).padStart(2, '0');

  function render() {
    var fStatus = host.querySelector('#mkt-f-status') ? host.querySelector('#mkt-f-status').value : '';
    var fBusca = host.querySelector('#mkt-f-busca') ? host.querySelector('#mkt-f-busca').value.toLowerCase() : '';
    var fInicioDe = host.querySelector('#mkt-f-inicio-de') ? host.querySelector('#mkt-f-inicio-de').value : '';
    var fInicioAte = host.querySelector('#mkt-f-inicio-ate') ? host.querySelector('#mkt-f-inicio-ate').value : '';
    var fMesRef = host.querySelector('#mkt-f-mes-ref').value; // formato YYYY-MM
    var fSomenteComGasto = host.querySelector('#mkt-f-somente-gasto') ? host.querySelector('#mkt-f-somente-gasto').checked : false;
    var mesEhAtual = fMesRef === mesAtualStr;

    var listaBase = ST.campanhas.filter(function (c) {
      if (fStatus && c.status !== fStatus) return false;
      if (fBusca && c.nome.toLowerCase().indexOf(fBusca) === -1) return false;
      if (fInicioDe && (!c.data_inicio || c.data_inicio.substring(0, 10) < fInicioDe)) return false;
      if (fInicioAte && (!c.data_inicio || c.data_inicio.substring(0, 10) > fInicioAte)) return false;
      return true;
    });

    var ano = fMesRef ? Number(fMesRef.split('-')[0]) : null;
    var mes = fMesRef ? Number(fMesRef.split('-')[1]) : null;
    var inicioMes = fMesRef ? fMesRef + '-01' : null;
    var fimMes = fMesRef ? fMesRef + '-' + String(diasNoMes(ano, mes)).padStart(2, '0') : null;

    // Investido no MÊS de referência (não acumulado) + acumulado ATÉ o fim do mês (para saldo vitalício)
    var investidoMes = {}, investidoAcumulado = {}, receitaMes = {};
    ST.metricas.forEach(function (m) {
      var d = m.data.substring(0, 10);
      if (!porOk(m.campanha_id, investidoMes)) investidoMes[m.campanha_id] = 0;
      if (!porOk(m.campanha_id, investidoAcumulado)) investidoAcumulado[m.campanha_id] = 0;
      if (!porOk(m.campanha_id, receitaMes)) receitaMes[m.campanha_id] = 0;
      if (fMesRef) {
        if (d >= inicioMes && d <= fimMes) { investidoMes[m.campanha_id] += Number(m.investimento || 0); receitaMes[m.campanha_id] += Number(m.receita || 0); }
        if (d <= fimMes) investidoAcumulado[m.campanha_id] += Number(m.investimento || 0);
      } else {
        investidoMes[m.campanha_id] += Number(m.investimento || 0);
        receitaMes[m.campanha_id] += Number(m.receita || 0);
        investidoAcumulado[m.campanha_id] += Number(m.investimento || 0);
      }
    });
    function porOk(id, obj) { return obj.hasOwnProperty(id); }

    var lista = fSomenteComGasto ? listaBase.filter(function (c) { return (investidoMes[c.id] || 0) > 0; }) : listaBase;

    var labelInvestido = fMesRef ? (mesEhAtual ? 'Gasto até hoje' : 'Investido no mês (fechado)') : 'Investido';
    var thInvestido = host.querySelector('#mkt-th-investido');
    if (thInvestido) thInvestido.textContent = labelInvestido;

    var totOrcMes = 0, totInvMes = 0, totRec = 0;
    var linhas = lista.map(function (c) {
      var canal = canalPorId[c.canal_id];
      var invMes = investidoMes[c.id] || 0;
      var invAcum = investidoAcumulado[c.id] || 0;
      var rec = receitaMes[c.id] || 0;
      var roas = invMes > 0 ? (rec / invMes).toFixed(2) + 'x' : '—';
      var ativaPeriodo = fMesRef
        ? (invMes > 0 ? '<span class="badge badge-done">Sim</span>' : '<span class="badge badge-pending">Não</span>')
        : '<span class="tmu">— selecione mês —</span>';

      // Orçamento: 3 colunas conforme tipo_orcamento
      var orcDiario = '—', orcMesTotal = '—', saldo = '—', orcMesNum = null;
      if (c.tipo_orcamento === 'diario' && c.orcamento) {
        orcDiario = mktFmtMoeda(c.orcamento);
        if (fMesRef) {
          var orcMesCalc = Number(c.orcamento) * diasNoMes(ano, mes);
          orcMesNum = orcMesCalc;
          orcMesTotal = mktFmtMoeda(orcMesCalc) + '<br><span class="tmu" style="font-size:9px">diária × ' + diasNoMes(ano, mes) + ' dias</span>';
          saldo = mktFmtMoeda(orcMesCalc - invMes);
        } else {
          orcMesTotal = '<span class="tmu">selecione o mês</span>';
        }
      } else if (c.tipo_orcamento === 'total' && c.orcamento) {
        orcDiario = '<span class="tmu">— (vitalício)</span>';
        orcMesTotal = mktFmtMoeda(c.orcamento) + '<br><span class="tmu" style="font-size:9px">total da campanha</span>';
        if (fMesRef) saldo = mktFmtMoeda(Number(c.orcamento) - invAcum) + '<br><span class="tmu" style="font-size:9px">acumulado até ' + fMesRef + '</span>';
        else saldo = '<span class="tmu">selecione o mês</span>';
      } else if (c.orcamento) {
        orcMesTotal = mktFmtMoeda(c.orcamento) + '<br><span class="tmu" style="font-size:9px">tipo desconhecido</span>';
      }

      totOrcMes += orcMesNum || 0;
      totInvMes += invMes;
      totRec += rec;

      return '<tr>' +
        '<td>' + c.nome + (c.categoria_campanha ? '<br><span class="tmu" style="font-size:10px">' + c.categoria_campanha + '</span>' : '') + '</td>' +
        '<td>' + (canal ? canal.nome : '<span class="tmu">— sem canal —</span>') + '</td>' +
        '<td>' + (MKT_OBJETIVOS[c.objetivo] || c.objetivo) + '</td>' +
        '<td><span class="badge badge-' + (MKT_STATUS_BADGE[c.status] || 'pending') + '">' + (MKT_STATUS[c.status] || c.status) + '</span></td>' +
        '<td>' + ativaPeriodo + '</td>' +
        '<td>' + mktFmtData(c.data_inicio) + '</td>' +
        '<td>' + mktFmtData(c.data_fim) + '</td>' +
        '<td>' + orcDiario + '</td>' +
        '<td>' + orcMesTotal + '</td>' +
        '<td>' + saldo + '</td>' +
        '<td>' + mktFmtMoeda(invMes) + '</td>' +
        '<td>' + mktFmtMoeda(rec) + '</td>' +
        '<td>' + roas + '</td>' +
        (editavel ? '<td><button class="btn" onclick="mktAbrirModalCampanha(\'' + containerId + '\',' + c.id + ')">Editar</button></td>' : '') +
        '</tr>';
    }).join('');

    var roasTotal = totInvMes > 0 ? (totRec / totInvMes).toFixed(2) + 'x' : '—';
    var linhaTotal = lista.length ? (
      '<tr style="font-weight:700;background:var(--bg2,#f5f0e6);border-top:2px solid var(--border2,#ccc)">' +
      '<td colspan="8">TOTAL (' + lista.length + ' de ' + listaBase.length + ' campanhas' + (fMesRef ? ' — ' + fMesRef : '') + ')</td>' +
      '<td>' + mktFmtMoeda(totOrcMes) + '</td>' +
      '<td>—</td>' +
      '<td>' + mktFmtMoeda(totInvMes) + '</td>' +
      '<td>' + mktFmtMoeda(totRec) + '</td>' +
      '<td>' + roasTotal + '</td>' +
      (editavel ? '<td></td>' : '') +
      '</tr>'
    ) : '';

    host.querySelector('#mkt-camp-tbody').innerHTML = (linhas || '<tr><td colspan="14" class="tmu">Nenhuma campanha encontrada.</td></tr>') + linhaTotal;

    // Resumo textual — previsto vs gasto vs dias restantes
    var resumoEl = host.querySelector('#mkt-resumo-previsto');
    if (fMesRef && resumoEl) {
      var diasRestantes = mesEhAtual ? (diasNoMes(ano, mes) - hojeObj.getDate()) : 0;
      var textoResumo = mesEhAtual
        ? '📊 <b>' + fMesRef + '</b> (mês em andamento, faltam ' + diasRestantes + ' dias): previsto até <b>' + mktFmtMoeda(totOrcMes) + '</b> (se as campanhas diárias rodarem o mês inteiro) · já gasto <b>' + mktFmtMoeda(totInvMes) + '</b> até hoje · saldo estimado <b>' + mktFmtMoeda(totOrcMes - totInvMes) + '</b>.'
        : '📊 <b>' + fMesRef + '</b> (mês fechado): total investido <b>' + mktFmtMoeda(totInvMes) + '</b> de um orçamento previsto de <b>' + mktFmtMoeda(totOrcMes) + '</b>.';
      resumoEl.innerHTML = textoResumo;
      resumoEl.style.display = 'block';
    } else if (resumoEl) {
      resumoEl.style.display = 'none';
    }
  }

  var diasDesdeSinc = ST.ultimaSinc ? Math.floor((new Date() - new Date(ST.ultimaSinc)) / 86400000) : null;
  var corSinc = (diasDesdeSinc === null || diasDesdeSinc > 2) ? '#c0392b' : '#3ec97a';
  var textoSinc = ST.ultimaSinc
    ? '🔄 Sistema atualizado até: ' + mktFmtData(ST.ultimaSinc) + ' às ' + new Date(ST.ultimaSinc).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '🔄 Sistema nunca sincronizado com o Meta';
  var tituloSinc = (diasDesdeSinc !== null && diasDesdeSinc > 2)
    ? 'Última sincronização há ' + diasDesdeSinc + ' dias — os valores de Gasto e Receita podem estar defasados. Rode a sincronização em Integração Meta Ads.'
    : 'Última sincronização manual com o Meta Ads.';

  host.innerHTML =
    '<div class="row-bt"><div><div class="sec-t">📣 Campanhas</div><div class="sec-d">Campanhas de mídia paga (Meta Ads) — vinculadas aos Canais/Collabs existentes</div></div>' +
    (editavel ? '<button class="btn" id="mkt-btn-nova">+ Nova Campanha</button>' : '') + '</div>' +
    '<p class="tmu" style="margin-bottom:10px">🕒 "Status" reflete a última sincronização com o Meta: <b>' + (ST.ultimaSinc ? mktFmtData(ST.ultimaSinc) + ' às ' + new Date(ST.ultimaSinc).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'nunca sincronizado') + '</b>. Para ver dados de um mês passado, NÃO filtre por status — use o mês de referência e veja a coluna "Ativa no período" (campanhas pausadas hoje podem ter gasto real em meses anteriores).</p>' +
    '<div id="mkt-resumo-previsto" class="rec-box" style="margin-bottom:14px;display:none"></div>' +
    '<div class="cc" style="margin-bottom:16px;padding:14px 16px">' +
      '<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end">' +
        '<div><label class="tmu" style="display:block;margin-bottom:4px">📅 Mês de referência</label><input type="month" id="mkt-f-mes-ref" value="' + mesAtualStr + '"></div>' +
        '<div><label class="tmu" style="display:block;margin-bottom:4px">Buscar por nome</label><input type="text" id="mkt-f-busca" placeholder="Nome da campanha..."></div>' +
        '<div><label class="tmu" style="display:block;margin-bottom:4px">Status atual</label><select id="mkt-f-status"><option value="">Todos</option>' +
          Object.keys(MKT_STATUS).map(function (k) { return '<option value="' + k + '">' + MKT_STATUS[k] + '</option>'; }).join('') +
        '</select></div>' +
        '<label class="tmu" style="display:flex;align-items:center;gap:5px;cursor:pointer;padding-bottom:8px"><input type="checkbox" id="mkt-f-somente-gasto" checked> Só com gasto no mês</label>' +
        '<span class="tmu" title="' + tituloSinc + '" style="padding-bottom:8px;color:' + corSinc + ';font-weight:600">' + textoSinc + '</span>' +
        '<button class="btn" id="mkt-f-limpar-periodo" style="margin-bottom:2px">Limpar filtros</button>' +
      '</div>' +
      '<details style="margin-top:10px"><summary class="tmu" style="cursor:pointer">Filtro avançado: início da campanha</summary>' +
        '<div style="display:flex;gap:10px;margin-top:8px;align-items:center">' +
          '<input type="date" id="mkt-f-inicio-de" title="Início — de">' +
          '<span class="tmu">até</span>' +
          '<input type="date" id="mkt-f-inicio-ate" title="Início — até">' +
        '</div>' +
      '</details>' +
    '</div>' +
    '<div class="tbl-wrap"><table><thead><tr><th>Campanha</th><th>Canal</th><th>Objetivo</th><th>Status (hoje)</th><th>Ativa no período</th><th>Início</th><th>Fim</th><th>Orç. Diário</th><th>Orç. do Mês/Total</th><th>Saldo</th><th id="mkt-th-investido">Investido no mês</th><th>Receita</th><th>ROAS</th>' +
      (editavel ? '<th></th>' : '') + '</tr></thead><tbody id="mkt-camp-tbody"></tbody></table></div>';

  ['mkt-f-busca'].forEach(function (id) { host.querySelector('#' + id).addEventListener('input', render); });
  ['mkt-f-status', 'mkt-f-inicio-de', 'mkt-f-inicio-ate', 'mkt-f-mes-ref', 'mkt-f-somente-gasto'].forEach(function (id) {
    host.querySelector('#' + id).addEventListener('change', render);
  });
  host.querySelector('#mkt-f-limpar-periodo').addEventListener('click', function () {
    ['mkt-f-inicio-de', 'mkt-f-inicio-ate'].forEach(function (id) { host.querySelector('#' + id).value = ''; });
    host.querySelector('#mkt-f-mes-ref').value = mesAtualStr;
    host.querySelector('#mkt-f-somente-gasto').checked = true;
    render();
  });
  if (editavel) host.querySelector('#mkt-btn-nova').addEventListener('click', function () { mktAbrirModalCampanha(containerId, null); });

  render();
  host._mktCampanhasState = ST;
  host._mktCampanhasRender = render;
  host._mktCanalPorId = canalPorId;
}

function mktAbrirModalCampanha(containerId, campanhaId) {
  var host = document.getElementById(containerId);
  var ST = host._mktCampanhasState;
  var c = campanhaId ? ST.campanhas.find(function (x) { return x.id === campanhaId; }) : null;
  var opcoesCanal = '<option value="">— sem canal —</option>' + ST.canais.map(function (ca) {
    return '<option value="' + ca.id + '"' + (c && c.canal_id === ca.id ? ' selected' : '') + '>' + ca.nome + '</option>';
  }).join('');

  openModal(
    '<div class="modal-box"><h3>' + (c ? 'Editar Campanha' : 'Nova Campanha') + '</h3>' +
    '<div style="margin-top:14px"><label>Nome</label><input type="text" id="mf-nome" value="' + (c ? c.nome.replace(/"/g, '&quot;') : '') + '" style="width:100%"></div>' +
    '<div style="margin-top:10px"><label>Canal</label><select id="mf-canal" style="width:100%">' + opcoesCanal + '</select></div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Objetivo</label><select id="mf-objetivo" style="width:100%">' + Object.keys(MKT_OBJETIVOS).map(function (k) { return '<option value="' + k + '"' + (c && c.objetivo === k ? ' selected' : '') + '>' + MKT_OBJETIVOS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div style="flex:1"><label>Status</label><select id="mf-status" style="width:100%">' + Object.keys(MKT_STATUS).map(function (k) { return '<option value="' + k + '"' + (c ? (c.status === k ? ' selected' : '') : (k === 'rascunho' ? ' selected' : '')) + '>' + MKT_STATUS[k] + '</option>'; }).join('') + '</select></div>' +
    '</div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Plataforma</label><select id="mf-plataforma" style="width:100%">' + Object.keys(MKT_PLATAFORMAS).map(function (k) { return '<option value="' + k + '"' + (c ? (c.plataforma === k ? ' selected' : '') : (k === 'ambas' ? ' selected' : '')) + '>' + MKT_PLATAFORMAS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div style="flex:1"><label>Tipo de orçamento</label><select id="mf-tipo-orc" style="width:100%">' +
        '<option value="">— não definido —</option>' +
        '<option value="diario"' + (c && c.tipo_orcamento === 'diario' ? ' selected' : '') + '>Diário</option>' +
        '<option value="total"' + (c && c.tipo_orcamento === 'total' ? ' selected' : '') + '>Total/Vitalício</option>' +
      '</select></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label id="mf-orcamento-label">Orçamento (R$)</label><input type="number" step="0.01" id="mf-orcamento" value="' + (c ? c.orcamento || '' : '') + '" style="width:100%"></div>' +
    '</div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Data início</label><input type="date" id="mf-inicio" value="' + (c && c.data_inicio ? c.data_inicio.substring(0, 10) : '') + '" style="width:100%"></div>' +
      '<div style="flex:1"><label>Data fim</label><input type="date" id="mf-fim" value="' + (c && c.data_fim ? c.data_fim.substring(0, 10) : '') + '" style="width:100%"></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label>Categoria/tática (opcional)</label><input type="text" id="mf-categoria" value="' + (c && c.categoria_campanha ? c.categoria_campanha.replace(/"/g, '&quot;') : '') + '" style="width:100%" placeholder="ex: Remarketing, Black Friday..."></div>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn rust" onclick="mktSalvarCampanha(\'' + containerId + '\',' + (c ? c.id : 'null') + ')">Salvar</button>' +
    '</div></div>'
  );
}

async function mktSalvarCampanha(containerId, campanhaId) {
  var host = document.getElementById(containerId);
  var body = {
    nome: document.getElementById('mf-nome').value.trim(),
    canal_id: document.getElementById('mf-canal').value || null,
    objetivo: document.getElementById('mf-objetivo').value,
    status: document.getElementById('mf-status').value,
    plataforma: document.getElementById('mf-plataforma').value,
    orcamento: document.getElementById('mf-orcamento').value || null,
    tipo_orcamento: document.getElementById('mf-tipo-orc').value || null,
    data_inicio: document.getElementById('mf-inicio').value || null,
    data_fim: document.getElementById('mf-fim').value || null,
    categoria_campanha: document.getElementById('mf-categoria').value.trim() || null,
    atualizado_em: new Date().toISOString()
  };
  if (!body.nome) { showToast('Informe o nome da campanha.', 'error'); return; }
  try {
    if (campanhaId) { await sb.patch('cda_marketing_campanhas', campanhaId, body); }
    else { body.criado_em = new Date().toISOString(); await sb.post('cda_marketing_campanhas', body); }
    closeModal();
    showToast('Campanha salva com sucesso.');
    await montarModuloMktCampanhas(containerId, { editavel: true });
  } catch (err) {
    console.error(err);
    showToast('Erro ao salvar: ' + (err.message || err), 'error');
  }
}

// ────────────────────────────────────────────────────────────────
// 2) INTEGRAÇÃO META ADS
// ────────────────────────────────────────────────────────────────
async function montarModuloMktMeta(containerId, opts) {
  var editavel = !opts || opts.editavel !== false;
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando configuração...</p>';

  var cfg = null;
  try {
    var rows = await sb.get('cda_marketing_meta_config', 'select=*&id=eq.1');
    cfg = rows[0] || null;
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar configuração: ' + (err.message || err) + '</p>';
    return;
  }

  var statusHtml = cfg && cfg.conectado
    ? '<span class="badge badge-done">Conectado</span>'
    : '<span class="badge badge-alert">Desconectado</span>';

  host.innerHTML =
    '<div class="row-bt"><div><div class="sec-t">🔗 Integração Meta Ads</div><div class="sec-d">Conexão com a API do Meta Ads via Supabase Edge Function — token nunca fica exposto no frontend</div></div></div>' +
    (editavel ? '<button id="mkt-btn-sincronizar" style="width:100%;padding:16px;font-size:16px;font-weight:700;background:var(--rust,#c0392b);color:#fff;border:none;border-radius:10px;cursor:pointer;margin-bottom:16px;box-shadow:0 2px 6px rgba(0,0,0,.15)">🔄 Sincronizar agora</button>' : '') +
    '<div id="mkt-sync-resultado"></div>' +
    '<div class="cc" style="max-width:560px">' +
      '<h3>Status da conexão ' + statusHtml + '</h3>' +
      '<div class="pg-linha"><span class="tmu">Ad Account ID</span><span>' + (cfg && cfg.ad_account_id ? cfg.ad_account_id : '—') + '</span></div>' +
      '<div class="pg-linha"><span class="tmu">Pixel ID</span><span>' + (cfg && cfg.pixel_id ? cfg.pixel_id : '—') + '</span></div>' +
      '<div class="pg-linha"><span class="tmu">Última sincronização</span><span>' + (cfg && cfg.ultima_sincronizacao ? mktFmtData(cfg.ultima_sincronizacao) : '—') + '</span></div>' +
      '<div class="pg-linha"><span class="tmu">Status técnico</span><span>' + (cfg && cfg.status_sincronizacao ? cfg.status_sincronizacao : '—') + '</span></div>' +
      (editavel ? '<button class="btn" style="margin-top:14px" id="mkt-btn-reconectar">Editar Conta de Anúncios</button>' : '') +
    '</div>' +
    '<div class="rec-box" style="margin-top:14px"><div class="rec-title">ℹ️ Como funciona</div>' +
    '<p class="tmu">"Sincronizar agora" atualiza status e métricas (últimos 30 dias) das campanhas que já existem no nosso sistema. Campanhas novas encontradas na conta do Meta que ainda não existem aqui NÃO são criadas automaticamente — aparecem listadas no resultado, para você revisar e decidir se quer trazer.</p></div>';

  if (editavel) {
    host.querySelector('#mkt-btn-sincronizar').addEventListener('click', function () { mktSincronizarMeta(containerId); });
    host.querySelector('#mkt-btn-reconectar').addEventListener('click', function () {
      openModal(
        '<div class="modal-box"><h3>Editar Conta de Anúncios</h3>' +
        '<p class="tmu" style="margin-bottom:12px">Informe o Ad Account ID e o Pixel ID. O token de acesso deve ser configurado depois, diretamente na Edge Function (nunca fica salvo em texto simples nesta tela).</p>' +
        '<div><label>Ad Account ID</label><input type="text" id="mf-adaccount" value="' + (cfg && cfg.ad_account_id ? cfg.ad_account_id : '') + '" style="width:100%"></div>' +
        '<div style="margin-top:10px"><label>Pixel ID</label><input type="text" id="mf-pixel" value="' + (cfg && cfg.pixel_id ? cfg.pixel_id : '') + '" style="width:100%"></div>' +
        '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
          '<button class="btn" onclick="closeModal()">Cancelar</button>' +
          '<button class="btn rust" onclick="mktSalvarMetaConfig(\'' + containerId + '\')">Salvar</button>' +
        '</div></div>'
      );
    });
  }
}

async function mktSincronizarMeta(containerId) {
  var host = document.getElementById(containerId);
  var resDiv = host.querySelector('#mkt-sync-resultado');
  var btn = host.querySelector('#mkt-btn-sincronizar');
  btn.disabled = true; btn.textContent = '⏳ Sincronizando...'; btn.style.opacity = '0.7';
  resDiv.innerHTML = '<div style="padding:14px;border-radius:10px;background:#fff8e6;border:2px solid #e0b84e;margin-bottom:16px;font-weight:600">⏳ Consultando a API do Meta Ads — isso pode levar alguns segundos...</div>';

  try {
    var resp = await fetch(SUPABASE_URL + '/functions/v1/sync-meta-ads', {
      method: 'POST', headers: cdaMktHeadersFuncao(), body: '{}'
    });
    var data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'Erro desconhecido');

    var novasHtml = '';
    if (data.total_novas_encontradas > 0) {
      novasHtml = '<div class="rec-box" style="margin-top:10px"><div class="rec-title">📋 ' + data.total_novas_encontradas + ' campanha(s) nova(s) encontrada(s) no Meta (não importadas)</div>' +
        '<div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Status</th></tr></thead><tbody>' +
        data.novas_encontradas.map(function (n) { return '<tr><td>' + n.nome + '</td><td>' + n.status + '</td></tr>'; }).join('') +
        '</tbody></table></div></div>';
    }

    resDiv.innerHTML =
      '<div style="padding:16px;border-radius:10px;background:#e9f9ef;border:2px solid var(--green,#3ec97a);margin-bottom:16px">' +
      '<div style="font-size:16px;font-weight:700;color:#1f7a45;margin-bottom:10px">✅ Sincronização concluída com sucesso</div>' +
      '<div class="pg-linha"><span class="tmu">Campanhas encontradas no Meta</span><span>' + data.campanhas_no_meta + '</span></div>' +
      '<div class="pg-linha"><span class="tmu">Campanhas atualizadas</span><span>' + data.campanhas_atualizadas + '</span></div>' +
      '<div class="pg-linha"><span class="tmu">Métricas gravadas</span><span>' + data.metricas_gravadas + '</span></div>' +
      '</div>' + novasHtml;
    showToast('Sincronização concluída.');
    btn.disabled = false; btn.textContent = '🔄 Sincronizar agora'; btn.style.opacity = '1';
  } catch (err) {
    console.error(err);
    resDiv.innerHTML = '<div style="padding:16px;border-radius:10px;background:#fdeaea;border:2px solid var(--rust,#c0392b);margin-bottom:16px">' +
      '<div style="font-size:16px;font-weight:700;color:#a8281a">❌ Erro na sincronização</div>' +
      '<p class="tmu" style="margin-top:6px">' + (err.message || err) + '</p></div>';
    btn.disabled = false; btn.textContent = '🔄 Sincronizar agora'; btn.style.opacity = '1';
  }
}

async function mktSalvarMetaConfig(containerId) {
  var body = {
    ad_account_id: document.getElementById('mf-adaccount').value.trim() || null,
    pixel_id: document.getElementById('mf-pixel').value.trim() || null,
    atualizado_em: new Date().toISOString()
  };
  try {
    await sb.patch('cda_marketing_meta_config', 1, body);
    closeModal();
    showToast('Configuração atualizada.');
    await montarModuloMktMeta(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || err), 'error');
  }
}


// ────────────────────────────────────────────────────────────────
// 3) ORÇAMENTO
// ────────────────────────────────────────────────────────────────
var MKT_MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

async function montarModuloMktOrcamento(containerId, opts) {
  var editavel = !opts || opts.editavel !== false;
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando orçamentos...</p>';

  var ST = { orcamentos: [], investimentos: [], metricas: [], campanhas: [] };
  try {
    var res = await Promise.all([
      sb.get('cda_marketing_orcamentos', 'select=*&order=ano.desc,mes.desc'),
      sb.get('cda_marketing_investimentos', 'select=*'),
      sb.get('cda_marketing_metricas', 'select=campanha_id,data,investimento,receita'),
      sb.get('cda_marketing_campanhas', 'select=id,orcamento,tipo_orcamento')
    ]);
    ST.orcamentos = res[0]; ST.investimentos = res[1]; ST.metricas = res[2]; ST.campanhas = res[3];
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar orçamentos: ' + (err.message || err) + '</p>';
    return;
  }

  function diasNoMes(ano, mes) { return new Date(ano, mes, 0).getDate(); }

  function gastoMetaNoMes(mes, ano) {
    return ST.metricas.filter(function (m) {
      var d = new Date(m.data);
      return (d.getUTCMonth() + 1) === mes && d.getUTCFullYear() === ano;
    }).reduce(function (s, m) { return s + Number(m.investimento || 0); }, 0);
  }
  // Receita real sincronizada do Meta para o mês — mesma lógica do gasto, evita
  // depender de digitação manual (que ficava zerada em meses recém-criados).
  function receitaMetaNoMes(mes, ano) {
    return ST.metricas.filter(function (m) {
      var d = new Date(m.data);
      return (d.getUTCMonth() + 1) === mes && d.getUTCFullYear() === ano;
    }).reduce(function (s, m) { return s + Number(m.receita || 0); }, 0);
  }
  function investimentosDoOrcamento(orcId) {
    return ST.investimentos.filter(function (i) { return i.orcamento_id === orcId; }).reduce(function (s, i) { return s + Number(i.valor || 0); }, 0);
  }
  // Previsto pela Meta = soma das diárias × dias do mês, mas SÓ de campanhas que
  // de fato tiveram gasto real naquele mês (evita inflar com campanhas antigas
  // que ainda têm diária configurada no Meta, mas não estão rodando de verdade).
  function previstoMetaNoMes(mes, ano) {
    var dias = diasNoMes(ano, mes);
    var idsComGasto = {};
    ST.metricas.forEach(function (m) {
      var d = new Date(m.data);
      if ((d.getUTCMonth() + 1) === mes && d.getUTCFullYear() === ano && Number(m.investimento || 0) > 0) {
        idsComGasto[m.campanha_id] = true;
      }
    });
    return ST.campanhas.filter(function (c) { return c.tipo_orcamento === 'diario' && c.orcamento && idsComGasto[c.id]; })
      .reduce(function (s, c) { return s + Number(c.orcamento) * dias; }, 0);
  }

  function render() {
    var fAnoDe = host.querySelector('#mkt-orc-f-de').value; // YYYY-MM
    var fAnoAte = host.querySelector('#mkt-orc-f-ate').value; // YYYY-MM

    var lista = ST.orcamentos.filter(function (o) {
      var chave = o.ano + '-' + String(o.mes).padStart(2, '0');
      if (fAnoDe && chave < fAnoDe) return false;
      if (fAnoAte && chave > fAnoAte) return false;
      return true;
    });

    var linhas = lista.map(function (o) {
      var gastoMeta = gastoMetaNoMes(o.mes, o.ano);
      var outrosGastos = investimentosDoOrcamento(o.id);
      var totalGasto = gastoMeta + outrosGastos;
      var totalOrcado = Number(o.orcamento_total || 0) + Number(o.orcamento_outros || 0);
      var previstoMeta = previstoMetaNoMes(o.mes, o.ano);
      var receitaMeta = receitaMetaNoMes(o.mes, o.ano);
      var receitaFinal = receitaMeta > 0 ? receitaMeta : Number(o.receita_realizada || 0);
      var saldo = totalOrcado - totalGasto;
      var pct = totalOrcado > 0 ? Math.min(100, (totalGasto / totalOrcado) * 100) : 0;
      var acimaThreshold = pct >= Number(o.threshold_alerta || 80);
      return '<tr>' +
        '<td>' + MKT_MESES[o.mes - 1] + '/' + o.ano + '</td>' +
        '<td>' + mktFmtMoeda(totalOrcado) + '<br><span class="tmu" style="font-size:9px">informado por você</span></td>' +
        '<td>' + mktFmtMoeda(previstoMeta) + '<br><span class="tmu" style="font-size:9px">config. real no Meta</span></td>' +
        '<td>' + mktFmtMoeda(totalGasto) + '</td>' +
        '<td style="' + (saldo < 0 ? 'color:var(--rust,#c0392b);font-weight:600' : '') + '">' + mktFmtMoeda(saldo) + '</td>' +
        '<td style="min-width:140px">' +
          '<div class="pg-barra-track" style="height:14px"><div class="pg-barra-fill" style="width:' + pct.toFixed(0) + '%;background:' + (acimaThreshold ? 'var(--rust,#c0392b)' : 'var(--green,#3ec97a)') + '"></div></div>' +
          '<span class="tmu" style="font-size:10px">' + pct.toFixed(0) + '%</span>' +
        '</td>' +
        '<td>' + mktFmtMoeda(receitaFinal) + '<br><span class="tmu" style="font-size:9px">' + (receitaMeta > 0 ? 'sincronizada do Meta' : 'informada manualmente') + '</span></td>' +
        '<td>' + (totalGasto > 0 ? (receitaFinal / totalGasto).toFixed(2) + 'x' : '—') + '</td>' +
        (editavel ? '<td><button class="btn" onclick="mktAbrirModalOrcamento(\'' + containerId + '\',' + o.id + ')">Editar</button></td>' : '') +
        '</tr>';
    }).join('');

    host.querySelector('#mkt-orc-tbody').innerHTML = linhas || '<tr><td colspan="9" class="tmu">Nenhum orçamento no período selecionado.</td></tr>';
  }

  host.innerHTML =
    '<div class="row-bt"><div><div class="sec-t">💰 Orçamento Mensal</div><div class="sec-d">Controle de verba de mídia paga — independente do Financeiro</div></div>' +
    (editavel ? '<button class="btn" id="mkt-btn-novo-orc">+ Novo Orçamento</button>' : '') + '</div>' +
    '<p class="tmu" style="margin-bottom:10px">ℹ️ "Orçado" é o valor que você informa manualmente aqui. "Orç. Previsto (Meta)" é calculado a partir da diária configurada no Meta × dias do mês, considerando SÓ campanhas que tiveram gasto real naquele mês (campanhas antigas com diária configurada mas sem atividade não entram na conta).</p>' +
    '<div class="cc" style="margin-bottom:16px;padding:14px 16px"><div style="display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap">' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">Período — de</label><input type="month" id="mkt-orc-f-de"></div>' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">até</label><input type="month" id="mkt-orc-f-ate"></div>' +
      '<button class="btn" id="mkt-orc-f-limpar" style="margin-bottom:2px">Limpar filtro</button>' +
    '</div></div>' +
    '<div class="tbl-wrap"><table><thead><tr><th>Mês/Ano</th><th>Orçado</th><th>Orç. Previsto (Meta)</th><th>Gasto Real</th><th>Saldo</th><th>% Usado</th><th>Receita Realizada</th><th>ROAS</th>' +
      (editavel ? '<th></th>' : '') + '</tr></thead><tbody id="mkt-orc-tbody"></tbody></table></div>';

  host._mktOrcState = ST;
  ['mkt-orc-f-de', 'mkt-orc-f-ate'].forEach(function (id) { host.querySelector('#' + id).addEventListener('change', render); });
  host.querySelector('#mkt-orc-f-limpar').addEventListener('click', function () {
    host.querySelector('#mkt-orc-f-de').value = '';
    host.querySelector('#mkt-orc-f-ate').value = '';
    render();
  });
  if (editavel) host.querySelector('#mkt-btn-novo-orc').addEventListener('click', function () { mktAbrirModalOrcamento(containerId, null); });

  render();
}

function mktAbrirModalOrcamento(containerId, orcId) {
  var host = document.getElementById(containerId);
  var ST = host._mktOrcState;
  var o = orcId ? ST.orcamentos.find(function (x) { return x.id === orcId; }) : null;
  var anoAtual = new Date().getFullYear();

  openModal(
    '<div class="modal-box"><h3>' + (o ? 'Editar Orçamento' : 'Novo Orçamento') + '</h3>' +
    '<div style="margin-top:14px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Mês</label><select id="of-mes" style="width:100%">' + MKT_MESES.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (o ? (o.mes === i + 1 ? ' selected' : '') : '') + '>' + m + '</option>'; }).join('') + '</select></div>' +
      '<div style="flex:1"><label>Ano</label><input type="number" id="of-ano" value="' + (o ? o.ano : anoAtual) + '" style="width:100%"></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label>Orçamento total (R$)</label><input type="number" step="0.01" id="of-total" value="' + (o ? o.orcamento_total : '') + '" style="width:100%"></div>' +
    '<div style="margin-top:10px"><label>Orçamento outros (R$, opcional)</label><input type="number" step="0.01" id="of-outros" value="' + (o && o.orcamento_outros ? o.orcamento_outros : '') + '" style="width:100%"></div>' +
    '<div style="margin-top:10px"><label>Receita realizada (R$) — só usada se não houver sincronização do Meta</label><input type="number" step="0.01" id="of-receita" value="' + (o ? o.receita_realizada || 0 : 0) + '" style="width:100%"></div>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn rust" onclick="mktSalvarOrcamento(\'' + containerId + '\',' + (o ? o.id : 'null') + ')">Salvar</button>' +
    '</div></div>'
  );
}

async function mktSalvarOrcamento(containerId, orcId) {
  var body = {
    mes: Number(document.getElementById('of-mes').value),
    ano: Number(document.getElementById('of-ano').value),
    orcamento_total: document.getElementById('of-total').value || 0,
    orcamento_outros: document.getElementById('of-outros').value || null,
    receita_realizada: document.getElementById('of-receita').value || 0,
    atualizado_em: new Date().toISOString()
  };
  try {
    if (orcId) { await sb.patch('cda_marketing_orcamentos', orcId, body); }
    else { body.criado_em = new Date().toISOString(); await sb.post('cda_marketing_orcamentos', body); }
    closeModal();
    showToast('Orçamento salvo.');
    await montarModuloMktOrcamento(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || err), 'error');
  }
}

// ────────────────────────────────────────────────────────────────
// 4) ANALYTICS / DASHBOARD (somente leitura) — filtros + gráficos + tabelas
// ────────────────────────────────────────────────────────────────
function mktSvgLineChart(pontos, opts) {
  // pontos: [{label, spend, revenue}], desenha duas linhas (spend/revenue) em SVG puro.
  opts = opts || {};
  var w = opts.width || 760, h = opts.height || 220, pad = { t: 16, r: 16, b: 28, l: 64 };
  var innerW = w - pad.l - pad.r, innerH = h - pad.t - pad.b;
  if (!pontos.length) return '<p class="tmu">Sem dados no período selecionado.</p>';
  var maxV = Math.max.apply(null, pontos.map(function (p) { return Math.max(p.spend, p.revenue); }).concat([1]));
  var stepX = pontos.length > 1 ? innerW / (pontos.length - 1) : 0;
  function xy(i, v) { return [pad.l + i * stepX, pad.t + innerH - (v / maxV) * innerH]; }
  function pathFor(key) {
    return pontos.map(function (p, i) { var xy0 = xy(i, p[key]); return (i === 0 ? 'M' : 'L') + xy0[0].toFixed(1) + ',' + xy0[1].toFixed(1); }).join(' ');
  }
  var gridLines = [0, 0.25, 0.5, 0.75, 1].map(function (f) {
    var y = pad.t + innerH - f * innerH;
    return '<line x1="' + pad.l + '" y1="' + y.toFixed(1) + '" x2="' + (w - pad.r) + '" y2="' + y.toFixed(1) + '" stroke="var(--border2,#e0dbd0)" stroke-width="1"/>' +
      '<text x="' + (pad.l - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted,#888)">' + mktFmtMoedaCompacta(f * maxV) + '</text>';
  }).join('');
  var labels = pontos.map(function (p, i) {
    if (pontos.length > 12 && i % Math.ceil(pontos.length / 12) !== 0) return '';
    var xy0 = xy(i, 0);
    return '<text x="' + xy0[0].toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="9" fill="var(--muted,#888)">' + p.label + '</text>';
  }).join('');
  var dots = function (key, color) {
    return pontos.map(function (p, i) { var xy0 = xy(i, p[key]); return '<circle cx="' + xy0[0].toFixed(1) + '" cy="' + xy0[1].toFixed(1) + '" r="2.5" fill="' + color + '"><title>' + p.label + ': ' + mktFmtMoeda(p[key]) + '</title></circle>'; }).join('');
  };
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;max-height:260px">' +
    gridLines + labels +
    '<path d="' + pathFor('spend') + '" fill="none" stroke="#c0392b" stroke-width="2"/>' +
    '<path d="' + pathFor('revenue') + '" fill="none" stroke="#3ec97a" stroke-width="2"/>' +
    dots('spend', '#c0392b') + dots('revenue', '#3ec97a') +
    '</svg>' +
    '<div style="display:flex;gap:16px;justify-content:center;margin-top:6px;font-size:11px">' +
      '<span><span style="display:inline-block;width:10px;height:10px;background:#c0392b;border-radius:2px;margin-right:4px"></span>Investido</span>' +
      '<span><span style="display:inline-block;width:10px;height:10px;background:#3ec97a;border-radius:2px;margin-right:4px"></span>Receita</span>' +
    '</div>';
}
function mktFmtMoedaCompacta(v) {
  v = Number(v || 0);
  if (v >= 1000) return 'R$ ' + (v / 1000).toFixed(1) + 'k';
  return 'R$ ' + v.toFixed(0);
}

async function montarModuloMktAnalytics(containerId) {
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando analytics...</p>';

  var ST = { campanhas: [], metricas: [], canais: [] };
  try {
    var res = await Promise.all([
      sb.get('cda_marketing_campanhas', 'select=id,nome,canal_id,status,objetivo'),
      sb.get('cda_marketing_metricas', 'select=*'),
      mktCarregarCanais()
    ]);
    ST.campanhas = res[0]; ST.metricas = res[1]; ST.canais = res[2];
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar analytics: ' + (err.message || err) + '</p>';
    return;
  }
  var campPorId = {}; ST.campanhas.forEach(function (c) { campPorId[c.id] = c; });
  var canalPorId = {}; ST.canais.forEach(function (c) { canalPorId[c.id] = c; });

  var hoje = new Date();
  var mesAtualStr = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
  function mesAnterior(chave) {
    var partes = chave.split('-'); var a = Number(partes[0]), m = Number(partes[1]) - 1;
    if (m === 0) { m = 12; a--; }
    return a + '-' + String(m).padStart(2, '0');
  }

  host.innerHTML =
    '<style>' +
      '.an-kpi-strip{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px;}' +
      '.an-kpi{background:var(--card,#f5f0e8);border:2px solid var(--ink,#1a1a1a);padding:14px;text-align:center;}' +
      '.an-kpi .v{font-family:"DM Serif Display",serif;font-size:22px;line-height:1.1;word-break:break-word;}' +
      '.an-kpi .l{font-size:9px;text-transform:uppercase;letter-spacing:1px;color:var(--muted,#888);margin-top:6px;}' +
      '.an-bloco{background:var(--card,#f5f0e8);border:2px solid var(--ink,#1a1a1a);padding:16px;margin-bottom:14px;}' +
      '.an-bloco h3{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;}' +
      '.an-2col{display:grid;grid-template-columns:1fr 1fr;gap:14px;}' +
      '.an-card-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;}' +
      '.an-card{background:var(--paper,#fff);border:1px solid var(--border2,#e0dbd0);padding:10px;font-size:11px;}' +
      '.an-card .nome{font-weight:700;margin-bottom:4px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.an-card .valor{color:var(--muted,#888);}' +
      '.an-card .roas{float:right;font-weight:700;}' +
      '@media (max-width:700px){.an-2col{grid-template-columns:1fr;}.an-kpi-strip{grid-template-columns:repeat(2,1fr);}}' +
    '</style>' +
    '<div class="row-bt"><div><div class="sec-t">📊 Analytics / Dashboard</div><div class="sec-d">Visão executiva de mídia paga — somente leitura</div></div></div>' +
    '<div class="cc" style="margin-bottom:16px;padding:14px 16px"><div style="display:flex;gap:16px;align-items:flex-end">' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">📅 Mês de referência</label><input type="month" id="an-f-mes-ref" value="' + mesAtualStr + '"></div>' +
    '</div></div>' +
    '<div id="an-conteudo"></div>';

  function render() {
    var fMesRef = host.querySelector('#an-f-mes-ref').value;
    var mesAnt = mesAnterior(fMesRef);
    var mesEhAtual = fMesRef === mesAtualStr;

    var metricasMes = ST.metricas.filter(function (m) { return m.data.substring(0, 7) === fMesRef; });
    var metricasMesAnt = ST.metricas.filter(function (m) { return m.data.substring(0, 7) === mesAnt; });

    var totalSpend = 0, totalRevenue = 0, totalConv = 0;
    metricasMes.forEach(function (m) { totalSpend += Number(m.investimento || 0); totalRevenue += Number(m.receita || 0); totalConv += Number(m.conversoes || 0); });
    var roasGeral = totalSpend > 0 ? (totalRevenue / totalSpend) : 0;
    var cacGeral = totalConv > 0 ? (totalSpend / totalConv) : 0;

    // Evolução temporal — últimos 12 meses (foco no que importa agora, rótulos legíveis)
    var porMes = {};
    ST.metricas.forEach(function (m) {
      var chave = m.data.substring(0, 7);
      if (!porMes[chave]) porMes[chave] = { spend: 0, revenue: 0 };
      porMes[chave].spend += Number(m.investimento || 0);
      porMes[chave].revenue += Number(m.receita || 0);
    });
    var mesesOrdenados = Object.keys(porMes).sort().slice(-12);
    var pontosEvolucao = mesesOrdenados.map(function (k) {
      var partes = k.split('-');
      return { label: MKT_MESES[Number(partes[1]) - 1] + '/' + partes[0].substring(2), spend: porMes[k].spend, revenue: porMes[k].revenue };
    });

    // Agregação por campanha (mês selecionado)
    var porCampanha = {};
    metricasMes.forEach(function (m) {
      if (!porCampanha[m.campanha_id]) porCampanha[m.campanha_id] = { spend: 0, revenue: 0 };
      porCampanha[m.campanha_id].spend += Number(m.investimento || 0);
      porCampanha[m.campanha_id].revenue += Number(m.receita || 0);
    });
    var rankingCampanhas = Object.keys(porCampanha).map(function (id) {
      var c = campPorId[id]; var a = porCampanha[id];
      return { nome: c ? c.nome : ('#' + id), objetivo: c ? c.objetivo : null, spend: a.spend, revenue: a.revenue, roas: a.spend > 0 ? a.revenue / a.spend : 0 };
    }).sort(function (a, b) { return b.spend - a.spend; });
    var top5Campanhas = rankingCampanhas.slice(0, 5);

    // Agregação por canal (mês selecionado) + mês anterior, pra detectar quedas
    function agregarPorCanal(lista) {
      var acc = {};
      lista.forEach(function (m) {
        var camp = campPorId[m.campanha_id];
        var key = camp ? (camp.canal_id || 'sem-canal') : 'sem-canal';
        if (!acc[key]) acc[key] = { spend: 0, revenue: 0 };
        acc[key].spend += Number(m.investimento || 0);
        acc[key].revenue += Number(m.receita || 0);
      });
      return acc;
    }
    var canalMes = agregarPorCanal(metricasMes);
    var canalMesAnt = agregarPorCanal(metricasMesAnt);
    var rankingCanais = Object.keys(canalMes).map(function (k) {
      var nome = k === 'sem-canal' ? 'Sem canal' : (canalPorId[k] ? canalPorId[k].nome : ('#' + k));
      var a = canalMes[k];
      return { nome: nome, spend: a.spend, revenue: a.revenue, roas: a.spend > 0 ? a.revenue / a.spend : 0 };
    }).sort(function (a, b) { return b.spend - a.spend; });
    var top5Canais = rankingCanais.slice(0, 5);

    // Alertas: só campanhas de VENDAS/RETARGETING com ROAS < 1x (ROAS não faz
    // sentido pra campanha de engajamento/mensagens, que não visa receita direta).
    // Queda de canal só é comparada em meses FECHADOS — no mês corrente, o mês
    // ainda não terminou e a comparação seria injusta (mês inteiro vs parcial).
    var alertasRoasBaixo = rankingCampanhas.filter(function (r) {
      return r.spend > 0 && r.roas < 1 && (r.objetivo === 'vendas' || r.objetivo === 'retargeting');
    });
    var alertasQuedaCanal = [];
    if (!mesEhAtual) {
      Object.keys(canalMesAnt).forEach(function (k) {
        var antSpend = canalMesAnt[k].spend;
        var atualSpend = canalMes[k] ? canalMes[k].spend : 0;
        if (antSpend > 0) {
          var variacao = (atualSpend - antSpend) / antSpend;
          if (variacao <= -0.3) {
            var nome = k === 'sem-canal' ? 'Sem canal' : (canalPorId[k] ? canalPorId[k].nome : ('#' + k));
            alertasQuedaCanal.push({ nome: nome, variacao: variacao, antSpend: antSpend, atualSpend: atualSpend });
          }
        }
      });
    }

    var alertasHtml = '';
    if (alertasRoasBaixo.length || alertasQuedaCanal.length) {
      alertasHtml = '<div class="rec-box" style="margin-bottom:16px"><div class="rec-title">⚠️ Pontos de atenção — ' + fMesRef + '</div><ul style="margin:6px 0 0 18px;padding:0">' +
        alertasRoasBaixo.map(function (r) { return '<li>' + r.nome + ' — ROAS ' + r.roas.toFixed(2) + 'x (investindo mais do que retorna)</li>'; }).join('') +
        alertasQuedaCanal.map(function (a) { return '<li>Canal ' + a.nome + ' caiu ' + Math.abs(a.variacao * 100).toFixed(0) + '% de investimento vs mês anterior (' + mktFmtMoeda(a.antSpend) + ' → ' + mktFmtMoeda(a.atualSpend) + ')</li>'; }).join('') +
        '</ul></div>';
    } else {
      alertasHtml = '<div class="rec-box" style="margin-bottom:16px"><div class="rec-title">✅ Sem pontos de atenção em ' + fMesRef + '</div></div>';
    }

    function cardsGrid(itens, tipo) {
      if (!itens.length) return '<p class="tmu">Sem dados no mês.</p>';
      return '<div class="an-card-grid">' + itens.map(function (r) {
        return '<div class="an-card"><span class="nome" title="' + r.nome + '">' + r.nome + '</span>' +
          '<span class="valor">' + mktFmtMoeda(r.spend) + '</span><span class="roas">' + r.roas.toFixed(1) + 'x</span></div>';
      }).join('') + '</div>';
    }

    var out =
      '<div class="an-kpi-strip">' +
        '<div class="an-kpi"><div class="v">' + mktFmtMoeda(totalSpend) + '</div><div class="l">Investido — ' + fMesRef + '</div></div>' +
        '<div class="an-kpi"><div class="v">' + mktFmtMoeda(totalRevenue) + '</div><div class="l">Receita — ' + fMesRef + '</div></div>' +
        '<div class="an-kpi"><div class="v">' + roasGeral.toFixed(2) + 'x</div><div class="l">ROAS</div></div>' +
        '<div class="an-kpi"><div class="v">' + mktFmtMoeda(cacGeral) + '</div><div class="l">CAC</div></div>' +
      '</div>' +

      alertasHtml +

      '<div class="an-bloco"><h3>Evolução Mensal — Investido vs Receita (últimos 12 meses)</h3>' + mktSvgLineChart(pontosEvolucao) + '</div>' +

      '<div class="an-bloco"><h3>Canais — ' + fMesRef + '</h3>' + cardsGrid(top5Canais) + '</div>' +
      '<div class="an-bloco"><h3>Campanhas — ' + fMesRef + '</h3>' + cardsGrid(top5Campanhas) + '</div>' +
      '<p class="tmu" style="margin-top:10px">Quer ver todas as campanhas e canais em detalhe? Acesse o submódulo <b>Campanhas</b>.</p>';

    host.querySelector('#an-conteudo').innerHTML = out;
  }

  host.querySelector('#an-f-mes-ref').addEventListener('change', render);
  render();
}


// ────────────────────────────────────────────────────────────────
// 5) CALENDÁRIO EDITORIAL
// ────────────────────────────────────────────────────────────────
var MKT_CAL_STATUS = { planejado: 'Planejado', em_producao: 'Em produção', aprovado: 'Aprovado', publicado: 'Publicado', cancelado: 'Cancelado' };
var MKT_CAL_STATUS_BADGE = { planejado: 'pending', em_producao: 'agencia', aprovado: 'interno', publicado: 'done', cancelado: 'alert' };

async function montarModuloMktCalendario(containerId, opts) {
  var editavel = !opts || opts.editavel !== false;
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando calendário editorial...</p>';

  var filtroAnterior = host._mktCalState ? host._mktCalState.filtroCampanha : '';
  var ST = { itens: [], canais: [], campanhas: [], eventos: [], filtroCampanha: filtroAnterior || '' };
  try {
    var res = await Promise.all([
      sb.get('cda_marketing_calendario', 'select=*&order=data_publicacao.asc'),
      mktCarregarCanais(),
      sb.get('cda_cal_campanha', 'select=id,nome,inicio,fim,status&order=inicio.desc.nullslast,id.desc'),
      sb.get('cda_cal_evento', 'select=id,evento,collab,inicio,fim,campanha_id&order=inicio.asc.nullslast,id.asc')
    ]);
    ST.itens = res[0]; ST.canais = res[1]; ST.campanhas = res[2] || []; ST.eventos = res[3] || [];
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar calendário: ' + (err.message || err) + '</p>';
    return;
  }
  var canalPorId = {}; ST.canais.forEach(function (c) { canalPorId[c.id] = c; });
  var campPorId = {}; ST.campanhas.forEach(function (c) { campPorId[c.id] = c; });
  var evPorId = {}; ST.eventos.forEach(function (e) { evPorId[e.id] = e; });

  var f = ST.filtroCampanha;
  var visiveis = ST.itens.filter(function (i) {
    if (!f) return true;
    if (f === 'sem') return !i.cal_campanha_id;
    return String(i.cal_campanha_id) === String(f);
  });
  var linhas = visiveis.map(function (i) {
    var canal = canalPorId[i.canal_id];
    var camp = campPorId[i.cal_campanha_id], ev = evPorId[i.cal_evento_id];
    var vinculo = camp ? '🏷 ' + mktEsc(camp.nome) + (ev ? '<div class="tmu" style="font-size:11px">📅 ' + mktEsc(ev.evento || '') + '</div>' : '') : (ev ? '📅 ' + mktEsc(ev.evento || '') : '—');
    return '<tr>' +
      '<td>' + mktFmtData(i.data_publicacao) + '</td>' +
      '<td>' + mktEsc(i.titulo) + '</td>' +
      '<td>' + vinculo + '</td>' +
      '<td>' + (canal ? canal.nome : '—') + '</td>' +
      '<td>' + (i.tipo_conteudo || '—') + '</td>' +
      '<td>' + (i.plataforma || '—') + '</td>' +
      '<td><span class="badge badge-' + (MKT_CAL_STATUS_BADGE[i.status] || 'pending') + '">' + (MKT_CAL_STATUS[i.status] || i.status) + '</span></td>' +
      '<td>' + (i.responsavel || '—') + '</td>' +
      (editavel ? '<td><button class="btn" onclick="mktAbrirModalCalendario(\'' + containerId + '\',' + i.id + ')">Editar</button></td>' : '') +
      '</tr>';
  }).join('');

  var opcoesFiltro = '<option value="">Todas as campanhas</option><option value="sem"' + (f === 'sem' ? ' selected' : '') + '>Sem campanha</option>' +
    ST.campanhas.map(function (c) { return '<option value="' + c.id + '"' + (String(f) === String(c.id) ? ' selected' : '') + '>🏷 ' + mktEsc(c.nome) + '</option>'; }).join('');
  var vazio = ST.itens.length ? 'Nenhum post nesta campanha.' : 'Nenhum post cadastrado.';
  host.innerHTML =
    '<div class="row-bt"><div><div class="sec-t">🗓️ Calendário Editorial</div><div class="sec-d">Pauta e datas de postagem, ligadas às campanhas e eventos do Calendário Comercial</div></div>' +
    (editavel ? '<button class="btn" id="mkt-btn-novo-cal">+ Novo Post</button>' : '') + '</div>' +
    '<div style="margin:10px 0;display:flex;gap:8px;align-items:center"><label class="tmu" style="font-size:12px">Campanha</label><select id="mkt-cal-filtro" style="min-width:240px">' + opcoesFiltro + '</select>' +
      '<span class="tmu" style="font-size:12px">' + visiveis.length + ' de ' + ST.itens.length + ' posts</span></div>' +
    '<div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Título</th><th>Campanha / Evento</th><th>Canal</th><th>Tipo</th><th>Plataforma</th><th>Status</th><th>Responsável</th>' +
      (editavel ? '<th></th>' : '') + '</tr></thead><tbody>' + (linhas || '<tr><td colspan="9" class="tmu">' + vazio + '</td></tr>') + '</tbody></table></div>';

  host._mktCalState = ST;
  host.querySelector('#mkt-cal-filtro').addEventListener('change', function () {
    ST.filtroCampanha = this.value;
    montarModuloMktCalendario(containerId, { editavel: editavel });
  });
  if (editavel) host.querySelector('#mkt-btn-novo-cal').addEventListener('click', function () { mktAbrirModalCalendario(containerId, null); });
}

function mktAbrirModalCalendario(containerId, itemId) {
  var host = document.getElementById(containerId);
  var ST = host._mktCalState;
  var i = itemId ? ST.itens.find(function (x) { return x.id === itemId; }) : null;
  var opcoesCanal = '<option value="">— sem canal —</option>' + ST.canais.map(function (ca) {
    return '<option value="' + ca.id + '"' + (i && i.canal_id === ca.id ? ' selected' : '') + '>' + ca.nome + '</option>';
  }).join('');
  // Novo post com filtro de campanha ativo já nasce ligado a ela
  var campIni = i ? (i.cal_campanha_id || '') : (ST.filtroCampanha && ST.filtroCampanha !== 'sem' ? ST.filtroCampanha : '');
  var opcoesCamp = '<option value="">— sem campanha —</option>' + ST.campanhas.map(function (c) {
    return '<option value="' + c.id + '"' + (String(campIni) === String(c.id) ? ' selected' : '') + '>🏷 ' + mktEsc(c.nome) + '</option>';
  }).join('');

  openModal(
    '<div class="modal-box"><h3>' + (i ? 'Editar Post' : 'Novo Post') + '</h3>' +
    '<div style="margin-top:14px"><label>Título</label><input type="text" id="cf-titulo" value="' + (i ? i.titulo.replace(/"/g, '&quot;') : '') + '" style="width:100%"></div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Campanha (Calendário Comercial)</label><select id="cf-cal-camp" style="width:100%" onchange="mktCalTrocarCampanha(\'' + containerId + '\')">' + opcoesCamp + '</select></div>' +
      '<div style="flex:1"><label>Evento (opcional)</label><select id="cf-cal-ev" style="width:100%" onchange="mktCalTrocarEvento(\'' + containerId + '\')">' + mktCalOpcoesEvento(ST, campIni, i ? i.cal_evento_id : null) + '</select></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label>Canal</label><select id="cf-canal" style="width:100%">' + opcoesCanal + '</select></div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Data publicação</label><input type="date" id="cf-data" value="' + (i && i.data_publicacao ? i.data_publicacao.substring(0, 10) : '') + '" style="width:100%"></div>' +
      '<div style="flex:1"><label>Status</label><select id="cf-status" style="width:100%">' + Object.keys(MKT_CAL_STATUS).map(function (k) { return '<option value="' + k + '"' + (i ? (i.status === k ? ' selected' : '') : (k === 'planejado' ? ' selected' : '')) + '>' + MKT_CAL_STATUS[k] + '</option>'; }).join('') + '</select></div>' +
    '</div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Tipo de conteúdo</label><input type="text" id="cf-tipo" value="' + (i && i.tipo_conteudo ? i.tipo_conteudo : '') + '" placeholder="post, story, reels..." style="width:100%"></div>' +
      '<div style="flex:1"><label>Plataforma</label><input type="text" id="cf-plataforma" value="' + (i && i.plataforma ? i.plataforma : '') + '" placeholder="instagram, tiktok..." style="width:100%"></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label>Responsável</label><input type="text" id="cf-responsavel" value="' + (i && i.responsavel ? i.responsavel : '') + '" style="width:100%"></div>' +
    '<div style="margin-top:10px"><label>Legenda (opcional)</label><textarea id="cf-legenda" style="width:100%;min-height:60px">' + (i && i.legenda ? i.legenda : '') + '</textarea></div>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn rust" onclick="mktSalvarCalendario(\'' + containerId + '\',' + (i ? i.id : 'null') + ')">Salvar</button>' +
    '</div></div>'
  );
}

function mktEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
// Eventos do Calendário Comercial: com campanha escolhida, só os dela; sem campanha, todos
function mktCalOpcoesEvento(ST, campId, evSel) {
  var lista = ST.eventos.filter(function (e) { return !campId || String(e.campanha_id) === String(campId); });
  return '<option value="">— sem evento —</option>' + lista.map(function (e) {
    var nome = (e.evento || 'Evento') + (e.collab ? ' · ' + e.collab : '') + (e.inicio ? ' (' + mktFmtData(e.inicio) + ')' : '');
    return '<option value="' + e.id + '"' + (String(evSel) === String(e.id) ? ' selected' : '') + '>' + mktEsc(nome) + '</option>';
  }).join('');
}
function mktCalTrocarCampanha(containerId) {
  var ST = document.getElementById(containerId)._mktCalState;
  var sel = document.getElementById('cf-cal-ev');
  sel.innerHTML = mktCalOpcoesEvento(ST, document.getElementById('cf-cal-camp').value, sel.value);
}
function mktCalTrocarEvento(containerId) {
  var ST = document.getElementById(containerId)._mktCalState;
  var evId = document.getElementById('cf-cal-ev').value;
  var ev = ST.eventos.find(function (e) { return String(e.id) === String(evId); });
  var camp = document.getElementById('cf-cal-camp');
  if (ev && ev.campanha_id && !camp.value) { camp.value = String(ev.campanha_id); mktCalTrocarCampanha(containerId); document.getElementById('cf-cal-ev').value = evId; }
}

async function mktSalvarCalendario(containerId, itemId) {
  var body = {
    titulo: document.getElementById('cf-titulo').value.trim(),
    canal_id: document.getElementById('cf-canal').value || null,
    data_publicacao: document.getElementById('cf-data').value || null,
    status: document.getElementById('cf-status').value,
    tipo_conteudo: document.getElementById('cf-tipo').value.trim() || null,
    plataforma: document.getElementById('cf-plataforma').value.trim() || null,
    responsavel: document.getElementById('cf-responsavel').value.trim() || null,
    legenda: document.getElementById('cf-legenda').value.trim() || null,
    cal_campanha_id: document.getElementById('cf-cal-camp').value ? Number(document.getElementById('cf-cal-camp').value) : null,
    cal_evento_id: document.getElementById('cf-cal-ev').value ? Number(document.getElementById('cf-cal-ev').value) : null,
    atualizado_em: new Date().toISOString()
  };
  if (!body.titulo || !body.data_publicacao) { showToast('Título e data de publicação são obrigatórios.', 'error'); return; }
  try {
    if (itemId) { await sb.patch('cda_marketing_calendario', itemId, body); }
    else { body.criado_em = new Date().toISOString(); await sb.post('cda_marketing_calendario', body); }
    closeModal();
    showToast('Post salvo no calendário.');
    await montarModuloMktCalendario(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || err), 'error');
  }
}

// ────────────────────────────────────────────────────────────────
// 6) SIMULAÇÕES IA — aloca orçamento por canal via Anthropic API
// ────────────────────────────────────────────────────────────────
async function montarModuloMktSimulacoes(containerId, opts) {
  var editavel = !opts || opts.editavel !== false;
  var host = document.getElementById(containerId);
  if (!host) return;
  host.innerHTML = '<p class="tmu">Carregando simulações...</p>';

  var simulacoes = [], diagnosticos = [], tiposDiagnostico = [];
  try {
    var res = await Promise.all([
      sb.get('cda_marketing_simulacoes', 'select=*&order=criado_em.desc'),
      sb.get('cda_marketing_diagnosticos', 'select=id,tipo,titulo,status,periodo_solicitado,mes_referencia,criado_em,atualizado_em&order=criado_em.desc'),
      sb.get('cda_marketing_tipos_diagnostico', 'select=*&ativo=eq.true&order=id')
    ]);
    simulacoes = res[0]; diagnosticos = res[1]; tiposDiagnostico = res[2];
  } catch (err) {
    host.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro ao carregar: ' + (err.message || err) + '</p>';
    return;
  }

  MKT_TIPOS_CACHE = {};
  tiposDiagnostico.forEach(function (t) { MKT_TIPOS_CACHE[t.chave] = t; });

  var linhas = simulacoes.map(function (s) {
    return '<tr>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + s.nome + '</td>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + (s.periodo || '—') + '</td>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + mktFmtMoeda(s.orcamento_total) + '</td>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + (s.roas_esperado ? Number(s.roas_esperado).toFixed(2) + 'x' : '—') + '</td>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + (s.receita_esperada ? mktFmtMoeda(s.receita_esperada) : '—') + '</td>' +
      '<td style="cursor:pointer" onclick="mktVerSimulacao(\'' + containerId + '\',' + s.id + ')">' + mktFmtData(s.criado_em) + '</td>' +
      (editavel ? '<td style="white-space:nowrap">' +
        '<button class="btn" onclick="event.stopPropagation();mktRefazerSimulacao(\'' + containerId + '\',' + s.id + ')">Refazer</button> ' +
        '<button class="btn" onclick="event.stopPropagation();mktConfirmarExcluirSimulacao(\'' + containerId + '\',' + s.id + ')">Excluir</button>' +
      '</td>' : '') +
      '</tr>';
  }).join('');

  var hoje = new Date();
  var mesAtualStr = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');

  host.innerHTML =
    '<div class="row-bt"><div><div class="sec-t">🔬 Diagnósticos</div><div class="sec-d">Análises nomeadas comparando benchmark de mercado com nosso resultado real — com loop de conversa até fechar num plano de ação</div></div></div>' +

    (editavel ? '<div class="cc" style="margin-bottom:14px;padding:14px 16px"><div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">Tipo de diagnóstico</label>' +
        '<select id="diag-tipo" onchange="mktMostrarObjetivoTipo(\'' + containerId + '\')">' + tiposDiagnostico.map(function (t) { return '<option value="' + t.chave + '">' + t.nome + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">Período — de</label><input type="month" id="diag-periodo-de" value="' + mesAtualStr + '"></div>' +
      '<div><label class="tmu" style="display:block;margin-bottom:4px">até</label><input type="month" id="diag-periodo-ate" value="' + mesAtualStr + '"></div>' +
      '<button class="btn rust" id="diag-btn-novo">Gerar novo diagnóstico</button>' +
    '</div></div>' : '') +

    '<div id="diag-tipo-objetivo-box" style="margin-bottom:16px"></div>' +

    '<div id="diag-status"></div>' +
    '<div id="diag-lista-periodos" style="margin-bottom:24px"></div>' +

    '<div class="row-bt"><div><div class="sec-t">🤖 Simulações de Orçamento</div><div class="sec-d">Alocação de orçamento entre canais, sugerida por IA com base no histórico real de performance (últimos 3 meses + acumulado)</div></div>' +
    (editavel ? '<button class="btn" id="mkt-btn-nova-sim">+ Nova Simulação</button>' : '') + '</div>' +
    '<div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Período</th><th>Orçamento</th><th>ROAS Esperado</th><th>Receita Esperada</th><th>Criada em</th>' +
      (editavel ? '<th></th>' : '') + '</tr></thead><tbody>' +
      (linhas || '<tr><td colspan="7" class="tmu">Nenhuma simulação gerada ainda.</td></tr>') +
    '</tbody></table></div>';

  host._mktSimState = simulacoes;
  host._mktDiagState = diagnosticos;
  host._mktTiposDiagState = tiposDiagnostico;
  if (editavel) {
    host.querySelector('#mkt-btn-nova-sim').addEventListener('click', function () { mktAbrirModalNovaSimulacao(containerId); });
    host.querySelector('#diag-btn-novo').addEventListener('click', function () { mktGerarDiagnostico(containerId); });
  }
  mktMostrarObjetivoTipo(containerId);
}

// Cache dos tipos de diagnóstico carregados (chave -> registro completo, com
// colunas_tabela/campo_filtro/opcoes_filtro/rotulo_item/rotulo_tabela), usado
// pelo modal genérico para saber como renderizar cada tipo sem código fixo.
var MKT_TIPOS_CACHE = {};

// Mostra a caixa com o Objetivo do Diagnóstico só do tipo SELECIONADO no
// filtro — não a lista inteira. Atualiza sozinha quando o filtro muda, e
// também recarrega a lista de períodos já gerados para esse tipo.
function mktMostrarObjetivoTipo(containerId) {
  var host = document.getElementById(containerId);
  var selectEl = host.querySelector('#diag-tipo');
  var box = host.querySelector('#diag-tipo-objetivo-box');
  if (!selectEl || !box) return;
  var chave = selectEl.value;
  var t = (host._mktTiposDiagState || []).find(function (x) { return x.chave === chave; });
  if (!t) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="cc" style="padding:14px 16px">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
      '<div class="tmu" style="font-weight:700">🎯 Objetivo deste Diagnóstico — ' + t.nome + '</div>' +
      '<button class="btn" onclick="mktEditarTipoDiagnostico(\'' + containerId + '\',' + t.id + ')" style="font-size:11px">Editar</button>' +
    '</div>' +
    '<p style="font-size:13px;margin-top:8px;margin-bottom:0">' + t.objetivo_diagnostico.replace(/\n/g, '<br>') + '</p>' +
    '</div>';
  mktRenderListaPeriodos(containerId);
}

// Lista, sob o tipo selecionado no dropdown, todos os diagnósticos já
// gerados — um registro por período distinto (identidade = tipo + período).
// O campo de período no topo é sempre para gerar o PRÓXIMO diagnóstico,
// independente desta lista estar vazia ou não — por isso fica fixo ali,
// nunca escondido.
function mktRenderListaPeriodos(containerId) {
  var host = document.getElementById(containerId);
  var selectEl = host.querySelector('#diag-tipo');
  var listaEl = host.querySelector('#diag-lista-periodos');
  if (!selectEl || !listaEl) return;
  var chave = selectEl.value;
  var t = MKT_TIPOS_CACHE[chave];
  var doTipo = (host._mktDiagState || []).filter(function (d) { return d.tipo === chave; });
  doTipo.sort(function (a, b) {
    var ai = a.periodo_solicitado ? a.periodo_solicitado.inicio : (a.mes_referencia || '');
    var bi = b.periodo_solicitado ? b.periodo_solicitado.inicio : (b.mes_referencia || '');
    return bi.localeCompare(ai);
  });

  var linhasHtml = doTipo.map(function (d) {
    var rotulo = d.periodo_solicitado ? d.periodo_solicitado.rotulo : (d.mes_referencia || '—');
    return '<tr>' +
      '<td style="cursor:pointer" onclick="mktAbrirDiagnostico(\'' + containerId + '\',' + d.id + ')">' + rotulo + '</td>' +
      '<td style="cursor:pointer" onclick="mktAbrirDiagnostico(\'' + containerId + '\',' + d.id + ')"><span class="badge badge-' + (d.status === 'concluido' ? 'done' : 'pending') + '">' + (d.status === 'concluido' ? 'Concluído' : 'Aberto') + '</span></td>' +
      '<td style="cursor:pointer" onclick="mktAbrirDiagnostico(\'' + containerId + '\',' + d.id + ')">' + mktFmtData(d.atualizado_em) + '</td>' +
      '<td style="white-space:nowrap"><button class="btn" onclick="event.stopPropagation();mktDeletarDiagnostico(\'' + containerId + '\',' + d.id + ')" style="border-color:var(--rust,#c0392b);color:var(--rust,#c0392b);font-size:11px">🗑️</button></td>' +
      '</tr>';
  }).join('');

  listaEl.innerHTML = '<div class="tmu" style="font-weight:700;margin-bottom:8px">📋 Períodos já gerados' + (t ? ' — ' + t.nome : '') + '</div>' +
    '<div class="tbl-wrap"><table><thead><tr><th>Período</th><th>Status</th><th>Última atualização</th><th></th></tr></thead><tbody>' +
    (linhasHtml || '<tr><td colspan="4" class="tmu">Nenhum diagnóstico gerado ainda para este tipo.</td></tr>') +
    '</tbody></table></div>';
}

function mktEditarTipoDiagnostico(containerId, tipoId) {
  var host = document.getElementById(containerId);
  var t = (host._mktTiposDiagState || []).find(function (x) { return x.id === tipoId; });
  if (!t) return;
  openModal(
    '<div class="modal-box" style="width:600px">' +
    '<h3>Editar Tipo de Diagnóstico</h3>' +
    '<div style="margin-top:14px"><label>Nome (com emoji, ex: 🎨 Fadiga de Criativo)</label><input type="text" id="tipo-nome" value="' + t.nome.replace(/"/g, '&quot;') + '" style="width:100%"></div>' +
    '<div style="margin-top:14px"><label>Objetivo do Diagnóstico — o raciocínio estratégico por trás do tipo</label><textarea id="tipo-objetivo" style="width:100%;min-height:180px">' + t.objetivo_diagnostico + '</textarea></div>' +
    '<div style="margin-top:16px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn rust" onclick="mktSalvarTipoDiagnostico(\'' + containerId + '\',' + t.id + ')">Salvar</button>' +
    '</div>' +
    '</div>'
  );
}

async function mktSalvarTipoDiagnostico(containerId, tipoId) {
  var nome = document.getElementById('tipo-nome').value.trim();
  var objetivo = document.getElementById('tipo-objetivo').value.trim();
  if (!nome || !objetivo) { showToast('Preencha nome e objetivo.', 'error'); return; }
  try {
    await sb.patch('cda_marketing_tipos_diagnostico', tipoId, { nome: nome, objetivo_diagnostico: objetivo, atualizado_em: new Date().toISOString() });
    closeModal();
    showToast('Tipo de diagnóstico atualizado.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || err), 'error');
  }
}

// Apaga um diagnóstico ESPECÍFICO (por id) — não mais "o do tipo atual",
// já que agora um tipo pode ter vários registros (um por período).
async function mktDeletarDiagnostico(containerId, diagId) {
  var host = document.getElementById(containerId);
  var existente = (host._mktDiagState || []).find(function (d) { return d.id === diagId; });
  if (!existente) { showToast('Diagnóstico não encontrado.', 'error'); return; }
  if (!confirm('Tem certeza que quer apagar o diagnóstico "' + existente.titulo + '"? Todo o histórico de perguntas e respostas será perdido. Essa ação não pode ser desfeita.')) return;
  try {
    await sb.del('cda_marketing_diagnosticos', diagId);
    showToast('Diagnóstico apagado.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao apagar: ' + (err.message || err), 'error');
  }
}

async function mktGerarDiagnostico(containerId) {
  var host = document.getElementById(containerId);
  var tipo = host.querySelector('#diag-tipo').value;
  var de = host.querySelector('#diag-periodo-de').value;
  var ate = host.querySelector('#diag-periodo-ate').value;
  if (!de || !ate) { showToast('Preencha o período (de/até).', 'error'); return; }
  if (de > ate) { showToast('O início do período não pode ser depois do fim.', 'error'); return; }
  var tipoInfo = (host._mktTiposDiagState || []).find(function (t) { return t.chave === tipo; });
  var nomeTipo = tipoInfo ? tipoInfo.nome : tipo;
  var btn = host.querySelector('#diag-btn-novo');
  var statusEl = host.querySelector('#diag-status');
  btn.disabled = true; btn.textContent = '⏳ Analisando...';
  statusEl.innerHTML = '<div class="rec-box" style="text-align:center"><b>⏳ AGUARDE — a IA está analisando o histórico completo e cruzando com benchmark de mercado.</b><br><span class="tmu">Isso pode levar até 60 segundos. Não feche esta tela.</span></div>';
  var avisoLongo = setTimeout(function () {
    if (statusEl) statusEl.innerHTML = '<div class="rec-box" style="text-align:center"><b>⏳ AGUARDE — ainda processando...</b><br><span class="tmu">Está demorando um pouco mais que o normal, mas continua rodando. Por favor não feche esta tela.</span></div>';
  }, 20000);
  try {
    var resp = await fetch(SUPABASE_URL + '/functions/v1/diagnostico-marketing', {
      method: 'POST', headers: cdaMktHeadersFuncao(),
      body: JSON.stringify({ acao: 'iniciar', tipo: tipo, periodo_solicitado: { inicio: de, fim: ate }, status_filtro: 'todos', nome_tipo: nomeTipo })
    });
    clearTimeout(avisoLongo);
    var data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'Erro desconhecido');
    statusEl.innerHTML = '';
    showToast('Diagnóstico gerado.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
    mktRenderDiagnosticoModal(containerId, data.diagnostico, 'todos');
  } catch (err) {
    clearTimeout(avisoLongo);
    statusEl.innerHTML = '<p style="color:var(--rust,#c0392b)">Erro: ' + (err.message || err) + '</p>';
    btn.disabled = false; btn.textContent = 'Gerar novo diagnóstico';
  }
}

async function mktAbrirDiagnostico(containerId, diagId) {
  // Abre RÁPIDO, sem chamar a IA — sempre com "todos" os status. A base é
  // sempre gerada com todos os status, e o filtro dentro do modal agora é
  // instantâneo (não chama a IA de novo), então não há custo em abrir assim.
  var rows = await sb.get('cda_marketing_diagnosticos', 'select=*&id=eq.' + diagId);
  var d = rows[0];
  if (!d) return;
  mktRenderDiagnosticoModal(containerId, d, 'todos');
}

// Infere, a partir do nome da campanha + objetivo cadastrado, uma descrição
// legível de objetivo e público-alvo. É uma inferência por convenção de nome
// (RMKT, FRIO, TOPO, LKL, ABO/CBO etc.) — não vem de dados reais de segmentação
// do Meta, que não são expostos pela API de insights que usamos.
var MKT_OBJETIVO_DESCRITIVO = {
  vendas: 'Geração de vendas diretas (conversão no site/checkout)',
  trafego: 'Tráfego — leva visitantes para o site ou landing page',
  engajamento: 'Engajamento — curtidas, comentários, compartilhamentos, visualização de vídeo',
  leads: 'Captação de leads/contatos',
  awareness: 'Reconhecimento de marca — alcance e frequência',
  retargeting: 'Retargeting — reimpacta quem já demonstrou interesse'
};
function mktInferirPublicoAlvo(nome) {
  var n = (nome || '').toUpperCase();
  if (/RMKT|REMARKETING/.test(n)) return 'Remarketing — pessoas que já visitaram o site, engajaram ou abandonaram carrinho';
  if (/LKL|LOOKALIKE/.test(n)) return 'Lookalike — público semelhante a clientes/compradores existentes';
  if (/FRIO/.test(n)) return 'Público frio — ainda não conhece a marca (topo de funil)';
  if (/TOPO/.test(n)) return 'Topo de funil — primeiro contato com a marca';
  if (/INTEGRAD/.test(n)) return 'Públicos combinados — mescla várias fontes de remarketing';
  if (/AMPLO/.test(n)) return 'Público amplo — segmentação aberta, otimização automática da Meta';
  return 'Não identificado pelo nome — verifique a configuração real no Gerenciador de Anúncios';
}
// Tooltip genérico da primeira coluna da tabela — funciona tanto para
// campanhas (Fadiga de Criativo) quanto para canais (Calendário Anual),
// mostrando só os campos que fazem sentido para cada linha.
function mktTooltipItem(l, rotuloItem) {
  var nome = l.campanha || l.canal || l.item || '';
  var partes = [(rotuloItem || 'Item') + ': ' + nome];
  if (l.canal && l.canal !== nome) partes.push('Canal: ' + l.canal);
  if (l.objetivo) partes.push('Objetivo: ' + (MKT_OBJETIVO_DESCRITIVO[l.objetivo] || l.objetivo));
  if (l.objetivo) partes.push('Público-alvo (inferido pelo nome): ' + mktInferirPublicoAlvo(nome));
  if (l.roas_mes !== undefined && l.roas_mes !== null) partes.push('ROAS: ' + l.roas_mes.toFixed(2) + 'x');
  return partes.join('\n');
}

// filtroAtual: chave de opcoes_filtro do tipo (ex: 'todos'|'ativa'|'pausada'
// para Fadiga de Criativo, 'todos'|'preparacao'|'pico' para Calendário
// Anual) — controla o que é EXIBIDO (tabela, Análise por item, Perguntas IA
// por item). Trocar o filtro é instantâneo: não chama a IA de novo, só
// filtra o que já está carregado. Perguntas Usuários e perguntas gerais
// (sem item vinculado) sempre aparecem por completo, independente do filtro.
//
// Guarda o diagnóstico carregado na memória, para o filtro dentro do modal
// ser INSTANTÂNEO (sem chamar a IA de novo).
var MKT_DIAG_ATUAL = null;

var MKT_ACAO_INFO = {
  manter: { label: '✅ Manter Ritmo', cor: '#3ec97a' },
  revisar: { label: '⚠️ Revisar Alocação', cor: '#e6a23c' },
  pausar: { label: '⏸️ Pausar Campanha', cor: '#c0392b' },
  reativar: { label: '▶️ Reativar Campanha', cor: '#4a9eff' },
  escalar: { label: '📈 Escalar Agora', cor: '#c9943a' },
  proteger_orcamento: { label: '🔒 Proteger Orçamento', cor: '#8e6fce' },
  aguardar_agenda: { label: '⏳ Aguardar Agenda', cor: '#7a8a99' }
};

// Modal do diagnóstico — GENÉRICO por tipo: colunas da tabela, rótulo do
// item (Campanha/Canal), e as opções de filtro/agrupamento vêm de
// MKT_TIPOS_CACHE[d.tipo] (colunas_tabela, campo_filtro, opcoes_filtro,
// rotulo_item, rotulo_tabela), configurados em cda_marketing_tipos_diagnostico.
// Isso permite que um novo tipo de diagnóstico, com uma forma de dado
// totalmente diferente, reaproveite este mesmo modal sem alterar código.
function mktRenderDiagnosticoModal(containerId, d, filtroAtual) {
  filtroAtual = filtroAtual || 'todos';
  MKT_DIAG_ATUAL = d;
  var t = MKT_TIPOS_CACHE[d.tipo] || {};
  var colunas = t.colunas_tabela || [{ chave: 'campanha', titulo: 'Item' }];
  var opcoesFiltro = t.opcoes_filtro || { todos: 'Todos' };
  var rotuloItem = t.rotulo_item || 'Item';
  var rotuloTabela = t.rotulo_tabela || 'Histórico';

  var tabela = d.tabela_comparativa || [];
  var tabelaFiltrada = filtroAtual === 'todos' ? tabela : tabela.filter(function (l) { return l.filtro_valor === filtroAtual; });
  var linhasTabela = tabelaFiltrada.map(function (l) {
    return '<tr>' + colunas.map(function (c, idx) {
      var v = (l[c.chave] !== undefined && l[c.chave] !== null && l[c.chave] !== '') ? l[c.chave] : '—';
      if (idx === 0) return '<td title="' + mktTooltipItem(l, rotuloItem).replace(/"/g, '&quot;') + '" style="cursor:help;text-decoration:underline dotted">' + v + '</td>';
      return '<td>' + v + '</td>';
    }).join('') + '</tr>';
  }).join('');

  function cardItem(c) {
    var info = MKT_ACAO_INFO[c.acao_sugerida] || MKT_ACAO_INFO.revisar;
    return '<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:rgba(74,158,255,.08);border:1px solid rgba(74,158,255,.25)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
        '<b style="font-size:13px">' + c.campanha + '</b>' +
        '<span style="font-size:10px;font-weight:700;color:#1a1a1a;background:' + info.cor + ';padding:2px 8px;border-radius:10px;white-space:nowrap">' + info.label + '</span>' +
      '</div>' +
      '<div style="font-size:12px;margin-top:6px">' + c.analise + '</div>' +
      '</div>';
  }
  function grupoFiltro(titulo, lista) {
    if (!lista.length) return '';
    return '<div class="tmu" style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:14px 0 8px">' + titulo + '</div>' + lista.map(cardItem).join('');
  }

  var campanhasAnalise = d.campanhas_analise || [];
  var analiseHtml = '';
  Object.keys(opcoesFiltro).forEach(function (chaveOpcao) {
    if (chaveOpcao === 'todos') return;
    if (filtroAtual !== 'todos' && filtroAtual !== chaveOpcao) return;
    var lista = campanhasAnalise.filter(function (c) { return c.filtro_valor === chaveOpcao; });
    analiseHtml += grupoFiltro(opcoesFiltro[chaveOpcao], lista);
  });
  var semGrupo = campanhasAnalise.filter(function (c) { return !c.filtro_valor || !opcoesFiltro[c.filtro_valor]; });
  if (semGrupo.length && filtroAtual === 'todos') analiseHtml += grupoFiltro('📋 ' + rotuloItem, semGrupo);

  var statusPorItem = {};
  campanhasAnalise.forEach(function (c) { statusPorItem[c.campanha] = c.filtro_valor; });

  var perguntasIa = d.perguntas_ia || [];
  function cardPergunta(p) {
    return '<div style="margin-bottom:14px;padding:12px 14px;border-radius:10px;background:rgba(74,158,255,.10);border:1px solid rgba(74,158,255,.3);border-left:3px solid var(--blue,#4a9eff)">' +
      (p.campanha ? '<div class="tmu" style="font-size:10px;margin-bottom:6px">Sobre: <b>' + p.campanha + '</b></div>' : '') +
      '<div style="font-size:13px;margin-bottom:8px">' + p.texto + '</div>' +
      '<label style="color:var(--gold2,#f0c060);font-size:10px;font-weight:700;display:block;margin-bottom:4px">RESPOSTA USUÁRIO' + (p.respondido_por ? ' — ' + p.respondido_por : '') + '</label>' +
      '<textarea data-pergunta-ia-id="' + p.id + '" style="width:100%;min-height:44px;max-height:44px" placeholder="Responda aqui...">' + (p.resposta_usuario || '') + '</textarea>' +
      '</div>';
  }
  var perguntasIaHtml = '';
  Object.keys(opcoesFiltro).forEach(function (chaveOpcao) {
    if (chaveOpcao === 'todos') return;
    if (filtroAtual !== 'todos' && filtroAtual !== chaveOpcao) return;
    var lista = perguntasIa.filter(function (p) { return p.campanha && statusPorItem[p.campanha] === chaveOpcao; });
    if (lista.length) perguntasIaHtml += '<div class="tmu" style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:14px 0 8px">' + opcoesFiltro[chaveOpcao] + '</div>' + lista.map(cardPergunta).join('');
  });
  var perguntasGerais = perguntasIa.filter(function (p) { return !p.campanha; });
  if (perguntasGerais.length) perguntasIaHtml += '<div class="tmu" style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:1px;margin:14px 0 8px">🔎 Perguntas Gerais</div>' + perguntasGerais.map(cardPergunta).join('');

  var perguntasUsuario = d.perguntas_usuario || [];
  var perguntasUsuarioHtml = perguntasUsuario.map(function (p, idx) {
    return '<div style="margin-bottom:14px;padding:12px 14px;border-radius:10px;background:rgba(74,158,255,.18);border:1px solid rgba(74,158,255,.3);border-left:3px solid var(--blue,#4a9eff)">' +
      '<div style="font-size:13px;margin-bottom:8px">' + (p.perguntado_por ? '<b>' + p.perguntado_por + '</b> — ' : '') + '<b>Pergunta ' + (idx + 1) + '.</b> ' + p.texto + '</div>' +
      '<label style="color:var(--gold2,#f0c060);font-size:10px;font-weight:700;display:block;margin-bottom:4px">RESPOSTA IA</label>' +
      '<div style="white-space:pre-wrap;font-size:13px;' + (p.resposta_ia ? '' : 'color:var(--muted,#888);font-style:italic') + '">' + (p.resposta_ia || '— aguardando resposta da IA —') + '</div>' +
      '</div>';
  }).join('');

  openModal(
    '<div class="modal-box" style="width:860px;max-height:85vh;overflow-y:auto">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
      '<h3 style="margin:0">' + d.titulo + '</h3>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
        '<label class="tmu" style="font-size:11px">Filtro:</label>' +
        '<select id="diag-modal-status-filtro" onchange="mktMudarFiltroDiagnostico(\'' + containerId + '\',this.value)">' +
          Object.keys(opcoesFiltro).map(function (k) { return '<option value="' + k + '"' + (k === filtroAtual ? ' selected' : '') + '>' + opcoesFiltro[k] + '</option>'; }).join('') +
        '</select>' +
        '<button class="btn" onclick="mktAbrirGlossarioFadiga(\'' + containerId + '\',' + d.id + ')" style="font-size:11px">📖 Glossário</button>' +
      '</div>' +
    '</div>' +

    (d.resumo ? '<div class="rec-box" style="margin-top:12px"><p style="font-size:13px;margin:0">' + d.resumo + '</p></div>' : '') +

    '<div class="tmu" style="font-weight:700;margin-top:16px;margin-bottom:8px">📊 ' + rotuloTabela + '</div>' +
    '<div class="tbl-wrap"><table><thead><tr>' + colunas.map(function (c) { return '<th>' + c.titulo + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (linhasTabela || '<tr><td colspan="' + colunas.length + '" class="tmu">Sem dados para esse filtro.</td></tr>') +
    '</tbody></table></div>' +

    (analiseHtml ? '<div class="tmu" style="font-weight:700;margin-top:20px;margin-bottom:4px">🤖 Análise da IA por ' + rotuloItem + '</div>' + analiseHtml : '') +

    (perguntasIaHtml ? '<div class="tmu" style="font-weight:700;margin-top:20px;margin-bottom:4px">❓ Perguntas IA</div>' + perguntasIaHtml : '') +

    (perguntasUsuarioHtml ? '<div class="tmu" style="font-weight:700;margin-top:20px;margin-bottom:8px">💬 Perguntas Usuários</div>' + perguntasUsuarioHtml : '') +

    '<div style="margin-top:20px"><label style="font-weight:700">Novas Perguntas Usuários</label><textarea id="diag-nova-pergunta" style="width:100%;min-height:60px;margin-top:6px" placeholder="Escreva uma nova pergunta ou comentário para a IA (opcional)..."></textarea></div>' +

    (d.acoes_finais ? '<div class="rec-box" style="margin-top:20px"><div class="rec-title">✅ Ações Finais</div><p style="white-space:pre-wrap;font-size:13px">' + d.acoes_finais + '</p></div>' : '') +

    '<div id="diag-modal-status-msg" style="margin-top:10px"></div>' +
    '<div style="margin-top:16px;display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">' +
      '<button class="btn" onclick="closeModal()">Fechar</button>' +
      (d.periodo_solicitado ? '<button class="btn" onclick="mktGerarSimulacaoDeDiagnostico(\'' + containerId + '\',' + d.id + ')">📊 Gerar Simulação — ' + d.periodo_solicitado.rotulo + '</button>' : '') +
      '<button class="btn rust" onclick="mktContinuarDiagnostico(\'' + containerId + '\',' + d.id + ',\'' + filtroAtual + '\')">Enviar Perguntas/Respostas</button>' +
    '</div>' +
    '</div>'
  );
}

// Troca o filtro DENTRO do modal — instantâneo, sem chamar a IA de novo.
// O diagnóstico já foi gerado com "todos" por baixo; o filtro só decide
// o que mostrar (tabela, Análise por item, Perguntas IA por item).
function mktMudarFiltroDiagnostico(containerId, novoFiltro) {
  if (!MKT_DIAG_ATUAL) return;
  mktRenderDiagnosticoModal(containerId, MKT_DIAG_ATUAL, novoFiltro);
}

function mktAbrirGlossarioFadiga(containerId, diagId) {
  openModal(
    '<div class="modal-box" style="width:520px">' +
    '<h3>📖 Glossário</h3>' +
    '<div style="margin-top:12px;font-size:13px;line-height:1.6">' +
      '<p><b>Histórico</b> — tabela com os números reais do período analisado, comparados ao benchmark de mercado (ou ano anterior, quando aplicável).</p>' +
      '<p><b>Filtro</b> — agrupa os itens conforme o critério do tipo de diagnóstico (status de campanha, fase do período, etc.).</p>' +
      '<p><b>Sinal / Variação</b> — quando presentes: indicam desgaste de criativo (Fadiga) ou variação de receita ano-a-ano (Calendário Anual).</p>' +
      '<p><b>Análise da IA</b> — o diagnóstico inicial, gerado a partir da tabela acima. Sempre reflete a geração mais recente.</p>' +
      '<p><b>Perguntas IA</b> — perguntas que a IA fez para aprofundar a análise, com a sua resposta logo abaixo (se já respondida).</p>' +
      '<p><b>Perguntas Usuários</b> — o que você perguntou ou comentou, com a resposta da IA logo abaixo.</p>' +
      '<p><b>Ações Finais</b> — o plano de ação consolidado, atualizado conforme o histórico de perguntas e respostas evolui.</p>' +
    '</div>' +
    '<div style="margin-top:16px;display:flex;justify-content:flex-end"><button class="btn rust" onclick="mktAbrirDiagnostico(\'' + containerId + '\',' + diagId + ')">Voltar ao diagnóstico</button></div>' +
    '</div>'
  );
}

// Coleta TODAS as respostas preenchidas (uma por caixa "RESPOSTA USUÁRIO") mais a
// pergunta nova (se houver), e manda tudo numa única chamada à IA — um botão só.
async function mktContinuarDiagnostico(containerId, diagId, filtroAtual) {
  var textareas = document.querySelectorAll('[data-pergunta-ia-id]');
  var respostasUsuario = [];
  textareas.forEach(function (ta) {
    var v = ta.value.trim();
    if (v) respostasUsuario.push({ id: Number(ta.getAttribute('data-pergunta-ia-id')), resposta: v });
  });
  var novaPerguntaEl = document.getElementById('diag-nova-pergunta');
  var novaPergunta = novaPerguntaEl ? novaPerguntaEl.value.trim() : '';

  if (!respostasUsuario.length && !novaPergunta) {
    showToast('Preencha ao menos uma resposta ou escreva uma nova pergunta.', 'error');
    return;
  }

  var btn = event.target;
  btn.disabled = true; btn.textContent = 'Enviando...';
  var msgEl = document.getElementById('diag-modal-status-msg');
  if (msgEl) msgEl.innerHTML = '<div class="rec-box" style="text-align:center"><b>⏳ AGUARDE — a IA está processando sua(s) resposta(s)/pergunta(s).</b><br><span class="tmu">Isso pode levar até 60 segundos.</span></div>';
  try {
    var resp = await fetch(SUPABASE_URL + '/functions/v1/diagnostico-marketing', {
      method: 'POST', headers: cdaMktHeadersFuncao(),
      body: JSON.stringify({ acao: 'continuar', id: diagId, respostas_usuario: respostasUsuario, nova_pergunta: novaPergunta || null, usuario_nome: (typeof cu !== 'undefined' && cu && cu.name) ? cu.name : 'Usuário' })
    });
    var data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'Erro desconhecido');
    showToast('Enviado, IA respondeu.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
    mktRenderDiagnosticoModal(containerId, data.diagnostico, filtroAtual || 'todos');
  } catch (err) {
    showToast('Erro: ' + (err.message || err), 'error');
    btn.disabled = false; btn.textContent = 'Enviar Perguntas/Respostas';
  }
}

function mktAbrirModalNovaSimulacao(containerId, refazerDe) {
  var s = refazerDe || null;
  var temId = !!(s && s.id);
  openModal(
    '<div class="modal-box"><h3>' + (temId ? 'Refazer Simulação' : 'Nova Simulação de Alocação') + '</h3>' +
    '<p class="tmu" style="margin-bottom:12px">A IA vai analisar o histórico real de performance por canal (últimos 3 meses + acumulado) e sugerir como distribuir o orçamento informado.' +
      (temId ? ' Isso vai <b>substituir</b> a alocação e a análise atuais desta simulação — a IA roda de novo com base nos dados mais recentes.' : '') + '</p>' +
    '<div><label>Nome da simulação</label><input type="text" id="sf-nome" value="' + (s && s.nome ? s.nome.replace(/"/g, '&quot;') : '') + '" placeholder="ex: Orçamento Setembro 2026" style="width:100%"></div>' +
    '<div style="margin-top:10px;display:flex;gap:8px">' +
      '<div style="flex:1"><label>Orçamento total (R$)</label><input type="number" step="0.01" id="sf-orcamento" value="' + (s && s.orcamento_total != null ? s.orcamento_total : '') + '" style="width:100%"></div>' +
      '<div style="flex:1"><label>Período</label><input type="text" id="sf-periodo" value="' + (s && s.periodo ? s.periodo.replace(/"/g, '&quot;') : '') + '" placeholder="ex: Setembro/2026" style="width:100%"></div>' +
    '</div>' +
    '<div style="margin-top:10px"><label>Contexto adicional (opcional)</label><textarea id="sf-descricao" style="width:100%;min-height:60px" placeholder="ex: temos show da Luedji Luna dia 15, lançamento de coleção do Gilsons no fim do mês...">' + (s && s.descricao ? s.descricao : '') + '</textarea></div>' +
    '<div id="sf-status" style="margin-top:12px;font-size:12px;color:var(--muted,#888)"></div>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()" id="sf-btn-cancelar">Cancelar</button>' +
      '<button class="btn rust" onclick="mktGerarSimulacao(\'' + containerId + '\'' + (temId ? ',' + s.id : '') + ')" id="sf-btn-gerar">' + (temId ? 'Refazer com IA' : 'Gerar com IA') + '</button>' +
    '</div></div>'
  );
}

function mktRefazerSimulacao(containerId, simId) {
  var host = document.getElementById(containerId);
  var s = (host._mktSimState || []).find(function (x) { return x.id === simId; });
  if (s) mktAbrirModalNovaSimulacao(containerId, s);
}

// Pré-preenche o modal de Nova Simulação com nome/período do diagnóstico e um
// resumo das ações sugeridas por item como "contexto adicional" — a IA de
// simulação (simular-marketing) usa esse texto livre para embasar a alocação.
// O usuário sempre revisa e ajusta antes de confirmar (nenhum valor em R$ é
// decidido automaticamente pelo diagnóstico).
function mktGerarSimulacaoDeDiagnostico(containerId, diagId) {
  var d = MKT_DIAG_ATUAL;
  if (!d || d.id !== diagId) return;
  var rotulo = d.periodo_solicitado ? d.periodo_solicitado.rotulo : (d.mes_referencia || '');
  var contexto = 'Baseado no diagnóstico "' + d.titulo + '":\n' + (d.acoes_finais || '') + '\n\nSugestões por item:\n' +
    (d.campanhas_analise || []).map(function (c) {
      var info = MKT_ACAO_INFO[c.acao_sugerida];
      return '- ' + c.campanha + ': ' + (info ? info.label : c.acao_sugerida) + ' — ' + c.analise;
    }).join('\n');
  closeModal();
  mktAbrirModalNovaSimulacao(containerId, { nome: d.titulo, periodo: rotulo, descricao: contexto, orcamento_total: null });
}

async function mktGerarSimulacao(containerId, simId) {
  var nome = document.getElementById('sf-nome').value.trim();
  var orcamento = document.getElementById('sf-orcamento').value;
  var periodo = document.getElementById('sf-periodo').value.trim();
  var descricao = document.getElementById('sf-descricao').value.trim();
  if (!nome || !orcamento) { showToast('Informe nome e orçamento.', 'error'); return; }

  var statusEl = document.getElementById('sf-status');
  var btnGerar = document.getElementById('sf-btn-gerar');
  var btnCancelar = document.getElementById('sf-btn-cancelar');
  statusEl.textContent = '⏳ Analisando histórico e consultando a IA — isso pode levar até 30 segundos...';
  btnGerar.disabled = true; btnCancelar.disabled = true;

  try {
    var payload = { nome: nome, orcamento_total: Number(orcamento), periodo: periodo, descricao: descricao };
    if (simId) payload.id = simId;
    var resp = await fetch(SUPABASE_URL + '/functions/v1/simular-marketing', {
      method: 'POST',
      headers: cdaMktHeadersFuncao(),
      body: JSON.stringify(payload)
    });
    var data = await resp.json();
    if (!resp.ok || data.error) throw new Error(data.error || 'Erro desconhecido');
    closeModal();
    showToast(simId ? 'Simulação refeita com sucesso.' : 'Simulação gerada com sucesso.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
    mktVerSimulacaoObj(containerId, data.simulacao);
  } catch (err) {
    console.error(err);
    statusEl.innerHTML = '<span style="color:var(--rust,#c0392b)">Erro: ' + (err.message || err) + '</span>';
    btnGerar.disabled = false; btnCancelar.disabled = false;
  }
}

function mktConfirmarExcluirSimulacao(containerId, simId) {
  var host = document.getElementById(containerId);
  var s = (host._mktSimState || []).find(function (x) { return x.id === simId; });
  openModal(
    '<div class="modal-box" style="max-width:380px"><h3 style="color:var(--rust,#c0392b)">Excluir simulação</h3>' +
    '<p class="tmu" style="margin-top:8px">Tem certeza que deseja excluir <b>' + (s ? s.nome : 'esta simulação') + '</b>? Essa ação não pode ser desfeita.</p>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal()">Cancelar</button>' +
      '<button class="btn rust" onclick="mktExcluirSimulacao(\'' + containerId + '\',' + simId + ')">Sim, excluir</button>' +
    '</div></div>'
  );
}

async function mktExcluirSimulacao(containerId, simId) {
  try {
    await sb.del('cda_marketing_simulacoes', simId);
    closeModal();
    showToast('Simulação excluída.');
    await montarModuloMktSimulacoes(containerId, { editavel: true });
  } catch (err) {
    showToast('Erro ao excluir: ' + (err.message || err), 'error');
  }
}

function mktVerSimulacao(containerId, simId) {
  var host = document.getElementById(containerId);
  var s = (host._mktSimState || []).find(function (x) { return x.id === simId; });
  if (s) mktVerSimulacaoObj(containerId, s);
}

function mktVerSimulacaoObj(containerId, s) {
  var alocacoes = s.alocacoes || [];
  var linhasAlocacao = alocacoes.map(function (a) {
    return '<tr><td>' + a.canal + '</td><td>' + (a.percentual || 0).toFixed(1) + '%</td><td>' + mktFmtMoeda(a.valor) + '</td><td class="tmu" style="font-size:11px">' + (a.justificativa || '') + '</td></tr>';
  }).join('');

  openModal(
    '<div class="modal-box" style="width:640px">' +
    '<h3>' + s.nome + '</h3>' +
    '<p class="tmu" style="margin-bottom:4px">' + (s.periodo || '') + ' · Orçamento: ' + mktFmtMoeda(s.orcamento_total) +
      (s.roas_esperado ? ' · ROAS esperado: ' + Number(s.roas_esperado).toFixed(2) + 'x' : '') + '</p>' +
    (s.descricao ? '<p class="tmu" style="margin-bottom:12px;font-style:italic">"' + s.descricao + '"</p>' : '') +
    '<div class="tbl-wrap" style="margin-top:12px"><table><thead><tr><th>Canal</th><th>%</th><th>Valor</th><th>Justificativa</th></tr></thead><tbody>' +
      (linhasAlocacao || '<tr><td colspan="4" class="tmu">Sem alocação registrada.</td></tr>') +
    '</tbody></table></div>' +
    '<div class="cc" style="margin-top:14px;white-space:pre-wrap;font-size:13px">' + (s.sugestao_ia || 'Sem análise registrada.') + '</div>' +
    '<div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">' +
      '<button class="btn" onclick="closeModal();mktConfirmarExcluirSimulacao(\'' + containerId + '\',' + s.id + ')">Excluir</button>' +
      '<button class="btn" onclick="closeModal();mktRefazerSimulacao(\'' + containerId + '\',' + s.id + ')">Refazer</button>' +
      '<button class="btn rust" onclick="closeModal()">Fechar</button>' +
    '</div></div>'
  );
}

// A entrada do submódulo Tutorial usa a função já existente montarModuloTutorial(containerId,{modulo:'marketing'})
// definida em cda-modulo-tutorial.js — não precisa de código próprio aqui.
