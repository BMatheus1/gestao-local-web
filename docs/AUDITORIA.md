# Auditoria inicial

## Pri Beauty Financeiro 0.7.0

A base correta é D:\Pri beauty financeiro. O frontend React usa formulários com Zod e React Hook Form. O motor financeiro está em Rust e calcula em centavos. O banco SQLCipher, a sessão, os seletores nativos e o backup são integrados ao Tauri. O frontend depende da API nativa para gravações.

Preservar os fluxos de atendimento, agenda, clientes, serviços, estoque e compras, fornecedores, metas e relatórios. Portar regras transacionais de pagamentos, consumo, estornos e custo histórico para o domínio web e para operações confiáveis no servidor. O relatório da base aponta pendências de pagamentos parciais em contas a pagar, conciliação, repasses, transferências e rastreabilidade de relatórios.

## Meu Ateliê 0.5.5

O projeto usa Vite, React Router, Tailwind, Dexie, Zod, Decimal.js e Vite PWA. Há migrations Supabase para membros, onboarding privado, revisão de workspace, sincronização incremental, gravação confiável e Google Drive. O repositório local valida dados e relações em transação. A suíte inclui Vitest, Playwright e PostgreSQL local via PGlite.

Adaptar os contratos de persistência, revisão e reconexão, RLS, backup autenticado, temas e navegação. A persistência de snapshots deve ser reavaliada para operações financeiras concorrentes. O sistema web deve validar integridade e idempotência no servidor ao lançar pagamentos, compras e vendas.

## Fundação independente

O projeto desktop já existente em D:\meu-negocio-desktop usa a fundação Tauri e contém um serviço comercial. O novo destino web é D:\gestao-local-web. A marca provisória fica em src/identity.ts. Cada identidade recebe um UUID estável e fica no IndexedDB desta aplicação. Nenhuma configuração operacional ou credencial de produção foi reaproveitada.

Pendências para homologação incluem logo, paletas e contraste, paridade funcional, motor financeiro, Supabase e RLS, sincronização, backups e importação, validação offline e testes de navegador. A criação de recursos externos e a publicação são etapas posteriores.
