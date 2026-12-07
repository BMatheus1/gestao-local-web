import { ChevronDown } from "lucide-react";

export default function ColorField({label,value,onChange}: {label:string; value:string; onChange:(v:string)=>void}) {
  return <label className="color-field">{label}
    <span className="color-control"><i aria-hidden style={{backgroundColor:value}}/><strong>{value.toUpperCase()}</strong><ChevronDown size={15}/>
      <input aria-label={label} type="color" value={value} onChange={e=>onChange(e.target.value)}/></span>
  </label>;
}
