# Gestão Local · integração online

## Configuração de homologação

1. Em Supabase Dashboard, consulte o plano da organização e os projetos ativos de todas as organizações onde você é proprietário ou administrador. A conta Free permite dois projetos ativos. Havendo vaga, crie o projeto exclusivo Gestão Local em uma organização Free. Se o painel pedir upgrade, mantenha o teste local. A disponibilidade da conta depende de acesso administrativo.
2. No projeto novo, abra Authentication, desative o cadastro de novos usuários e ative a confirmação de e-mail. Em URL Configuration, cadastre a origem de homologação e a URL de retorno exata. Para o computador use `http://127.0.0.1:46382`. O arquivo `supabase/config.toml` descreve o ambiente local. As opções de Auth também precisam ser aplicadas ao projeto hospedado.
3. No SQL Editor desse projeto, execute uma vez, em ordem crescente, os arquivos em `supabase/migrations`. As quatro migrações iniciais criam a estrutura multiestabelecimento, as operações financeiras, a importação e o backup. As migrações seguintes atualizam a agenda, a identidade, o catálogo, o cadastro de profissionais e o cancelamento de vendas. Para um banco já criado, siga a ordem de homologação em `docs/REFORMULACAO.md`.
4. Em Authentication → Users → Invite user, convide a conta de teste. Para usuários fora da equipe, verifique as restrições do serviço de e-mail embutido e configure um SMTP já autorizado com cota gratuita, se necessário. Guarde a credencial SMTP no painel de Auth. Aceite o convite no domínio permitido. Copie o UUID do usuário de Authentication. Para uma transferência, use o UUID de estabelecimento do campo `manifest.businessId` do seu backup cifrado. Para um teste vazio, gere um UUID novo. No SQL Editor, substitua os dois marcadores e execute a transação a seguir.

```sql
begin;
insert into public.gl_workspace(id,name) values ('<UUID-ESTABELECIMENTO>', 'Loja de teste');
insert into public.gl_membership(workspace,member,role)
values ('<UUID-ESTABELECIMENTO>', '<UUID-USUARIO>', 'owner');
commit;
```

Para outra pessoa no mesmo estabelecimento, faça o convite e insira somente a associação, com papel `reader` ou `editor`. Gerencie a remoção pelo SQL Editor. Uma janela offline pode manter o último acesso autorizado até a expiração da sessão. O servidor verifica a associação em cada RPC.

5. Em Google Cloud Console, crie ou escolha um projeto exclusivo de homologação. Em Google Auth Platform, configure nome, contato, público de teste e contas de teste. Crie um cliente OAuth do tipo aplicativo da Web. Cadastre a origem da aplicação e, nos redirects autorizados, a URL de callback indicada pelo Supabase, geralmente `https://<ref>.supabase.co/auth/v1/callback`. No Supabase, em Authentication → Sign In / Providers → Google, cadastre o client ID e o client secret. O secret fica nesse painel. [Configuração oficial](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
6. Para Drive, habilite Google Drive API no projeto Google, adicione o escopo `https://www.googleapis.com/auth/drive.appdata` e a origem JavaScript do Gestão Local ao cliente web. O usuário consente ao clicar em Conectar Google Drive. O token do Drive fica em memória. O aplicativo lista backups na pasta privada da aplicação e verifica os bytes após envio. [Pasta da aplicação](https://developers.google.com/workspace/drive/api/guides/appdata)
7. No Gestão Local, copie `.env.example` para `.env.local`. Preencha `VITE_SUPABASE_URL`, a chave **publicável** `VITE_SUPABASE_PUBLISHABLE_KEY` do projeto e o client ID público `VITE_GOOGLE_DRIVE_CLIENT_ID`. Execute `pnpm install --frozen-lockfile`, `pnpm build` e `pnpm preview --host 127.0.0.1 --port 46382 --strictPort`. O build lê as variáveis no momento da compilação. Todas as variáveis VITE são públicas.
8. Para publicar quando autorizado, use um projeto **Pages Free** próprio em Workers & Pages, comando de build `pnpm build`, saída `dist`, raiz do repositório e as mesmas três variáveis públicas no ambiente apropriado. Cadastre o domínio HTTPS exato nos dois provedores OAuth antes do login. A prévia compartilhável deve usar contas e estabelecimentos fictícios. O roteamento SPA e os cabeçalhos estão em `public`. O projeto usa arquivos estáticos, sem Worker ou Cron.

## Operação e arquitetura

A compilação comercial exige configuração Supabase. Para a demonstração explícita em loopback, use o modo demo descrito no README. Com configuração Supabase, a entrada exige uma sessão e uma associação autorizada. Os bancos do navegador são separados por projeto, usuário e estabelecimento. O SDK mantém a sessão. Direitos consultados online ficam associados ao identificador da sessão para uso offline durante sua validade. A reconexão revalida a associação. O dispositivo precisa ter concluído uma entrada online para usar esse cache.

Um dispositivo grava comandos identificados por UUID no IndexedDB. O servidor bloqueia a linha do estabelecimento, verifica papel, recibo, revisão e saldo ou estoque, e grava o conjunto em uma transação. A repetição do mesmo comando retorna sua revisão. Exclusões de cadastro mantêm um registro de exclusão. Alterações financeiras rejeitadas permanecem na fila com o motivo e exigem uma decisão explícita. Depois de revisar a posição atual e descartar uma tentativa conflitante, o operador pode registrar uma nova operação.

O Realtime avisa sobre a revisão do estabelecimento. A sincronização baixa registros alterados em páginas de até 100, inclusive exclusões. Também responde à reconexão e ao retorno à janela. Falhas transitórias têm nova tentativa com espera crescente. A tela exibe os valores confirmados e a quantidade de operações na fila. Fechar a janela preserva comandos já gravados. Uma assinatura atende o estabelecimento aberto em cada janela.

RLS protege as tabelas públicas privadas de negócio. O cliente tem SELECT limitado a suas associações. As escritas passam pelas funções com busca de schemas fixada, e os auxiliares permanecem em schema privado. O projeto dispensa bucket público. Logo e cores integram o registro da identidade. Ações de backup e transferência exigem proprietário. O nome é editável e o UUID permanece estável.

## Transferência, backup e importação

- No aplicativo local, abra Configurações, gere uma chave, guarde-a separadamente e exporte o arquivo cifrado. Na versão online, entre como proprietário, abra Transferência inicial, selecione arquivo e chave e confira nome e UUID antes de confirmar. O destino precisa estar vazio. Falhas de validação desfazem a transação. O limite de conteúdo da transferência é 4 MiB.
- Em Backup do estabelecimento online, gere ou informe uma chave e baixe o arquivo ou conecte o Drive. Sincronize primeiro os dispositivos com fila pendente. A cópia cobre o estado confirmado no servidor. O backup cifra os registros e exclui sessões e tokens. Na restauração, o aplicativo baixa uma cópia do estado anterior e exige a mesma revisão do servidor. Uma alteração concorrente exige repetir a confirmação. O servidor confere o digest da cópia emitida para aquele estabelecimento. A cópia online é restaurável no projeto que mantém o registro de autenticidade. O limite online é 4 MiB por snapshot. A listagem Drive mostra até 100 cópias recentes.
- No modo local, Configurações → Importar cadastros do Pri Beauty aceita Excel gerado por **Valores a receber**, **Faturamento por serviço** e **Custos e rentabilidade**. Marque os nomes desejados e confirme o estabelecimento. O processo cria a cópia anterior cifrada, evita duplicatas por tipo e nome e informa totais. Use Recuperar cópia anterior para voltar àquele estado. As planilhas são relatórios resumidos. A reconstrução de pagamentos, históricos, materiais e configurações requer exportação transacional com IDs e vínculos. O arquivo nativo PRIBAK01 contém um banco SQLCipher autorizado pelo aplicativo de origem.
- O aviso de atualização permite continuar com o formulário aberto. A aplicação reinicia quando a pessoa aceita e o novo service worker assume. Uma falha durante instalação mantém o worker ativo. A instalação e a fila dependem do armazenamento do navegador.

## Consumo e custo

A meta é **R$ 0/mês** dentro dos planos gratuitos. Como referência, 3 dispositivos recebendo 200 registros de 1 KiB por dia durante 30 dias transferem cerca de 18 MB de dados de negócio, antes de protocolo, autenticação, carga inicial e backups. O consumo real depende principalmente de logos, quantidade de operações, recibos, histórico e frequência das cópias.

No Supabase acompanhe Usage mensalmente, especialmente espaço do banco (500 MB por projeto), egress (5 GB), MAU (50 mil), mensagens Realtime (2 milhões) e pico de conexões (200). O limite de Storage é 1 GB. Para dimensionar o banco execute `select pg_size_pretty(pg_database_size(current_database()));`. Acompanhe logs de Auth para recusas e limites de e-mail. No Pages acompanhe builds (500/mês no Free, um simultâneo). O aplicativo usa zero invocações de Workers. Se atingir uma cota, identifique o item em Usage, examine tamanho de logo e cópias, número de abas e frequência dos builds antes de retomar o serviço afetado. [Supabase Free](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/)

## Relatório de testes e roteiro de homologação

`pnpm test` executa lógica local, PostgreSQL incorporado PGlite, IndexedDB simulado, transporte Drive simulado e leitura de Excel sintético. As migrations são executadas integralmente. Os testes de concorrência usam comandos com revisões concorrentes e reenvio de operação. PGlite usa uma conexão local. A medição com conexões simultâneas reais requer o projeto de teste.

No Edge, com a prévia de demonstração em 46384, execute `node verify-flow.mjs`, `node verify-commerce.mjs`, `node verify-restore.mjs`, `node verify-offline.mjs`. Com o build em dist-demo, execute também `node verify-update.mjs`. O teste `node verify-cloud.mjs` gera uma PWA temporária e abre uma prévia isolada na porta 46383 com Auth e REST simulados. Os cenários usam dados fictícios. A compra de R$ 60 e a venda de R$ 50 deixam 15 unidades, custo vendido de R$ 15, lucro bruto de R$ 35, margem de 70% e fluxo líquido de −R$ 10. O atendimento de R$ 150, com sinal de R$ 50 e quitação de R$ 100, termina com saldo zero.

| Homologação com conta de teste | Resultado esperado |
|---|---|
| Desktop e outro navegador, usuários de dois estabelecimentos | Convite, confirmação, recuperação e login Google funcionam. Reabrir mantém sessão válida. Trocar de conta mostra somente o estabelecimento autorizado. |
| Android Chrome e iPhone Safari, instalar pela opção do navegador ou Adicionar à Tela de Início | Ícone abre a aplicação. Testar teclado, navegação, telas e retorno do OAuth à PWA instalada. |
| Efetuar os dois cenários financeiros em aparelhos distintos | Revisões convergem; conferir itens, custo, caixa e saldo. Tentar receber a mesma pendência nas duas telas. |
| Abrir após sincronizar, desligar rede, lançar, fechar e retornar | A fila persiste para a mesma sessão. Ao reconectar, cada operação recebe confirmação ou conflito explícito. |
| Personalizar nome, logo e cor e exportar relatório no outro dispositivo | Identidade convergente e valores confirmados no PDF, Excel e CSV. |
| Transferir cópia de estabelecimento fictício, repetir, trocar arquivo ou destino | Primeira importação preserva vínculos; repetição idêntica é idempotente; destino incompatível é rejeitado. |
| Conectar e desconectar Drive, restaurar e provocar alteração concorrente | Arquivo cifrado confirmado, cópia anterior disponível e conflito de revisão visível. |
| Instalar novo build com formulário aberto e fila persistida | Aviso aparece; recusar mantém rascunho; aceitar recarrega com dados e fila persistidos. |

### Vendas e materiais

No financeiro online, use **Venda com itens e parcelas** para escolher produtos, desconto, sinal e primeiro vencimento. O banco confirma a baixa de todos os itens em uma transação. A devolução física repõe o custo histórico proporcional do item e registra o abatimento informado. O estorno do dinheiro recebido é uma operação separada. Em **Ficha de materiais por serviço**, informe a quantidade de cada insumo na unidade de estoque. Após concluir um atendimento, confirme **Consumir materiais da ficha**. A operação rejeita ficha desatualizada, saldo insuficiente e segunda baixa.

## Limitações desta entrega

A interface online cobre os comandos descritos acima. Ainda há diferenças em relação aos módulos locais, como a parametrização de preço sugerido por margem, comissão e hora de trabalho. A restauração exige a chave guardada pelo usuário. A tela de aprovação e envio de convites é a do administrador Supabase. A reserva Free da organização, OAuth Google, e-mail, Drive real, Realtime com dispositivos físicos e publicação dependem de configuração e homologação externas.

## Resultado da execução

29 testes automatizados em 16 arquivos passaram. Os seis roteiros Edge passaram, incluindo recarga offline, troca de contas com Auth simulado e atualização controlada da PWA. A build local gerou 23 entradas no precache. Os testes de banco e de Drive usaram dados fictícios.

## Histórico

Em 4 de dezembro de 2026 a base local d9cf52f recebeu quatro migrations, cliente Supabase, fila por estabelecimento, autorização por papel, relatórios online, backup Drive, atualização da PWA e importação seletiva de nomes por Excel. A validação do formato de configuração e o adaptador de upload e leitura verificada do Drive foram adaptados do Meu Ateliê.

A rodada comercial e a ordem das cinco migrations incrementais estão no [relatório de homologação comercial](HOMOLOGACAO-COMERCIAL.md).
