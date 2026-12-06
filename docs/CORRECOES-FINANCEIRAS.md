# Pagamentos retroativos e correções financeiras

Implementação na branch `codex/correcoes-financeiras`. A versão autenticada usa a fila Dexie e as operações transacionais do Supabase. Os testes utilizam estabelecimentos fictícios.

## Como usar

- Em Agenda, abra Novo atendimento, escolha cliente, serviço e início. Marque **Atendimento já realizado** para concluir no mesmo envio. O valor já recebido é independente do valor contratado. Em uma sessão de pacote o recebimento pertence ao contrato.
- Em uma conta, venda, contrato ou atendimento, abra **Registrar pagamento**. Escolha Pagamento ou Estorno, informe o valor, a data financeira e, se desejar, a forma de pagamento. O atalho da agenda preenche a data do atendimento. O calendário permite escolher outro mês.
- Compras, carrinho de venda e contratações têm datas separadas para origem e pagamento inicial. Despesas usam competência e vencimento. Aportes, retiradas, pró-labore e devoluções físicas têm data própria.
- Em **Financeiro → Contas → Histórico de caixa**, filtre por intervalo, tipo, origem, cliente, categoria ou forma. O lápis corrige a linha. A lixeira invalida o lançamento original. **Ver origem** abre a obrigação vinculada. As mesmas ações aparecem nos recebimentos do atendimento. O histórico de correções inclui edições e exclusões.
- Na despesa avulsa, o lápis ajusta descrição, categoria, competência, vencimento, valor e observações. A exclusão conjunta exige confirmar explicitamente que todos os pagamentos vinculados foram incorretos. Uma compra de estoque usa devolução física para corrigir itens.

## Regras e armazenamento

A data fixa em formulários e a ausência de uma operação que corrigisse simultaneamente caixa e origem causavam o problema. A migration incremental `202612060007_financial_corrections.sql` acrescenta `gl_correct_finance`, envolve a RPC financeira vigente, integra o trigger de fidelidade e valida datas na criação do recibo. Datas financeiras trafegam como datas civis. O servidor usa o fuso do expediente e adota America/Sao_Paulo quando ainda não há expediente cadastrado. O horário de auditoria é o instante da alteração.

O servidor verifica associação e permissão, bloqueia o estabelecimento, compara as revisões, concilia o saldo com os lançamentos existentes e grava tudo na mesma transação. Reenvios com o mesmo identificador retornam o recibo. A interface informa quando a operação entrou na fila. Rejeições de sincronização ficam associadas ao comando.

Na correção de valor, somente a diferença ajusta o total pago. Projeções de parcelas continuam distribuindo o total pago pelas parcelas contratadas. Corrigir apenas a data mantém valor, sessões, estoque, custo e pontos. A exclusão grava uma revisão com corpo nulo e uma auditoria com origem, operador, motivo e valores anteriores. Um estorno real mantém o recebimento original e registra um movimento negativo na sua própria data.

Compras e vendas retroativas usam o estoque disponível e a avaliação de custo no momento do lançamento. Custos históricos de operações anteriores são preservados. Ao concluir um atendimento anterior, a operação reutiliza as regras de materiais e baixa de sessões. Falhas no pagamento ou no consumo revertem a operação combinada.

A fidelidade usa a data de concessão para a validade do lote existente. Alterações de valor recalculam os pontos elegíveis usando as regras registradas no lote. O histórico do resgate permanece e os pontos já usados são considerados no saldo disponível. Divergências legadas entre recebimentos e saldo agregado bloqueiam a correção daquele vínculo. Estornos que ficariam sem cobertura exigem corrigir primeiro o lançamento dependente.

O backup atual conserva a auditoria e o estado corrigido. Para impedir que uma restauração reative movimentos incorretos, uma cópia anterior a uma correção que não contenha seu histórico é recusada. Essa restrição também se aplica a cópias antigas autênticas do mesmo estabelecimento.

## Homologação local

| Cenário | Resultado observado |
| --- | --- |
| Atendimento anterior e sinal | Atendimento em 01/12, concluído e pago em 02/12. Reenvio preservou um único recebimento. Pagamento futuro reverteu a criação combinada. |
| Mudança de mês | Caixa transferido para novembro. Competência, total recebido e situação preservados. |
| Valor e exclusão parcial | R$ 150 corrigidos para R$ 120 deixam R$ 30 a receber. Excluir a segunda parcela de R$ 100 mantém os R$ 50 iniciais. |
| Estorno | Entrada de R$ 150 em novembro e estorno de R$ 50 em dezembro deixam R$ 100 pagos. Tentativa de mover o recebimento para depois do estorno foi recusada. |
| Despesa | Edição de competência, categoria, valor e vencimento. Exclusão conjunta sem confirmação recusada. Com a confirmação das revisões, despesa e pagamento saíram dos totais. |
| Estoque | Compra de 20 por R$ 60 e venda de cinco por R$ 50. Após a correção financeira restaram 15 unidades avaliadas em R$ 45, custo da venda de R$ 15 e lucro bruto de R$ 35. |
| Pacote | R$ 220 contratados, R$ 110 corrigidos para R$ 100. Duas sessões concluídas preservadas e R$ 120 a receber. |
| Fidelidade | O lote elegível passou de quatro para dois pontos após correção e para zero após exclusão. Os três pontos já resgatados e a validade foram preservados. |
| Concorrência, segurança e legado | Duas correções com a mesma revisão produziram um único sucesso. Leitor, estabelecimento alheio, revisão antiga e saldo legado divergente foram recusados. |
| Offline e backup | O navegador enviou após reconexão o pagamento com a data originalmente selecionada. Após exclusão, a linha continuou ausente na recarga. Cópia corrigida aceita e anterior à correção recusada. |
| Indicadores e exportação | O caixa, a competência, a projeção de saldo e o alerta de atraso refletiram a correção. O valor do período foi verificado nos arquivos PDF, Excel e CSV gerados. |
| Fuso | A virada de ano à meia-noite em São Paulo passou no teste de limite com instantes UTC dos dois lados. |

A suíte passou com 57 testes em 21 arquivos. O build inclui TypeScript e geração da PWA. O navegador Edge exercitou pagamento retroativo offline, edição, exclusão e auditoria em ambiente local com autenticação simulada e PostgreSQL PGlite. As capturas estão em `test-results/financeiro-retroativo/correcao-1366.png`, `correcao-390.png` e `correcao-320.png`.

Para reproduzir, execute `pnpm test` e `pnpm run build`. Para o teste de navegador, defina `GL_COMMERCIAL_REVIEW=1`, `GL_CASH_REVIEW=1` e `GL_SCREENSHOTS=test-results/financeiro-retroativo` antes de executar `node verify-cloud.mjs`.

## Implantação

Conferir o histórico remoto e aplicar as migrations pendentes em ordem com autorização para o Supabase comercial. A migration 007 depende das versões anteriores, incluindo pacotes, fidelidade e horários do estabelecimento. A publicação do frontend depende da atualização do banco. A homologação descrita aqui é local.
