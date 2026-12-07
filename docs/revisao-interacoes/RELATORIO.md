# Revisão de interações do Gestão Local

A [galeria visual](index.html) contém 24 capturas originais do navegador. A comparação usa o commit de produção de referência `534706d` e a branch local `codex/interacoes-e-acabamento`. Os dois arquivos WebP citados no texto do pedido não acompanharam o anexo desta rodada. Reproduzimos os estados da versão anterior com registros de homologação.

## Agenda

O callback de arraste em CloudFinance definia dropStart e abria a ficha. O usuário ainda precisava confirmar o formulário. ManagedCalendar agora envia a operação reschedule existente com o identificador, a revisão, o profissional, a duração e o novo início. A ficha continua oferecendo remarcação manual.

Na semana, a prévia mostra início e término e usa a distância entre o ponteiro e o início do atendimento para calcular o destino em intervalos de 15 minutos. No mês, o movimento conserva a hora. Uma indisponibilidade abre o seletor compacto. No celular, o toque simples abre os detalhes, o toque prolongado permite arrastar, e o botão lateral oferece escolha de data e hora com toque ou teclado.

A agenda mostra a nova posição como pendente até a sincronização. Se o servidor rejeitar a operação, volta a mostrar o registro confirmado. O Desfazer utiliza uma nova operação com a revisão da reserva confirmada. A confirmação é vinculada ao identificador de auditoria da remarcação. Uma edição posterior, um horário ocupado ou uma alteração de permissão podem impedir o retorno. O banco continua validando expediente, intervalo, contrato e profissional dentro da operação existente.

## Ficha, aparência e componentes compartilhados

- A ficha reúne contato, indicadores, agenda e contratação de pacote e combo. As seções de histórico, lembretes, comunicação, contratos e fidelidade preservam as informações vinculadas.
- Dezesseis ocorrências existentes de links operacionais receberam tratamento visual. Quinze passaram a usar ActionLink e o link externo para o WhatsApp recebeu o estilo de ação secundária. A nova ação Contratar combo elevou para 16 os usos de ActionLink.
- ColorField reúne nome, amostra, hexadecimal e indicador de abertura. A edição avançada informa valores inválidos. As restaurações de paleta e tema têm controles próprios. O rodapé aproxima Cancelar prévia e Salvar identidade.
- O inventário por árvore sintática em verify-interface-inventory.mjs percorre todos os TSX de src. Identificou 55 pares details/summary, 36 formulários e sete declarações de dialog. Links de navegação, abas e atalhos do painel recebem o estilo do contêiner. O atalho de acessibilidade preserva sua semântica. Os números contam ocorrências no código, não elementos renderizados.
- Os novos padrões estão em [Padrões de interface](../PADROES-DE-INTERFACE.md).

## Validação local

| Verificação | Resultado |
| --- | --- |
| TypeScript, build Vite e geração da PWA | Aprovados. O build mantém avisos de tamanho de bundle e de anotações de dependências. |
| Vitest | 91 testes em 26 arquivos. Inclui dois testes de remarcação e reversão com pacote e combo. |
| Formulários | 30 estados em 12 resoluções, de 320 × 568 a 1920 × 1080, incluindo paisagem. Foram 360 medições sem falhas nas verificações do roteiro. |
| Interações da agenda | Arraste real na semana e no mês, preservação do horário mensal, destino ocupado, escolha contextual, posição original sem comando, confirmação, desfazer, reconexão, rejeição por revisão e retorno à posição confirmada. |
| Mobile e teclado | Toque emulado via protocolo do navegador, botão de movimento operado por teclado, visões diária, semanal e mensal, detalhes, criação, edição, desmarcação, pagamento e exclusão. |
| Banco e integridade | RPCs executadas em PostgreSQL local via PGlite. A suíte cobre pagamento parcial e sinal, profissional, intervalo, expediente excepcional, recusa por permissão, operação repetida e revisão antiga. Asserções comparam contrato, lançamentos, datas financeiras, estoque e pontos antes e depois de remarcar e desfazer. Há teste de desfazer com o horário anterior ocupado. |
| Regressão de módulos | Rotas, revenda opcional, estoque, fichas técnicas, contratação de pacote, reserva de sessão, histórico de caixa, pagamentos offline, preferências, notificações, cores e tema escuro. |
| Temas | Seleção das miniaturas da galeria, validação de hexadecimal personalizado, restauração e cancelamento da prévia. |
| Testes visuais | Capturas com registros de teste, estados expandidos e inspeção das imagens. Os roteiros verificam rotas, dimensões, controles e estados específicos. |

Os testes usaram Edge, transporte de rede controlado, IndexedDB local e banco de homologação em memória. Concorrência foi exercitada por revisões divergentes, com rejeição também simulada na interface. A verificação em aparelho físico e a aprovação visual do responsável continuam pendentes. Nenhuma migration foi necessária. Produção e main ficaram fora da rodada.

## Arquivos

- **Remarcação e sincronização** — CloudFinance, CloudCalendar, ManagedCalendar, agenda-move, cloud-sync, AgendaCalendar, WeekTimeGrid, MobileAgenda e DayAvailability.
- **Ficha e navegação** — CustomerProfile, CloudDirectory, CloudOffers, CloudLoyalty, CloudStock, Agenda, LocalApp, Management, Commerce, OverviewAgenda, SystemStatus, NotificationCenter e ActionLink.
- **Controles** — CloudIdentity, ColorField, StockForm e forms.css.
- **Verificação** — tests/cloud-postgres.test.ts, verify-cloud.mjs, verify-commercial.mjs, verify-ux.mjs, verify-ux-agenda.mjs, verify-interactions.mjs e verify-interface-inventory.mjs.

Para reproduzir o roteiro específico em PowerShell, utilize o diretório do projeto.

```powershell
$env:GL_COMMERCIAL_REVIEW = '1'
$env:GL_UX_REVIEW = 'interactions'
$env:GL_SCREENSHOTS = 'test-results/interacoes/depois'
node verify-cloud.mjs
```
