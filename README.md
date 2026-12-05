# Gestão Local

A versão comercial usa autenticação Supabase em todas as rotas. Para compilar, configure a URL e a chave publicável conforme `.env.example`, instale com `pnpm install --frozen-lockfile` e execute `pnpm build`. O cliente Google Drive é opcional. O comando `pnpm dev` também usa autenticação.

## Produção

O Cloudflare Pages usa a branch main, o comando `pnpm run build` e o diretório `dist`. Configure as duas variáveis Supabase no ambiente **Production** do projeto Pages. O arquivo de exemplo Wrangler foi reservado para uso manual local para que a integração Git use as opções do painel. O arquivo público `/version.json` informa o commit que o Pages incorporou ao build.

Cadastre https://gestao-local-web.pages.dev como Site URL e como URL de retorno permitida no Supabase Auth. Para Google OAuth, registre o callback exibido pelo Supabase no cliente Google e configure o segredo somente no provedor Supabase. Para Drive, habilite a Drive API, autorize a origem JavaScript da aplicação e configure o client ID público em VITE_GOOGLE_DRIVE_CLIENT_ID. Faça novo build após mudar variáveis.

## Demonstração e testes

O modo demonstração exige seleção explícita e funciona em loopback. Use `pnpm exec vite build --mode demo` e `pnpm exec vite preview --mode demo --port 46384 --strictPort`. A saída é `dist-demo`. Os roteiros verify-flow, verify-commerce, verify-offline, verify-restore e verify-update usam esse modo com dados fictícios. O roteiro verify-cloud usa build comercial temporário com Auth e REST simulados.

Execute `pnpm test` para testes de domínio, sincronização e autorização do banco. Para procedimentos operacionais, consulte [o guia de configuração](docs/ONLINE.md).