# Manual de Sistemas — Ciclo da Arte CRM/ERP

> **Público:** desenvolvedores (humanos ou Claude, em sessões futuras). Não é
> documentação de uso — para isso existe o Tutorial dentro de cada módulo do
> sistema (aba "Tutorial", só leitura para usuário final, exportável em Word).
>
> **Propósito:** registrar o *porquê* de decisões de arquitetura e convenções
> de banco que não são óbvias só lendo o código, para que qualquer sessão
> nova (minha ou de outro dev) não precise reconstruir esse contexto do zero
> por tentativa e erro. Atualizado quando uma decisão estrutural relevante
> muda — não é changelog de toda alteração pequena.

---

## 1. Arquitetura geral

- **Hub único:** `index.html` é a única página real do sistema logado. Todo
  submódulo (`cda-modulo-*.js`) é um arquivo JS separado, carregado como
  `<script>` no mesmo `index.html` e montado dentro de uma `<div>` via função
  `montarModulo*(containerId, opts)`. Não existem mais páginas HTML separadas
  por módulo (`comercial.html`/`financeiro.html` foram descontinuadas — hoje
  só restam como iframe legado para Prestação de Contas/Cardápios/Importar
  Planilha, que ainda vivem em `financeiro.html`).
- **Backend:** Supabase (projeto `gsizoiwefejsllgtsard`), acesso via cliente
  JS (`cdaClient`, chave anon) para a maior parte das operações, e via MCP
  `execute_sql`/`apply_migration` para tarefas administrativas/migrações.
- **Deploy:** GitHub (`eduardocarloscardoso/ciclo-da-arte`) → Vercel
  (deploy automático no push para `main`).
- **Módulos JS compartilhados** entre Comercial e Financeiro (mesma base de
  dados, mesma UI): `cda-modulo-clientes.js`, `cda-modulo-compras.js`,
  `cda-modulo-produtos.js`, `cda-modulo-segmentacao.js`. Todos aceitam
  `opts.editavel` para controlar se a UI de gravação aparece.

## 2. Fluxo de trabalho obrigatório (regra do usuário, não negociável)

1. **Nunca alterar sem entender o estado atual** — sempre `view`/`grep` o
   arquivo antes de editar, mesmo que a memória "lembre" do conteúdo.
2. **Backup antes de qualquer alteração** — o backup dos arquivos é o
   **histórico do Git**: confirmar que o estado atual está comitado antes de
   alterar, e fazer cada mudança em commit próprio (qualquer versão é
   recuperável com `git show <commit>:<arquivo>`). A pasta `backups/` foi
   extinta em 22/10/2026 (duplicava o Git e ia junto para o site publicado).
   Para **dados** do banco, tabela de backup temporária antes de correções
   em massa, apagada após a validação.
3. **Nunca alterar schema sem checar impacto no frontend, nem construir
   frontend sem checar o estado do backend primeiro.**
4. **Diff pós-deploy** — depois do push, buscar o arquivo cru do GitHub
   (`raw.githubusercontent.com/{sha}/{arquivo}`) e comparar com a versão
   local, para confirmar que subiu exatamente o que devia.
5. Migrações SQL grandes: gerar `.sql` completo (não aplicar em pedaços na
   conversa) e, se o usuário for aplicar manualmente em algum momento,
   preferir um `.html` utilitário com botão "Copiar SQL Completo".

## 3. Permissões (mecanismo central, aplicado hoje só no Comercial)

Dois níveis independentes, ambos configurados em Credenciamento → aba do
colaborador → "Permissões por Submódulo":

- **Visibilidade** — `podeVerSubmodulo(projeto, slug)`. Decide se o item
  aparece no menu lateral.
- **Gravação** — `podeEscreverSubmodulo(projeto, slug)`. Decide se a UI de
  criar/editar/excluir/importar/exportar aparece dentro do submódulo. Não
  existia até ago/2026 — antes só havia o flag global `isReadOnly()`.

Ambas as funções vivem em `index.html` e consultam a mesma estrutura em
memória `CU_PERMISSOES_SUBMODULO`, carregada de duas tabelas:

- `cda_permissoes_catalogo` — lista fixa de submódulos por projeto (a fonte
  da verdade de "quais submódulos existem"). **Todo módulo deve terminar com
  um submódulo de slug relacionado a Tutorial, sempre por último em `ordem`.**
- `cda_equipe_permissoes` — nível (`desabilitado` / `leitura` /
  `leitura_escrita`) por colaborador × submódulo.

**Regra de fallback (rede de segurança) — importante para não travar acesso
por esquecimento:**
- Projeto sem *nenhuma* linha configurada para o colaborador → tudo visível
  e gravável (comportamento pré-permissões, preservado).
- Projeto *com* linhas configuradas, mas faltando a linha de um submódulo
  específico (ex: um submódulo novo foi criado depois) → esse submódulo
  específico fica **negado** por padrão. É por isso que, ao criar um
  submódulo novo num projeto que colaboradores já têm configurado, é preciso
  rodar um INSERT de seed dando `leitura_escrita` para quem já tinha alguma
  config naquele projeto — feito manualmente ao adicionar os Tutoriais de
  Financeiro/Estoque em ago/2026 (ver `cda_equipe_permissoes`).

**Padrão de implementação em cada submódulo:** `opts.editavel` (boolean,
default `true` para retrocompatibilidade). O hub calcula o valor certo em
`navigateCRM()` e passa para a função de montagem. Dentro do módulo, todo
elemento de gravação — inclusive Importar/Exportar XLSX — é condicionado a
essa flag, tanto na renderização (`(editavel ? '<button>...' : '')`) quanto
no listener (`if (editavel) host.querySelector(...).addEventListener(...)`).

**Marketing é exceção deliberada:** usa um sistema de permissão por
papel/cargo (`RC[cu.role]`) muito mais antigo, que não consulta
`podeVerSubmodulo`/`podeEscreverSubmodulo`. Não foi unificado porque o
módulo Marketing atual (na verdade um roadmap de pendências gerais da
empresa, não um sistema de marketing de verdade) será substituído por outro
módulo ainda a ser desenhado — não vale investir em unificar uma arquitetura
que vai ser descartada.

## 4. Convenções de schema não óbvias (Comercial)

| Campo | Armadilha |
|---|---|
| `clientes.situacao_legado_desativado` | O nome real da coluna no banco. **Não existe** coluna `situacao` (apesar do texto "Situação" na UI e do nome usado em variáveis JS). Causou um bug real (erro 401/"could not find column" ao salvar cliente) até ser corrigido em `CDA_CLIENTE_MAP` — qualquer novo mapeamento de cliente precisa usar o nome real da coluna. |
| `clientes.tipo_comercial` | Convenção de valores: `null`/vazio = já convertido (comprou), `'lead_b2c'` = em prospecção, `'canal_b2b'` = revenda/atacado (excluído do Pipeline B2C e da Segmentação), `'artista'`/`'imprensa'` = outros. |
| `compras.produto` vs `compras.produto_id` | `produto` é texto solto da importação, frequentemente **vazio** em registros importados do Bling. `produto_id` (FK para `produtos`) é a fonte confiável. Toda UI que mostra nome de produto deve resolver primeiro por `produto_id`, caindo no texto solto só como último recurso — bug real corrigido no Pipeline B2C em ago/2026 (só tinha o fallback, nunca tentava o join). |
| `cda_parametros_segmentacao.valor_gold` | Faixa intermediária entre Premium e VIP. No modo Automático é sempre a média exata dos outros dois (recalculado pela função `cda_executar_recalculo_valores`); no modo Manual é editável livremente pelo usuário (não travado à média, apesar do nome sugerir isso — decisão explícita do usuário). |
| `cda_status_crm` | Tabela genérica de "rótulos com cor" reaproveitada para dois `tipo` diferentes: `'segmentacao'` (Lead/Ativo/Em Risco/Premium/Gold/VIP...) e `'pipeline_resultado'` (resultados de cada etapa do Pipeline). Cuidado ao filtrar — sempre incluir o `tipo` na query. |
| Importação de compras cria produto automaticamente | Se o produto da planilha não bate com nenhum cadastro, `cda-modulo-compras.js` cria um registro em `produtos` na hora (classificando tipo de peça pelo nome via `cdaClassificarTipoPeca`), para não perder o vínculo `produto_id`. Pode gerar duplicatas de nome se a grafia variar entre importações — não há dedupe automático hoje. |
| Importação de planilha (Financeiro) — colunas invertidas | Na planilha de origem (Bling/Loja Integrada), a coluna **"Vendedor"** é interpretada como o **Canal de Venda** de fato; a coluna **"Canal de Venda"** da planilha vira `origem_dados` (metadado de proveniência, não o canal real). "Vendedor" em branco cai no canal padrão "Vendas sem vendedor". Terminologia da planilha de origem não bate com a terminologia interna — fonte comum de confusão ao auditar uma importação. |
| `prestacoes.saldo_anterior` | Propaga automaticamente do saldo da prestação anterior fechada do mesmo Collab (positivo = credor, negativo = devedor) — é um valor calculado/copiado, não editável às cegas; UI trava edição quando `status_prest === 'finalizado'`. |
| `canais.sem_frete` | Flag por canal que remove o frete do cálculo de Líquido na Prestação de Contas daquele canal — não é global, é por canal individual. |

## 5. Decisões de negócio (o "porquê", não só o "como")

- **Diversos (~21% da receita) usa "Opção A"** — participação percentual
  sempre calculada com todos os canais somados, para estabilidade
  estatística; quantidade estimada usa o preço médio real por tipo de peça
  (não o campo de quantidade, que é pouco confiável nesses registros).
- **Private Label é excluído de toda análise de Estoque/Vendas** — é
  atacado/revenda, distorceria os números de venda direta ao consumidor.
- **Toda movimentação de etapa no Pipeline B2C exige confirmação com
  resultado** — arrastar um card não move direto; existe um modal
  intermediário. Decisão para garantir que todo avanço de etapa fique com
  motivo registrado no histórico de interações, não só a data.
- **Campanhas recalculam o público toda vez que "Adicionar público" é
  clicado** — não é uma lista congelada no momento da criação da campanha.
  Evita trabalho manual de reconciliar quem entrou depois, mas também
  significa que quem já foi adicionado antes precisa ser filtrado
  explicitamente para não duplicar (verificado por `cliente_id` já existente
  com aquela `campanha_id`).
- **Prestação de Contas é agrupada por Collab/Artista, não por canal
  individual** — se um artista vende por loja própria e por revenda, as duas
  entram na mesma prestação (uma seção por canal dentro dela), porque o
  acerto financeiro é feito com a pessoa, não com o canal isoladamente.
- **Líquido = Bruto − Desconto + Frete**, com frete zerado quando o canal
  tem a flag `sem_frete` — regra fixa usada em toda prestação, não
  configurável por prestação individual (só por canal).
- **Estoque/Vendas exclui Private Label e canais B2B da análise B2C** —
  mesma lógica de exclusão do Comercial, aplicada de forma consistente em
  todo relatório de vendas por tipo de peça/canal.

## 7. Tutorial in-app é multi-módulo desde ago/2026

`cda-modulo-tutorial.js` tem um único array `CDA_TUTORIAL_CONTEUDO`
compartilhado entre Comercial e Financeiro — cada seção carrega uma tag
`modulos: ['comercial', 'financeiro']` (ou só um dos dois) e a função
`montarModuloTutorial(containerId, {modulo: '...'})` filtra o que aparece
(nav, corpo, exportação em Word) por esse valor. Seções de cadastro
compartilhado (Clientes, Compras, Produtos, Segmentação) aparecem nos dois
módulos; o resto é específico. **Ao adicionar uma seção nova, sempre incluir
a tag `modulos` — sem ela o filtro quebra (`.indexOf` em `undefined`).**

## 6. Índice de decisões por data (para achar contexto de uma mudança específica)

- **jul–ago/2026** — Consolidação `comercial.html`/`financeiro.html` →
  `index.html` único; Pipeline B2C (kanban + confirmação de movimentação);
  Segmentação com filtros combináveis; imports históricos do Bling
  (2022–2024).
- **ago/2026** — Módulo Estoque (sales-by-piece-type, planejamento de
  compras); faixa Gold na Segmentação; permissões granulares por submódulo
  (visibilidade + gravação) aplicadas no Comercial; marcação de cliente como
  Canal B2B direto do Pipeline; edição real de tarefas (não só criar);
  Tutorial adicionado a todos os módulos como último submódulo; correção do
  bug de nome de produto no Pipeline; correção do bug de coluna `situacao`
  inexistente; Tutorial in-app tornado multi-módulo (Comercial + Financeiro
  compartilhando o mesmo mecanismo, seções tageadas por `modulos`); Prestação
  por Período (consolidação multi-mês) adicionada em `financeiro.html`; duas
  Edge Functions de leitura/patch do GitHub criadas para permitir que sessões
  futuras leiam e editem o repositório sem depender do usuário informar nomes
  de arquivo (`github-listar-arquivos`, `patch-github`).

## 8. Prestação por Período (consolidação multi-mês) — ago/2026

Funções em `financeiro.html`: `abrirModalPeriodo()` → `gerarPrestacaoPeriodo(cvId,
mesIni, mesFim)` → `renderizarPeriodoPDF(d)`. Botão "📅 Prestação por Período"
na tela de Prestações (`rPrestList`).

- **Não persiste nada no banco** — é 100% derivado das prestações mensais já
  gravadas em `prestacoes`, filtradas por `cv_id` (= parceiro_id/Collab).
- **Nunca confia cegamente no `saldo_anterior` gravado** — esse campo só é
  recalculado quando alguém abre a tela daquele mês (`verPrest`), então meses
  importados/nunca abertos podem estar com o valor desatualizado. A função
  recalcula a cadeia inteira (todos os meses do collab, não só o período
  pedido) replicando a fórmula de `calcSaldoAnterior`: `saldoMensal = com +
  saldoAnterior`, encadeando mês a mês e zerando sempre que um mês tiver
  pagamento registrado (`dt_pgto` + `vl_pgto` != 0).
- **Comissão Mensal Final Devida = saldoMensal + outros_descontos** — mas
  `outros_descontos` NÃO entra na cadeia que propaga para o mês seguinte
  (só afeta o total daquele mês específico).
- **Saldo Final do Período** = a Comissão Mensal Final Devida do último mês
  do período (0 se esse último mês já tiver sido pago).
- Tabela "Resumo por Canal" agrupa por Mês Referência + Canal (uma linha por
  seção de cada mês), com totalizador geral no fim — mesmo padrão pedido para
  virar futuramente coluna padrão na prestação mensal (ainda não feito).

## 9. Planejamento Anual (PROJETO 6) — out/2026

Módulo independente migrado do Manus ("Sistema Orçamentário Anual", commit
`d0d1eadc`). Antes era o SM-03 dentro do Financeiro. Arquivo
`cda-modulo-planejamento.js` (funções com prefixo `pa`), chave de projeto
`planejamento_anual` em `PROJETOS` (aparece no Credenciamento).

- **Tabelas `cda_pa_*`** (RLS pela tabela `equipe`, mesmo padrão de
  `cda_orc_*`): `conta` → `subconta` → `centro_custo`;
  `orcamento_previsto` (ano, centro); `realizado_mensal` (ano, mês 1–12,
  centro, `origem` manual/excel/migracao_manus/bling); `provisao` (ano,
  centro — era o "mês 13" no Manus, pode ser negativa);
  `realizado_anual_legado` (anos sem detalhe mensal, ex. 2025);
  `alias_importacao` (nomes alternativos da planilha → centro).
  Exclusão só admin; leitura/gravação para `is_admin` ou projeto
  `planejamento_anual` com `permissao = leitura_escrita`.
- **Views**: `cda_pa_v_hierarquia`, `cda_pa_v_realizado_anual` (mensal ou
  legado), `cda_pa_v_resumo_anual`. **Função** `cda_pa_ultimo_mes_realizado(ano)`
  = primeiro mês sem lançamento − 1.
- **Regras de negócio**: Previsto Mês = Previsto Anual ÷ 12; Saldo Total a
  Realizar = Previsto − (Realizado + Provisão); Saldo Mensal = saldo ÷
  (12 − último mês realizado) — decisão de out/2026, diferente do Manus,
  que usava o mês do calendário; status/cores invertidos entre Receitas e
  Despesas.
- **Importação mensal** (`cda_pa_importar_mes`, transação única no banco):
  aba com "Receita"/"Despesa" no nome; layout Centro|Valor ou
  Vendedor…Total Venda; apelido tem prioridade sobre o nome; subtotais
  (nomes de subconta, "Despesas X") ignorados; valores do mesmo centro
  somados; **se qualquer centro não for encontrado, nada é gravado**; a
  planilha substitui o mês inteiro daquela conta. `cda_pa_limpar_periodo`
  é só admin.
- **Totais de controle da migração** (conferidos centavo a centavo em
  22/10/2026): Previsto 2026 R 1.293.000,00 / D 1.564.500,00; Realizado
  jan–set/2026 R 1.019.152,00 / D 1.157.396,09; Realizado 2025 R
  2.130.998,09 / D 2.144.550,48; Provisão D 7.800,00.
- **No ar (22/10/2026)**: Tabelas Contábeis (+ apelidos), Orçamento Anual,
  Orçamento Realizado (+ importação e limpeza), Provisão Prevista, Previsto
  vs. Realizado (Comparativo Mensal com "Total Meses", Visão Trimestral
  Acumulada, Visão Anual Acumulada, Comparativo de Metas com filtro de
  status) e Tutorial. Sidebar: Planejamento Anual é o 1º projeto; submenu na
  ordem do Manus, sem "Início".
- **Decisões que diferem do Manus**: (1) meses restantes = 12 − último mês
  realizado; (2) Provisão "Auto" grava Previsto − Realizado (no Manus gravava
  o saldo já líquido da provisão, e clicar duas vezes alternava o valor);
  (3) apelidos de importação viraram tabela editável (no Manus eram fixos no
  código). Painéis consideram só cadastros ativos, como no Manus.
- **Orçamento Anual — edição**: Previsto do exercício e Realizado do ano
  anterior editáveis na linha (campos com borda dourada ✏️) e por **Importar
  Excel** (layout Manus: A Tipo · B Subconta · C Centro · D Realizado ano
  anterior · E Previsto; linhas não encontradas ou de tipo diferente são
  ignoradas e listadas). O Realizado do ano anterior só é editável quando
  aquele ano não tem lançamentos mensais (ex.: 2025); o Realizado do
  exercício não é editado aqui — é a soma dos meses e funciona como atalho
  para o Orçamento Realizado (decisão do Cardoso, 22/10/2026).
- **Orçamento Anual — colunas** (22/10/2026, pedido do Cardoso): Realizado
  ano anterior · Previsto · Previsto Mês · Realizado · **Saldo Total sem
  Provisão** (Previsto − Realizado) · **Saldo Total com Provisão** (Previsto −
  (Realizado + Provisão)), preenchido **só onde há provisão** (centro com
  provisão ≠ 0, e as subcontas/contas/totais que os contêm; demais em branco).
  O Saldo Mensal a Realizar saiu desta tela (segue
  nos painéis e na Provisão). Layout compacto (`.pa-compacta`).
- **Comparativo Mensal** (23/10/2026, regra do Cardoso): **sempre parte do
  último Orçamento Realizado lançado, mesmo parcial**. Coluna **Total
  Realizado** = Realizado acumulado (jan até o último mês realizado) +
  Provisão Prevista (substitui "Saldo Total a Real."); **Saldo Mensal a
  Real.** = (Previsto Ano − Total Realizado) ÷ (12 − último mês realizado).
  Essas duas colunas não mudam com o mês filtrado; o filtro de mês vale só
  para Previsto Mês, Realizado, Variação e Status.
- **Visão Trimestral Acumulada** (23/10/2026, pedido do Cardoso): cartões
  "Total Receitas / Despesas / Resultado **até o nºT**" — Previsto = Prev.
  Mês × meses até o fim do trimestre; Realizado = jan até o fim do
  trimestre. Colunas: Prev. Ano · Prev. Mês · 3 meses · **Prev. Tri** (Prev. Mês ×
  3) · **Total Trimestral** (soma dos 3 meses; verde/vermelho vs Prev. Tri) · **Total Real. até o nºT** (jan até o fim do
  trimestre) · **Média Mensal Realizada Acum.** = Total Real. até o nºT ÷
  mín(3 × n, último mês realizado) — ex.: 4ºT com outubro lançado ÷ 10;
  vermelho quando Receitas abaixo ou Despesas acima do Prev. Mês. Saíram
  Provisão Prev., Saldo Total a Real. e Saldo Mensal a Real. Tabela sem "R$"
  nas células (classe `.pa-estreita`) para caber em telas de 1366 px.
- **Rótulo** (23/10/2026): no Comparativo Mensal e na Visão Anual a coluna
  "Saldo Mensal a Real." passou a se chamar **Saldo Mensal Anual pendente a
  Real.** (mesmo cálculo).
- **Visão Anual Acumulada — colunas** (23/10/2026): Prev. Anual · Total Real. ·
  Provisão Prev. · **Total Real. com Prov.** (Total Real. + Provisão) · % Exec.
  (Total Real. ÷ Prev. Anual, sem provisão) · Saldo Total a Real. · Saldo
  Mensal Anual pendente a Real. Tabela compacta sem "R$" nas células.
- **Análises Estratégicas** (grupo novo no menu, 23/10/2026) —
  **Estrutura de Custos Fixos**: fixos + financeiros medidos sobre a
  **receita total** (não por canal), em % da Receita Prevista e da Receita
  Realizada (jan até o último mês), com Ref. Mercado % e Meta Interna %
  editáveis (`cda_pa_meta_estrutura`, por ano; ano sem metas herda o anterior).
  Cartões: Receita, Margem de contribuição (100% − variáveis), Fixos +
  financeiros vs metas, **Fechamento das metas** (margem − soma das metas) e
  teto de fixos para o lucro desejado. Status: OK ≤ meta · Atenção até +2 p.p.
  · Crítico acima. Metas 2026 (Cardoso): Pessoal mercado 18 / meta 15;
  Administrativas 10/10; Marketing 7,5/7,5; Financeiras 5/5.
  Abertura por **centro de custo** (23/10/2026): % do ano anterior (histórico
  próprio), Var. p.p. (tooltip com variação em R$ no ritmo anual), Mercado R$ e
  Meta R$ (= % × Receita Prevista), **Previsto − Meta** (quanto cortar do
  orçado) e meta/mercado opcionais por centro (chave `cc:<id>`). Status do
  centro: com meta → OK / Atenção (+2 p.p.) / Fora de controle; sem meta → vs
  ano anterior: +0,5 p.p. Atenção, +1 p.p. Fora de controle. Botão "Só fora de
  controle". Linha de info mostra Ocupação (aluguel+condomínio+IPTU+energia)
  vs mercado 6–10%.
- **Natureza das despesas** (`natureza` em subconta e centro; SQL
  `planejamento_anual_04_estrutura_custos.sql`): variável · fixa · financeira.
  Subconta = padrão, centro = exceção (null herda). Pré-classificação:
  Produção Varejo/Atacado, Montagem Coleções, Comerciais e Shows Grande Porte
  variáveis; demais fixas; "Financeiras - Bancos/Empréstimos" (Comerciais) e
  "Financeiras - Tarifas" (Administrativas) financeiras; "Market Place -
  Repasse" e "Anúncios - Propaganda e publicidade" (Marketing) variáveis
  (Anúncios: decisão do Cardoso, 23/10/2026). Editável na Tabela Contábil.
- **Valor vigente (reprevisão)** (23/10/2026, `cda_pa_valor_vigente`, SQL
  `planejamento_anual_05_vigente_vinculos.sql`): coluna **Vigente** na Tabela
  Contábil, por centro, com histórico (início mês/ano, valor, motivo, quem).
  Tipo pela natureza: fixa/financeira e receita recorrente = R$/mês; despesa
  variável = % da receita vinculada. Vale o registro mais recente com início ≤
  mês atual; registros futuros aparecem como "futuro". Sem cadastro = média dos
  últimos 3 meses. O Orçado nunca é alterado. Carga: Terceiros – Gerencial
  R$ 6.500/mês desde out/2026 (negociação interna).
- **Margem por Canal** (Análises Estratégicas, 23/10/2026): para cada canal
  (subconta de receita ativa) — receita prevista e margem prevista %, receita
  realizada, custos variáveis rateados, margem R$ e %, Var. p.p., participação
  na margem total, **meta de margem %** editável (`cda_pa_meta_estrutura`,
  chave `canal:<id>`) e status (OK ≥ meta · Atenção até 5 p.p. abaixo · Fora
  de controle; sem meta só acusa margem negativa). Rateio: vínculo do centro >
  vínculo da subconta > todos os canais; % informados ou proporcional à receita
  do canal no período. Rodapé: Margem total − Fixos e financeiros = Resultado
  (confere com Receitas − Despesas). Analítico abre as despesas de cada canal.
  Anúncios: vigente corrigido para 40,85% da receita do **E-commerce** (canal
  vinculado), ≈ R$ 7.000/mês.
- **Margem de contribuição de referência da empresa** (24/10/2026): parâmetro
  editável na Margem por Canal — Ref. mercado % e Meta interna %
  (`cda_pa_meta_estrutura`, chave `mc_empresa`, por ano, herda o anterior).
  Cartão e linha de total comparam a margem realizada com a meta (ou, sem
  meta, com o mercado): OK · Atenção até 5 p.p. abaixo · Fora de controle.
  Carga 2026: mercado 40% (ponto médio da faixa estimada 35–45% para
  moda/merch com lucro de 5–10%; estimativa, não estatística publicada).
  Cartões da Margem por Canal (24/10/2026, pedido do Cardoso): Vendas
  (realizado × previsto proporcional) → Custos variáveis (realizado × ideal =
  100% − referência; excesso em R$) → Margem (realizada × ideal mercado e
  meta; falta em R$) → Resultado (realizado × com a margem ideal). Saíram os
  cartões "Maior/Menor margem %".
- **Referências da empresa na Estrutura de Custos Fixos** (24/10/2026): caixa
  com Margem de contribuição (mercado/meta, chave `mc_empresa`, a mesma da
  Margem por Canal) e **Custos fixos + financeiros** (mercado/meta, chave
  `fixo_empresa`). Carga 2026: fixos mercado 30% (ponto médio da faixa
  estimada 25–35% para moda/merch com lucro de 5–10%). Cartões: Margem
  (realizada × mercado × meta), Fixos (realizado e vigente × mercado × meta,
  em % e R$), **Lucro = margem − fixos** (hoje · nas referências de mercado ·
  nas metas). Total da tabela usa a régua de fixos da empresa; a caixa avisa
  se a soma das metas por linha passar da meta total.
- **Matriz de meta perseguida** (24/10/2026, SQL
  `planejamento_anual_06_meta_perseguida.sql`): `cda_pa_meta_estrutura` ganhou
  `valor_mensal` e `fonte`. Por centro (`cc:<id>`): Mercado % (com fonte) e
  **Meta perseguida R$/mês** (digita R$ ou %, o outro é calculado sobre a
  receita base mensal). Subconta e total = soma, congelados ("provisório"
  enquanto a subconta não for aberta por centro). Receita base = realizada +
  `receita_mes_aberto` (receita hipotética do mês sem receita lançada; 2026:
  out = R$ 100.000). Status: vigente × meta (OK · Atenção até +10% · Fora).
  Pessoal **finalizado** com o Cardoso (mercado / meta R$/mês): Terceiros –
  Gerencial 5% / 6.500; Pró-labore 5% / 6.000; CLT 4% / 3.712,17; Encargos 1% / 607,01;
  Vale transporte 1% / 841,80; Rescisão 0% / 0 → Pessoal 16% / 17.660,98
  (15,78%). Apelido "Vale transporte → Salários CLT" (herdado do Manus)
  apagado em 24/10: VT de jan–out está dentro do CLT; reimportar os meses
  para separar.
- **Pendente (decidido em 24/10/2026):** ao final da estruturação, congelar
  o Mercado % e permitir a troca só ao administrador.
- **Aluguel separado: matriz × lojas** (24/10/2026): nova subconta e centro
  **"Aluguel - Espaços em Lojas"** (Despesas, natureza variável, vínculo →
  REVENDAS; lojas Bafu e Trama). Realizado jan–out/2026 separado a partir da
  planilha do Cardoso: matriz R$ 1.823,07/mês (aluguel + garagem, fixo);
  lojas 900,00 (jan, fev, abr, jul), 1.758,00 (mar), 2.897,98 (mai), 3.191,30
  (ago), 1.880,65 (jun, set, out). Totais de jan–set inalterados; outubro
  gravado conforme a planilha (+R$ 2.473,72), será sobreposto na importação
  do fechamento. Vigentes: matriz R$ 1.823,07/mês (out/26); lojas 8,19% da
  receita de Revendas (≈ R$ 1.880,65/mês, desde jun/26). Atenção: reimportar
  meses já separados exige a linha "Aluguel - Espaços em Lojas" na planilha.
- **Três réguas** (24/10/2026, pedido do Cardoso): a Estrutura de Custos
  mostra, por centro/subconta/total, **Mercado (ideal)** % · R$/mês →
  **Atual** (vigente) R$/mês · % → **A perseguir** R$/mês · %, mais Atual −
  A perseguir e A perseguir − Mercado. Previsto anual, realizado e média
  mensal ficam no botão "Mostrar estatísticas" (`paEstado.verEstat`).
  **Administrativas definida**: a perseguir = Previsto 2026 ÷ 12 (Previsto
  revisado pelo Cardoso: Aluguel 22.000, Condomínio 33.000, Contábeis 16.000,
  Transporte 12.000, IPTU 11.500, TI Compra 2.000, Limpeza 7.000, Internet
  1.200, Taxas 300; Aluguel - Espaços em Lojas 18.000); mercado 8% (Aluguel
  1,6 · Condomínio 2,0 · Contábeis 1,0 · TI Licenças 0,7 · Energia 0,9 · IPTU
  0,5 · Transporte 0,3 · Limpeza 0,3 · Locação 0,2 · Telefonia 0,15 · Internet
  0,15 · TI Compra 0,1 · Material 0,1 · demais 0). Manutenção de veículos
  mantida (tem realizado 2025).
- **Ajustes de 24/10/2026 (Administrativas, pedido do Cardoso):** jul/26 —
  R$ 1.600 movidos de TI Licenças para TI Compra de software; jul–set/26 —
  3 × R$ 1.139,05 de IPTU que estavam em Abertura Telas (apelido "Produção
  Varejo - Montagem Coleções") movidos para Predial - IPTU (totais mensais
  conferidos). Mercado: Transporte 0,30% → 0,50%; Energia 0,90% → 0,70%.
  **Plano de ação** (`cda_pa_plano_acao`, SQL 07): histórico em texto livre por
  centro (metas intermediárias, ações); anotações não se editam; exclusão só
  admin. Notas iniciais: Condomínio (repassar 1 de 5 salas a R$ 554,80 →
  R$ 2.219,20) e as metas intermediárias de Pessoal.
- **Nova matriz da Estrutura de Custos Fixos** (24/10/2026, Cardoso): colunas
  Orçado Mês (Ano Exerc. ÷ 12) · Mercado (ideal) % e R$/mês · **Realizado Média
  Ano** (realizado jan–último mês ÷ nº de meses) · **Realizado Mensal
  Consolidado** (valor vigente cadastrado com data e motivo) · **Meta mensal de
  redução** (Base − Mercado) · **Plano de ação** (📝 histórico) · Status.
  Base de comparação = Consolidado quando cadastrado (prevalece), senão Média
  Ano; status Dentro / Atenção (até 10% acima) / Acima. Saíram a média de 3
  meses e os campos "A perseguir". Subconta e total: soma (congelada); na
  subconta, o Consolidado mostra a soma das bases dos centros.
  24/10 (Cardoso): nova ordem — Orçado Mês · Realizado Mês (Média jan–último
  mês; antes "Realizado Média Ano") · Realizado Mensal Consolidado · Mercado
  (ideal, R$/mês e % em linhas separadas) · Meta mensal de redução · Plano de
  ação · Status.
  Depois: Status logo após a Meta mensal de redução e Plano de ação por último.
  Filtro Centro de Custo: na Estrutura só centros fixos/financeiros de despesa;
  na Margem por Canal só centros de receita e despesas variáveis. A lista de
  Subconta segue a mesma regra (só subcontas com algum centro da natureza).
  Linha "Financeiras" com filtro: soma só os centros da seleção (antes somava
  também Bancos/Empréstimos de Comerciais ao filtrar Administrativas).
  Mercado: Compra Ativos 0,20%; Carro, Manutenção de veículos e Taxas
  Governamentais 0% (Cardoso, 24/10) → Administrativas 8,20%.
  25/10 (Cardoso): "Financeiras - Tarifas bancárias + IOF + Juros" (cc 39)
  natureza financeira → fixa (independe das vendas); Mercado 0,10%. Backup:
  natureza anterior = 'financeira'. "Bancos/Empréstimos" (cc 30017, Comerciais)
  = só parcelas de empréstimo → natureza financeira → variável (decisão do
  Cardoso, 25/10: ligado às despesas comerciais). Backup: natureza anterior =
  'financeira'. Sem vínculo → rateado em todos os canais pela receita.
  Carro (cc 44) Mercado 0,25%.
  25/10 (Cardoso): SEM CATEGORIA 2026 reclassificado (cc 450003; antes: jan
  763,52 · fev 296,52 · mai 390,10 · jul 250,00 · ago 157,86 · set 819,00 · out
  48,89) → jan: Eventos Alim.+Estadia 356,13, Escritório Material 232,37,
  Comissões Vendedores 175,00; fev: Escritório Material 232,37; mai: Abertura
  Telas 390,10; jul: Comissões Vendedores 250,00; ago: VJ - Embalagens 157,86;
  set: Eventos Transp. Aéreo/Rod. 819,00; out: Eventos Alim.+Estadia 48,89.
  Depois: fev 64,15 → VJ - Matéria Prima - Tecidos; jan 0,02 → Eventos Alim.+
  Estadia. SEM CATEGORIA 2026 zerado.
  25/10 (Cardoso): Marketing fixo — Mercado Agências 2,2% e Brindes 0,3% (total
  2,5%). Anúncios segue variável (Margem por Canal).
  25/10: **Mercado % congelado** — só o administrador edita (centros, margem
  de contribuição e alvo de custos fixos, na Estrutura e na Margem por Canal);
  demais usuários veem o valor com 🔒. Trava no banco: SQL 08 (trigger
  cda_pa_trava_mercado).
  25/10: **Painel Resultado anual (📊)** e **Referências (⚙)** na Estrutura e na
  Margem por Canal — saem os cartões e a faixa de parâmetros; fica uma linha
  "Base: jan–out · Receita base R$/mês" com selo de mudanças. Painel em cascata
  (Receita → Variáveis → Margem → Fixos → Lucro) × Realizado / Mercado / Orçado,
  com explicação de cada linha, distância ao lucro de mercado e ponto de
  equilíbrio. Margem calculada sobre a mesma receita base (corrige a margem
  dos cartões antigos, que usava receita sem o mês hipotético e despesas com
  ele). Subconta sem valores (SEM CATEGORIA zerada) não aparece.
  25/10: Resultado anual — colunas Orçado · Realizado · Mercado (ideal, com a
  receita base) · Diferença Mercado × Realizado (meta a perseguir: ↓ reduzir
  custos / ↑ aumentar margem e lucro, em R$ e p.p.).
  25/10 (Cardoso): VT 2026 separado do CLT (cc 54 → cc 53), jan–out: 349,20 ·
  288,00 · 999,40 · 1.022,20 · 315,00 · 1.414,60 · 938,40 · 841,80 · 856,80 ·
  856,80 (total 7.882,20). Totais mensais CLT+VT conferidos (inalterados).
  25/10 (Cardoso) — **Metodologia das despesas variáveis**: % sobre a receita
  dos canais vinculados; colunas Orçado % · Realizado % (meses com receita
  fechada) · Consolidado % · Mercado % · Meta de redução (p.p. e R$) · Status ·
  Plano de ação. Marketing variável: Anúncios Mercado 25% do E-commerce (ROAS
  4); Market Place - Repasse ao Parceiro = 70% da venda do Market Place
  (Mercado e consolidado 70%; Ciclo retém 30%). VT consolidado 856,80 desde
  set/26.
  26/10 (Cardoso) — **Análises Estratégicas dividida em Receitas e Despesas.**
  Receitas: **Mix de Vendas e Custo Ideal** (canais com Tipo Direta/Atacado-B2B,
  orçado × meses/12 e realizado do período só com meses de receita fechada,
  Part., Orçado Mês, Realizado Mês, Saldo Mês (Real − Orç), Meta Mês até Fim
  Exerc. = (orçamento anual − realizado) ÷ meses restantes; bloco do custo ideal
  da Produção = Part. direta × 25% + Part. atacado × 50%, padrão "keystone").
  Revendas = venda direta (comissionadas). SQL 09: cda_pa_subconta.tipo_venda
  e referências custo_ideal_direta/atacado (em ⚙ Referências, admin).
  Despesas: Estrutura de Custos Fixos · **Estrutura de Custos Variáveis** (mesmo
  layout e cálculos dos fixos; Produção VJ+AT somada por tipo de custo, Mercado
  🔗 = custo ideal do Mix distribuído pelo peso atual; consolidados em % de
  canal convertidos em R$ pela receita média dos canais vinculados; grupo/total
  com Mercado "parcial" não mostram redução/status) · Margem por Canal.
  Ajustes 26/10: Part. realizada em verde/vermelho contra a orçada; custo ideal
  da venda direta = 30% (meta da Ciclo; setor ≈ 25%); colunas "No orçamento —
  o que planejamos" e "No realizado — o que aconteceu".
  Orçamento 2026 da Produção ajustado ao custo ideal do mix orçado (36,96% →
  R$ 530.800, −R$ 5.800), corte só em Tecidos e Fábricas (Cardoso, 26/10).
  Backup (antes → depois): VJ Tecidos 180.000 → 176.974 · AT Tecidos 40.000 →
  39.328 · VJ Fábricas 100.000 → 98.319 · AT Fábricas 25.000 → 24.579.
  **Saldo de Compras de Produção** (Receitas — provisório no menu, 26/10): resumo do Mix; teto ideal
  de produção = custo ideal × receita do ano em dois cenários (pelo orçamento:
  realizado + orçado dos meses restantes; pelo ritmo atual: realizado + média
  mensal × meses restantes); Saldo pelo ideal = teto − realizado − Provisões;
  Saldo pelo orçamento = orçado − realizado − Provisões; Pode comprar = o menor
  dos dois, e por mês restante; por tipo de custo (VJ + AT), teto distribuído
  pelo peso atual no realizado.
  Comissões Vendedores (26/10): vínculo = Feiras e Bazares, Shows, E-commerce,
  Vendas sem Vendedor (provisório — o correto são só os centros E-COMMERCE SAC e
  REVENDA CICLO - SHOWROOM / SAC além de Shows e Feiras; o vínculo ainda não
  aceita centro de receita). Acordo: diária de R$ 300 por evento (comissão +
  transporte + alimentação). Meta Cardoso: diária R$ 250 → Mercado 4,07% da
  receita total; plano de ação com regra de escala (R$ 2.500 de venda/vendedor).
  Comissões Revendas (27/10): consignação nas lojas parceiras; comissão real ≈ 30%
  da venda de Revendas (realizado menor por comissões atrasadas não lançadas).
  Mercado 6,15% da receita total (= 30% de Revendas); consolidado 30% (percentual,
  desde jan/26).
  Mercado Comissões Revendas → 25% de Revendas = 5,13% da receita total (meta
  da Ciclo; antes 30% = 6,15%).
  Consolidado Comissões Revendas → 22,65% (antes 30% → 25%): cadastro de Canais — Circo
  Voador 20%, Bafu 31,03%, Hotel Jo & Joe 30%, Showroom/SAC 5%, Longboard 20%,
  Norte 0% (operação específica); ponderada jan–set 22,65% (27/10).
  Provisão Comissões Revendas 2026 = R$ 9.000 (comissão atrasada Circo Voador abr–set;
  antes 0,00).
  Provisão Comissões Artistas Collabs 2026 = R$ 25.000 (royalties pendentes jan–set;
  antes 0,00) — Cardoso 27/10.
  Comissões Artistas Collabs (27/10): inclui casa de show (E-com Circo Voador) —
  é venda via e-commerce. Mercado = meta 15% da venda dos canais de artista =
  4,20% da receita total (praticado ≈ 20%). Consolidado R$ 6.554,78/mês (valor:
  lançado jan–set + R$ 25 mil pendentes ÷ 9).
  27/10 (Cardoso): **Eventos - Hospedagem** criado (cc 510005, Comerciais,
  variável, mesmos vínculos de 30013). 2026 movido de "Eventos - Alimentação +
  Estadia" (cc 30013, renomeado **Eventos - Alimentação**; alias de importação do
  nome antigo → 30013): jan 1.150,00 (hotel Salvador, feira Rosembaum) · abr
  1.227,33 (Hotel Erik Manaus) · mai 1.823,75 (Booking 564,00 + Gran Hotel
  1.015,75 + hotel Gilsons Natal 244,00) · jul 347,65 (Mar Hotel 139,65 + Ibis
  208,00) · ago 139,65 (Mar Hotel 2/2). Total 4.688,38. Valores antes em 30013:
  jan 5.163,01 · abr 2.037,82 · mai 4.502,24 · jul 3.410,43 · ago 624,48.
  Orçado 2026 separado: Eventos - Alimentação 25.000 → 21.000; Eventos -
  Hospedagem 4.000 (novo). Mercado: Alimentação 0,81% (R$ 50 por vendedor/evento);
  Hospedagem 0,84% (até 3% da venda do evento da viagem). Plano de ação em
  Alimentação: realizado 2026 distorcido por gastos de cartão sem identificação.
  **Rateio do Uber** (27/10, Cardoso): conta única cai em Eventos - Transporte
  Uber/Outros (cc 30016). Regra: por mês, mín(R$ 500; valor do mês) vai para
  Produção - Transporte (Combustíveis, Uber) (cc 390001, Administrativas); o resto
  fica em Eventos. Aplicado jan–out/26 (4.915 movidos; antes 30016: jan 4.251,59 ·
  fev 1.210,85 · mar 610,96 · abr 414,85 · mai 1.327,80 · jun 3.882,50 · jul
  2.346,82 · ago 3.036,24 · set 3.796,58 · out 1.824,48). Aplicar a cada importação
  até separar na origem. Mercado Eventos Uber 0,66% (R$ 40/vendedor/evento).
  Mercados Eventos: Royalties/Taxas 1,95% · Aéreo 0,84% · Custos Shows 0,56%.
  Registrado também no Tutorial Informativo (Fixos e Variáveis).
  Comerciais fechado (27/10): Bancos/Empréstimos 5,00% · Fretes e Seguros 1,60% ·
  Devoluções 0,30% (metas do Cardoso).
  Variáveis completos (27/10): Montagem Coleções 2,50% (Telas 1,10 · Designer 0,60 ·
  Foto 0,40 · Pilotagem 0,20 · Modelos 0,15 · Locação 0,05); Aluguel - Espaços em
  Lojas 1,68% (contrato 8,19% de Revendas). Soma do Mercado dos variáveis: 42,63%
  + Produção 36,78% (Mix) = 79,41% da receita.
  Mercado gravado: Impostos 8,36% (Simples; parte parcelada em 60 meses),
  Anúncios 4,05% (= 25% do E-commerce), Repasse Market Place 0,08% (= 70%).
  24/10 (Cardoso): excluído o Consolidado do Aluguel matriz (era igual à Média
  Ano). Backup do registro: cda_pa_valor_vigente id 9, cc 40, 2026/10, valor
  1.823,07, motivo "Aluguel + garagem da matriz (lojas separadas em centro
  próprio)".
- **Grupos do ecossistema e Marca comum** (27/10/2026, SQL
  `planejamento_anual_10_grupos_marca_comum.sql`, aprovado pelo Cardoso):
  - `cda_grupo` (tabela do ECOSSISTEMA, sem prefixo de módulo): tipo
    Receita/Despesa, natureza fixa/variável, nome, ordem. **Só estrutura,
    nenhum %**: valor de grupo = sempre a soma dos centros. Leitura: membros da
    equipe; gravação: admin. 13 grupos de Despesa — fixos: Pessoal, Ocupação
    (Aluguel, Condomínio, Energia, IPTU — inclui showrooms RJ/SP em prédio),
    Administrativas (inclui Tarifas bancárias, Produção - Transporte, Sem
    Categoria), Marketing fixo; variáveis: Produção, Impostos, Comissões,
    Eventos (inclui Shows Grande Porte), Financeiro, Logística e pós-venda,
    Marketing, Desenvolvimento de coleção, Ocupação em parceiros.
  - `cda_pa_centro_custo.grupo_id`: os 76 centros de despesa ligados. Trigger
    `cda_pa_valida_grupo_centro` recusa centro com natureza (própria ou
    herdada) diferente da do grupo.
  - **Mercado % (meta da Ciclo)** e **Marca comum** ficam SÓ no centro
    (`cda_pa_meta_estrutura`, chave `cc:<id>`, colunas `pct_mercado`,
    `pct_marca_comum`, `motivo_diferenca`). Ambos só o admin altera (trigger
    `cda_pa_trava_mercado`). Produção: Marca comum por tipo de custo dividida
    entre VJ e AT pelo peso realizado jan–out.
  - **Marca comum** = marca saudável do mesmo porte, **sem loja própria**
    (vende em feiras, shows, casas de show e lojas parceiras — conceito A).
    Totais aprovados: fixos 28,00% (Pessoal 16,70 · Ocupação 4,50 ·
    Administrativas 4,50 · Marketing fixo 2,30) · variáveis 70,36% (Produção
    35,00 · Impostos 8,36 · Comissões 10,00 · Eventos 4,40 · Financeiro 2,00 ·
    Logística 2,30 · Marketing 4,30 · Desenv. coleção 2,50 · Ocupação em
    parceiros 1,50) → **lucro de referência +1,64%**. Cada ajuste do Cardoso
    tem no Motivo o % proposto antes. Diferença Mercado × Marca ≥ 0,5 p.p.
    exige motivo.
  - **Regra de coerência**: chave `lucro_minimo_marca` = 0% (a referência não
    pode dar prejuízo; subir para 5% quando a Ciclo se aproximar do equilíbrio).
    ⚙ Referências mostra a soma e avisa se ficar abaixo.
  - **Totais antigos removidos** (passam a ser a soma dos centros, função
    `paMercadoSomado`): `sub:8` Marketing 7,5% (meta 3,5) · `sub:10`
    Administrativas 10% (meta 10) · `sub:11` Pessoal 18% (meta 15) ·
    `mc_empresa` 40% · `fixo_empresa` 30% · `financeira` 5% (meta 5). Hoje:
    Mercado fixos 27,05% · variáveis 79,41% → margem 20,59% → lucro da meta
    −6,46% (metas a revisar). Backup: `cda_pa_meta_estrutura_backup_20261027`
    (57 linhas; apagar após validação, ~30 dias).
- **Tela de Grupos** (27/10/2026, subetapa 1.2) em Tabelas Contábeis:
  coluna **Grupo** na Tabela Contábil (só despesas; a lista mostra só grupos
  da mesma natureza do centro; selos "sem grupo" e "⚠ natureza" + aviso no
  topo). Natureza conflitante com o grupo é recusada pelo banco e a tela pede
  para trocar o grupo antes. Card **🧩 Grupos de Despesa — Mercado × Marca
  comum**: grupos recolhíveis com Mercado Σ, Marca comum Σ e Diferença;
  centros com Mercado (🔒; Produção 🔗 = custo ideal do Mix × peso realizado
  do centro), Marca comum (input só admin) e Motivo (editável; selo "motivo
  obrigatório" quando |diferença| ≥ 0,5 p.p. sem texto); totais fixos,
  variáveis e Resultado com lucro mínimo. Admin cria, renomeia, inativa e
  exclui grupo (exclusão só sem centros). Correção junto: `paErro` exibia o
  erro e o chamador exibia de novo "undefined" — agora `paMsgErro` devolve a
  mensagem sem exibir.
- **Impostos por competência + parcelamento** (28/10/2026, Cardoso): jan–set/26
  imposto devido 8,36% × receita ≈ 85,2 mil × pago 30,8 mil (3,0%) → ≈ 54,4 mil
  foram para parcelamento (outubro também; novembro deve voltar a ser pago).
  (1) `cda_pa_valor_vigente` id 18: consolidado **8,36% da receita** em Impostos
  sobre vendas (cc 30018) desde jan/2026 → Estrutura/Comparativo/Resultado usam
  o imposto devido. (2) Centro novo **Impostos - Parcelamento** (cc 510010,
  Comerciais, variável, grupo Financeiro) para as parcelas de impostos
  parcelados (dívida), para não contar o mesmo imposto duas vezes. Pendente:
  Cardoso envia a separação das parcelas já pagas dentro de Impostos (mover mês
  a mês, como o VT); depois, Provisão Prevista do imposto 2026 não pago; e
  valor/prazo do parcelamento para o orçamento 2027.
- **Origem do Realizado — BLING** (29/10/2026, Cardoso): a planilha Excel importada
  no Orçamento Realizado vem do ERP **BLING** — Receitas: **Relatório de Vendas**
  (coluna "Vendedor" = canal; "Total Venda" = valor); Despesas: **Relatório de
  Pagamentos** (1ª coluna = categoria/centro; 2ª = valor). Em breve a planilha será
  substituída por **API direta com o BLING**. Registrado no ℹ️ Tutorial
  Informativo do Orçamento Realizado (`PA_TUT.realizado`), junto com importação,
  apelidos, edição pontual, coluna Origem e Limpar Período. Cardoso decidiu manter
  a tela como está (coluna Origem e edição pontual).
- **Orçamento Realizado — texto do topo** (29/10/2026, Cardoso): só "Último mês
  realizado em <ano>: <mês>" (saíram "Exibindo", nº de lançamentos e a dica de
  edição). Coluna **Origem** = de onde veio o valor do mês: Excel (importação da
  planilha), Manual (digitado na tela ou ajuste feito no banco, ex.: separações
  de VT, Uber, impostos), Manus (migrado do sistema antigo), Bling.
- **Importador — centro com o mesmo nome da subconta** (29/10/2026, migração 16,
  aprovado por Cardoso): ao conferir o Relatório de Pagamentos do BLING de
  29/10/2026, a linha "Aluguel - Espaços em Lojas" (subconta 150003 e centro 510004
  com o mesmo nome) era descartada como cabeçalho — outubro ficaria zerado nesse
  centro. Regra nova em `cda_pa_importar_mes`: na importação de **DESPESAS**, linha
  com o nome exato de um centro de despesa é lançamento, não subtotal. Cabeçalhos
  "Despesas …" do BLING continuam ignorados; receitas sem mudança. Backup da versão
  anterior: `docs/sql/backup/cda_pa_importar_mes_antes_16_2026-10-29.sql`.
  Conferência da planilha (Cardoso confirmou): Predial 330,00 e Espaços em Lojas
  900,00 são os pagos até 29/10 (antes: 1.823,07 e 1.880,65 manuais); TI compra
  205,00 foi somado em TI Licenças (1.202,21); rateio Uber de R$ 500 a refazer
  após a importação.
- **Despesas out/2026 importadas** (29/10/2026 08:39, Cardoso, pelo sistema): BLING
  Relatório de Pagamentos até 29/10 — 41 centros, R$ 106.491,56 (substituiu o mês
  inteiro de Despesas). Em seguida, rateio Uber reaplicado: Eventos Uber (30016)
  1.934,48 → 1.434,48 e Produção - Transporte (390001) 1.061,74 → 1.561,74.
  No fechamento (03/11) o mês será importado de novo e o rateio refeito.
- **Provisão = compromisso assumido e não pago; desvio e execução com provisão**
  (29/10/2026, Cardoso): conceito definido — provisão é compra feita/comissão devida/
  imposto a recolher ainda não pago (ou venda não recebida), mesmo com pagamento em
  meses seguintes; não usar para compras só planejadas. Revisão a cada fechamento
  (tirar o que foi pago, somar novos compromissos). Mudanças:
  · Comparativo de Metas: **% Desvio c/ Prov.** = (Total Real. com Prov. − Prev. Mês ×
    meses realizados) ÷ (Prev. Mês × meses realizados); Status calculado sobre ele.
    Ex. produção Despesas: (1.416.147,31 − 1.352.250) ÷ 1.352.250 = +4,7% (Atenção);
    antes, sem provisão, −6,6% (OK). Topo só "Último mês realizado · Meses
    restantes"; cartões compactos (Prev. / Real. · Proj.).
  · Visão Anual: **% Exec. c/ Prov.** = Total Real. com Prov. ÷ Prev. Anual (antes sem
    provisão) — corrige a decisão anterior do mesmo dia (cada tela com seu cálculo).
  · Provisão Prevista: botões ⚡ Auto / Auto Sub / Auto Conta renomeados para
    **⚡ Bling / Bling Sub / Bling Conta** (lembrete da automação); por decisão de
    Cardoso continuam gravando Previsto − Realizado até a integração.
  · Integração API Bling: nova etapa 7 — provisão = contas a pagar/receber em aberto
    no BLING; escopo Contas a Receber passou a obrigatório (tutorial do Financeiro e
    documento Word v2).
- **Comparativo de Metas — colunas padronizadas com a Visão Anual** (29/10/2026,
  Cardoso): "Real. Acum." → **Total Real.** (soma dos meses realizados, sem provisão);
  nova coluna **Total Real. com Prov.** (Total Real. + Provisão Prev.); "% Exec." →
  **% Exec. c/ Prov.** (cálculo mantido: Total Real. com Prov. ÷ Prev. Ano — na Visão
  Anual o % Exec. continua sem provisão, decisão de Cardoso). Tabela com 11 colunas,
  compacta (`pa-compacta pa-estreita`), com rolagem lateral. Tutorial atualizado.
- **Visão Anual Acumulada — topo e cartões** (29/10/2026, Cardoso): saíram do topo
  "Tabela em R$", "Total Real. com Prov. = …" e "% Executado = …" (estão no ℹ️ Tutorial
  Informativo, `PA_TUT.anual`); fica "Último mês realizado · Meses restantes". Cartões
  compactos (`paKpisPrevReal(tot,null,true)` → `pa-kpis-mini`, Prev./Real.).
- **Visão Trimestral Acumulada — topo e cartões** (29/10/2026, Cardoso): retirada toda
  a linha do topo (último mês, meses restantes, "Tabela em R$", meses exibidos, fórmula
  da Média Mensal) — fórmulas e convenções no ℹ️ Tutorial Informativo
  (`PA_TUT.trimestral`). Cartões mais baixos (classe `pa-kpis-mini`: Prev. e Real. na
  mesma linha, 12px; altura ~64 → 45px).
- **Comparativo Mensal — topo e coluna** (29/10/2026, Cardoso): saiu da linha do
  topo o texto de fórmulas (Variação, Previsto acumulado, Saldo Mensal) — já estão no
  ℹ️ Tutorial Informativo (`PA_TUT.comparativo`); no topo fica "Último mês realizado
  · Meses restantes" (+ aviso "mês sem lançamentos" quando for o caso). Coluna
  "Total Realizado" renomeada para **Total Real + Prov** — cálculo inalterado:
  realizado acumulado até o último mês realizado + Provisão Prevista.
- **Provisão Prevista — Tutorial Informativo** (29/10/2026, Cardoso): as fórmulas
  "Saldo Total = Previsto − (Realizado + Provisão)" e "Auto grava Provisão = Previsto −
  Realizado" saíram da linha do topo e foram para o ℹ️ Tutorial Informativo
  (`PA_TUT.provisao`, com colunas, ⚡ Auto/Auto Sub/Auto Conta, cartões e revisão no
  fechamento). No topo fica só "Último mês realizado em <ano>: <mês> · Meses
  restantes: <n>".
- **Tributos 2026 parcelados — fora da provisão** (31/10/2026, Cardoso): os tributos de mar–out/2026 foram renegociados
  em 60 parcelas (dívida de longo prazo). Cardoso zerou a provisão de "Impostos sobre vendas" (R$ 77.811,96) e acertou as
  provisões de comissões (Artistas/Collabs = saldo das prestações "Enviado", R$ 22.074,37; Revendas zerada) e de produção.
  Novo cadastro `cda_pa_divida_parcelada` (`docs/sql/planejamento_anual_16b_divida_parcelada.sql`) com o registro
  "Tributos 2026 (mar–out) — novo parcelamento" (R$ 77.811,96, 60 parcelas, centro Impostos - Parcelamento; valor negociado,
  parcela e 1º vencimento a informar). A Visão Anual mostra o aviso "Tributos de 2026 parcelados (fora do resultado de
  caixa)" — informativo, fora do saldo e dos cartões: economicamente é custo das vendas de 2026. As parcelas entram mês a
  mês no Realizado/Previsto do centro de parcelamento; a dívida alimentará o orçamento de 2027+.
- **Despesas out/2026 FECHADAS importadas** (31/10/2026 06:18, Cardoso, pelo sistema): BLING Relatório de
  Pagamentos de outubro encerrado — 43 centros, R$ 116.355,41 (substituiu a importação parcial de 29/10, R$ 106.491,56).
  Produção Varejo R$ 33.774,67 · Produção Atacado R$ 9.679,60 · Montagem Coleções R$ 3.379,79. Rateio Uber reaplicado:
  Eventos Uber (30016) 1.934,48 → 1.434,48; Produção - Transporte (390001) 1.061,74 → 1.561,74.
- **Receitas out/2026 — SIMULAÇÃO (31/10/2026 18:4x, Claude a pedido de Cardoso, pela mesma RPC do importador):**
  planilha "SIMULACAO_OUTUBRO_VENDAS.xls" (layout Vendedor / Total Venda), 17 centros, **R$ 100.893,97**. Outubro não
  tinha receita lançada (valor antigo: nenhum). Ajustes só nesta importação, sem apelidos: "REVENDA JO E JOE" →
  REVENDA HOTEL JO & JOE (R$ 1.393,00); "MARKET PLACE - VENDA PRODUTOS TERCEIROS" → Market Place - Vendas Terceiros
  (R$ 17.000,00 — **valor fictício** de Cardoso para completar a previsão do mês). Será substituída pela planilha
  definitiva ao fechar outubro (a importação substitui o mês inteiro). Efeito: outubro passa a contar como mês com
  receita fechada; proporção real de Produção jan–out: Varejo 41,81% (305.144,95 ÷ 729.798,97), Atacado 32,65%
  (127.417,17 ÷ 390.247,00). Setembro: receita no Planejamento (R$ 107.961,61, 22/10), mas o relatório de vendas
  por produto (Prestação + Histórico de Compras) ainda não foi importado no Financeiro.
- **Integração API Bling — projeto** (29/10/2026, Cardoso): o submódulo Financeiro ›
  Importar Planilha Bling será renomeado "Integração API Bling" e centralizará as
  operações com o BLING em 3 telas — 1) Receitas no Período, 2) Despesas no Período
  (ambas → Orçamento Realizado), 3) Receitas no Período / Histórico de Compras
  (→ Prestação de Contas + Histórico de Compras) — com API como principal e Excel
  como contingência. Registrado no ℹ️ Tutorial Informativo do submódulo
  (07/12/2026: receitas e despesas centralizadas em Financeiro › Integração Bling — ver seção 17)
  (`#mo-tut-bling` em financeiro.html), com o levantamento das importações por Excel
  do ecossistema e os dados do aplicativo da API v3 (callback, escopos, segredos
  `BLING_CLIENT_ID`/`BLING_CLIENT_SECRET`, limites). Passo a passo de cadastro no
  documento Word "Integracao-BLING-API-Ciclo-da-Arte.docx". Etapa seguinte:
  Cardoso cadastra o aplicativo; Claude prepara a prévia da reorganização das telas.
- **Orçamento Anual — Tutorial Informativo** (28/10/2026, pente fino): a linha de
  explicações (último mês, fórmulas dos saldos, campos editáveis, realizado =
  soma dos meses) foi para o botão ℹ️ Tutorial Informativo (`PA_TUT.orcamento`);
  no lugar fica "Período do exercício: Janeiro a <último mês> de <ano>".
  Cartões do topo (todas as telas com `paKpi`) mais compactos: padding 9px 14px,
  valor 14,5px (antes 18px), "Previsto R$ …" numa linha só.
- **Brindes / Permutas é DESPESA variável** (28/10/2026, Cardoso; SQL
  `planejamento_anual_15_brindes_despesa.sql`): desfeito o lado de receita criado
  na 2.2 (centro 510009, subconta de receita 150004 e grupo de receita "Brindes /
  Permutas", todos sem valores). Centro de despesa 420008 "Brindes" →
  **"Brindes / Permutas"**, do grupo Marketing fixo para **Marketing (variável)**,
  Mercado 0,30% e Marca comum 0,30% mantidos; apelido "Brindes" → 420008. Canal
  do Financeiro CICLO BRINDES / PERMUTAS (sem valor comercial) → grupo Marketing e
  centro 420008; regras do banco passam a aceitar canal em grupo/centro de
  despesa. Efeito: Mercado fixos 27,05 → 26,75% e variáveis +0,30; Marca comum
  fixos 28,00 → 27,70% e variáveis 70,36 → 70,66% (lucro de referência
  inalterado, +1,64%). Comissões contratado × lançado ignora canal ligado a
  despesa. Mix de receitas continua somando 100%.
- **Marca comum das RECEITAS — mix** (28/10/2026, matriz aprovada pelo Cardoso;
  SQL `planejamento_anual_14_marca_comum_receitas.sql`): `pct_marca_comum` nos 39
  centros de receita (soma 100%). Por grupo: Atacado/Private Label 20 · Shows 12 ·
  Revendas 20 · E-commerce 30 · Feiras 10 · Venda direta 6 · Market Place 2 ·
  Misto/Subsidiadas/Brindes/Inativos 0; no centro, dividida pelo peso realizado
  dentro do grupo. Motivos: Private Label (concentração B2B, risco), Shows Gilsons
  (MODELO CICLO), E-commerce Multimarcas (canal online abaixo do padrão). Quadro
  💰 Grupos de Receita — Mix Ciclo × Marca comum (Tabela de Grupos): Meta Ciclo %
  (participação no orçado), Realizado %, Marca comum (admin edita por centro;
  grupo Σ), Diferença Real − Marca (sem verde/vermelho; dourado ≥ 5 p.p.) e
  Motivo (obrigatório ≥ 5 p.p. no grupo). Valores em R$ ficam no Mix de Vendas.
- **Vínculos — Tutorial Informativo** (28/10/2026, pedido do Cardoso): o texto
  explicativo do quadro 🔗 Vínculos Receita × Despesa saiu da tela e foi para o
  botão ℹ️ Tutorial Informativo na linha do título (`PA_TUT.vinculos`).
- **Tabela Contábil — Natureza nas receitas e cor do Grupo** (28/10/2026, pedido
  do Cardoso): receitas mostram "Receita" (verde) na coluna Natureza (antes
  vazia; receita não tem natureza fixa/variável); seletor de Grupo com texto
  claro e em negrito (`.pa-sel-grupo`) e opções com fundo escuro legível.
- **Texto do Vigente em %** (28/10/2026, pedido do Cardoso): passa a dizer sobre
  qual receita incide — "40,85% da receita de E-COMMERCE" (canais vinculados à
  despesa; até 2 nomes, senão "N canais"; sem vínculo = "da receita total"),
  em vez de "% da receita" (`paBaseVigente`). Vale na Tabela Contábil e no
  histórico do Vigente.
- **Tabela de Grupos — página própria** (28/10/2026, pente fino pedido pelo
  Cardoso): menu Planejamento Anual › **Tabela de Grupos** (`paTabelaGrupos`),
  logo abaixo de Tabelas Contábeis, com os quadros 💰 Grupos de Receita e 🧩
  Grupos de Despesa (antes no fim da Tabela Contábil). A Tabela Contábil ficou
  com a tabela de contas (coluna Grupo para trocar o grupo do centro), Vínculos
  e Apelidos — e carrega mais rápido. Filtros na Tabela de Grupos: Conta
  (Receitas / Despesas mostra só o quadro do tipo), Grupo, Subconta, Centro,
  Buscar (nome do centro ou do grupo; canais do Financeiro listados só os dos
  centros visíveis) e Analítico (grupos abertos, clique fecha) / Sintético (só
  grupos, clique abre). Com filtro, totais "(filtrado)" e sem a linha Resultado.
  Textos explicativos da tela reunidos num único **ℹ️ Tutorial Informativo**
  (`PA_TUT.grupos`: Geral, Receita, Despesa), ao lado do Analítico/Sintético; na
  tela ficam só os avisos que pedem ação (canal sem grupo, motivo obrigatório).
- **Filtros em cascata com preenchimento automático** (28/10/2026, pente fino
  pedido pelo Cardoso; todas as telas com filtro): ao trocar Conta, Grupo ou
  Subconta (`paMudaFiltro`), os filtros de baixo são limpos e, se o seguinte
  ficar com **uma única opção**, ele é preenchido sozinho, em cascata (ex.:
  Receitas + Atacado / Private Label → Subconta e Centro PRIVATE LABEL; grupo
  E-commerce → só a Subconta, porque há vários centros). Só acontece na troca do
  filtro de cima (nunca ao recarregar), para permitir voltar a "Todas". Listas
  calculadas em `paListasFiltro` (respeitam a natureza da tela).
- **Saldo de Compras — % por tipo de custo** (28/10/2026, pedido do Cardoso):
  no bloco 3, abaixo do valor: Orçado ÷ receita orçada; Realizado ÷ receita do
  período (mesma base do bloco 1, vermelho se acima da marca comum) e peso na
  produção. Coluna nova **Ideal Ciclo · Marca comum** (ideal = custo ideal do
  Mix × peso do tipo; marca = soma dos centros VJ + AT). Tutorial atualizado.
  Coluna **Tot. Real. + Prov.** (pedido do Cardoso, 28/10): realizado + provisões
  e o % da receita do período; vermelho ▲ quando passa o Ideal Ciclo (limite de
  compras); em branco sem provisão. Obs.: o % compara com a receita já
  realizada; o "Pode comprar" considera a receita do ano inteiro.
- **Natureza vem só do grupo** (28/10/2026, subetapa 2.3, SQL
  `planejamento_anual_13_natureza_do_grupo.sql`, aprovado pelo Cardoso): centro
  de despesa com grupo tem a natureza do grupo — o trigger
  `cda_pa_valida_grupo_centro` copia a natureza do grupo (trocar o grupo troca a
  natureza; não há mais erro de conflito) e `cda_propaga_natureza_grupo` leva a
  mudança de natureza de um grupo para todos os seus centros. 77/77 centros
  sincronizados (71 herdavam da subconta). Front: `paNaturezaCentro` lê o grupo;
  Tabela Contábil mostra a natureza só para leitura ("do grupo"; na subconta,
  resumo "dos centros" ou "mista"); a coluna Grupo lista todos os grupos de
  despesa com a natureza entre parênteses. Natureza da subconta fica só como
  reserva para centro sem grupo. Conferido: totais de Estrutura Fixos/Variáveis,
  Mercado e Marca comum somados e Resultado idênticos antes e depois. Backup
  `cda_pa_centro_natureza_backup_20261028` (116 linhas; apagar após validação).
- **Separação Impostos × Parcelamento** (28/10/2026, dados do Cardoso): em
  Impostos sobre vendas (cc 30018) ficam só as parcelas integrais (dez/25 paga
  em 21/01 6.850,35 · jan/26 paga em 20/02 9.124,45 · fev/26 paga em 20/04
  6.899,91). Movido para Impostos - Parcelamento (cc 510010): jan 321,40 · fev
  324,92 · mar 327,96 · abr 331,64 · jun 338,20 (parcelamentos parciais
  finalizados) · jul 4.763,37 (sinal do parcelamento consolidado) · ago 733,87
  (parcela 1/60; total 44.032,20). Valores antigos em 30018: jan 7.171,75 · fev
  9.449,37 · mar 327,96 · abr 7.231,55 · jun 338,20 · jul 4.763,37 · ago 733,87
  · set 741,79 (parcela 2/60, movida depois da confirmação; antes em 30018).
  Imposto mar–out/26 não pago vai gerar **parcelamento novo** (Cardoso):
  `cda_pa_provisao` id 80 (cc 30018) **0 → 77.811,96** = 8,36% × receita
  mar–set 830.765,07 (69.451,96) + out hipotético 100.000 × 8,36% (8.360,00);
  atualizar ao fechar outubro. Nos anos seguintes, as parcelas desse
  parcelamento caem em Impostos - Parcelamento (dívida, grupo Financeiro).
  Meta do cc 510010 (Cardoso): Mercado **0,66%** (parcela ≈ 734/mês ÷ receita
  média, obrigatória até 2031) · Marca comum **0%** (motivo: dívida tributária;
  marca saudável não tem parcelamento).
  Apelido de importação "Impostos
  Parcelamento sobre Vendas" (nome do centro no Bling) → cc 510010.
- **Provisão Comissões Artistas** (28/10/2026, Cardoso): `cda_pa_provisao` id 71
  (cc 60001, 2026) de **25.000,00 → 15.559,22** = contratado pelos canais
  (53.175,85) − lançado (37.616,63). Revisar ao fechar outubro.
- **Comissões contratado × lançado** (28/10/2026, subetapa 2.2, SQL
  `planejamento_anual_12_canal_centro_comissao.sql`, aprovado pelo Cardoso):
  `canais.centro_custo_id` (centro de RECEITA onde a venda do canal é lançada;
  40/40 ligados) e `canais.comissao_centro_id` (centro de DESPESA da comissão:
  artista/e-commerce → Comissões Artistas Collabs; revenda → Comissões
  Revendas; Feiras e Bazares 20% → Eventos - Royalties/Taxas de Feiras
  (organizador da feira); Showroom/SAC 5% → Comissões Vendedores; canais sem
  comissão = nulo; 23 com destino). Trigger `cda_valida_canal_centros`.
  Novos: grupo de receita **Canais inativos** (Revenda Cybervolt, E-commerce/Shows
  Jonathan Ferr); subconta de receita **BRINDES / PERMUTAS**; centros SHOWS
  CICLO 360 GRAUS (510006), E-COMMERCE CICLO 360 GRAUS (510007), REVENDAS /
  E-COMMERCES INATIVOS (510008), BRINDES / PERMUTAS (510009). Tianastacia →
  E-commerce Multimarcas. Regras do Cardoso: venda subsidiada (Operacional
  100%) e canal com Comissão em branco = sem direito a comissão.
  **Fórmula** (glossário do Financeiro): Total Venda Bruta = (Qtde × Preço −
  Desconto) + Frete; deduções = Frete + Imposto + Operacional + Royalties
  (estes três × Venda Bruta); Base = Bruta − deduções; Comissão = Base ×
  Comissão %. % efetivo usado no Planejamento = Comissão × (1 − Imposto − Op −
  Royalties) sobre a venda líquida (o frete se anula). Na **Margem por Canal**,
  card **🤝 Comissões — contratado × lançado**: por destino (contratado,
  lançado, Provisão Prevista, diferença; Vendedores e Royalties/Taxas sem
  diferença porque misturam outros custos) e por grupo de receita → centro
  com os canais e o % efetivo. Primeira leitura (28/10): Artistas contratado
  ≈ R$ 53,2 mil × lançado 37,6 mil + provisão 25 mil; Revendas contratado
  ≈ 44,1 mil × lançado 35,4 mil + provisão 9 mil.
- **Grupos de Receita** (28/10/2026, subetapa 2.1, SQL
  `planejamento_anual_11_grupos_receita.sql`, aprovado pelo Cardoso): 10 grupos
  `tipo='Receita'` (sem natureza) por tipo de canal — Atacado / Private Label ·
  Shows de artistas · Revendas (lojas parceiras) · E-commerce · Misto -
  E-Commerce / Shows · Feiras e bazares · Venda direta Ciclo (showroom, SAC,
  Ciclo em Casa, Vendas sem Vendedor) · Vendas Subsidiadas
  (Colaboradores/Parceiros) · Market Place · Brindes / Permutas. 35 centros de
  receita ligados centro a centro (ex.: Revenda Ciclo Showroom/SAC → Venda
  direta Ciclo) e **`canais.grupo_id`** no Financeiro (40 canais ligados;
  ecossistema único). O Financeiro grava canais por upsert só com as suas
  colunas, então `grupo_id` é preservado (igual a `escopo`). Triggers:
  `cda_pa_valida_grupo_centro` (receita só em grupo Receita; despesa só em
  grupo Despesa da mesma natureza) e `cda_valida_grupo_canal` (canal só em
  grupo Receita). Telas: coluna Grupo também nas receitas; filtro Grupo lista
  receita e despesa (receita primeiro); Margem por Canal com grupo de receita
  recorta os canais para os centros do grupo (despesas proporcionais); card
  **💰 Grupos de Receita** em Tabelas Contábeis (centros, canais, realizado,
  participação; admin cria/renomeia/inativa). Participação 2026: Private
  Label 33,9% · Shows 19,6% · Revendas 17,7% · E-commerce 15,8% · Feiras 7,9%
  · Venda direta 4,6% · demais < 1%.
- **Filtro por Grupo** (27/10/2026, pedido do Cardoso): select **Grupo** em
  todos os relatórios com filtro (Tabela Contábil, Orçamento, Realizado,
  Provisão, Previsto vs. Realizado, Estrutura Fixos/Variáveis, Margem por
  Canal, Comparativo de Modelo), entre Conta e Subconta. Lista só grupos de
  despesa ativos com centros compatíveis com a tela; ao escolher, Subconta e
  Centro passam a listar só o que pertence ao grupo. Some quando Conta =
  Receitas. Estado em `paEstado.grupoId`; filtro aplicado em
  `paContasFiltradas`/`paGruposAtivos` (`paNoGrupo`) e nos filtros próprios
  da Estrutura, Margem e Comparativo. Cartões do topo continuam no total geral.
- **Comparativo de Modelo — Ciclo × Mercado** (27/10/2026, subetapa 1.3;
  Análises Estratégicas › Modelo, página `modelo`, função
  `paComparativoModelo`). Abas Despesas Fixas / Variáveis / Globais (as
  três ativas desde 27/10, subetapas 1.4 e 1.5: Globais junta variáveis e fixos
  com Total Global, Margem de contribuição e Resultado operacional nas três
  visões). Usa os mesmos números da
  Estrutura (`paEstruturaCustos(modo,{soDados:true})` devolve os dados sem
  desenhar): Realizado = base (consolidado ou média), Mercado (meta; Produção
  🔗 pelo Mix, VJ+AT por tipo), Marca comum (soma dos centros), agrupados
  pelos grupos do ecossistema. Colunas: Diferença total (Realizado − Marca,
  p.p. e R$/mês) = **Parte do modelo** (Mercado − Marca, com Motivo ⓘ) +
  **A reduzir** (Realizado − Mercado). Total Variáveis e Margem de
  contribuição nas três visões. Popup **💡 Informações importantes** (botão antes do Resultado anual; pedido do Cardoso para limpar a tela): base do período, diferença total, quanto é
  modelo e quanto é a reduzir (líquido, com excesso e folga brutos) e os 5
  maiores valores a reduzir. Filtros da Estrutura + Analítico/Sintético
  (Sintético = só grupos); busca também pelo nome do grupo. Tutorial
  Informativo (`PA_TUT.modelo`). Junto: correção do menu lateral que não
  abria (nome de função repetido, `paAlternarGrupo`).
- **Filtros da Estrutura de Custos Fixos** (24/10/2026): os mesmos da Margem
  por Canal — Ano · Conta · Subconta · Centro de Custo · Buscar ·
  Analítico/Sintético. Recortam as linhas; cartões e total da empresa fixos.
- **Filtro por Centro de Custo** (24/10/2026): depois de Subconta, na Tabela
  Contábil e na Margem por Canal (`paEstado.centroId`, opção `centro` do
  `paFiltroHTML`; lembrado ao recarregar). Margem por Canal ganhou Conta /
  Subconta / Centro / Buscar: Receitas recortam canais (centro de receita =
  canal recortado, despesas proporcionais); Despesas mostram só a despesa
  escolhida dentro de cada canal; totais da empresa fixos. Comissões
  Vendedores vinculada a Revendas, Shows, Feiras e Bazares, Shows Multimarcas
  (24/10, Cardoso: Private Label, E-commerce, Vendas sem Vendedor, Ciclo em
  Casa, Colaboradores e Market Place não pagam comissão de vendedor).
- **Estrutura de Custos com Vigente** (23/10/2026): colunas Previsto e
  Realizado (R$ · % rec.), Var. p.p. vs ano anterior (tooltip com % e R$),
  **Vigente / mês** (cadastrado ou média dos últimos 3 meses *com lançamento*),
  **Vigente % anual** (vigente × 12 ÷ receita prevista — base do Status, que
  passa a olhar para frente), **Projeção** (realizado + vigente × meses
  restantes), Ref. Mercado % (R$ no tooltip), Meta % e Meta R$, Previsto −
  Meta. Alerta **"⚠ mudou?"** quando o último mês importado foge > 20% da
  média dos 3 anteriores; clique abre o cadastro do vigente pré-preenchido.
  Vigente R$ 0 = despesa eventual (ex.: rescisão). Cadastros de 23/10:
  Agências R$ 4.600/mês e Anúncios 6,43% da receita (≈ R$ 7.000/mês) desde
  out/2026; Anúncios vinculado só ao E-commerce; meta Marketing (fixo) 3,5%.
- **Vínculos Receita × Despesa** (`cda_pa_vinculo`): seção no fim da Tabela
  Contábil. Despesa variável → canais (subcontas de receita). Subconta =
  padrão, centro = exceção (vínculos próprios substituem os da subconta);
  sem vínculo = todos os canais; % de rateio opcional (todos preenchidos e
  somando 100%) ou automático pela receita. Carga: Produção Atacado → Private
  Label; Produção Varejo → canais de varejo; Comissões Revendas → Revendas;
  Eventos (5 centros) → Shows, Feiras e Bazares, Shows Multimarcas; Shows
  Grande Porte → Shows; Market Place Repasse → Market Place.
- **Cartões do topo** (23/10/2026): sempre mostram o total geral (Receitas,
  Despesas, Resultado); os filtros Conta/Subconta valem só para a tabela
  (antes o filtro "Despesas", lembrado ao recarregar, zerava Receitas).
- **Tutorial Informativo**: botão ℹ️ na linha de filtros dos 4 painéis
  Previsto vs. Realizado; popup explica cada coluna, finalidade e fórmula
  (conteúdo em `PA_TUT` no módulo — atualizar junto com qualquer mudança de
  cálculo).
- **Status**: Comparativo Mensal OK ≤10% · Atenção 10–30% · Crítico >30%;
  Comparativo de Metas (desvio vs. Previsto Mês × meses até o último
  realizado — mesma regra para todos os centros desde 23/10/2026; Proj.
  Mensal = Saldo ÷ meses restantes) OK
  favorável · Atenção ≤10% · Crítico ≤20% · Intervenção >20% · Sem Dados.
- **🧪 Simulações › Simulação de Compras por Campanha** (31/10/2026, aprovada por Cardoso; módulo
  `cda-modulo-simulacoes.js`, SQL `planejamento_anual_17_simulacao_cenarios.sql`):
  receita da campanha do Calendário Comercial (projeção dos eventos ou meta digitada por grupo, ou total
  de Varejo/Atacado distribuído pelos grupos na proporção da projeção) → compra de Produção Varejo/Atacado
  pela meta de custo (custo ideal do Mix em ⚙ Referências: **venda direta 30% — mantido por Cardoso em
  31/10/2026** · atacado 50%) e pela proporção real do ano (Produção realizada ÷ receita do segmento, meses
  de receita fechada; jan–set: VJ 40,27% · AT 34,10%) − provisão de Produção do segmento = Pendente,
  comparado ao Saldo do orçamento (orçado − realizado − provisão) → cabe / excede / provisão cobre.
  Segmento pelo grupo (`cda_grupo.segmento`). Montagem Coleções só informativa. Blocos: 1) Varejo e
  Atacado; 2) por grupo e canal (meta do canal = meta do grupo pela projeção; % real igual para todos os
  grupos do segmento); 3) comparação de cenários. Tabela nova `cda_pa_sim_cenario` (metas jsonb
  {grupos:{id:valor}} por campanha; nome único na campanha) — sem dados antigos. Valores na publicação
  (provisões de 31/10): Calendário VJ R$ 211.281,73 / AT R$ 28.000 → VJ cabe pela meta e excede ≈ R$ 8,3 mil
  pela proporção real; AT cabe nas duas.
- **Montagem Coleções no grupo Produção (01/11/2026, pedido de Cardoso):** os 6 centros da subconta
  Montagem Coleções (Abertura Telas 27, Fotógrafo/Filmagem 28, Locação Equipamentos 29, Peças Pilotagem 30,
  Designer Gráfico 31, Modelos/Maquiador 32) passaram do grupo 12 "Desenvolvimento de coleção" para o grupo 5
  "Produção" (antes: `grupo_id` 12). O grupo 12 ficou sem centros e foi **desativado** (antes: ativo).
  Metas de Mercado/Marca comum dos centros sem alteração.
- **Montagem Coleções nos cálculos de Produção (01/11/2026, decisão de Cardoso; só código, sem dados):**
  Mix de Vendas, Saldo de Compras de Produção, Estrutura de Custos Variáveis e Simulação por Campanha
  somam Montagem Coleções à Produção (`paEhProducaoTotal`). Ideal da Produção = custo ideal do produto
  pelo Mix (VJ × 30% / AT × 50%) **+ meta de Montagem** (Σ Mercado dos 6 centros = 2,5%). O Mercado
  dos centros VJ/AT continua sendo o custo ideal do produto distribuído pelo peso; cada centro de
  Montagem mantém o seu Mercado. Simulação: linha própria "MC" = meta de receita total × 2,5% (ou ×
  proporção real de Montagem), menos a provisão de Montagem. Jan–set/2026: Produção 40,96% da receita ×
  ideal 39,28% (antes: 38,18% × 36,78%, sem Montagem).
- **Menu reorganizado (02/11/2026, aprovado por Cardoso; só código):** ciclo de gestão em 4 grupos —
  ⚙️ Estrutura (Plano de Contas · Grupos e Segmentos), 🎯 Orçamento (Previsto · Realizado · Provisões),
  📉 Acompanhamento (Previsto × Realizado com abas Mês/Trimestre/Ano acumulado · Metas e Mercado com abas
  Metas/Ciclo × Mercado), 🧭 Análises e Decisões (Receitas e Canais: Mix de Vendas, Margem por Canal ·
  Custos: Estrutura de Custos com abas Fixos/Variáveis · Compras de Produção: Saldo de Compras do Ano,
  Simulação por Campanha) e Tutorial. Antigos nomes: Tabelas Contábeis, Tabela de Grupos, Orçamento Anual,
  Orçamento Realizado, Provisão Prevista, Comparativo Mensal, Visão Trimestral/Anual Acumulada,
  Comparativo de Metas, Comparativo de Modelo, Estrutura de Custos Fixos/Variáveis, grupo Simulações.
  Ids das páginas mantidos (`PA_PAGES`, campos `tela`/`aba`); cada tela com abas lembra a última aba.
- **Ajustes do menu (02/11/2026, aprovados por Cardoso; só código, sem dados):** Grupos e Segmentos →
  **Grupos e Metas**, onde passa a ser digitado o **Mercado % (meta Ciclo)** de cada centro (antes na tela de
  custos; só admin; Produção 🔗 continua calculada pelo Mix) — junto com Marca comum e motivo. **Orçamento**
  vira item único com abas Previsto · Realizado · Provisões (abre em Realizado na primeira vez).
  **Previsto × Realizado** ganha a aba **Desvios e Projeção** (ex-Comparativo de Metas). **Ciclo × Mercado**
  vira item próprio no Acompanhamento, com atalho "✏ editar metas → Grupos e Metas". Estrutura de Custos →
  **Plano de Redução de Custos** (Análises e Decisões › Custos; Mercado só leitura com ✏). "Metas" só aparece
  em Grupos e Metas.
- **Saldo de Compras do Ano (02/11/2026, Cardoso; só código):** um cenário só, **Pelo orçamento** (saíram
  "otimista" e "ritmo atual/conservador"); "Custo ideal pelo mix" numa linha só, já com Montagem (detalhe
  produto + Montagem em letra menor). A etiqueta de mês provisório foi descartada por Cardoso (sem tabela nova).
  **🧮 Fórmula do Saldo Ideal** (02/11/2026): botão na linha "Pode comprar" e 🧮 em cada tipo de custo; janela com
  o cálculo passo a passo (mix, custo ideal, receita do ano, teto, saldos, pode comprar) com os números do momento
  (`paFormulaSaldo`). Só código.
  **Ordem da tela (02/11/2026):** 1. Receita do ano e quanto ainda podemos comprar (receitas → teto → saldos → pode
  comprar); 2. Por tipo de custo. O antigo bloco "Resumo — custo de produção × receita" saiu da tela e virou o popup
  **📊 Custo × receita até agora** (botão na linha do teto). Só código.
- **Saldo de Compras Anual (R$) e (Peças) (02/11/2026, Cardoso):** a tela de saldo passou a se chamar "Saldo de
  Compras Anual (R$)"; nova tela **Saldo de Compras Anual (Peças)** em Compras de Produção (`paPecasComprar`):
  custo-alvo por peça (ticket médio por peça do Histórico × custo ideal do segmento), peças que cabem no pode
  comprar do custo do produto (sem Montagem, repartido pela receita orçada) e peças necessárias para a meta; e a
  **📋 Tabela de Peças a Comprar** — nova tabela `cda_pa_pecas_compra` (SQL
  `docs/sql/planejamento_anual_18_pecas_comprar.sql`; sem dados antigos): mês, grupo (obrigatório, segmento vem do
  grupo), centro de receita opcional ("Geral do grupo" = vazio, nenhum centro criado no Plano de Contas), peça
  (texto livre; no futuro, cadastro de produtos), quantidade, valor unitário, status planejada/encomendada (só
  planejadas no confronto). Totais por segmento, mês, grupo/centro e período; confronto com o saldo; 🧮 Fórmula.
  Estoque: fica a cargo de quem monta a tabela (integração Bling no futuro).
  **Preço de venda (02/11/2026):** nova coluna `preco_venda` (SQL `docs/sql/planejamento_anual_19_pecas_preco_venda.sql`;
  obrigatória na tela; tabela ainda sem linhas). Cada peça: custo de compra e preço de venda → custo total,
  receita total (potencial), % custo ✓/⚠ contra o ideal do segmento. "Peças que cabem" passa a usar o custo médio
  das peças planejadas (custo-alvo médio só como referência). Confronto ganha receita das peças × receita orçada
  dos meses restantes (cobertura da meta; o que faltar vem do estoque).
  **Ajuste (02/11/2026, Cardoso; só código):** a tela de Peças parte do **mesmo Pode comprar da tela em R$**
  (Produção total), tira a reserva da Montagem Coleções (o que ela ainda pode comprar) e divide o disponível entre
  Varejo e Atacado pelo **custo ideal da receita restante** (receita orçada dos meses restantes × 30% / 50%) — não
  pela participação na receita nem pela separação VJ/AT da Produção, que ainda não é controlada na origem.
  Segmento escolhido antes do grupo (filtra os grupos); tabela e totais na ordem Segmento › Grupo › Centro.
  **Reorganização (02/11/2026, Cardoso; só código):** 1. Pode comprar (o mesmo da tela em R$) − reserva Montagem =
  disponível para peças; 2. Previsto por segmento e grupo: receita dos meses restantes pelo **Calendário** nos grupos de
  eventos (canais com "Exige registro de eventos": Shows de artistas, Feiras e bazares) e pelo Orçamento ÷ 12 nos demais
  (E-commerce/Private Label têm no Calendário só campanhas); R$ disponível por grupo pelo custo ideal da receita
  (× 30% / 50%), ticket médio do grupo (Histórico; senão do segmento), custo por peça (média do plano ou ticket × %
  ideal), peças previstas, planejado e saldo; 3. Tabela de Peças a Comprar. Saíram a caixa "Referência" e o confronto
  separado (o confronto está nas colunas Planejado/Saldo).
- **Reprevisão de receitas 2026 — Shows de artistas e Feiras e bazares (02/11/2026, pedido de Cardoso):**
  `cda_pa_orcamento_previsto` (ano 2026) = realizado jan–out + projeção do Calendário Comercial nov–dez (eventos não
  cancelados). SHOWS LUEDJI LUNA (19): 100.000,00 → **126.989,50** (86.289,25 + 40.700,25); SHOWS GILSONS (21):
  100.000,00 → **91.354,62** (82.740,70 + 8.613,92); FEIRAS E BAZARES (13): 120.000,00 → **146.702,71**
  (80.601,31 + 66.101,40). Centros de shows sem evento em nov–dez mantidos com o previsto atual (novos eventos ainda
  entram no Calendário). Grupo Shows 248.000,00 → 266.344,12; Feiras 120.000,00 → 146.702,71; total de receitas
  2026: 1.436.000,00 → 1.481.046,83. Backup de todo o previsto 2026 antes da alteração: tabela
  `bkp_pa_previsto_20261102` (94 linhas, total 3.058.700,00). Obs.: o realizado de outubro ainda é o provisório de 31/10.
- **E-COMMERCE SAC unificado em REVENDA CICLO - SHOWROOM / SAC (04/11/2026, pedido de Cardoso):** centro 330001 →
  240002 (mesmo grupo Venda direta Ciclo). Realizado 2026 somado: abr 1.538,50 → 2.027,81 (+489,31), mai 2.158,00 →
  4.439,69 (+2.281,69), jun 1.933,00 → 2.670,00 (+737,00). Previsto 2026: 40.000,00 + 5.000,00 → **45.000,00** (total de
  receitas do ano inalterado, 1.481.046,83). Provisão (0,00) e meta de custo do 330001 apagadas; apelido de importação
  "E-COMMERCE SAC" → 240002; centro 330001 **inativado** (não excluído). Backup: tabela `bkp_merge_sac_20261104`.
- **Canais ligados ao Plano de Contas (04/11/2026):** Cardoso renomeou REVENDA FUTURA 1/2 para **Revenda Curiosa SP**
  (120001) e **Revenda Gaia - Hostel Botafogo RJ** (120002), grupo Revendas. Canais homônimos ligados a esses centros
  (`canais.centro_custo_id`, antes nulo) e comissão em Comissoes Revendas (`comissao_centro_id` 30011, antes nulo).
  Todos os canais agora têm centro de receita. Regra combinada: vários canais → 1 centro permitido; 1 canal → vários
  centros nunca; centro de receita obrigatório para canal ativo (a tela do canal passará a permitir escolher).
  Canal E-COMMERCE TRAMA AFETIVA mantido; centro REVENDA TRAMA segue ativo, sem canal.
- **Canais de Venda › painel do canal (04/11/2026; só código):** "Centro de receita (Plano de Contas) *" e "Centro de
  comissão (despesa)" passam a ser escolhidos em lista (só administrador; demais usuários veem 🔒). Centro de receita
  obrigatório ao salvar (canal novo sem ele não é criado). A lista mostra primeiro os centros do grupo do canal; o
  trigger `cda_valida_canal_centros` continua validando tipo (receita/despesa) × grupo.
- **Tabela de Peças a Comprar — carga da planilha "Compras fim de ano" (04/11/2026, Cardoso):** 27 linhas em
  `cda_pa_pecas_compra` (antes: vazia), todas **planejadas** (nada comprado ainda). Grupo e centro pelo canal (Manaus →
  Revenda Manaus - Pororoca / REVENDA NORTE; Curiosa SP → centro próprio; Showroom/SAC → Venda direta Ciclo; E-commerce →
  Geral do grupo); nome = peça — canal; mês: feiras pela data do Calendário (Caminhoá nov; D Space e Rosenbaum Natal dez),
  demais nov. Correção confirmada: T-Shirt D Space custo 75,00 → 35,00. Totais: 1.430 peças, custo 59.050,00, venda
  257.500,00 (Feiras 16.075 · Revendas 22.050 · Venda direta 3.425 · Shows 8.750 · E-commerce 8.750).
- **📄 Gerar PDF na tela de Peças (04/11/2026, Cardoso; só código):** botão antes de "🛒 Saldo de Compras Anual (R$)".
  `paPecasPDF()` carrega jsPDF 2.5.1 + AutoTable 3.8.2 do cdnjs só na hora do clique e baixa
  `Saldo_Compras_Pecas_<ano>_em_<dd-mm-aaaa>.pdf` (A4 deitado): 1. Pode comprar / reserva Montagem / disponível;
  2. previsto por segmento e grupo (receita, origem, R$ disponível, ticket, custo por peça, peças, planejado, saldo);
  3. Tabela de Peças a Comprar com total do período + totais por segmento e grupo; rodapé com data e "Página x de y".
  Usa os números já calculados na tela (`paCache.pecasCalc`, inclusive `linhasPDF`). Sem mudança no banco.
- **Totais por tipo de peça (04/11/2026, Cardoso; só código):** nova caixa na tela (abaixo de "Totais por mês") e no
  PDF (depois dos totais por segmento e grupo). Tipo = texto antes do " — " no nome da peça (ex.: "Short — Feira D Space"
  → Short); sem " — ", o nome inteiro; sem diferenciar maiúsculas. "Calça Linho" fica como tipo próprio (decisão do
  Cardoso). Ordem: maior quantidade primeiro. PDF traz também custo médio e preço médio por peça. Função `paPecasPorTipo`.
- SQL de estrutura em `docs/sql/planejamento_anual_*.sql` (os dados
  financeiros não ficam no repositório).

## 12. Calendário Comercial — out/2026

- **Fatia 1** (30/10/2026, Cardoso): projeto **Calendário** da barra lateral deixou de ser
  "em construção" e virou o **Calendário Comercial** (`cda-modulo-calendario.js`, submenu
  "Calendário Comercial"). Agenda única de shows, feiras, lançamentos, campanhas, base do
  e-commerce, private label e marcos — fonte das projeções de receita e de compras.
- Tabela `cda_cal_evento` (migração `docs/sql/calendario_01_eventos.sql`, RLS membros da
  equipe): início/fim, ano/mês (marcos sem data), evento, collab, **Canal / Grupo** (centro de
  RECEITA do Planejamento ou grupo de receita — exibido só com o nome do grupo + ▦), critério
  (**Unidades · Pedidos · A definir** — "Diária" virou Unidades e "Marco" virou A definir),
  status, ação IA projetada, local, observações, qtd/ticket (projeção manual), projeção
  (fatia 2), realizado (fatia 4), origem (manual/excel). Sem coluna Tipo (decisão Cardoso).
- Tela: filtros ano/mês/canal-grupo/status, cartões compactos, + Novo evento, edição/exclusão
  clicando na linha, ⬆ Importar Excel (aba "Calendário …": colunas D Evento e J Ação IA + datas,
  collab, canal, critério, status, observações e bloco "Marcos e prazos"; marcos sem data no mês
  escolhido — padrão Novembro; marco da mesma collab de um evento é unido a ele, ex.: Emerson
  Dialab 29/11 = 100 × R$ 70; reimportar substitui só eventos de origem Excel), ℹ️ Tutorial.
- Regras de vínculo na importação: Shows → SHOWS <collab>; Feiras/Festivais → FEIRAS E
  BAZARES; E-commerce, Campanhas e Lançamentos (Zudizilla, IZA) → grupo E-commerce; Marco PL /
  "Canal Private Label" → PRIVATE LABEL; "Revendas Futura 1" (Hostel Gaia) → REVENDA FUTURA 1;
  Circo Voador, Jo & Joe, Duda Beat → a definir.
- Novo centro de receita **E-COMMERCE IZA** (id 510011, subconta E-COMMERCE, grupo E-commerce)
  e canal do Financeiro **E-COMMERCE IZA** (comissão 15% → Comissões Artistas Collabs, imposto
  padrão).
- **Fatia 2 — projeção nov/dez 2026** (30/10/2026, aprovada por Cardoso; `docs/sql/calendario_02_projecao_nov_dez_2026.sql`):
  nova coluna `memoria_projecao` (memória de cálculo, exibida ao passar o mouse na Projeção e na edição do evento).
  Shows/feiras pela média por evento 2025–2026 (Luedji R$ 13.478,41; Gilsons R$ 8.683,78; Feiras R$ 18.843,17);
  e-commerce nov/dez 2025 × 0,625 (queda de 37,5% em jan–ago 2026 sobre 2025, aplicada por decisão de Cardoso);
  Black Friday 20–30/11, Cyber 01/12 e Natal 02–24/12 só o acima da média diária normal (R$ 939,13). Ajustes de
  Cardoso: FACC Zudizilla 30 × R$ 180; D Space e Rosenbaum Natal R$ 10.000 cada; Hostel Gaia ticket R$ 150.
  **Total: novembro R$ 194.069,75 · dezembro R$ 45.211,98 · nov+dez R$ 239.281,73.** Reimportar a planilha
  substitui os eventos de origem Excel e apaga as projeções (aviso na prévia).
- Próximas fatias: 2) motor de projeção por evento (média por show da collab e por feira/evento
  em 2026 pela Prestação de Contas; e-commerce/Black Friday 20–30/11/2025, Cyber Monday,
  Natal 01–24/12/2025 × crescimento 2026/2025; manual; só informar; a definir); 3) Planejamento ›
  Simulações (com Tutorial) › Simulação Compras Black Friday / Natal (compras VJ/AT pela meta
  25%/50% e pela proporção real de 2026, menos provisões); 4) visão mensal e realizado automático.
- **Campanhas e Segmento Varejo/Atacado** (31/10/2026, aprovado por Cardoso; `docs/sql/calendario_03_campanhas_segmento.sql`):
  - **Segmento no Grupo, não no evento** (decisão de Cardoso): `cda_grupo.segmento` ('varejo' | 'atacado'),
    editável pelo administrador em Planejamento › Tabela de Grupos › Grupos de Receita (coluna Segmento).
    O evento herda o segmento do grupo — o grupo ▦ do próprio evento ou o grupo do centro (canal). Grupo sem
    segmento é tratado como Varejo, com aviso. Valores antigos: coluna não existia (todos nulos). Carga:
    Atacado / Private Label (id 14) = atacado; os outros 9 grupos de receita = varejo (regra "tudo menos
    Private Label é Varejo", confirmada por Cardoso inclusive para Vendas Subsidiadas, Revendas e Canais inativos).
  - **Campanha** = nível macro que agrupa eventos de um período: tabela `cda_cal_campanha` (nome único, início,
    fim, objetivo, status Planejada/Em andamento/Encerrada/Cancelada) e `cda_cal_evento.campanha_id`
    (on delete set null — excluir a campanha mantém os eventos, sem campanha). Valores antigos: campanha_id não
    existia. Carga: campanha id 1 **"Black Friday / Natal 2026"** (01/11–31/12/2026, Planejada) com os 24 eventos
    de nov/dez 2026.
  - Tela: filtros Campanha e Segmento (com campanha escolhida o filtro Ano some), coluna Seg. (VJ/AT), cartões
    Projeção Varejo **R$ 211.281,73** e Projeção Atacado **R$ 28.000,00**, botão 🏷 Campanhas (cadastro e totais;
    ao criar, opção de ligar os eventos sem campanha do período), campo Campanha no evento (sugestão automática
    pelo período) e na importação do Excel. As Simulações do Planejamento e os cenários salvos serão por campanha.
- **Projeção do evento — previsão informada pelo usuário (31/10/2026, aprovada por Cardoso;
  `docs/sql/calendario_04_previsao_evento.sql`):** no cadastro do evento, bloco em destaque (valor, conta,
  selo ✓ revisada / ⚠ sugerido — revisar / ⚠ previsão pendente) e botão **📈 Abrir projeção do evento**: base
  histórica do canal (ou dos canais do grupo) — Prestação de Contas quando existe no mês, senão Histórico de
  Compras, desde jan/2025; notas consolidadas (ticket > R$ 1.000/peça) ficam fora de peças e ticket — e a
  previsão: público previsto (novo), quantidade (peças; e-commerce: pedidos), ticket e Total Venda Previsto
  (quantidade × ticket). Obrigatória para Planejado / A confirmar / Confirmado, salvo "Só informar". Cartão
  "Previsões a revisar" na lista. Qtd. e Ticket saíram do cadastro principal.
  - Banco: colunas `publico_previsto`, `projecao_status` (pendente | sugerido | revisado | so_informar),
    `projecao_por`, `projecao_em` (antes não existiam); view `cda_v_prestacao_canal_mes` (itens das
    prestações por canal/mês, só leitura). Backup antes da carga: tabela `bkp_cal_evento_20261031` (24 eventos).
  - Carga (opção "a"): quantidade = projeção aprovada ÷ ticket do histórico (arredondada), projeção =
    quantidade × ticket, selo "sugerido". Valores antigos → novos: Luedji ×3 13.478,41 → 13.566,75
    (75 × 180,89); Gilsons 8.683,78 → 8.613,92 (56 × 153,82); Feiras IAB/Batekoo/Caminhoá 18.843,17 →
    18.726,95 (79 × 237,05); E-commerce nov 17.608,07 → 17.682,40 (80 pedidos × 221,03); Black Friday
    4.494,34 → 4.420,60 (20 × 221,03); Cyber 418,82 → 388,72 (2 × 194,36); E-commerce dez 18.373,11 →
    18.464,20 (95 × 194,36); Natal 6.838,87 → 6.802,60 (35 × 194,36). Números informados por Cardoso
    (IZA, Emerson, Hostel Gaia, Longboard, Nábilia, FACC, D Space, Rosenbaum Natal) = "revisado"; D Space e
    Rosenbaum Natal sem quantidade/ticket aparecem como pendentes até serem informados. Zudizilla Quinta
    Essência = "só informar". Campanha: R$ 239.281,73 → **R$ 239.153,54**.

## 13. Histórico de Compras — duplicidades — out/2026

- **Levantamento** (30/10/2026): 690 pedidos com linhas idênticas repetidas na tabela `compras`
  (planilha "Historico_Compras_Pedidos_Duplicados_2026-10-30.xlsx"). Classes: **A** reimportação
  completa (117 pedidos, pedido inteiro gravado 2× em importações diferentes); **B** duplicação
  parcial (62 pedidos, R$ 105.054 a mais — pendente de conferência); **C** repetição na mesma
  importação (511 pedidos 2022–2025, R$ 395.485 — pode ser legítima: mesma peça em linhas
  separadas no BLING; conferir por amostragem). Origem principal: importações repetidas em
  28/09/2026 (128 pedidos), 29–31/07/2026 (42) e 02–03/08/2026 (9).
- **Correção da classe A** (30/10/2026, aprovada por Cardoso; `docs/sql/historico_compras_01_remove_reimportacao.sql`):
  removidas **283 linhas** (1.522 peças, **R$ 228.911,86**) — mantida a gravação mais antiga de cada
  linha. Backup integral das linhas removidas em `public.bkp_compras_dup_classe_a_20261030`.
  Tabela `compras`: 12.038 → 11.755 linhas. Conferência: pedido 8095 (SHOWS LUEDJI LUNA, ago/2026)
  passou de 102 peças / R$ 19.944 para **51 peças / R$ 9.972**, igual à Prestação de Contas.
- **Correção da classe B1** (30/10/2026, aprovada por Cardoso — "manter um único pedido de cada";
  `docs/sql/historico_compras_02_remove_reimportacao_multipla.sql`): 46 pedidos reimportados de 3 a 7
  vezes com gravações idênticas (ex.: 8093 Revenda Showroom/SAC 5×, 7779 7×, e-commerces Luedji 3× em
  28/09/2026). Removidas **202 linhas** (206 peças, **R$ 63.622,60**), mantida a gravação mais antiga.
  Backup em `public.bkp_compras_dup_classe_b1_20261030`. Tabela `compras`: 11.755 → 11.553 linhas.
  Conferência: 8093 = 2 linhas / R$ 4.589,75.
- **Correção de 5 pedidos da B2** (30/10/2026, totais conferidos no BLING por Cardoso;
  `docs/sql/historico_compras_03_b2_cinco_pedidos.sql`): removidos os lotes repetidos — 7804 Feiras (lote
  26/08 21:18) → R$ 15.148,05; 7633 Shows Gilsons (30/07 23:51) → R$ 17.558; 8110 Showroom (4 lotes de 28/09)
  → R$ 1.073; 7990 Showroom (4 lotes de 28/09) → R$ 898,50; 7953 Showroom (4 lotes de 28/09) → R$ 445.
  **144 linhas, R$ 37.333,05** removidas; backup em `public.bkp_compras_dup_classe_b2_20261030`.
  Tabela `compras`: 11.553 → 11.409 linhas. Total corrigido (A + B1 + B2): 629 linhas, R$ 329.867,51.
- **B2 restantes — conferidos no BLING** (30/10/2026, Cardoso; `docs/sql/historico_compras_04_b2_8010_6724.sql`):
  sem alteração 5736 (R$ 10.647), 5283 (R$ 6.408), 1044 (R$ 6.825), 3594 (R$ 1.834), 1449 (R$ 815), 6235 (R$ 778),
  4471 (R$ 431) — linhas repetidas legítimas; 4985 (BLING R$ 700 = 4 × R$ 175; Histórico R$ 730 inclui frete de
  R$ 7,50 por linha); 1616 (BLING R$ 5.205; os R$ 1.520 a mais são produtos genéricos fora do Histórico).
  Corrigidos: **8010** Ciclo em Casa — removida a gravação de 28/09 15:45 (2 linhas, R$ 201,50) → 3 peças,
  **R$ 302,55**; **6724** Brindes / Permutas (R$ 0) — pedido inteiro removido (94 linhas, 97 peças).
  Backup na mesma tabela `public.bkp_compras_dup_classe_b2_20261030` (240 linhas no total). Tabela `compras`:
  11.409 → 11.313 linhas. Classe B encerrada.
- **Classe C encerrada sem alteração** (30/10/2026, Cardoso): amostra conferida no BLING bateu — 7048 R$ 595,00
  (4 peças), 7058 R$ 969,81 (7 peças), 4589 R$ 457,00 (3 peças; Histórico R$ 482,00 = BLING + R$ 25 de frete).
  Repetição de linhas idênticas dentro da mesma importação = mesma peça vendida em linhas separadas (legítimo).
- **Pedidos de "Consumidor Final" removidos** (30/10/2026, decisão de Cardoso;
  `docs/sql/historico_compras_05_remove_consumidor_final.sql`): o cliente Consumidor Final (5 cadastros
  "CONSUMIDOR FINAL ATUAL / Consumidor Final - DADOS CADASTRAIS INCOMPLETOS") é só contábil — notas fiscais ao
  consumidor emitidas depois dos eventos, cujas peças já estão nos pedidos de venda dos shows; dobravam o
  histórico. Removidos todos: **84 pedidos, 653 linhas, 1.285 peças, R$ 224.253,14** (ago/2022–nov/2024; nenhum
  ligado a prestação). Backup em `public.bkp_compras_consumidor_final_20261030`. Os 5 cadastros de cliente foram
  mantidos (sem pedidos). Tabela `compras`: 11.313 → 10.660 linhas.
- **Proteção contra nova duplicidade** (30/10/2026, Cardoso):
  · Importador (financeiro.html › Importar Planilha Bling › `sincronizarHistoricoComprasDaImportacao`): antes de
    gravar, consulta os nºs de pedido da planilha no Histórico; pedido (nº + canal) já gravado **não é gravado de
    novo**, e pedido de cliente **Consumidor Final** é ignorado. O aviso final informa quantos foram ignorados; se a
    consulta falhar, a sincronização é cancelada (não grava às cegas).
  · Banco (`docs/sql/historico_compras_06_bloqueio_importacao.sql`, gatilho `cda_compras_bloqueia_reimportacao`):
    linha de origem 'importado' de pedido gravado há mais de 10 min, ou de cliente Consumidor Final, é descartada.
    Lançamentos manuais não são afetados.
- **Checagem por total de gravação** (30/10/2026; `docs/sql/historico_compras_07_duplicidade_por_total.sql`):
  21 pedidos de abr–jun/2026 gravados 2× com texto de linha diferente e mesmas peças/valor. Aprovado por
  Cardoso: removida a 2ª gravação de 20 pedidos (7788, 7829, 7445, 7465, 7472, 7743, 7508, 7807, 7800, 7466,
  7507, 7747, 7818, 7773, 7759, 7764, 7840, 7477, 7454, 7492 — R$ 4.418,50); 7832 E-commerce Circo Voador
  (BLING R$ 356,00) — removida a gravação de 29/07 (R$ 338,20), ficam as de 26/08. Total 31 linhas,
  R$ 4.756,70; backup `public.bkp_compras_dup_por_total_20261030`. Tabela `compras`: 10.660 → 10.629.
- **Resumo da limpeza de 30/10/2026:** 1.409 linhas removidas (R$ 559.078,85) — duplicidades de importação
  (756 linhas, R$ 334.825,71) + notas de Consumidor Final (653 linhas, R$ 224.253,14). `compras`: 12.038 → 10.629.
  Todas as linhas removidas estão nas tabelas `public.bkp_compras_*_20261030`. Texto anterior: **B2** (16 pedidos com gravações diferentes, R$ 41.431 — ex.: 7804 Feiras jun/26 gravado 2× com
  texto de linha diferente; 7633 Shows Gilsons; 8110, 7990, 7953 Showroom importados em partes e depois
  inteiros); **C** (511 pedidos 2022–2025, conferir amostra no BLING); nova checagem por total de gravação
  (duplicidades com texto diferente, como o 7804); importador recusar pedido já gravado.

- **Setembro/2026 — Relatório de Vendas por produto (31/10 e 01/11/2026, Cardoso):** auditoria antes da importação —
  Atendidos 111 pedidos / 266 itens / 1.300 peças / R$ 107.961,72 (Valor total) = receita de setembro do Planejamento
  (R$ 107.961,61); 121 itens Cancelados desprezados (Consumidor Final / CICLO CONTÁBIL R$ 27.193,10; sem vendedor
  R$ 11.020,69; Feiras 8180 e 8220 EPC R$ 20.864,80 — cancelamentos confirmados por Cardoso). Arquivo ajustado por
  Claude: pedido 8168 "E-COMMERCE LIANNE LA HAVAS" → E-Commerce Multimarcas (decisão de Cardoso); desconto de 17 linhas
  recalculado para fechar com o Valor total do Bling (sem isso as prestações de Private Label, Showroom e Ciclo em
  Casa sairiam R$ 2.207,15 menores). Importado por Cardoso: 15 prestações (17 canais). A 1ª sincronização do
  Histórico foi interrompida (página recarregada) com 90 itens; a reimportação completou os demais, exceto 2 itens
  do pedido 8179 (gravado pela metade na 1ª vez e por isso pulado), inseridos por Claude em 01/11 com origem
  'manual' e observação (T-shirt Stone Dan R$ 195; T-shirt Barra Azulejos R$ 175). Resultado: 266 itens, 111
  pedidos, 1.300 peças, líquido R$ 107.961,71, todos ligados à prestação e ao cliente.

- **Gravação do Histórico mais segura (01/11/2026, aprovada por Cardoso):** no `financeiro.html`, a sincronização
  da importação mostra barra de progresso com aviso para não sair, avisa antes de recarregar/fechar (também no hub,
  via postMessage `cdaSyncHistorico`) e compara item a item (produto | variação | quantidade | valor) com o que já
  existe no pedido — a reimportação completa pedidos gravados pela metade. Trigger `cda_compras_bloqueia_reimportacao`
  (`docs/sql/historico_compras_08_trigger_por_item.sql`): passa a bloquear o item idêntico já gravado há mais de 10
  minutos, e não o pedido inteiro (antes: qualquer item de pedido já gravado era descartado). Limite conhecido: pedido
  com linhas idênticas de propósito (ex.: 8185) gravado pela metade não completa a linha repetida — completar à mão.

## 14. Canais de Venda — Grupo e Nº de eventos por mês — out/2026

- **30/10/2026 (Cardoso):** Financeiro › Canais de Venda passa a mostrar e editar o **Grupo** do canal
  (`canais.grupo_id`, mesmo cadastro da Tabela de Grupos do Planejamento; lista só grupos de Receita ativos,
  mais o grupo atual se for de outro tipo). Cartão do canal mostra "▦ <grupo>".
- Nova tabela `cda_canal_eventos_mes` (migração `docs/sql/canais_01_eventos_mes.sql`): canal × mês (AAAA-MM) →
  **nº de eventos** (shows / feiras-eventos) e locais. Botão **📅 Eventos por mês** nos canais de grupos de
  shows/feiras: ver, alterar (grava ao sair do campo), incluir e excluir meses. Base da **média por evento** do
  Calendário Comercial (valor vendido no mês ÷ nº de eventos; valor da Prestação de Contas quando existe —
  2026 — senão Histórico de Compras limpo).
- Carga inicial (planilha "Eventos_por_mes_Shows_Feiras.xlsx" preenchida por Cardoso, sem as linhas em amarelo —
  Shows Multimarcas inteiro, Kaê 06/2026, Gilsons 04/2026): 54 meses — Luedji 14 eventos, Gilsons 11, Feiras 11,
  Rachel Reis 11, Rico Dalassam 15, Zudizilla 4, Duda Beat 3, Kaê Guajajara 5. Ajustes: Luedji 04/2026 = 3
  (2 shows no Circo Voador + Centro Artístico SP), Zudizilla 11/2025 = 2, Kaê 05/2026 = 1.
- Pendente: investigar os pedidos do canal Shows Multimarcas (2022–2024), apontados por Cardoso como errados.
- **Correção 31/10/2026:** o Grupo e o 📅 de 30/10 tinham sido colocados na cópia antiga da tela dentro do
  `financeiro.html` (sem acesso pelo menu do hub), e por isso não apareciam. Os dados (54 meses, grupos dos
  canais) estavam gravados e foram usados normalmente pelo Calendário.
- **Nova tela única (31/10/2026, aprovada por Cardoso)** — `cda-modulo-canais.js`, chamada por
  Financeiro › Canais de Venda (`navigateCanais`), no estilo escuro do Planejamento/Calendário:
  filtros (busca, Segmento, Grupo, Tipo, Collab, Período: ano atual / 12 meses / todo o histórico /
  personalizado), cartões de resumo, modo Cartões (seções por grupo com selo Varejo/Atacado e total) ou Lista
  (ordenável), números do período por canal (vendas, peças, ticket = valor ÷ peças; eventos, público e
  R$/evento nos canais de shows/feiras), edição em painel lateral (Identificação com Grupo, Segmento só
  leitura e centro de receita ligado; Condições; Contato) e 📅 Eventos em painel lateral (mês a mês: eventos,
  locais e público editáveis + pedidos, peças, vendas e ticket do Histórico; resumo com médias por evento e
  conversão peças ÷ público). Excluir fica dentro da edição e é bloqueado para canal com pedidos no Histórico
  ou com prestação de contas ligada.
- SQL `docs/sql/canais_02_publico_vendas_mes.sql`: coluna `cda_canal_eventos_mes.publico` (público realizado do
  mês; antes não existia) e view `cda_v_vendas_canal_mes` (compras por canal × mês: pedidos, peças, valor —
  security_invoker; conferida: soma R$ 3.934.880,34 = total do Histórico).
- **Remoções (sem tabela concorrente — os canais sempre estiveram só em `public.canais`):** função
  `montarCanaisVenda` do `index.html` (tela antiga do menu) e, no `financeiro.html`, a página "Canais de Venda"
  (pg-collabs, rCollabs, modais mo-col e mo-ev, item do menu interno). O `financeiro.html` continua carregando
  os canais (DB 'collabs') porque a Prestação de Contas usa comissão e percentuais. Ficam para uma etapa própria
  as outras telas repetidas do `financeiro.html` sem acesso pelo hub: Painel, Clientes, Histórico de Compras,
  Produtos, Collabs / Vendedores e Configurações.
- **Ajustes de 31/10/2026 (tarde, aprovados por Cardoso):** o **Tipo** do canal (Artista, Casa de Shows,
  Revenda, E-commerce…) deixou de ser exibido e editado — não entrava em nenhum cálculo do ecossistema e o
  Grupo cumpre o papel; a coluna `canais.tipo` fica no banco, sem alteração de dados. O campo Buscar virou o
  filtro **Canal** (digitar e escolher). Ordem dos filtros: Segmento · Grupo · Collab · Canal · Período,
  compartilhados entre Canais de Venda e Collabs / Vendedores.
- **Collabs / Vendedores** (Financeiro, `navigateCollabs` em `cda-modulo-canais.js`; substitui
  `montarCollabsVendedores` do `index.html`): mesmo estilo e filtros; cartões ou lista com o desempenho de
  cada collab somando os seus canais (vendas, peças, ticket; eventos, público e R$/evento só com os canais de
  shows/feiras), etiquetas dos canais com as vendas de cada um, edição em painel lateral (nome, observações e
  tabela dos canais ligados com atalho "Abrir ↗" para o canal). Excluir bloqueado com canal ligado. Tabela
  `parceiros` sem alteração.
- **Limpeza do `financeiro.html` (31/10/2026, pedido de Cardoso):** removidas as 6 telas repetidas que só
  existiam no menu interno escondido do arquivo — Dashboard, Clientes, Histórico de Compras, Produtos,
  Collabs / Vendedores e Tipos e Coleções (páginas, itens do menu, funções rDash, rCVPage/openMoCV/editCV/
  deletarCV/saveCV, rCfg/addTp/rmTp/addCol/rmCol, modal mo-cv e os scripts cda-modulo-clientes/compras/produtos,
  que só montavam essas páginas). As versões válidas são as do hub (Financeiro › Clientes, Histórico de
  Compras, Produtos, Collabs / Vendedores, Tipos e Coleções). O arquivo fica só com Prestação de Contas,
  Importar Planilha Bling e Cardápios (abertos pelo hub no iframe); a página inicial passou de Dashboard para
  Prestação de Contas, e um endereço antigo (#dash, #clientes…) abre a Prestação. Mantidos porque a
  Prestação usa: carga de todas as tabelas (DB), getCVS/CV_SEED, donut, calcP e _buscarPctAtualCanal.
  Nenhuma tabela ou dado alterado. Backup local do arquivo anterior + histórico do git.
- **Eventos do mês na Prestação de Contas (01/11/2026, pedido de Cardoso; SQL
  `docs/sql/canais_03_eventos_na_prestacao.sql`):**
  - Novo campo `canais.exige_eventos` ("Exige registro de eventos", no painel de edição do canal). Ligado nos
    9 canais dos grupos Shows de artistas (15) e Feiras e bazares (19): SHOWS DUDA BEAT, SHOWS LUEDJI LUNA,
    FEIRAS E BAZARES, SHOWS RACHEL REIS, SHOWS RICO DALASSAM, SHOWS GILSONS, Shows Lojas Itinerantes Artista
    Ciclo 360 Graus, SHOWS MULTIMARCAS, SHOWS ZUDIZILLA (antes: campo inexistente).
  - `cda_canal_eventos_mes` ganhou `concluido`, `concluido_por`, `concluido_em`. Os 54 meses já registrados
    (planilha de 30/10/2026) foram marcados concluídos por "Planilha Cardoso 30/10/2026" (antes: sem
    situação). Público obrigatório só daqui em diante.
  - Nova tabela `cda_canal_eventos_mes_log` (conclusões e correções: antes/depois, motivo, prestação,
    usuário), RLS membros da equipe.
  - Prestação de Contas › Resumo por Canal: botão **📅 Eventos do mês** nos canais marcados, com selo
    concluído/pendente. A janela mostra só o mês da prestação: indicadores (eventos, vendas, peças, ticket,
    R$ e peças por evento, público, conversão), uma linha discreta "Calendário previa N eventos: …" (sem
    cancelados) e o Realizado (nº de eventos, locais — pré-preenchidos pelo Calendário —, público *).
  - Status: a prestação só sai de **Em Aberto** com os eventos de todos os canais marcados concluídos.
    Enviada/Finalizada: mês travado; correção pelo botão **✏ Corrigir** com motivo obrigatório (vai para o
    log) ou voltando a prestação para Em Aberto.
  - O status "Recalcular Valores" saiu da lista (e do filtro); virou o botão **🔄 Atualizar % pelo
    cadastro**, só em Em Aberto.
  - Canais de Venda › 📅 Eventos passou a ser **só consulta** (coluna Situação); o "Novo mês" e a edição
    saíram — o lançamento é feito na Prestação. O apanhado do ano continua em Canais.
  - **Meses sem vendas (01/11/2026, confirmado por Cardoso):** SHOWS GILSONS abr/2026 e SHOWS MULTIMARCAS
    jun/2026 registrados com 0 eventos, concluídos (antes: sem registro), com linha no log.
  - **Sugestão pelo Histórico de Compras:** mês sem registro e sem evento no Calendário abre com nº de
    eventos = nº de pedidos do canal no mês e locais = clientes com nome de evento (nomes genéricos — EPC,
    Ltda, produtoras, o próprio artista/canal, Consumidor Final — ficam de fora). É só sugestão: o usuário
    confere, ajusta e informa o público. Pendentes em 01/11/2026: set/2026 de Feiras e Bazares, Luedji Luna
    e Gilsons.
  - **Filtro na lista de prestações (01/11/2026):** "Eventos: Todas / ⚠ atualização pendente / ✓ concluídos" —
    só prestações com canal marcado "Exige registro de eventos"; etiqueta "📅 Eventos pendentes" abaixo do
    status. Sem alteração de dados.

## 11. Memória da última tela — out/2026

`cda-memoria-tela.js` (carregado no fim do `index.html`, depois do script
principal) envolve as funções de navegação (`openProject`, `navigateCRM`,
`navigateMkt`, `navigate`, `navigateOrcamento`, `navigatePlanejamento`) e grava
no `localStorage` do navegador, por e-mail do usuário, a última tela aberta.
`initApp()` (agora disparado em `DOMContentLoaded`) chama `cdaRestaurarTela()`
após restaurar a sessão: F5 / Ctrl+Shift+R volta ao mesmo módulo/submódulo.
No Planejamento Anual também restaura os filtros (`paEstado`). Respeita as
permissões atuais (não reabre tela de admin para quem deixou de ser admin).
Ao criar uma nova função de navegação no hub, incluí-la em `FUNCOES`.

## 10. Segurança do banco e das Edge Functions — out/2026

- **RLS em todas as tabelas do schema `public`** (22/10/2026: 0 tabelas sem
  RLS). Tabelas de Marketing/Comercial (`cda_marketing_*`, `cda_campanhas`,
  `cda_tarefas`, `cda_historico_interacoes`, `cda_status_crm`,
  `cda_parametros_segmentacao`, `cda_tutorial_comentarios`): política
  `membros_equipe` (qualquer e-mail cadastrado em `equipe`, logado). Tabelas
  de permissão (`cda_permissoes_catalogo`, `cda_equipe_permissoes`): leitura
  para membros, gravação só admin. Funções auxiliares:
  `cda_e_membro_equipe()`, `cda_e_admin_equipe()`.
- **Backups antigos** (22 tabelas `*_backup_*` de jul–ago/2026) foram
  **apagados** em 22/10/2026 por decisão do Cardoso: correções já validadas
  há meses, e as cópias guardavam dados pessoais sem uso. Sugestão (a confirmar):
  backup antes de toda correção continua obrigatório, mas é descartado após
  ~30 dias validado. Atenção: o projeto está no plano FREE do Supabase (sem
  backups automáticos do banco).
- **Edge Functions chamadas pelo sistema** (`sync-meta-ads`,
  `diagnostico-marketing`, `simular-marketing`, `exportar-excel`,
  `gerar-modelo-mensagem`): exigem o token de sessão de um membro da
  `equipe` (função `exigirMembroEquipe`); a chave pública não basta. O
  frontend envia `sb.headers.Authorization` (Marketing usa
  `cdaMktHeadersFuncao()`). Código-fonte versionado em `docs/edge-functions/`.
- Funções do GitHub (`deploy-github`, `read-github`, `patch-github`,
  `github-listar-arquivos`) são protegidas por `x-deploy-secret`.
- Funções avulsas de importação/teste do Meta (`test-meta-token`,
  `import-meta-recentes`, `import-meta-completo`, `backfill-meta-mensal`,
  `backfill-tipo-orcamento`) foram **desativadas** em 22/10/2026: código
  antigo apagado, respondem 410 a qualquer chamada. Podem ser excluídas de
  vez no painel do Supabase (Edge Functions).

*(Para o histórico completo, dia a dia, ver as memórias de conversas —
este documento é o resumo estrutural, não o log.)*

## 15. Campanha de E-mail Marketing Segmentado — Etapa 1: Segmentação por Plano de Contas e UF — nov/2026

- **04/11/2026 (Cardoso):** início da Campanha de Vendas por E-mail Marketing Segmentado (segmentação → e-mail
  via Resend → Pipeline B2C → Tarefas & Follow-up, tudo controlado no sistema). Etapas: 0 diagnóstico do banco ·
  **1 filtros na Segmentação** · 2 campanha/lista congelada/template · 3 envio (Resend, DNS no Registro.br,
  Edge Function em fila, descadastro) · 4 webhooks e painel · 5 automação Pipeline/Tarefas · 6 atribuição de
  vendas/ROI e Tutorial.
- **Decisões de negócio registradas:** provedor **Resend** (API de envio, plano Pro; não o produto Broadcasts —
  segmentação, lista, templates e descadastro ficam no sistema); domínio `ciclodarte.com.br` (DNS no
  Registro.br), com subdomínio dedicado a campanhas; o público é o resultado da segmentação escolhida; o
  follow-up vai para os **responsáveis da campanha** (`cda_campanhas.responsavel_ids`), não do cliente — a
  tarefa nasce sem dono, visível a todos os responsáveis da campanha; o primeiro que **assumir** fica com ela
  (e com o lead) e os demais deixam de vê-la; administradores/permissionários continuam vendo e podem reatribuir.
- **Ligação compra → Plano de Contas** (já existente, 100% preenchida em 04/11/2026): `compras.canal_id` →
  `canais.centro_custo_id` → `cda_pa_centro_custo` (`subconta_id`, `grupo_id`) → `cda_pa_subconta.conta_id` →
  `cda_pa_conta`. `canais.grupo_id` = grupo do centro (conferido: nenhuma divergência).
- **Função nova** `cda_seg_hierarquia_receita()` (SECURITY DEFINER, `docs/sql/comercial_segmentacao_hierarquia_receita.sql`):
  devolve só os NOMES da estrutura da conta RECEITAS (conta/subconta/centro/grupo/ativo) a qualquer membro da
  equipe. Motivo: `cda_pa_*` só é legível por admin/Planejamento Anual (`cda_pa_pode_ler`), e o vendedor precisa
  da estrutura para filtrar. Nenhuma tabela ou política existente foi alterada.
- **Motor único de segmentação** `cdaMotorSegmento(compras, {canais, hierarquia})` em `cda-dados-compartilhados.js`:
  a regra de cada filtro passou a existir em um só lugar. Antes havia duas cópias (tela de Segmentação e
  `cdaAvaliarSegmento`, usado por Campanhas) — e a cópia de Campanhas **não aplicava a regra B2C** (contava
  compras de canais B2B nos filtros de compra). Agora `cdaAvaliarSegmento(clientes, compras, statusCrm, filtros, ctx)`
  delega ao motor; Campanhas passa `ctx`. Tipo de filtro desconhecido agora **não deixa ninguém passar** (antes
  deixava todos); o filtro `plano_contas` sem a hierarquia carregada também não deixa ninguém passar.
- **Filtros novos/alterados:** `plano_contas` (grupo "Plano de Contas"; `valor = {conta, grupo, subconta, centro}`,
  ids em texto, vazio = todos; cliente entra com ≥1 compra B2C em centro que bata) e `estado` (agora lista de UFs
  com contagem ao vivo por UF dentro dos demais filtros; segmentos antigos com UF em texto continuam válidos).
  Linha **📧 Prontos para e-mail** (únicos válidos; repetidos contam 1x — regex `CDA_REGEX_EMAIL`). XLSX ganhou
  coluna "E-mail válido". Helpers compartilhados: `CDA_UFS`, `cdaUfDe`, `cdaEmailValido`.
- **Referência de conferência (04/11/2026):** Grupo E-commerce → 4.508 clientes, 4.365 e-mails únicos,
  SP 1.795, RJ 963 (SP+RJ: 2.697 e-mails únicos).
- **04/11/2026 — escolha múltipla (aprovado por Cardoso):** no `plano_contas` cada nível passou a ser lista de ids
  (`valor = {conta:[], grupo:[], subconta:[], centro:[]}`; OU dentro do nível, níveis refinam), com listas de
  caixinhas e contagem de clientes por opção (`motor.clientesPorCentro`). `regiao` e `cidade` também aceitam listas
  (OU). Helper `cdaListaValor` lê o formato antigo (texto único) como lista de 1 item — segmentos salvos antigos
  continuam válidos. Linhas diferentes continuam sendo E. Filtros Cidade e País comparam sem acento (`cdaSemAcento`).
- **Dado observado:** centros de Shows (ex.: SHOWS LUEDJI LUNA) quase não têm cliente identificado — as vendas de
  show ficam em cadastros genéricos (`cadastro_incompleto`) ou no cadastro do próprio artista.
- **04/11/2026 — apresentação enxuta (pedido de Cardoso):** Estado e Região mostram a grade só enquanto se escolhe
  (`ST.geoAberto`); depois recolhem em etiquetas com contagem (✕ remove, ✎ Alterar reabre, ✓ Concluir recolhe; clique
  fora recolhe, exceto clique em select/input, para não fechar a caixa que está sendo aberta). Plano de Contas ganhou
  a linha `.seg-pc-tags` com o nome de cada escolha (evita ocultar seleções no "+1").
- **04/11/2026 — Universo × Filtros comerciais (decisão de Cardoso):** o público de uma campanha = **Universo**
  (Plano de Contas + Geografia: de qual negócio e de onde) ∩ **Filtros comerciais** (quem, dentro dele). Segmentos
  salvos são de dois tipos, **deduzidos do conteúdo** por `cdaTipoSegmento` (sem coluna nova): `universo` (só
  `CDA_FILTROS_UNIVERSO` = plano_contas, estado, regiao, cidade, pais, cep), `comercial` (só os demais) e `misto`
  (legado; carregado dividindo cada filtro no seu bloco). O construtor de filtros virou o componente
  **`cda-construtor-filtros.js`** (`cdaConstrutorFiltros(el, ctx, opcoes)`, carregado antes de
  `cda-modulo-segmentacao.js`), usado pela Segmentação em dois blocos e, na sequência, pela Campanha em passos.
  Cada instância tem `cfId` próprio para os cliques de recolher a grade de UF/Região.
- **04/11/2026 — Segmentação em lista + cadastro (pedido de Cardoso):** tela A = lista de universos e modelos (contagem
  atual via motor, Editar/Duplicar/Excluir, ⚙ Recálculo recolhido); tela B = cadastro (nome, tipo, só o bloco do tipo,
  prévia, Exportar prévia, Cancelar/Salvar, ← Voltar com aviso de alteração não salva — `CAD.sujo`). Editar grava no
  mesmo id; Duplicar cria novo. A combinação Universo × Modelo sai da Segmentação e passa para a Campanha.
- **04/11/2026 — Segmentação só com inteligência/comerciais (decisão de Cardoso):** o cadastro não tem "Tipo" nem
  bloco de Universo; a lista mostra só segmentações não-universo (`cdaTipoSegmento !== 'universo'`). Universos salvos
  (ex.: "ARTISTA · PRAÇA · PÚBLICO") continuam em `segmentos_salvos` e serão listados/criados no passo 1 da Campanha.
  Legado `misto` abre com o bloco de Plano de Contas/Geografia visível. Testes do componente rodam em `harness`
  próprio (sem a tela de Segmentação).

### 15.1 Segmentação = tipos; Campanha = valores (decisão final de Cardoso, 04/11/2026)
- **Segmentação parametrizada** (`segmentos_salvos`): nome + **tipos** de filtro (`[{tipo}]`), sem valores. Tela em duas
  caixas: parametrizadas (Editar/Duplicar/Excluir) e **modelos comerciais** = `cdaModelosComerciais(statusCrm)`
  (status tipo `segmentacao`; id `modelo:<codigo>`; filtro fixo `status_crm` ou `tag_valor` p/ vip/premium/gold).
- **Campanha**: `cda_campanhas.filtros_valores` (jsonb, filtros completos) — o modal recria o construtor
  (`cdaConstrutorFiltros(..., {tipos: cdaTiposDaSegmentacao(seg.filtros)})`, `destruir()` na troca). Campanhas sem
  valores usam os do segmento (compatibilidade). **⧉ Duplicar** campanha; **🧊 Congelar lista** →
  `cda_campanha_destinatarios` (substitui a anterior; `cdaCongelarLista`, lotes de 250); "Adicionar público ao
  Pipeline" usa a lista congelada quando existe.
- **Migrações:** `comercial_campanha_filtros_lista.sql` (aditiva, já aplicada: coluna, tabela, valores das 2 campanhas);
  campanha "Luedji Luna · São Paulo" criada com os valores da segmentação ARTISTA · PRAÇA · PÚBLICO;
  `comercial_segmentacao_so_tipos.sql` (na publicação: backup + retira os valores de `segmentos_salvos`).
- **04/11/2026 (ajuste de Cardoso):** modelos comerciais na Segmentação mostram só o filtro resumido — sem contagem nem
  lista; números e clientes só em Campanhas. Criada a campanha "Aniversariantes · Agosto" com o valor que estava na
  segmentação ANIVERSARIANTES POR PERÍODO (todas as segmentações com valores têm agora campanha correspondente).

### 15.2 Modelo do e-mail da campanha (04/11/2026)
- Colunas `cda_campanhas.email_assunto`, `email_previa`, `email_conteudo` (jsonb com os blocos) — migração
  `comercial_campanha_email_modelo.sql`, que também cria o bucket público `campanhas-email` (Storage; leitura pública,
  escrita só `cda_e_membro_equipe()`, até 2 MB, jpg/png/gif/webp).
- `cdaMontarEmailCampanha(campanha, cliente, {linkDescadastro})` → `{assunto, previa, html, texto}`: HTML em tabelas,
  600 px, estilos inline, preheader oculto, cupom, botão (link com UTM via `cdaLinkComUtm`), bloco de informações e
  rodapé com descadastro. **O mesmo montador será usado pela Edge Function de envio** (o aprovado na prévia é o enviado).
- Provedor escolhido: **Resend** (aguardando conta + DNS no Registro.br + `RESEND_API_KEY` nos Secrets do Supabase).
- Campanha "Luedji Luna · São Paulo" já com o e-mail preenchido (cupom LUEDJI20 20%, enquanto durarem os ingressos,
  estande da Ciclo no Cine Joia, show 18/11/2026); falta subir a imagem do flyer pelo formulário.

### 15.3 Biblioteca de Mensagens + envio de teste (06/11/2026)
- Tabela `cda_campanha_mensagens` (migração `comercial_campanha_mensagens.sql`; RLS `cda_e_membro_equipe()`):
  `campanha_id` (FK, on delete set null — uma campanha tem N mensagens), `nome`, `remetente_nome`, `remetente_email`,
  `responder_para`, `assunto`, `previa`, `conteudo` (jsonb: blocos de 15.2 + `sacTitulo`, `sacTelefone`, `sacEmail`),
  `ultimo_teste_em`, `ultimo_teste_para`, auditoria. As colunas `cda_campanhas.email_*` ficam só como legado
  (a mensagem da Luedji foi copiada para a biblioteca, id 1). Submódulo de permissão `comercial/mensagens`
  (níveis copiados de `campanhas`).
- Tela `cda-modulo-mensagens.js` → `montarModuloMensagens(containerId,{editavel})` (menu Comercial › 📚 Biblioteca de
  Mensagens) e editor compartilhado `cdaEditorMensagem.abrir({mensagem, duplicar, campanhaId, campanhas, editavel,
  onSalvo, onExcluido})`, usado também pelo formulário da Campanha (lista "Mensagens de e-mail desta campanha").
- Montador: `cdaMontarEmailMensagem(mensagem, campanha, cliente)` → `cdaMontarEmailCampanha` (agora com o bloco
  Fale Conosco · SAC: `mailto:` e `wa.me/55…`).
- Edge Function `enviar-email-teste` (fonte em `docs/edge-functions/enviar-email-teste/index.ts`, `verify_jwt`):
  confere `cda_e_membro_equipe()` com o JWT do usuário; até 3 destinatários; remetente obrigatoriamente
  `@send.ciclodaarte.com.br` (domínio verificado no Resend, região São Paulo); `reply_to` = `responder_para`;
  assunto com `[TESTE]`; grava o último teste. Front: `cdaEnviarTesteMensagem(mensagem, campanha, cliente, para)`.
- Resend: Secret `RESEND_API_KEY` (chave "ciclodaartemarketing", Sending access). O Resend só envia — respostas
  dos clientes vão para o "Responder para" (Microsoft 365).

## 16. Projeto Marketing Meta — WhatsApp Business (API oficial) — nov/2026

Integração direta com a **Cloud API da Meta** (sem Manychat/BSP). App Meta **"Ciclo Arte Conexão"** no Business
Manager da Ciclo da Arte (uso próprio → sem App Review). Desenho de números: **novo número = Campanhas/Comercial na API**;
**número atual = SAC no celular** (pode migrar depois). Etapas 1–2 desenvolvidas com o **número de teste da Meta**
(`phone_number_id 1369191586285354`, WABA `1144232028203751`).

### 16.1 Banco (Etapa 1.1 / 1.3 — 13/11/2026)
- `cda_whatsapp_numeros` (números da empresa: `phone_number_id`, `waba_id`, `funcao` teste|campanhas|sac; sem tokens).
- `cda_whatsapp_conversas` (1 por contato × número: `contato_wa` canônico, `identificacao` cliente|lead|nao_identificado,
  `cliente_id`, `lead_id`, `campanha_id`, `responsavel_id`, `situacao` aberta|pendente|encerrada, `nao_lidas`,
  `ultima_entrada_em`, `janela_expira_em` = última entrada + 24h).
- `cda_whatsapp_mensagens` (`wa_message_id` único → idempotência; `direcao`, `tipo`, `texto`, `midia` jsonb
  {tipo, media_id, mime, nome, storage_path}, `status` recebida|pendente|enviada|entregue|lida|falha, `erro`,
  `categoria_cobranca`, `cobravel`, `template_nome`, `campanha_id`, `transmissao_id`, `enviado_por`).
- `cda_whatsapp_supressoes` (opt-out; entrada automática quando o contato escreve SAIR/PARAR/STOP/CANCELAR/DESCADASTRAR).
- Funções: `cda_wa_normalizar(text)` (→ 55+DDD+número; celular de 8 dígitos ganha o 9), `cda_wa_localizar_contato(text)`,
  `cda_wa_registrar_entrada(...)` e `cda_wa_registrar_status(...)` (só `service_role`; status nunca regride).
- RLS: leitura para `cda_e_membro_equipe()`; conversas editáveis pela equipe; números só admin.
- Storage **privado** `whatsapp-midias` (mídias recebidas, servidas só por link assinado de 1h).
- Catálogo de permissões: `comercial/whatsapp` — "Conversas WhatsApp".

### 16.2 Edge Functions (fontes em `supabase/functions/`)
| Função | JWT | Papel |
|---|---|---|
| `whatsapp-webhook-preview` | não (Meta) | GET verificação (`WHATSAPP_VERIFY_TOKEN`); POST valida `X-Hub-Signature-256` com `WHATSAPP_APP_SECRET` e grava mensagens/status |
| `whatsapp-enviar-preview` | sim + equipe | `enviar_texto` (só janela 24h; bloqueia opt-out) e `marcar_lida` |
| `whatsapp-midia-preview` | sim + equipe | baixa a mídia da Meta 1x, guarda no Storage e devolve link assinado |
| `whatsapp-diagnostico-preview` | cabeçalho `x-diag` | leitura: token válido, dados do número, apps inscritos na WABA |

Secrets: `WHATSAPP_TOKEN` (usuário do sistema existente, token do app WhatsApp, validade "Nunca"),
`WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`. Webhook na Meta: campo `messages` assinado; WABA inscrita no app
(`/{waba}/subscribed_apps`).

### 16.3 Tela (Etapa 2 — preview `preview/whatsapp-conversas`, 16/11/2026)
- `cda-modulo-whatsapp.js` → `montarModuloWhatsApp(containerId,{editavel})`, menu Comercial › 💬 Conversas WhatsApp.
- Lista (busca, situação, responsável, não lidas) · conversa (mídias, ✓/✓✓/lida/falha, janela 24h) · painel do
  contato (cliente, lead/etapa, responsável, situação, Criar lead, Abrir no Pipeline, Registrar no Diário
  [`tipo_interacao='whatsapp'`], Criar tarefa [`tipo='whatsapp'`]). Atualização automática a cada 8 s.

### 16.4 Pendências para produção
Publicar as funções sem `-preview` e trocar a URL do webhook; chip novo de Campanhas (registro + PIN pelo sistema);
publicar o app (política de privacidade/exclusão de dados); forma de pagamento na WABA (BRL); verificação da empresa
(refazer com país Brasil); perfil comercial; opt-in LGPD; Etapa 3 (templates + campanhas).

## 17. Financeiro › Integração Bling — importações centralizadas — dez/2026

Decisão de Cardoso (07/12/2026): todas as importações do BLING (receitas e despesas) ficam no
**Financeiro**; a importação do Planejamento Anual › Orçamento › Realizado foi retirada. Ainda por
Excel — quando a API entrar, muda só a origem dos dados, as telas continuam.

- **Menu**: Financeiro › seção **Integração Bling** › `1 – Receitas no Período` (página `upload`,
  `financeiro.html` no iframe — a antiga "Importar Planilha Bling") e `2 – Despesas no Período`
  (página `importdesp`, renderizada no hub por `montarImportacaoRealizadoFin` em
  `cda-modulo-planejamento.js`). Visibilidade: a mesma permissão do submódulo `upload`.
- **Receitas**: a planilha de vendas gera Prestações + Histórico de Compras (fluxo de sempre) e, ao
  pré-visualizar, o quadro "Orçamento Realizado — Receitas do mês" (`upOrcPrevia`/`upOrcGravar` em
  `financeiro.html`) confere a Receita usando, pela janela do hub, `paLerPlanilha` + RPC
  `cda_pa_importar_mes` em simulação: centros não encontrados, total a gravar × já gravado
  (`paRealizadoGravadoMes`), conferência por vendedor com as prestações (Venda − Desc. + Frete). A
  caixa "Atualizar também a Receita…" só vem marcada sem pendências; grava no Confirmar Importação.
  Aviso quando a receita nova é menor que a gravada (planilha incompleta).
- **Despesas**: Relatório de Pagamentos do BLING → mesma leitura/validação/gravação de antes.
- **Exportação detalhada de vendas do BLING** (uma linha por item; colunas Nome, Valor total,
  Situação…): `paLerPlanilha` soma o Valor total por Nome (vendedor) só com Situação = Atendido.
  O Realizado grava o Valor total do BLING; pedidos em que ele não fecha com Qtde × Preço − Desc. +
  Frete aparecem como diferença na conferência (nov/2026: R$ 630,35).
- **Planejamento Anual › Realizado**: sem importação e sem atalhos (decisão de Cardoso, 07/12/2026);
  o modal antigo `paAbrirImportacao` foi removido. Edição manual e 🗑 Limpar Período continuam.
  `paLerPlanilha`, `paImportarPrevia` e `paImportarConfirmar` seguem no módulo (usados pelo Financeiro).
- **Permissão**: gravar no Realizado exige `cda_pa_pode_escrever()` (admin ou Planejamento Anual com
  escrita); sem ela o Financeiro importa só as prestações e avisa.
- **Validação (07/12/2026)**: novembro/2026 pelo caminho novo = gravado pelo antigo — Receitas
  R$ 115.912,78 (17 centros), Despesas R$ 143.065,26 (45 centros).
- Outros ajustes: Mês de Referência abre no mês anterior (antes fixo em março/2026); botão fixo
  "Voltar ao Menu" escondido com o Financeiro dentro do hub.

### 17.1 Receitas direto pela API do Bling — dez/2026

Decisão de Cardoso (08/12/2026): automatizar receitas e despesas, com a planilha só como contingência.

- **Conexão**: app privado "Ciclo Arte – Sistema de Gestão" no Bling (OAuth 2.0), autorizado com o
  usuário de **consulta** CLAUDE CONSULTA (somente leitura). Client ID/Secret nos Secrets do Supabase
  (`BLING_CLIENT_ID`, `BLING_CLIENT_SECRET`); token em `cda_bling_token` (id=1, RLS sem policies, só a
  função lê). Callback: função `bling-oauth-callback` (state de uso único em `cda_bling_oauth_state`).
- **Função `bling-api`** (verify_jwt; só admin ou equipe com projeto `financeiro`): `status`,
  `pedidos_ids {ano,mes}` (situação Atendido = 9, pela data do pedido) e `pedidos_linhas {ids ≤ 40}`,
  que devolve as **mesmas 35 colunas** da exportação "Vendas com Cadastro Completo". Renova o token
  sozinha (6 h) e respeita o limite do Bling (~3 req/s).
- **Desconto**: pela regra do total cobrado — (Σ Qtde × Preço + Frete + Outras) − Total do pedido,
  rateado pelo valor bruto dos itens; cada pedido fecha no centavo com o total do Bling.
- **Tela**: Financeiro › 1 – Receitas no Período › **🔗 Buscar no Bling** (usa o Mês de Referência;
  lotes de 30 pedidos via `paBlingApi` no hub). Monta a planilha em memória e segue pelo mesmo
  `doFile` → pré-visualização → Confirmar Importação (prestações, histórico e Realizado).
- **Despesas (Etapa 3)**: Financeiro › 2 – Despesas no Período › **🔗 Buscar no Bling** (`paDespBuscarBling`):
  `contas_pagas_ids` (contas a pagar com data de **pagamento** no mês) + `contas_pagas_categorias` (lotes de 50:
  categoria de cada conta pela descrição em Categorias Receitas/Despesas). Soma por categoria, monta a planilha
  "Categoria | Valor" em memória e segue pela mesma pré-visualização/gravação do Relatório de Pagamentos.
  Avisos: conta sem categoria (vira "SEM CATEGORIA", que bloqueia) e conta que não está "paga" total.
  Base conferida em nov/2026: 143 contas pagas = R$ 143.065,26, igual ao Realizado gravado pela planilha.
- **Telas (UX de 08/12/2026)**: nas duas telas o Bling é o caminho principal — mês + **🔗 Buscar no Bling** no topo,
  com indicador de conexão (ação `status`: "✓ Bling conectado" / "⚠ desconectado — reautorizar"). A planilha fica no
  botão **📄 Importar por planilha (contingência)**, que abre uma janela (Receitas: modal `mo-up-plan` com a área de
  arrastar; Despesas: janela `pa-plan-mo` com o arquivo + Pré-visualizar). O título da pré-visualização mostra a
  **fonte** (Bling ou planilha). Tutorial Informativo reescrito (Bling padrão, planilha contingência, conexão).
  Ajuste (08/12/2026, Cardoso): tudo numa linha só (mês · Buscar no Bling · conexão · Importar por planilha ·
  Tutorial); em Despesas o texto explicativo saiu da tela e foi para o botão **ℹ️ Tutorial** (`pa-tut-mo`). Em Receitas
  o "Sincronizar Cadastro" saiu: `doFile` passou a recarregar do banco Canais de Venda e parceiros
  (`upRecarregarCanais`, atualiza também `SB_PREV_ROWS`) antes de cada pré-visualização — o botão antigo só limpava a
  tela, não relia o cadastro. Contas sem categoria no Bling caem no centro "Sem Categoria" (igual ao Relatório).
- **Validação nov/2026**: 121 pedidos / 352 linhas iguais à planilha; total API R$ 115.912,72 × planilha
  R$ 115.912,78 — os R$ 0,06 são arredondamento por linha da exportação (Rosembaum 0,01, Duda Beat
  0,01, Shows Gilsons 0,04); a API bate com o total cobrado de cada pedido.

### 17.2 Orçamento Previsto lido do Bling — 13/12/2026

Decisão de Cardoso (13/12/2026): as previsões de despesas do ano seguinte são lançadas no Bling como contas a pagar
(fixas e variáveis, **exceto Produção**) e o sistema lê dali o Orçamento Previsto. Ele ajusta os títulos no Bling ao longo
do ano e pode ler de novo quando quiser (sem congelamento por ora; revisões registradas ficam para depois).

- **Tela**: Planejamento Anual › Orçamento › Previsto › **🔗 Buscar no Bling** (`paOrcBlingAbrir` / `paOrcBlingBuscar` /
  `paOrcBlingConfirmar` em `cda-modulo-planejamento.js`), usando o ano escolhido na tela.
- **Função `bling-api`** (novas ações): `contas_abertas_ids {ano}` — contas a pagar com **vencimento** no ano e situação 1
  (em aberto); `contas_categorias {ids ≤ 60, abertas:true}` — categoria de cada conta (sem o aviso de "não é pago"),
  com vencimento, histórico e fornecedor. Lotes de 50 pelo hub; ~5 min para ~900 títulos (limite ~3 req/s do Bling).
- **Regras**: soma por categoria → centro (nome normalizado ou apelido da Tabela Contábil); valor **anual** por centro
  (a tela continua dividindo por 12). Ficam de fora: subcontas **Produção Varejo / Produção Atacado** (mostradas à parte —
  a previsão de produção sai da receita) e as **receitas**. Contas **sem categoria** (ou categoria "Sem Categoria" /
  erro na consulta) **bloqueiam** a gravação e são listadas (vencimento, fornecedor, histórico, valor, nº no Bling).
  Categorias que não batem com um centro aparecem em "Não serão gravadas".
- **Prévia**: Realizado do ano anterior (até o último mês lançado) e **anualizado** (÷ meses × 12), Previsto atual,
  Previsto Bling, Dif. × anualizado (R$ e %), Status (novo/altera/igual/vai a zero, contra o previsto atual).
- **Gravação**: copia o previsto do ano para `cda_pa_orcamento_previsto_hist` (ano, centro, valor, snapshot_em,
  snapshot_por, motivo; RLS leitura `cda_pa_pode_ler`, inclusão `cda_pa_pode_escrever`) e faz upsert em
  `cda_pa_orcamento_previsto` de **todos os centros de despesa fora da Produção** — os sem conta no Bling vão a 0.
- **Preview**: função `bling-api-preview` (mesmo código) + `PA_BLING_FN` no módulo para apontar o Preview para ela.
- **Primeira carga (13/12/2026)**: Previsto 2027 das despesas exceto Produção = R$ 1.052.526,94 (R$ 87.710,58/mês).

## 18. Prestação de Contas — nomenclatura e desconto pelo Valor total — dez/2026

Decisões de Cardoso (08/12/2026):
- **Desconto** (importação BLING "Vendas com Cadastro Completo") = (Quantidade × Preço unitário + Frete) −
  Valor total; a coluna "Desconto proporcional total" é desprezada (o BLING repetia nela desconto já
  embutido no preço unitário — nov/2026: Luedji e-commerce 847,05 → 618,45).
- **Total Vendido** = Qtde × Preço · **Total Líquido** = Total Vendido − Desconto (sem frete) ·
  **Total Pago pelo Cliente** = Total Líquido + Frete (= "Valor total" do BLING; é a Receita do
  Orçamento Realizado) · **Base Comissão** = Total Pago pelo Cliente − deduções (Frete + Imposto +
  Operacional + Royalties) — sem imposto/op/royalties, igual ao Total Líquido.
- O rótulo antigo "Venda Bruta"/"Total Venda Bruta" (resumos, KPIs, PDFs, glossário) passou a
  "Total Pago pelo Cliente" — só o nome mudou, os valores são os mesmos. Ver também a fórmula da seção 9.
- **Status "Conferido"** (08/12/2026): fluxo Em Aberto → **Conferido** → Enviado → Finalizado. Exige eventos
  do mês concluídos (mesma trava dos demais); na reimportação mantém os % congelados (como Enviado/
  Finalizado) e, se os valores (calcP: tot, desc., frete, imp., op., royalties, líquido, comissão, qtde)
  mudarem, volta sozinho para Em Aberto com aviso listando as prestações. Selo 🟡 (classe `b-conf`).
