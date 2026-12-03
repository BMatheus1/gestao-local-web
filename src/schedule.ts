import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import type { Appointment } from './domain'

const inputSchema = z.object({
  client: z.string().trim().min(1).max(120),
  service: z.string().trim().min(1).max(120),
  start: z.iso.datetime({ local: true }),
  duration: z.number().int().min(1).max(1440),
  price: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
})
export type BookingInput = z.infer<typeof inputSchema>
export type Booking = Appointment & { workspace: string; revision: number }
type Contact = { id?: number; workspace: string; kind: string; name: string }

class AgendaDatabase extends Dexie {
  bookings!: Table<Booking, number>
  names!: Table<Contact, number>
  constructor() {
    super('gestao-local-agenda')
    this.version(1).stores({ bookings: '++id, workspace', names: '++id, workspace, &[workspace+kind+name]' })
  }
}
export const agenda = new AgendaDatabase()

async function resolveName(workspace: string, kind: string, name: string) {
  const existing = await agenda.names.where({workspace, kind, name}).first()
  return existing?.id ?? await agenda.names.add({workspace, kind, name})
}

export async function saveBooking(workspace: string, input: BookingInput, previous?: Booking) {
  const data = inputSchema.parse(input)
  if (!workspace) throw new Error('Configure seu estabelecimento.')
  return agenda.transaction('rw', agenda.names, agenda.bookings, async () => {
    const rows = await agenda.bookings.where({workspace}).toArray()
    if (previous && !rows.some(row => row.id === previous.id && row.revision === previous.revision)) {
      throw new Error('O horário mudou em outra janela. Abra o registro novamente.')
    }
    const start = new Date(data.start).getTime()
    if (rows.some(row => row.id !== previous?.id && row.status !== 'Cancelado' &&
      new Date(row.start).getTime() < start + data.duration * 60000 &&
      new Date(row.start).getTime() + row.duration * 60000 > start)) {
      throw new Error('Já existe um atendimento neste intervalo.')
    }
    await agenda.bookings.put({
      ...(previous ? {id:previous.id} : {}), workspace, start: data.start,
      duration:data.duration, price:data.price, notes:previous?.notes ?? '',
      status:previous?.status ?? 'Agendado', revision:(previous?.revision ?? 0)+1,
      client_id:await resolveName(workspace,'client',data.client),
      service_id:await resolveName(workspace,'service',data.service),
    } as Booking)
  })
}
