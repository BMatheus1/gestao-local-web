import UpdateNotice from './UpdateNotice'
import {themes,themeStyle} from './themes'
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
  const [menuOpen,setMenuOpen]=useState(true)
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

  const palette=themes.find(t=>t.id===identity.palette)
  const colors=themeStyle({theme_id:palette?.id??(identity.theme==='dark'?'elegant-black':'white-graphite'),primary:identity.accent??palette?.primary??'#173c36',secondary:palette?.secondary??'#475467'})
  return <div className="workspace" style={colors} data-theme={identity.theme}>
    <aside>
      {identity.logo && <img className="business-logo" src={identity.logo} alt={identity.name}/>}
      <span className="brand">{brand.name}</span>
      <strong>{identity.name || 'Seu estabelecimento'}</strong>
      <button aria-controls="menu-principal" aria-expanded={menuOpen} onClick={()=>setMenuOpen(!menuOpen)}>{menuOpen?"Recolher menu":"Abrir menu"}</button><nav id="menu-principal" hidden={!menuOpen} aria-label="Navegação principal">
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
                                <label>Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{
                  const file=e.target.files?.[0]
                  if(!file)return
                  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>290000){setStatus('Selecione uma imagem PNG, JPG ou WebP de até 290 KB.');return}
                  const reader=new FileReader()
                  reader.onload=()=>setDraft(d=>({...d,logo:String(reader.result)}))
                  reader.onerror=()=>setStatus('Falha ao ler a imagem.')
                  reader.readAsDataURL(file)
                }}/></label>
                {draft.logo && <button type="button" onClick={()=>setDraft({...draft,logo:undefined})}>Remover logo</button>}
                <label>Paleta<select value={draft.palette??''} onChange={e=>setDraft({...draft,palette:e.target.value,accent:undefined})}><option value="">Padrão do tema</option>{themes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                <label>Cor de destaque<input type="color" value={draft.accent??themes.find(t=>t.id===draft.palette)?.primary??'#173c36'} onChange={e=>setDraft({...draft,accent:e.target.value})}/></label>
                <label>Tema
                  <select value={draft.theme} onChange={(event) => setDraft({
                    ...draft, palette:undefined, theme: event.target.value === 'dark' ? 'dark' : 'light',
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

const CloudApp=lazy(()=>import('./CloudApp'))
const onlineMode=Boolean(import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY)
createRoot(document.getElementById('root')!).render(<BrowserRouter><UpdateNotice/><Suspense fallback={<p>Carregando…</p>}>{onlineMode?<CloudApp/>:<App/>}</Suspense></BrowserRouter>)
