# Revisão visual e funcional do Gestão Local

A proposta mantém a composição da Visão geral e a autenticação obrigatória. A galeria local em `test-results/refinamento/index.html` compara capturas do aplicativo no Edge com cadastros de teste.

## Agenda e integridade

| Operação | Efeito |
| --- | --- |
| Desmarcar | Confirma o cancelamento, libera a vaga, preserva o histórico e retira a previsão de cobrança. Valores já recebidos continuam visíveis como crédito. |
| Registrar estorno | Registra a devolução explicitamente no caixa e reduz o valor pago. |
| Excluir registro incorreto | Aceita apenas agendamentos elegíveis, sem pagamentos, estornos ou consumo de materiais. O banco confere o estabelecimento, a permissão e a revisão do registro. A auditoria permanece e os dispositivos recebem a exclusão na sincronização. |
| Editar e remarcar | A edição corrige descrição e observações. A remarcação valida horário, duração e profissional e preserva pagamentos. |

## Auditoria das ações

| Área | Ações disponíveis e regras |
| --- | --- |
| Clientes e serviços | Cadastro, consulta, edição e arquivamento. O histórico do cliente permite abrir um novo agendamento. |
| Produtos e materiais | Cadastro, consulta, edição, compra, consumo vinculado e arquivamento de itens elegíveis. O histórico apresenta as entradas e saídas. |
| Compras e movimentações | A compra atualiza o estoque e cria a conta vinculada. A movimentação lançada fica no histórico. O estorno financeiro é tratado na conta de origem. A reversão integral de uma compra com reposição de custo não faz parte desta entrega. |
| Despesas, receitas e contas | Consulta de valores, pagamento, estorno e cancelamento de despesa avulsa elegível. O histórico de caixa leva à conta ou ao atendimento de origem quando há vínculo. |
| Vendas | Criação, consulta, recebimento, estorno, devolução física e cancelamento completo. |
| Metas, reservas e planejamento | Edição de valores, datas e situação do cadastro. Profissionais são gerenciados na Agenda, onde podem ser reativados. |
| Categorias e sugestões | Gerenciamento das opções personalizadas e seleção das sugestões por área de atuação. |

## Acabamento e validação

As seções tinham rolagem horizontal aplicada globalmente, enquanto os controles usavam deslocamento, escala e sombra. A combinação podia recortar o foco ou o relevo de um botão junto ao limite da seção. O campo de senha também sobrepunha um botão de altura mínima ao próprio contorno. A proposta reserva espaço para o olho dentro do campo, usa uma única borda e elimina o deslocamento do botão ao pressionar. No login, o teste mede o contorno e a largura do conteúdo em nove resoluções.

O histórico de estoque mostra o número real de movimentações e o estado vazio. Os cabeçalhos expansíveis usam um indicador de direção com foco de teclado. O menu reserva a rolagem para os links. Identidade, controle e perfil ficam acessíveis. As paletas alternativas usam os mesmos componentes.

Os testes financeiros usam PostgreSQL local via PGlite. Os testes no Edge usam o SDK da aplicação com respostas de autenticação e sincronização simuladas. As capturas de celular usam dimensões de viewport. A revogação de uma sessão no Supabase hospedado e a interação com o teclado virtual em aparelhos físicos dependem de homologação própria.

A migration incremental `202612050005_booking_record.sql` habilita edição e exclusão de registros da agenda. Ela foi executada no banco de testes. A publicação e a aplicação no banco remoto dependem de aprovação.
