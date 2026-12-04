import {discountAmount,discountSchema,type Discount} from './discount'
import type { Item, Sale, StockMove } from './inventory'
import {agenda} from './database'
export {agenda} from './database'
import { audit, statuses, type Bill, type Entry, type Audit } from './accounts'
import { z } from 'zod'
import type { Appointment } from './domain'

const inputSchema = z.object({
  discount:discountSchema.optional(),
  notes:z.string().max(2000).optional(), status:z.enum(statuses).optional(),
  client: z.string().trim().min(1).max(120),
  service: z.string().trim().min(1).max(120),
  start: z.iso.datetime({ local: true }),
  duration: z.number().int().min(1).max(1440),
  price: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
})
export type BookingInput = z.infer<typeof inputSchema>
export type Booking = Appointment & { globalId?:string; workspace: string; revision: number; materialCost?:number; original?:number; discount?:Discount }
export type Contact = {globalId?:string; id?: number; workspace: string; kind: string; name: string; pricing?:import("./pricing").Pricing; birthday?:string; category?:string; cost?:number; phone?:string; email?:string; duration?:number; price?:number; notes?:string; inactive?:boolean; revision?:number }

async function resolveName(workspace: string, kind: string, name: string) {
  const existing = await agenda.names.where({workspace, kind, name}).first()
  if(existing?.inactive) throw Error("Cadastro inativo. Reative antes de agendar.")
  return existing?.id ?? await agenda.names.add({workspace, kind, name})
}

export async function saveBooking(workspace: string, input: BookingInput, previous?: Booking) {
  const data = inputSchema.parse(input)
  if (!workspace) throw new Error('Configure seu estabelecimento.')
  return agenda.transaction('rw', [agenda.names, agenda.bookings, agenda.audit,agenda.table('register')], async () => {
    const rows = await agenda.bookings.where({workspace}).toArray()
    if (previous && !rows.some(row => row.id === previous.id && row.revision === previous.revision)) {
      throw new Error('O horário mudou em outra janela. Abra o registro novamente.')
    }
    if((!previous || previous.start!==data.start) && (await agenda.table('register').where({workspace}).toArray()).some(r=>r.kind==='blockedDay'&&r.state==='active'&&r.date===data.start.slice(0,10)))throw Error('Dia bloqueado para agendamentos.')
    const start = new Date(data.start).getTime()
    if (!['Cancelado','Não compareceu','Arquivado'].includes(data.status ?? '') && rows.some(row => row.id !== previous?.id && !['Cancelado','Não compareceu','Arquivado'].includes(row.status) &&
      new Date(row.start).getTime() < start + data.duration * 60000 &&
      new Date(row.start).getTime() + row.duration * 60000 > start)) {
      throw new Error('Já existe um atendimento neste intervalo.')
    }
    const id = await agenda.bookings.put({
      ...(previous ? {id:previous.id,globalId:previous.globalId,materialCost:previous.materialCost} : {}), workspace, start: data.start,
      duration:data.duration, original:data.price, discount:data.discount, price:data.price-discountAmount(data.price,data.discount), notes:data.notes ?? previous?.notes ?? '',
      status:data.status ?? previous?.status ?? 'Agendado', revision:(previous?.revision ?? 0)+1,
      client_id:await resolveName(workspace,'client',data.client),
      service_id:await resolveName(workspace,'service',data.service),
    } as Booking)
    await audit(workspace,"Agendamento",String(id),{antes:previous,depois:data})
  })
}
