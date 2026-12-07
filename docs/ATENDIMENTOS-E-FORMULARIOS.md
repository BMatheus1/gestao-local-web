# Correções de atendimentos concluídos e formulários comerciais

## Como corrigir um atendimento

Em **Agenda**, abra o atendimento concluído. **Editar atendimento** permite corrigir a descrição, as observações, o horário e o valor contratado. A data dos recebimentos é independente. O histórico de recebimentos permite corrigir valor, data, método ou excluir cada lançamento. A cliente e o serviço podem ser alterados quando seus vínculos permitem. Valores contratados em pacote são tratados na contratação.

**Reabrir atendimento** retorna o registro a Confirmado após verificar a disponibilidade e os horários de funcionamento. A reconclusão conserva os recebimentos, as baixas físicas anteriores e a sessão do contrato. Os pontos acompanham a situação do atendimento. Resgates anteriores continuam no extrato.

**Excluir atendimento registrado por engano** mostra o valor contratado, os recebimentos e estornos, o saldo e os vínculos que serão afetados.

| Situação confirmada pela profissional | Efeito |
| --- | --- |
| Atendimento sem vínculos | Sai da agenda, dos indicadores e das contas a receber. O histórico de correções registra a operação. |
| Dinheiro lançado por engano | Remove os lançamentos incorretos e a cobrança na mesma transação. |
| Dinheiro realmente recebido | Conserva valores, métodos e datas dos lançamentos e vincula a um crédito da cliente. O saldo fica em **Financeiro → A pagar**. Uma devolução real pode ser registrada ali, inclusive parcial. |
| Saldo legado divergente do livro de caixa | **Conferir saldo dos recebimentos** permite conciliar o total com os lançamentos existentes. A profissional pode registrar pagamentos faltantes com suas datas efetivas e prosseguir. |
| Materiais realmente utilizados | Preserva a quantidade consumida e o custo no histórico. |
| Baixa de material por engano | Com confirmação, repõe quantidade e valor pelo custo da baixa original. As vendas posteriores conservam seus custos. |
| Sessão de pacote ou combo | Libera a sessão e mantém o contrato, as demais sessões e os pagamentos da contratação. |

A correção fica registrada com o estado anterior, o estado posterior, a pessoa responsável, o horário e o motivo informado. O histórico de correções continua acessível em **Financeiro → Lançamentos → Histórico de caixa** após excluir o atendimento.

## Banco e sincronização

O bloqueio original estava em dois lugares. A tela exibia os controles apenas para determinados status e a RPC recusava a exclusão de um concluído ou de qualquer registro com a propriedade `materialCost`, inclusive zero.

A migration incremental `202612060008_completed_bookings.sql` implementa as novas operações em `gl_booking_record`. As alterações usam o bloqueio do estabelecimento, a revisão do atendimento e as revisões dos registros dependentes. O servidor valida o vínculo da usuária, grava auditoria, registra um recibo idempotente e publica as exclusões na sincronização incremental. A restauração rejeita cópias anteriores às correções protegidas. A rotina reconhece tanto as baixas comerciais quanto os identificadores de consumo preservados na importação local.

## Formulários

A exclusão de um recebimento reutilizava o painel lateral de edição com altura de tela inteira. Em 1366 × 768 px, o painel media 544 × 768 px e o conteúdo do agrupamento ocupava cerca de 275 px de altura. O rótulo e o input já começavam no mesmo ponto horizontal nesse cenário. Regras de formulário de artigos também atingiam formulários aninhados, e diferentes seletores dimensionavam campos, opções e rodapés.

O padrão compartilhado organiza campos de texto e data, seletores, textareas, grupos de opções, mensagens, confirmação e rodapés. A confirmação de exclusão ocupa a altura do conteúdo. Em 1366 × 768 px, passou a medir aproximadamente 480 × 377 px, com campo de 44 px e 6,4 px entre rótulo e campo. Em telas pequenas, as ações passam para linhas separadas quando o espaço exige. A edição conserva o formulário completo.

## Evidências visuais

| Tela | Celular | Desktop |
| --- | --- | --- |
| Exclusão de recebimento antes | [390 px](atendimentos-formularios/antes-390.png) | [1366 px](atendimentos-formularios/antes-1366.png) |
| Exclusão de recebimento depois | [390 px](atendimentos-formularios/depois-390.png) | [1366 px](atendimentos-formularios/depois-1366.png) |
| Exclusão de atendimento com recebimento e consumo | [390 px](atendimentos-formularios/vinculos-390.png) | [1366 px](atendimentos-formularios/vinculos-1366.png) |

A homologação registrou 270 capturas de 30 telas e estados nas nove larguras, além de 27 capturas de registro, edição e exclusão de pagamentos. A galeria local em `test-results/formularios/revisao/index.html` dá acesso às nove larguras. Os fluxos de caixa ficam em `test-results/formularios/depois/`. Os testes de navegador usam autenticação simulada, o aplicativo comercial compilado e um PostgreSQL local com as migrations do repositório.

## Validação e publicação

- Os 66 testes de `pnpm test` passaram em 21 arquivos. A suíte verifica regras financeiras, custo físico e relatórios, exclusão, crédito e estorno, conciliação, sessão de pacote, reabertura, reconclusão, fidelidade, conflitos de revisão, isolamento de estabelecimento e restauração.
- `verify-cloud.mjs`, com `GL_COMMERCIAL_REVIEW=1` e `GL_FORMS_REVIEW=1`, verifica o alcance das ações dos diálogos, alinhamento de campos adjacentes, limites, tamanhos de opções e sobreposição nas nove larguras. Com `GL_CASH_REVIEW=1`, verifica pagamento offline, correção de valor e data, exclusão e auditoria. O cenário de recuperação usa um link de teste autenticado e verifica a tela **Alterar senha**, inclusive quando o componente recebe primeiro a sessão inicial. A variável `GL_SCREENSHOTS` seleciona a pasta das capturas.
- As verificações comercial e de agenda mobile exercitam os fluxos anteriores de compras, contratos, agendamento e pagamentos conforme seus cenários.
- `pnpm run build` gera o aplicativo e o service worker da PWA. O Vite emite avisos sobre tamanho de bundles e anotações de uma dependência.
- Para publicar esta rodada, aplicar a migration 008 no Supabase de produção antes de disponibilizar o frontend correspondente.
