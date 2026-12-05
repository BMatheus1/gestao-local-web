# Gestão Local

Nome provisório do aplicativo web independente. A fundação inicial contém navegação, identidade básica armazenada no navegador e configuração PWA. Os dados da instalação começam vazios.

Execute `pnpm install --frozen-lockfile`, `pnpm dev`, `pnpm test` e `pnpm build`. Para verificar instalação e funcionamento offline, use `pnpm preview` e teste depois que o service worker assumir o controle. Consulte [Auditoria inicial](docs/AUDITORIA.md).

A integração online é opcional. Consulte [configuração, segurança, cotas e homologação](docs/ONLINE.md) antes de ativá-la. A prévia local usa http://127.0.0.1:46382.
