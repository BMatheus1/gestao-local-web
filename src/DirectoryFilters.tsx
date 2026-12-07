import { useState } from "react";
import { Cake, Check, Search, SlidersHorizontal } from "lucide-react";
import WorkPanel from "./components/WorkPanel";
import "./directory-filters.css";

export default function DirectoryFilters({ client, query, search, birthday, toggleBirthday, category, categories, chooseCategory }: {
  client: boolean; query:string; search:(query:string)=>void; birthday:boolean; toggleBirthday:()=>void;
  category:string; categories:string[]; chooseCategory:(value:string)=>void;
}) {
  const [open,setOpen]=useState(false);
  const filters=() => client ? <button type="button" className="secondary birthday-filter" aria-pressed={birthday} onClick={toggleBirthday}>{birthday ? <Check size={16}/> : <Cake size={16}/>}Aniversariantes do mês</button>
    : <label className="catalogue-category"><span>Categoria</span><select aria-label="Categoria de serviço" value={category} onChange={e=>chooseCategory(e.target.value)}><option value="">Todas as categorias</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>;
  return <div className="catalogue-toolbar">
    <label className="catalogue-search"><Search size={17}/><input type="search" aria-label={client?"Buscar clientes":"Buscar serviços"} value={query} onChange={e=>search(e.target.value)} title={client?"Pesquisar por nome, telefone ou e-mail":"Pesquisar por nome ou categoria"} placeholder={client?"Buscar clientes":"Buscar serviços"}/></label>
    <div className="catalogue-desktop-filter">{filters()}</div>
    <button type="button" className="secondary catalogue-mobile-filter" aria-pressed={birthday||!!category} onClick={()=>setOpen(true)}><SlidersHorizontal size={16}/>Filtros</button>
    {open && <WorkPanel compact open title={client?"Filtrar clientes":"Filtrar serviços"} close={()=>setOpen(false)}><div className="catalogue-filter-sheet">{filters()}<button type="button" onClick={()=>setOpen(false)}>Ver resultados</button></div></WorkPanel>}
  </div>;
}
