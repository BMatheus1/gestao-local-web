import { sortedBy, sortedNames } from "./sorting";
import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Copy,
  Info,
  RefreshCw,
  Search,
} from "lucide-react";
import BrandMark from "./components/BrandMark";
import { useAvailableVersion } from "./UpdateNotice";
const answers = [
  [
    "Primeiros passos",
    "Por onde começo?",
    "Abra Configurações, informe o nome e os horários do estabelecimento. Depois cadastre uma cliente e um serviço para criar o primeiro atendimento.",
  ],
  [
    "Clientes",
    "Como cadastro minha primeira cliente?",
    "Em Clientes, escolha Novo cliente e informe o nome. Telefone, aniversário e preferências são opcionais.",
  ],
  [
    "Agenda",
    "Como configuro meus horários?",
    "Abra Configurações da agenda. Defina as faixas de cada dia, as pausas e as exceções de expediente.",
  ],
  [
    "Agenda",
    "Como crio ou remarco um atendimento?",
    "Na Agenda, selecione o dia e um horário livre. Escolha cliente, serviço e profissional. Para mudar a data de um atendimento existente, abra seus detalhes e use Remarcar.",
  ],
  [
    "Agenda",
    "Como desmarco um atendimento?",
    "Abra o atendimento e escolha Desmarcar. Confira o sinal e os valores já registrados antes de confirmar.",
  ],
  [
    "Financeiro",
    "Como registro um sinal ou pagamento parcial?",
    "Nos detalhes do atendimento, registre o valor que já recebeu externamente. O saldo a receber diminui a cada registro confirmado.",
  ],
  [
    "Financeiro",
    "Como registro uma devolução de dinheiro?",
    "Abra a origem do pagamento e registre um estorno pelo valor efetivamente devolvido. Confira depois o histórico de movimentações.",
  ],
  [
    "Serviços",
    "Como cadastro um serviço?",
    "Em Serviços, use Novo serviço. Informe nome, preço, custo e duração para que a agenda sugira horários compatíveis.",
  ],
  [
    "Combos e pacotes",
    "Como crio um combo ou pacote?",
    "O proprietário ativa a ferramenta em Configurações → Funcionalidades opcionais. Em Serviços, abra Combos ou Pacotes, selecione serviços, quantidades e desconto. Use Contratar para vincular a uma cliente.",
  ],
  [
    "Combos e pacotes",
    "Como uso uma sessão?",
    "Na ficha da cliente, abra o contrato e escolha Agendar sessão. Concluir o atendimento consome a sessão. Desmarcar libera a reserva. Os pagamentos ficam no contrato.",
  ],
  [
    "Fidelidade",
    "Como configuro a fidelidade?",
    "O proprietário ativa o programa nas funcionalidades opcionais e salva as regras de acúmulo e resgate. O saldo e o extrato ficam na ficha da cliente.",
  ],
  [
    "Precificação",
    "Como calculo o preço de um serviço?",
    "Em Serviços, abra a calculadora. Informe custos e margem. No modo avançado inclua taxas, horas produtivas e comissão. Confirme Aplicar preço ao serviço para alterar o catálogo.",
  ],
  [
    "Estoque",
    "Como cadastro produtos e compras?",
    "Em Estoque, cadastre o produto, a unidade e a finalidade. Use Registrar compra para informar a quantidade, o custo total e quanto já pagou.",
  ],
  [
    "Estoque",
    "Como controlo o estoque?",
    "Consulte as quantidades e o estoque mínimo em Estoque. Vendas, devoluções e consumo da ficha movimentam as quantidades e preservam o histórico.",
  ],
  [
    "Vendas",
    "Como registro uma venda?",
    "Em Vendas, abra uma venda, adicione os produtos disponíveis e confira descontos, parcelas e quantia recebida antes de confirmar.",
  ],
  [
    "Financeiro",
    "Qual a diferença entre faturamento e saldo disponível?",
    "Faturamento registra vendas e serviços reconhecidos no período. O saldo de caixa resulta dos lançamentos efetivamente recebidos e pagos. Consulte Financeiro e os relatórios por período.",
  ],
  [
    "Financeiro",
    "O aplicativo movimenta dinheiro real?",
    "O Gestão Local registra valores para gestão do negócio. Os pagamentos, transferências e devoluções acontecem fora do aplicativo.",
  ],
  [
    "Personalização",
    "Como altero minha logo ou tema?",
    "Abra Configurações → Aparência. Selecione a imagem ou uma miniatura da galeria, confira a prévia e salve as alterações.",
  ],
  [
    "Celular",
    "Como utilizo no celular?",
    "Abra o endereço do aplicativo no navegador. Use a opção de instalar ou adicionar à tela inicial quando disponível. O menu Mais reúne os módulos e a conta.",
  ],
  [
    "Sincronização",
    "Como sincronizo meus dados?",
    "Entre na mesma conta e estabelecimento. Em Dados e sincronização, consulte a fila e use Sincronizar agora. Conflitos aparecem com os detalhes da operação.",
  ],
  [
    "Backup",
    "Como crio um backup?",
    "O proprietário acessa Configurações → Backup, guarda a chave de recuperação e gera uma cópia criptografada. Mantenha arquivo e chave em locais seguros e separados.",
  ],
  [
    "Backup",
    "Como restauro meus dados?",
    "Em Backup, selecione o arquivo e informe a chave correta. Confira o estabelecimento e a confirmação de substituição antes de restaurar. O banco precisa reconhecer a autenticidade da cópia.",
  ],
  [
    "Atualizações",
    "Como atualizo o aplicativo?",
    "Use Verificar atualizações ou abra o indicador de versão no cabeçalho. Salve os formulários, aguarde a fila de sincronização e confirme Atualizar agora.",
  ],
  [
    "Conta",
    "Como recupero minha senha?",
    "Na tela de entrada, escolha Recuperar senha e siga as instruções enviadas ao endereço da conta.",
  ],
  [
    "Conta",
    "Como saio da conta?",
    "Abra o perfil no menu lateral ou Mais no celular e selecione Sair da conta.",
  ],
];
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
export default function HelpCenter({
  pending,
  sync,
}: {
  pending: number;
  sync: string;
}) {
  const [tab, choose] = useState("Ajuda e dúvidas"),
    [q, search] = useState(""),
    [topic, filter] = useState(""),
    [message, say] = useState("");
  const available = useAvailableVersion(),
    info = {
      build: __GL_BUILD__.id,
      data: __GL_BUILD__.date,
      navegador: navigator.userAgent,
      conexao: navigator.onLine ? "online" : "offline",
      sincronizacao: sync,
      pendentes: pending,
      pwa: navigator.serviceWorker?.controller ? "ativa" : "sem controle ativo",
    };
  const list = sortedBy(answers, ([, question]) => question).filter(
    ([t, a, b]) =>
      (!topic || topic === t) && normalize(t + a + b).includes(normalize(q)),
  );
  return (
    <section className="help-center">
      <div className="segmented">
        {["Ajuda e dúvidas", "Sobre o aplicativo"].map((t, i) => (
          <button key={t} aria-pressed={tab === t} onClick={() => choose(t)}>
            {i ? <Info size={16} /> : <BookOpen size={16} />} {t}
          </button>
        ))}
      </div>
      {tab === "Ajuda e dúvidas" ? (
        <>
          <div className="field-grid">
            <label>
              <Search size={15} /> Pesquisar dúvida
              <input
                type="search"
                value={q}
                onChange={(e) => search(e.target.value)}
                placeholder="Busque por assunto ou pergunta"
              />
            </label>
            <label>
              Assunto
              <select value={topic} onChange={(e) => filter(e.target.value)}>
                <option value="">Todos os assuntos</option>
                {sortedNames([...new Set(answers.map(([subject]) => subject))]).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          {list.map(([t, a, b]) => (
            <details key={a}>
              <summary>
                <span>
                  <small>{t}</small>
                  {a}
                </span>
                <ChevronDown size={16} />
              </summary>
              <p>{b}</p>
            </details>
          ))}
          {!list.length && <p>Nenhuma dúvida encontrada.</p>}
        </>
      ) : (
        <>
          <BrandMark size={40} />
          <h3>Gestão Local</h3>
          <p>
            Agenda, serviços, estoque e registros financeiros para profissionais
            de beleza e bem-estar.
          </p>
          <p>
            Versão instalada · {info.build.slice(0, 12)} ·{" "}
            {new Date(info.data).toLocaleDateString("pt-BR")}
          </p>
          {available && <p>Versão disponível · {available.slice(0, 12)}</p>}
          <button
            className="secondary"
            onClick={() => dispatchEvent(new Event("gl-check-update"))}
          >
            <RefreshCw size={15} />
            Verificar atualizações
          </button>
          <details>
            <summary>
              Diagnóstico para suporte
              <ChevronDown size={16} />
            </summary>
            <dl>
              {Object.entries(info).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
            </dl>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    JSON.stringify(info, null, 2),
                  );
                  say("Informações copiadas.");
                } catch {
                  say("Selecione e copie os dados acima.");
                }
              }}
            >
              <Copy size={15} />
              Copiar informações de diagnóstico
            </button>
          </details>
          <p role="status">{message}</p>
        </>
      )}
    </section>
  );
}
