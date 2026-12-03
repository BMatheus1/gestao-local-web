import Dexie, { type Table } from 'dexie'
import { z } from 'zod'

export const brand = { name: 'Gestão Local' }
export const identitySchema = z.object({
  name: z.string().trim().min(1).max(100),
  owner: z.string().trim().max(100),
  segment: z.string().trim().max(100),
  contact: z.string().trim().max(160),
  theme: z.enum(['light', 'dark']),
})
export type Identity = z.infer<typeof identitySchema>
type Establishment = Identity & { id: string }

class LocalDatabase extends Dexie {
  establishments!: Table<Establishment, string>
  constructor() {
    super('gestao-local-web')
    this.version(1).stores({ establishments: 'id' })
  }
}

const db = new LocalDatabase()

export const identityRepository = {
  read: () => db.establishments.toCollection().first(),
  async save(input: Identity) {
    const identity = identitySchema.parse(input)
    return db.transaction('rw', db.establishments, async () => {
      const current = await db.establishments.toCollection().first()
      const establishment = { ...identity, id: current?.id ?? crypto.randomUUID() }
      await db.establishments.put(establishment)
      return establishment
    })
  },
}
