# Padrões de interface do Gestão Local

## Formulários e consultas

Use os controles nativos com rótulo associado e os componentes de `src/components`. A geometria comum fica em `src/forms.css`. Campos e ações de formulário têm altura mínima de 44 px, bordas de 1 px e espaçamento de 0,4 rem entre rótulo e controle. Use as cores da paleta ativa e foco visível no teclado. Os destinos do menu e botões secundários devem identificar a ação ou a consulta pelo nome.

Para pares de campos, use `.field-grid`. Alinhe o limite inferior dos controles e permita que os rótulos quebrem linha. Busca e filtros fora do formulário usam o ritmo de `.query-toolbar`. Em telas estreitas, empilhe os campos ou abra os filtros secundários em `WorkPanel`. Termos de busca e seleções ficam ativos ao fechar o painel. Mantenha a ação primária junto do título ou no rodapé do formulário.

Use `ValuePicker` para pesquisar cadastros e `FormActions` no rodapé de uma tarefa. O elemento `dialog` de `WorkPanel` contém o foco, fecha com Escape e acomoda rolagem interna. Reserve o painel compacto para avisos, filtros e confirmações curtas. Use `ConfirmAction` em exclusões, com nome do cadastro, impacto e confirmação explícita. Agrupe campos opcionais em `details` com `summary` descritivo. Exponha a resposta a operações assíncronas com `role="status"` e os erros do formulário com `role="alert"`.

## Listas e seletores

Use `sortedBy`, `sortedNames` e `searchKey` de `src/sorting.ts`. O comparador utiliza o português brasileiro, ignora maiúsculas e acentos, considera números e preserva a ordem de origem nos empates. Deixe as escolhas gerais como “Todos” e “Sem identificação” antes das opções, e “Outros” ao final. Use comparadores de data nos agendamentos, pagamentos e movimentos. Os rankings continuam classificados por resultado.

Um cadastro excluído sai das escolhas para novas operações. As consultas de histórico resolvem o identificador original ou o nome registrado na operação. Mostre filtros ativos, uma mensagem quando a busca estiver vazia e uma ação compatível com o papel da pessoa.

## Estoque e financeiro

O produto tem um cadastro único. A quantidade física e o valor em estoque podem começar com um saldo trazido pelo estabelecimento. Vincule uma despesa à compra quando a pessoa marcar essa opção. Uma reposição referencia o produto existente. Use o fluxo transacional de estoque e preserve o custo dos movimentos já registrados. Valores monetários são inteiros em centavos e quantidades são inteiros em milésimos de unidade.

A preferência “Revenda de produtos” controla o menu, os atalhos e as novas vendas de mercadorias. Os contratos de serviços, pagamentos, créditos e correções financeiras têm regras próprias. A interface e o banco devem aplicar o mesmo critério para estabelecimentos antigos. O servidor valida papel, estabelecimento, operação repetida e revisão.

## Agenda e fichas

A semana desktop tem uma régua horária, sete dias e blocos proporcionais à duração. Calcula as faixas de expediente, intervalos, folgas e exceções usando os dados do estabelecimento. Use a agenda vertical própria do celular. Mantenha o botão de detalhes acessível tanto por toque quanto por teclado.

A ficha de materiais pertence ao serviço. O custo de uma linha vem da quantidade usada na unidade do estoque e do custo médio disponível. Identifique um custo indisponível e mantenha a ficha separada da baixa física de materiais. Preserve as conversões, arredondamentos e revisões na camada de domínio.

## Verificação de mudanças

Exercite formulários com pouco espaço, texto longo, nomes com acento, teclado, modo escuro e movimento reduzido. Verifique estados vazios, registros vinculados, operação repetida e fila offline. A verificação de geometria e a galeria dos formulários ficam em `verify-forms.mjs`. O roteiro `verify-ux.mjs` e os roteiros especializados exercitam os fluxos da agenda, estoque e cadastros no navegador. Use bancos de teste isolados para movimentações e exclusões.

## Interações operacionais

- Use ActionLink para navegar a um cadastro, contratação ou recebimento e Button para executar comandos. Mantenha links informativos, menus e abas com sua semântica própria.
- Use FormActions ou o rodapé compartilhado form-actions. Alinhe campos adjacentes e preserve espaço para rótulos, mensagens de validação e foco.
- Mantenha os cabeçalhos de seções retráteis proporcionais ao conteúdo. Uma linha deve ocupar entre 44 e 60 px; a expansão deve respeitar a largura do painel.
- Na agenda, um destino válido deve remarcar diretamente. Revalide disponibilidade, revisão e permissão ao mover e desfazer. Diferencie operações em fila de operações confirmadas.
- Em telas de toque, ofereça movimentação por toque e uma alternativa por botão e teclado. Verifique os fluxos em estados vazios, preenchidos, expandidos e interativos, inclusive nas paletas claras e escuras.
