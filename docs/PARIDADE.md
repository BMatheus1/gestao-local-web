# Paridade funcional local

| Funcionalidade de referência | Estado no Gestão Local | Cobertura e diferença |
|---|---|---|
| Calendário diário, semanal e mensal | Reaproveitada integralmente como componente | AgendaCalendar, navegação e cálculo de intervalos |
| Formatação e entrada brasileira de moeda e quantidade | Reaproveitada integralmente | domain.ts e testes originais |
| Agenda e atendimentos | Reaproveitada parcialmente | Calendário original, cadastros locais, confirmação, conclusão, remarcação, arquivamento e recebimento. Desconto discriminado e consumo manual de ficha disponíveis. Bloqueio de dias pendente |
| Clientes e serviços | Reaproveitada parcialmente | IDs compatíveis com a agenda, pesquisa, edição, inativação, contato, preço, duração, custo estimado e histórico de atendimento. Ficha técnica local com custo proporcional, taxas e margem |
| Pagamentos e pendências | Necessita adaptação, em andamento | Motor local em centavos, pagamento parcial, estorno e crédito por redução de preço. Faltam taxas por meio e conciliação |
| Despesas, compras e investimentos | Reaproveitada parcialmente no comportamento | Despesas independentes, vencimentos, parcelas e recorrência mensal. Compra integrada ao financeiro e ao custo do estoque |
| Indicadores e relatórios | Reaproveitada parcialmente | Caixa, previsão, dívida, pendências, projeção simples e movimentação do período. Gráficos, exportações e fechamento pendentes |
| Estoque, fornecedores, consumo, correções e custo histórico | Parcial | Compras, vendas, consumo e custo médio. Fornecedores, ajustes físicos e devoluções pendentes |
| Metas, retiradas e aportes | Ainda não implementada | Exigem classificação financeira específica |
| Configuração de marca | Reaproveitada parcialmente | Nome, contato, temas, paletas, contraste, logo e destaque. Identidade em documentos pendente |
| Histórico de operações | Reaproveitada parcialmente | Cadastros, agenda, despesas e pagamentos gravam auditoria. Consulta global detalhada pendente |
| Segurança e cópias SQLCipher/Tauri | Incompatível com navegador na implementação original | Requer restauração, criptografia e autenticação próprias da web |
| Executável Windows e IPC | Desnecessária para o MVP web | Distribuição web/PWA priorizada |
| Vendas de revenda, projeção conservadora por data | Parcial | Venda de múltiplos itens e projeções datadas disponíveis. Faltam devoluções, parcelamento de vendas e planos persistentes |

A identidade foi consolidada no banco operacional na versão 4. Consulte [validação e limitações](ENTREGA-LOCAL.md).