# Cobertura da reformulação do Gestão Local

A versão comercial usa as telas Cloud na sessão autenticada. O modo de demonstração em loopback usa Agenda, Management, Commerce e BackupPanel com IndexedDB. Ambos usam Shell, navegação responsiva, tokens CSS e componentes de calendário existentes. O banco, as permissões de estabelecimento e as fórmulas financeiras seguem os contratos existentes.

| Rota | Formulários e módulos | Cobertura visual e de interação | Verificação | Pendências |
| --- | --- | --- | --- | --- |
| Login e recuperação | E-mail, senha, Google, recuperação, acesso por estabelecimento | Composição branca e dourada, campo de senha visível sob ação, controles de toque, mensagens em português | Captura desktop, login e logout simulados | Sessão real de usuário e teclado físico |
| Visão geral | Indicadores, agenda do dia, vendas recentes e atalhos | Cards com dados sincronizados, controles de visibilidade, ordem e restauração | Capturas desktop e mobile, persistência e oito larguras no Playwright | Período padrão, comparativos e configuração dos atalhos |
| Agenda | Calendário, agendamento, pagamentos e ações do atendimento | Calendário compartilhado e controle segmentado online | Fluxo de agenda na demonstração e regressões de agenda e pagamento | Painel contextual por atendimento e captura dedicada |
| Clientes | Cadastro, edição e arquivamento | Busca, avatares e listagem responsiva | Cadastro em build comercial simulado e fluxo da demonstração | Contato, WhatsApp e histórico diretamente na lista online |
| Serviços | Cadastro, ficha de materiais e consumo | Busca, sugestões por segmento e campo livre para serviço próprio | Testes de consumo, calendário e cadastro local | Categoria, custo e margem completos na lista online |
| Financeiro | Lançamentos, contas, planejamento, projeção, relatórios e exportações | Pesquisa por descrição, campos monetários e superfícies compartilhadas; sugestões de categoria e pagamento na demonstração | Testes financeiros e exportações | Subáreas com filtros por período, categoria e status |
| Estoque | Cadastro, compras e movimentações | Pesquisa, sugestões de unidade e ações preservadas | Fluxos de compra, venda e custo histórico | Filtros e histórico de movimentações na interface online |
| Vendas | Venda direta e carrinho, parcelas, pagamentos, devolução | Pesquisa na listagem e controles de formulário compartilhados | Fluxos de venda, parcelas, devolução e estorno | Pesquisa dentro do seletor do carrinho e captura dedicada |
| Configurações | Identidade, conta, transferência, backup Drive e sincronização | Grupos expansíveis, prévia de nome, logo e cor, segmentos e chave protegida com ação de cópia | Restauração, atualização e regras de sincronização; inspeção do menu móvel | Gestão central de opções personalizadas, paletas com cores independentes e capturas dedicadas |

O tema inicial é Golden White. Midnight Gold, Rose Elegance, Soft Nude, Emerald, Ocean, Lavender, Minimal e Terracotta integram o seletor junto das paletas existentes. O campo hexadecimal personaliza o destaque dentro do contrato atual de identidade. Nome, logo, paleta, segmento e cor passam pela fila de sincronização existente. O menu e a ordem dos indicadores ficam neste navegador por usuário e estabelecimento. As sugestões de serviço permitem texto livre, sem criar cadastros automaticamente.

As imagens do Playwright usam registros fictícios. O teste valida larguras de 320, 360, 390, 430, 768, 1024, 1366 e 1920 px com Edge em desktop. A reprodução é feita com `node verify-cloud.mjs` e a variável opcional `GL_SCREENSHOTS` apontada para uma pasta de capturas. A instalação e o teclado em iPhone ou Android físicos exigem validação separada. O ícone e o nome instalado da PWA continuam definidos pelo manifesto.

Esta etapa não requer migration. As telas novas mantêm as chamadas e a autorização existentes. O checklist registra cobertura parcial onde um item do briefing depende de trabalho adicional.

## Refinamento para beleza e estética

No primeiro acesso de um estabelecimento sem identidade configurada, editores e proprietários podem abrir a configuração inicial no painel. O mesmo editor fica em Configurações, em **Estabelecimento, aparência e sugestões**. As áreas selecionadas e a ativação das sugestões são sincronizadas no campo de segmento da identidade. O formato preserva a leitura de segmentos legados e dispensa migration. O painel e o menu continuam com preferências individuais por conta e estabelecimento no navegador.

Os seletores pesquisáveis oferecem sugestões por área e a opção **Outros** para escrever um nome próprio. Os nomes salvos em serviços, produtos e despesas voltam a aparecer nas respectivas sugestões. O seletor também facilita escolher clientes, serviços e produtos em agendamentos, compras e vendas. As listas não geram registros nem atribuem preços automaticamente. A descrição sugerida de uma despesa é um dado do lançamento. A classificação compartilhada em categorias ainda exige um campo próprio.

O editor carrega PNG, JPEG ou WebP de até 12 MB e gera JPEG quadrado de 384 × 384 com zoom e reposicionamento. Essa imagem usa o campo de logo existente e aparece no cabeçalho e nas exportações que aceitam a marca. O nome comercial também é o nome exibido no painel. A PWA instalada segue o manifesto do produto.

O roteiro comercial do Edge exercita login, menu, persistência, onboarding e os seletores com dados sintéticos. As capturas ficam no diretório indicado por `GL_SCREENSHOTS`. Google OAuth, Drive conectado a uma conta real e teclado em aparelhos físicos requerem homologação própria.

## Agenda, financeiro e ações de histórico

- A agenda autenticada abre o dia em telas estreitas e a semana em desktop. Mantém as três visualizações e o atalho de novo horário no calendário. Tocar em um evento abre um painel com status, recebimentos e as ações já permitidas para o atendimento.
- O Financeiro coloca o resumo no topo e mostra receita, despesa por competência e caixa por mês no intervalo selecionado. As barras usam valores confirmados no banco, inclusive estornos e devoluções. Os totais de contas usam o vencimento das obrigações. Planejamento e exportações seguem no módulo.
- O painel inicial inclui receita e despesas do mês, próximos atendimentos e alertas de itens zerados ou abaixo de um mínimo registrado. As preferências de ordem anteriores são preservadas.
- Clientes, serviços e atendimentos têm lixeira com confirmação visual. O arquivamento utiliza as operações já existentes e preserva os vínculos históricos. O Financeiro e Vendas mantêm estornos e devoluções por operação.
- O novo painel de atendimento reaproveita a revisão do registro e não introduz uma operação de remarcação. Arquivamento de produtos e despesas e cancelamento completo de vendas dependem de regras transacionais próprias. Categoria compartilhada e nome de exibição independente continuam fora desta entrega.
- A revisão dispensa migrations. As capturas do Financeiro e da agenda no Playwright usam dados sintéticos. A origem comercial foi usada para validar a proteção de rota sem sessão. A validação com uma conta Google ou um aparelho físico depende de acesso específico.

## Expansão da proposta aprovada

| Área | Implementado nesta branch | Limites e validação |
| --- | --- | --- |
| Visão geral, navegação e temas | Composição de de9428a, quatro indicadores principais, gráfico, agenda semanal e preferências. Cabeçalho e superfícies compartilhados com os módulos. | O seletor de paleta, menu retrátil e navegação inferior usam o mesmo contrato de preferências. |
| Agenda | Visões diária, semanal e mensal, filtros por serviço e status, horários livres na visão diária, painel de detalhes, remarcação, cancelamento, conclusão e arquivamento já permitidos. | Remarcação por formulário ou arraste entre dias no desktop, com confirmação. Cadastro e filtro por profissional, validação transacional de conflitos e histórico de recebimentos e estornos no atendimento. |
| Financeiro e planejamento | Gráfico de caixa da Visão geral, lançamentos por competência, despesas por categoria, períodos rápidos, filtros de contas, projeção com texto e exportação. | Inclui saldo acumulado com saldo de abertura e distribuição de recebíveis por vencimento. A projeção usa o cálculo existente. |
| Clientes e Serviços | Telefone, origem, e-mail e histórico vinculado. Categorias de serviço, preço, duração, custo e ficha com busca de materiais. Edição e arquivamento acessíveis na lista. | WhatsApp exige ação explícita e número internacional brasileiro. Histórico usa o vínculo armazenado. |
| Estoque | Resumo, pesquisa, filtro, histórico, marca, classificação, categoria, estoque mínimo, edição de cadastro e arquivamento sem saldo e sem referências. | Quantidade, custo histórico e movimentações seguem as operações existentes. Equipamento fica fora do consumo em atendimento. |
| Vendas | Apresentação de custo histórico ajustado e lucro bruto, venda com itens pesquisáveis e ações existentes de recebimento, devolução e estorno. | O cancelamento integral repõe os itens ainda não devolvidos, baixa os recebíveis e registra o estorno financeiro em uma única transação. A transferência ao cliente é feita fora do aplicativo. |
| Configurações e onboarding | Nome de exibição separado, cor secundária, áreas, categorias compartilhadas, recorte com transparência opcional e ícones locais de 192 e 512 px. | O ícone PWA instalado segue o manifesto global. Renomear e arquivar categorias muda as sugestões. Registros históricos preservam o rótulo gravado. |
| Acesso, sincronização e backup | Sessão por estabelecimento, filas, revisões, recibos, backup cifrado e rotas existentes. | Google OAuth e Drive conectado a conta real e aparelhos físicos ainda requerem homologação própria. |

### Ordem de homologação e publicação

1. Em um Supabase de teste autorizado, a partir das quatro migrations anteriores, aplicar `202612050001_reschedule.sql`, `202612050002_identity_and_directory.sql`, `202612050003_catalog_operations.sql` e `202612050004_team_and_sale_cancellation.sql`, nessa ordem.
2. Usar um estabelecimento de teste para validar os papéis, os campos novos e uma consulta com sinal. Remarcar, verificar saldo e uma única entrada, tentar um horário ocupado e testar uma revisão antiga. Testar um item sem movimentação e uma despesa avulsa sem saldo pago. Operações com vínculos continuam protegidas. Crie dois profissionais, confirme horários simultâneos em agendas distintas e teste um conflito na mesma agenda. Cancele uma venda parcialmente devolvida e confira o saldo, a reposição e o estorno.
3. Com autorização para aplicar as migrations no ambiente comercial, repetir a validação de compatibilidade. Integrar à main somente após o banco aceitar os novos contratos. Conferir o commit em `/version.json`, a proteção das rotas e os fluxos básicos.

Os SQLs são incrementais e foram exercitados em PostgreSQL local incorporado. Não foram executados no Supabase comercial. As capturas de revisão usam estabelecimentos e lançamentos fictícios no roteiro Playwright. `GL_EXPANSION_REVIEW=1` ativa as verificações e `GL_SCREENSHOTS` define o diretório das imagens.
