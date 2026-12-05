# Paridade funcional do Gestão Local

Referências conferidas: telas de agenda, cadastros, financeiro, materiais e relatórios do Pri Beauty Financeiro, sua auditoria financeira e a matriz do Gestão Local no commit b8ffc55. O fluxo local usa React, Dexie e transações do IndexedDB.

| Área | Estado | Comportamento disponível |
|---|---|---|
| Calendário e moeda | Reaproveitados | Calendário original, visualizações diária, semanal e mensal, máscaras de valores e quantidades. |
| Atendimentos | Adaptados | Bloqueio e liberação de dia, remarcação, arquivamento, confirmação, conclusão, sinal, descontos e cobrança. Consumo da ficha exige confirmação. |
| Clientes e serviços | Adaptados | Cadastro, edição, inativação, pesquisa, histórico de atendimento, custo da ficha e preço sugerido. |
| Compras, materiais e fornecedores | Adaptados | Estoque a custo médio, conversão entre g/kg e ml/L, compras com fornecedor opcional, conta a pagar, consumo e ajuste físico com motivo. |
| Vendas e devoluções | Implementados na web | Venda associada opcionalmente a cliente, consulta de compras no histórico do cliente, pesquisa de vendas, múltiplos itens, parcelas mensais, abatimento, devolução física, estorno e cancelamento. As entradas físicas recuperam o custo histórico da venda. |
| Financeiro | Adaptado | Caixa, previsões, dívidas, créditos, contas a pagar, estornos, aportes, retiradas e pró-labore. Conciliação bancária e repasses de cartão permanecem fora da cobertura. |
| Planejamento e metas | Implementados na web | Planos editáveis e arquiváveis, conversão confirmada em conta a pagar, reserva persistente, meta mensal, cenários cronológicos e primeira insuficiência. |
| Fechamento e relatórios | Adaptados | Demonstrativo gerencial recalculado, período livre ou mês, PDF, Excel e CSV. Posições em aberto e estoque são identificados como atuais. |
| Personalização | Adaptada | Nome, logo, tema, cor acessível e contato. O relatório identifica o estabelecimento e o período. |
| Auditoria e recuperação | Adaptadas | Histórico consultável, backup cifrado versionado, restauração transacional por estabelecimento, cópia anterior cifrada e recuperação. |
| Windows/SQLCipher | Incompatível diretamente com navegador | Importação dos backups nativos exige conversor separado. O teste de restauração cobre o formato do Gestão Local. |
| Nuvem | Implementação parcial, testada em simuladores | Sessões, RLS, sincronização incremental, agenda, estoque, caixa, registros, backup e restauração. O guia online lista as diferenças funcionais e os testes externos pendentes. |

## Dados e migrações

O banco operacional migra de modo aditivo até a versão 7. A versão 5 armazena o ponto de recuperação e a versão 6 acrescenta os planos, metas, reservas, fornecedores e dias bloqueados. A versão 7 atribui UUIDs a cadastros, horários e histórico legados, preservando as chaves numéricas locais. Backups v1 são aceitos com a nova coleção vazia. Backups v2 incluem os novos registros. O arquivo exportado não inclui a chave de recuperação.

As transações locais preservam históricos e vínculos por estabelecimento. A transferência usa um backup confirmado pelo proprietário. As migrations implementam revisões e arbitragem de conflitos por estabelecimento. A validação local cobre janelas da mesma origem.

## Limites da homologação

O fechamento é um relatório gerencial recalculável, sem bloqueio contábil do mês. O cancelamento preserva o dinheiro recebido como crédito até um estorno explícito. A devolução física informa separadamente o abatimento comercial. O cadastro de fornecedores aceita arquivamento. A recuperação automática guarda o estado imediatamente anterior à última restauração bem-sucedida. A chave usada nessa operação é necessária para recuperá-lo.

Testes reproduzíveis: pnpm test, pnpm build e, com a prévia na porta 46382, node verify-flow.mjs, node verify-commerce.mjs, node verify-restore.mjs e node verify-offline.mjs. Os testes usam dados isolados. A instalação em dispositivos Android/iOS físicos permanece para homologação.

A importação opcional aceita nomes de clientes e serviços de três relatórios Excel do Pri Beauty. Consulte o [guia online](ONLINE.md) para os formatos, limites e pendências.
