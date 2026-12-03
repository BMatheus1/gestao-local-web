import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { brand, identityRepository, identitySchema, type Identity } from './identity'
const Management=lazy(()=>import('./Management').then(m=>({default:m.Management})))
const Agenda=lazy(()=>import('./Agenda').then(m=>({default:m.Agenda})))
const BackupPanel=lazy(()=>import("./BackupPanel"))
const Commerce=lazy(()=>import('./Commerce'))
import './style.css'

const empty: Identity = { name: '', owner: '', segment: '', contact: '', theme: 'light' }
const fields = [
  ['name', 'Nome do estabelecimento', 100],
  ['owner', 'Responsável', 100],
  ['segment', 'Segmento', 100],
  ['contact', 'Contato', 160],
] as const

function App() {
  const [identity, setIdentity] = useState<Identity>(empty)
  const [draft, setDraft] = useState<Identity>(empty)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('')
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    identityRepository.read().then((value) => {
      if (value) {
        setIdentity(value)
        setDraft(value)
      }
      setReady(true)
    }).catch(() => setStatus('O armazenamento local está indisponível.'))
    const updateOnline = () => setOnline(navigator.onLine)
    addEventListener('online', updateOnline)
    addEventListener('offline', updateOnline)
    return () => {
      removeEventListener('online', updateOnline)
      removeEventListener('offline', updateOnline)
    }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = identitySchema.safeParse(draft)
    if (!result.success) {
      setStatus('Revise os campos e informe o nome do estabelecimento.')
      return
    }
    try {
      const saved = await identityRepository.save(result.data)
      setIdentity(saved)
      setDraft(saved)
      setStatus('Identidade salva neste dispositivo.')
    } catch {
      setStatus('Não foi possível salvar a identidade.')
    }
  }

  return <div className="workspace" data-theme={identity.theme}>
    <aside>
      <span className="brand">{brand.name}</span>
      <strong>{identity.name || 'Seu estabelecimento'}</strong>
      <nav aria-label="Navegação principal">
        <NavLink to="/" end>Visão geral</NavLink>
        <NavLink to="/clientes">Clientes</NavLink><NavLink to="/servicos">Serviços</NavLink><NavLink to="/financeiro">Financeiro</NavLink><NavLink to="/estoque">Estoque</NavLink><NavLink to="/vendas">Vendas</NavLink><NavLink to="/agenda">Agenda</NavLink><NavLink to="/configuracoes">Configurações</NavLink>
      </nav>
    </aside>
    <main>
      {!online && <p role="status">Offline · alterações ficam neste dispositivo.</p>}
      <Suspense fallback={<p role="status">Carregando módulo…</p>}><Routes><Route path="/estoque" element={<Commerce key="stock" selling={false}/>}/><Route path="/vendas" element={<Commerce key="sales" selling/>}/><Route path="/financeiro" element={<Management key="finance" kind="finance" />} /><Route path="/servicos" element={<Management key="service" kind="service" />} /><Route path="/clientes" element={<Management key="client" kind="client" />} /><Route path="/agenda" element={<Agenda />} />
        <Route path="/" element={<>
          <h1>{identity.name || 'Visão geral'}</h1>
          <section><h2>Seu estabelecimento</h2>
            {identity.name
              ? <p>{identity.segment || 'Identidade configurada neste dispositivo.'}</p>
              : <NavLink to="/configuracoes">Configurar identidade</NavLink>}
          </section>
        </>} />
        <Route path="/configuracoes" element={<>
          <h1>Configurações</h1>
          <section><h2>Identidade do estabelecimento</h2>
            <form onSubmit={save}>
              <fieldset disabled={!ready}>
                {fields.map(([key, label, max]) => <label key={key}>{label}
                  <input value={draft[key]} required={key === 'name'} maxLength={max}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
                </label>)}
                <label>Tema
                  <select value={draft.theme} onChange={(event) => setDraft({
                    ...draft, theme: event.target.value === 'dark' ? 'dark' : 'light',
                  })}><option value="light">Claro</option><option value="dark">Escuro</option></select>
                </label>
                <button type="submit">Salvar identidade</button>
              </fieldset>
            </form>
          </section><BackupPanel/>
        </>} />
      </Routes></Suspense>
      <p role="status">{status}</p>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)
