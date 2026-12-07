# Revisão da experiência comercial do Gestão Local

Branch de revisão `codex/refinamento-ux-comercial`. Base da comparação `f2ceee1`. A galeria contém 26 comparações e sete capturas complementares. Cada imagem abre em sua resolução original. [Abrir a galeria](revisao-ux/index.html)

## Mudanças e verificações

| Área | Problema encontrado e ajuste | Verificação local |
| --- | --- | --- |
| Clientes | A busca e o filtro de aniversariantes tinham alturas e alinhamentos diferentes. O desktop ganhou controles alinhados pela base. No celular, a busca fica visível e o filtro abre em um painel. | Busca por nome, telefone e e-mail, estado de filtro, lista vazia, última visita, próximo horário e acesso ao histórico após exclusão. |
| Agenda | Cada dia repetia horários disponíveis em lista. A semana desktop usa uma régua compartilhada, blocos proporcionais à duração e colunas internas para sobreposições. | Semanas com zero, oito e 59 atendimentos, feriado, folga, horário excepcional, arraste com confirmação, clique e teclado. O formulário preservou data, hora, profissional e duração. |
| Agenda mobile | As visões específicas de dia, semana e mês permanecem disponíveis pelo seletor. | Seis dimensões, incluindo paisagem. Criação, detalhes, edição, remarcação, desmarcação, pagamento, crédito, conclusão e exclusão segura foram exercitados pelo navegador. |
| Estoque | Cadastro e compra exigiam caminhos independentes. O cadastro aceita saldo inicial, custo unitário ou total e registro opcional da compra. A reposição fica junto do produto. | Dez unidades a R$ 15 resultaram em R$ 150 de estoque. O teste de saldo inicial gerou zero despesa e zero saída de caixa. O de compra integralmente paga gerou despesa e saída de R$ 150. A reposição recalculou o custo médio sem duplicar produto ou reescrever baixas anteriores. |
| Revenda | A venda de mercadorias aparecia em todos os estabelecimentos. A preferência do proprietário controla menu, atalhos, cadastro para revenda e novas operações de venda. | Desligar e religar, inclusive após edição offline. Acesso direto, contratação de pacote, recebimentos e reenvio de operação já processada. A migração conserva a preferência das lojas com vendas anteriores ou catálogo de revenda. |
| Serviços | A ficha apresentava insumos como campos soltos. O serviço agora possui lista editável, quantidade, unidade, custo por uso e resumo de custos. | Conversão de g/kg e ml/l, quantidade fracionária, custo indisponível e gravação. A ficha de homologação usa três materiais por R$ 3,00 para um serviço de R$ 80,00. Salvar a ficha preserva o estoque físico. |
| Exclusões | Cadastros antigos misturavam ações de arquivar e reativar. O fluxo atual oferece exclusão com confirmação contextual. O servidor verifica dependências, papel e revisão da operação. | Registro livre sai das listas com uma revisão de exclusão. Cadastros com histórico mantêm os vínculos. Contratos com sessões vigentes e materiais em fichas ativas recebem proteção específica. Pagamentos e estornos continuam nas correções financeiras. |
| Ordenação | Parte das consultas refletia a ordem de carregamento. Seletores e cadastros compartilham o comparador em português. | Acentos, caixa, espaços, números, empates e “Outros” no fim. Agenda, eventos financeiros, vencimentos, dias da semana e rankings mantêm seus critérios próprios. |

## Geometria e acessibilidade

Os desalinhamentos vinham da combinação de filtros fora dos formulários, estilos locais com alturas diferentes e regras genéricas de listas de definição aplicadas também aos resumos de valores. A revisão uniformizou os controles de consulta, conservou o intervalo de 6,4 px entre rótulo e campo e ajustou as colunas de números na ficha e nos cartões do estoque. Os painéis reutilizam o diálogo nativo, foco por teclado e ações de confirmação. Os padrões de manutenção estão documentados para as próximas alterações. [Padrões de interface](PADROES-DE-INTERFACE.md)

O roteiro abriu 30 formulários em 12 combinações, gerando 360 capturas. As verificações automatizadas de limites, sobreposição, alinhamento dos campos vizinhos, botões cortados e alcance da ação final passaram com zero ocorrências. A comparação inicial contém 270 capturas dos mesmos 30 formulários em nove combinações. A checagem inclui 320, 360, 390, 430, 768, 1024, 1280, 1366, 1440 e 1920 px, paisagem de 844 × 390 e janela de 1024 × 600. A galeria inclui também a tela de clientes com tema escuro e zoom de página de 125%.

## Ambiente e reprodução

A suíte completa passou com 89 testes em 26 arquivos. O TypeScript e o build de produção passaram. No navegador também foram verificadas a expiração da sessão offline, a troca de estabelecimento e a atualização da PWA entre dois builds. O teste de edição encadeada salvou 25 ml na ficha, alterou o preço do serviço para R$ 82,00 e, ao reabrir, confirmou o custo de R$ 2,50 para o material.

O navegador foi o Microsoft Edge, controlado pelo Playwright. O SDK de autenticação usou usuários e respostas simulados. Os roteiros comerciais executaram os comandos no PostgreSQL local via PGlite com as migrations do projeto, inclusive permissões, revisões e recibos de idempotência. O roteiro de agenda mobile também usou um adaptador de sincronização simulado. Os dados de exemplo ficam nos testes. A versão anterior foi capturada diretamente do commit de base. Os três arquivos WebP mencionados no briefing não acompanharam o TXT disponível nesta rodada.

| Verificação | Execução |
| --- | --- |
| Unidade, domínio, banco, fila e autorização | `pnpm.cmd test` |
| TypeScript e distribuição com PWA | `pnpm.cmd run build` |
| Revisão específica | `GL_COMMERCIAL_REVIEW=1` com `GL_UX_REVIEW=global`, `week`, `stock` ou `directory`, seguido de `node verify-cloud.mjs` |
| Medições dos formulários | `GL_COMMERCIAL_REVIEW=1` e `GL_FORMS_REVIEW=1` |
| Ciclo financeiro e comercial | `GL_COMMERCIAL_REVIEW=1`, usando `GL_CASH_REVIEW=1` para as correções de caixa |
| Agenda mobile, autenticação e PWA | `GL_MOBILE_AGENDA_REVIEW=1` ou `GL_ACCESS_REVIEW=1`, em execuções separadas |

No PowerShell, defina as variáveis com `$env:GL_COMMERCIAL_REVIEW='1'`, por exemplo. `GL_SCREENSHOTS` aponta para o diretório local de saída. A matriz completa dos formulários desta execução está em `test-results/ux-final/depois/formularios/index.html`.

## Publicação

São necessárias as migrations `202612070001_unified_stock`, `202612070002_directory_deletion` e `202612070003_optional_resale`, nessa ordem, antes de distribuir o frontend. Nesta rodada foram aplicadas exclusivamente em bancos locais de teste. A integração à `main` e a implantação comercial aguardam a aprovação visual. A autenticação real no Supabase hospedado e o uso em aparelho físico, inclusive com teclado virtual, ficam para homologação nesses ambientes.

O build concluiu a geração do service worker. O Vite emitiu avisos de tamanho em pacotes JavaScript e o Rollup descartou uma anotação de otimização de uma dependência.
