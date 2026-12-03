# Paridade funcional local

| Funcionalidade de referência | Estado no Gestão Local | Cobertura e diferença |
|---|---|---|
| Calendário diário, semanal e mensal | Reaproveitada integralmente como componente | AgendaCalendar, navegação e cálculo de intervalos |
| Formatação e entrada brasileira de moeda e quantidade | Reaproveitada integralmente | domain.ts e testes originais |
| Agenda e atendimentos | Reaproveitada parcialmente | Calendário original, cadastros locais, confirmação, conclusão, remarcação, arquivamento e recebimento. Faltam bloqueio de dias, consumo de materiais e desconto discriminado |
| Clientes e serviços | Reaproveitada parcialmente | IDs compatíveis com a agenda, pesquisa, edição, inativação, contato, preço, duração, custo estimado e histórico de atendimento. Falta ficha técnica de materiais |
| Pagamentos e pendências | Necessita adaptação, em andamento | Motor local em centavos, pagamento parcial, estorno e crédito por redução de preço. Faltam taxas por meio e conciliação |
| Despesas, compras e investimentos | Reaproveitada parcialmente no comportamento | Despesas independentes, vencimentos, parcelas e recorrência mensal. Compra com estoque pendente |
| Indicadores e relatórios | Reaproveitada parcialmente | Caixa, previsão, dívida, pendências, projeção simples e movimentação do período. Gráficos, exportações e fechamento pendentes |
| Estoque, fornecedores, consumo, correções e custo histórico | Ainda não implementada | Requer transações integradas a compras e vendas |
| Metas, retiradas e aportes | Ainda não implementada | Exigem classificação financeira específica |
| Configuração de marca | Reaproveitada parcialmente | Nome, contato e tema básico. Logo, cor personalizada e documentos pendentes |
| Histórico de operações | Reaproveitada parcialmente | Cadastros, agenda, despesas e pagamentos gravam auditoria. Consulta global detalhada pendente |
| Segurança e cópias SQLCipher/Tauri | Incompatível com navegador na implementação original | Requer restauração, criptografia e autenticação próprias da web |
| Executável Windows e IPC | Desnecessária para o MVP web | Distribuição web/PWA priorizada |
| Vendas de revenda, projeção conservadora por data | Ainda não implementada | Requisitos novos do Gestão Local |

A identidade v1 permanece no banco original. A migração aditiva v2 do banco da agenda conserva IDs e vínculos existentes. Cadastros, agenda, despesas, recebimentos e auditoria compartilham esse banco. O isolamento por identificador local não fornece autenticação remota.

Validação reproduzível: pnpm test, pnpm build e, com a prévia na porta 46382, node verify-flow.mjs. O teste Edge usa contexto descartável.
