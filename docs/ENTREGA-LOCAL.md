# Validação da versão local

## Executar

Use pnpm install --frozen-lockfile e pnpm build. Inicie a prévia com pnpm preview --host 127.0.0.1 --port 46382 --strictPort. Os testes de navegador usam o Microsoft Edge instalado e contextos descartáveis.

## Homologação

1. Em Configurações, salve nome, tema, paleta, destaque e logo.
2. Em Estoque, cadastre um item para revenda com preço de R$ 10. Compre 20 unidades por R$ 60 e registre R$ 60 pagos.
3. Em Vendas, venda 5 unidades e receba R$ 50. Confira lucro de R$ 35, margem de 70%, saldo físico de 15 unidades e valor restante de R$ 45. O efeito conjunto no caixa é de menos R$ 10.
4. Para precificar um serviço, registre a compra de um material de uso interno ou misto. Em Serviços, edite o cadastro, informe quantidades, valor da hora, taxas, custos indiretos e margem. Salve a ficha. Após concluir um atendimento, registre o consumo na seção Atendimentos do Financeiro.
5. Em Financeiro, confira vencimentos e simule gastos. O cenário conservador exclui entradas pendentes. A simulação avulsa dura enquanto o módulo está aberto. Em Planos, metas e capital, salve o gasto ou a reserva para reutilizá-los após recarregar.
6. Em Configurações, gere uma chave de recuperação, guarde-a e exporte a cópia cifrada. Use Verificar arquivo de backup para autenticar e conferir suas tabelas. Use Restaurar arquivo selecionado para substituir os dados deste estabelecimento após confirmação. Use Recuperar cópia anterior com a chave da restauração para voltar ao estado anterior.

## Persistência e integridade

O IndexedDB operacional usa migrações aditivas. A v3 inclui itens, movimentos e vendas. A v4 inclui estabelecimentos. A transferência local da identidade preserva o UUID e mantém a fonte legada como salvaguarda. Compras entram no valor do estoque. O custo médio móvel é distribuído proporcionalmente na saída, com arredondamento em centavos. As linhas da venda guardam preço e custo daquela operação. O consumo de serviço é manual e idempotente.

## Verificações

Execute pnpm test, node verify-flow.mjs, node verify-commerce.mjs, node verify-restore.mjs e node verify-offline.mjs. O último teste verifica quatro rotas offline no Edge nas larguras 360, 390, 768, 1024, 1366 e 1920 px, inclusive recarga. Instalação em iOS e Android e atualização entre duas versões em dispositivo real continuam pendentes.

## Preparação para hospedagem

Cloudflare Pages pode construir com pnpm build e servir dist. O projeto contém fallback SPA, headers e controle de cache. O passo de publicação depende de autorização. A fase online exige um projeto Supabase independente, migrations, autenticação, RLS e homologação antes de transferir qualquer dado. O uso remoto atual pelo aplicativo é zero. Como referência para um piloto hipotético, 10 lojas × 100 operações/dia × 2 KB × 30 dias representam cerca de 60 MB de payload/mês por cópia transmitida, antes de metadados, reenvios e anexos. O consumo real depende do protocolo implementado.

O plano gratuito do Supabase lista 500 MB de banco por projeto e 5 GB de egress. O Cloudflare Pages Free lista 500 builds/mês e 20.000 arquivos por site. [Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Cloudflare](https://developers.cloudflare.com/pages/platform/limits/)
