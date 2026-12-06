# Homologação comercial do Gestão Local

Branch `codex/homologacao-comercial`, criada a partir de `899514a`. A consulta a `/version.json` confirmou esse commit na implantação pública. A consulta de histórico do Supabase vinculado confirmou dez migrations em produção até `202612060001`. As migrations deste documento foram ensaiadas localmente.

## Auditoria e escopo

A interface comercial usa CloudApp, CloudDirectory e CloudFinance. O modo demo usa LocalApp e Dexie local. O catálogo comercial já continha preços, custos, duração e fichas de materiais. O simulador completo estava restrito ao fluxo local. Os dois fluxos agora compartilham a fórmula monetária. Os 29 identificadores originais de paleta continuam válidos. A galeria acrescenta Rosé Noturno e Oceano Profundo. O painel principal conserva sua composição.

A agenda tinha dupla suposição de 60 minutos, no limite do expediente e na comparação com o atendimento seguinte. O serviço selecionado agora informa os dois cálculos e o formulário aberto pelo horário. Na presença de equipe, a consulta a vagas exige escolher uma agenda profissional ou a agenda sem profissional. A RPC verifica conflitos e intervalos dentro da transação. O encaixe autorizado continua disponível.

O financeiro já possuía recebimentos parciais, devoluções de produtos, conciliação de filas, custos históricos e cancelamento de vendas. Compras de estoque só admitiam pagamento e estorno financeiro. A nova devolução ao fornecedor trata separadamente quantidade, custo, crédito comercial e restituição em dinheiro.

## Regras financeiras

Valores monetários são centavos e quantidades de estoque são milésimos da unidade. O caixa soma movimentos confirmados de entrada e saída. O aporte inicial alimenta o caixa independentemente da receita por competência. Planos, reservas e metas são gerenciais. Previsões e parcelas em aberto não alteram dinheiro recebido.

Uma sessão avulsa é reconhecida quando concluída. Na contratação de uma oferta, o relatório gerencial reconhece a venda na data do contrato. As parcelas representam a obrigação, e os lançamentos de pagamento representam caixa. Uma sessão coberta tem valor zero. O custo real de materiais é reconhecido no atendimento. O encerramento do contrato ajusta a receita na data do encerramento pelo valor final informado. Um crédito de cliente ou fornecedor permanece em aberto até o registro da devolução efetiva.

A compra aumenta quantidade e valor do estoque. A venda baixa o custo médio vigente e mantém o custo histórico. A devolução ao fornecedor limita a quantidade ao saldo físico e ao saldo da compra. Sem movimentação posterior dependente, a reversão utiliza o custo de origem. Com movimentação posterior, o estoque baixa pelo custo médio atual e o crédito do fornecedor usa o custo proporcional da compra. A diferença aparece nos custos gerenciais da data da devolução. Os registros antigos de venda e consumo são preservados. Mercadoria já consumida ou vendida exige regularizar o fato de origem antes de tentar uma devolução física.

A interface de cancelamento de venda repõe os itens restantes e mantém os valores recebidos como crédito. O operador registra a devolução externa pelo valor efetivo, inclusive em partes. A API anterior de cancelamento integral com estorno continua atendendo os clientes legados. O novo cliente usa a operação de cancelamento com crédito.

## Ofertas e fidelidade

O proprietário ativa as funcionalidades em Configurações. O catálogo, os contratos, as sessões e o extrato continuam consultáveis após desativar. Contratos ativos podem cumprir compromissos já assumidos. As ofertas preservam nome, descrição, serviços e quantidades, preços, custos, duração, desconto e prazos. Um combo pode ser executado em conjunto ou em atendimentos separados. Um pacote disponibiliza as unidades de cada serviço para agendamento futuro. A contratação congela as condições do catálogo. O sinal e as parcelas são informados na contratação.

A reserva ocupa uma unidade de serviço. Desmarcar libera a unidade. Concluir consome uma unidade e aplica a ficha de materiais na mesma transação. No combo conjunto, uma reserva bloqueia a oferta inteira e a baixa soma as quantidades de todas as fichas. A correção de conclusão pede motivo, devolve a sessão contratada e conserva materiais fisicamente consumidos. Encerrar o contrato exige tratar primeiro as reservas e declarar quanto continuará devido. O sistema mantém os recebimentos existentes.

A fidelidade começa desativada. O proprietário configura visitas, pontos por valor recebido ou pontos por serviço. Visitas e créditos por serviço exigem atendimento concluído. O modelo por valor calcula sobre o montante recebido e elegível. O catálogo de produtos pode restringir a base, e a parcela elegível das linhas é limitada pela venda e pelo dinheiro recebido. As regras capturadas no primeiro crédito permanecem associadas à sua origem. O programa registra diferenças após pagamentos, cancelamentos e devoluções. Resgates consomem os lotes com vencimento mais próximo. Uma reversão posterior a um resgate pode comprometer pontos futuros até compensar a diferença. O saldo disponível para resgate é sempre maior ou igual a zero.

Recompensas podem ser desconto fixo, percentual, cortesia ou benefício personalizado. O resgate registra o benefício descrito e movimenta os pontos. A profissional concede o benefício comercial e informa o desconto efetivo no lançamento correspondente. Pontos não compõem o caixa. Ajustes manuais exigem proprietário e motivo.

## Precificação, cadastro e lembretes

O modo simples usa materiais, outros custos e margem. O avançado soma ficha técnica, descartáveis adicionais, tempo de trabalho, rateio de custos mensais pelas horas produtivas, despesas fixas de transação, taxas e comissão. Preço sugerido = custo base ÷ (1 − margem − taxas − comissão). A sugestão arredonda ao centavo mais próximo, e o ponto de equilíbrio arredonda para cima. O custo de R$ 50 a uma margem de 40% gera R$ 83,33. A simulação mostra margem sobre venda e markup sobre custo. Aplicar ao serviço exige confirmação. Ofertas também podem servir de base para simular custos agregados.

A ficha reúne contato, aniversário com ano opcional, preferências, retorno previsto, atendimentos, recebimentos, estornos, vendas, pacotes e pontos. O histórico permite filtrar datas. As mensagens de WhatsApp são preparadas com autorização de contato, editadas e abertas pela pessoa usuária. Nenhuma notificação é enviada em massa.

O sino recalcula as ocorrências em função dos dados e do relógio enquanto o aplicativo está aberto. Preferências e leituras são individuais dentro do estabelecimento e protegidas por RLS. Pagamentos, conclusão de retorno e alterações na origem atualizam os alertas. O aplicativo não ativa Web Push. Uma mudança de rede ou de usuário conserva o isolamento do cache existente. A abertura de links de WhatsApp continua dependendo de uma ação explícita.

## Interface e atualização

No cabeçalho, o sino e o controle de estado substituem o texto de sincronização e o botão redundante de conta. O perfil segue disponível na lateral e em Mais no celular. A nova versão tem prioridade no controle compacto, seguida de conexão, erro, fila, sincronização e estado em dia. O painel detalha a sincronização e permite confirmar a atualização. A instalação continua bloqueada com dados pendentes, sincronização em andamento, formulários alterados ou outra aba do aplicativo aberta.

A galeria usa os mesmos tokens da interface e permite filtrar coleção e luminosidade. A prévia trabalha sobre o rascunho e a persistência depende de Salvar identidade. Sobre e ajuda contém FAQ pesquisável, identificação real do build instalado e cópia de diagnóstico com dados operacionais. O diagnóstico omite nomes, credenciais e registros comerciais.

## Permissões e recuperação

A RPC autentica e verifica o vínculo antes de escrever. O bloqueio da linha do estabelecimento serializa as decisões de saldo, estoque e sessão. O identificador da operação permite reenviar uma solicitação confirmada e a revisão detecta decisões sobre dados antigos. O leitor consulta dados e pode alterar apenas o próprio estado de notificações. O editor opera o catálogo e contratos e registra resgates. A ativação do programa, regras e ajustes manuais de pontos cabem ao proprietário.

Os novos registros do negócio integram o snapshot autenticado existente. Preferências pessoais de notificações ficam em tabela própria, fora da cópia do estabelecimento. O backup `cloud1` continua limitado a 4 MiB de JSON no servidor. O limite maior do envelope no navegador não amplia a capacidade da RPC. A restauração depende de `gl_private.backup_marker` no banco de origem. Possuir apenas um arquivo e sua chave não recupera esse marcador.

**Recuperação da infraestrutura atual.** Conservar uma cópia administrativa cifrada e independente do banco, com memberships, usuários, registros, recibos e marcadores, e controlar separadamente a chave do arquivo da usuária. Uma recuperação de desastre deve restaurar o conjunto em ambiente isolado, comprovar identidade e propriedade do estabelecimento, testar a autenticação e ensaiar a restauração de um arquivo real autorizado antes da troca de infraestrutura. O backup administrativo exige procedimento e responsáveis próprios.

**Alternativa para crescimento.** Criar a próxima versão do formato com snapshot transacional imutável, páginas por tamanho e ordem, compressão antes da cifra, verificação de integridade por bloco e manifesto assinado fora da infraestrutura primária. Prever chave pública verificadora, rotação e custódia independente da chave de assinatura, limites de descompressão e verificação de todos os blocos antes de restaurar atomicamente. Conservar o leitor de cloud1. Antes de adotar, medir tamanho, armazenamento temporário e custo e aprovar a custódia das chaves. Essa arquitetura requer decisão de infraestrutura.

Dados opcionais de contato e preferências servem ao atendimento. O cadastro admite correção e arquivamento. O histórico comercial pode conservar identificação e vínculos da transação. A política final de retenção, exportação individual ou anonimização em históricos e backups exige definição do responsável pelo estabelecimento. O produto não coleta fotos clínicas nem introduz campos clínicos nesta rodada.

## Ordem de implantação após aprovação

1. Confirmar visual e regras financeiras com o responsável. Revalidar histórico remoto com `supabase migration list --linked` e manter ponto de recuperação administrativo.
2. Ensaiar as cinco migrations sobre a cópia autorizada em ordem. Comparar números de estabelecimentos, usuários e contratos antes e depois.
3. Aplicar, com autorização específica, `202612060002_purchase_returns.sql`, `202612060003_offers.sql`, `202612060004_loyalty.sql`, `202612060005_client_profile.sql` e `202612060006_personal_notifications.sql`.
4. Validar com contas autorizadas de proprietário, editor e leitor. Conferir o isolamento entre dois estabelecimentos, conceder e resgatar pontos, desmarcar sessão, restaurar backup, verificar Google OAuth, Google Drive e o comportamento da PWA em dispositivos físicos.
5. Integrar o código aprovado à main e verificar o commit em `/version.json`. Verificar entrada, agenda, sincronização e atualização de uma PWA instalada com a versão anterior. Em caso de falha, interromper a liberação e preservar as novas linhas de histórico.

## Evidências reproduzíveis

`pnpm test` executa a suíte de domínio e as migrations sobre PostgreSQL embarcado (PGlite). `pnpm exec tsc --noEmit` verifica os tipos e `pnpm build` gera o cliente autenticado, o service worker e o manifesto de versão. O banco local não mede contenção de rede ou latência entre dispositivos físicos.

`node verify-cloud.mjs` exercita Edge com autenticação e transporte simulados. As opções `GL_MOBILE_AGENDA_REVIEW`, `GL_ACCESS_REVIEW`, `GL_EXPANSION_REVIEW` e `GL_COMMERCIAL_REVIEW` isolam as suítes. A última conecta as operações comerciais do navegador às migrations executadas em PGlite. `GL_SCREENSHOTS` define a pasta das capturas. Todas as contas e os registros usados nos ensaios são fictícios.

A verificação visual cobre 320×568, 360×800, 390×844, 430×932, 768, 1024, 1366×768, 1440×900 e 1920×1080. A agenda móvel também tem ensaio em paisagem. Os cenários comerciais exercitam a compra de 20 unidades por R$ 60 e a venda de cinco por R$ 50, o atendimento de R$ 150 com sinal de R$ 50, pacote de R$ 220 com sinal de R$ 110, reenvios, reservas, resgates, devoluções, permissões e restauração.

**Limites da evidência.** Os três arquivos WebP citados no briefing não vieram no diretório do anexo. A inspeção usou a interface renderizada e os componentes reais. A versão pública e o histórico de migrations foram consultados em leitura. As novas RPCs não foram executadas contra dados comerciais. Aprovação visual, ensaio em Supabase hospedado com contas de homologação e recuperação fora da infraestrutura original permanecem pré-requisitos para a decisão de lançamento.


## Resultado da rodada

| Verificação | Evidência |
| --- | --- |
| Tipos e compilação | TypeScript sem erros. Vite gerou o build autenticado, manifesto e service worker. Há avisos sobre tamanho de bundles e anotações de uma dependência. |
| Suíte de domínio, sincronização e banco | 52 testes em 20 arquivos. Inclui as cinco migrations, isolamento de leitura pessoal, crédito e estorno, consumo de sessões, fidelidade, contraste e backups. |
| Navegador comercial | O fluxo cria um novo pacote pela interface, fecha a contratação com entrada e parcelas, reserva uma sessão e verifica leitura de notificações após recarga. O adaptador de teste executa as RPCs reais em PGlite. |
| Sessão e PWA | Login, leitor, troca de conta, expiração offline, troca de estabelecimento, formulários pendentes e atualização entre builds locais exercitados em Edge. OAuth e transporte de rede simulados. |
| Produção | Consulta de versão e histórico de migrations. Nenhuma escrita em dados comerciais. |

Os arquivos de captura ficam em `test-results/comercial`. Os ensaios complementares guardam imagens em `test-results/comercial-agenda`, `test-results/comercial-acesso` e `test-results/comercial-fluxos`. O histórico de commits por etapa pode ser consultado com `git log --reverse --oneline 899514a..codex/homologacao-comercial`.
