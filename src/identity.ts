import { agenda } from "./database";
import Dexie, { type Table } from "dexie";
import { z } from "zod";

export const brand = { name: "Gestão Local" };
export const identitySchema = z.object({
  name: z.string().trim().min(1).max(100),
  displayName: z.string().trim().max(100).optional(),
  secondary: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  palette: z.string().max(80).optional(),
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  logo: z
    .string()
    .max(400000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/)
    .optional(),
  owner: z.string().trim().max(100),
  segment: z.string().trim().max(100),
  contact: z.string().trim().max(160),
  theme: z.enum(["light", "dark"]),
});
export type Identity = z.infer<typeof identitySchema>;
export type Establishment = Identity & { id: string };

class LocalDatabase extends Dexie {
  establishments!: Table<Establishment, string>;
  constructor() {
    super("gestao-local-web");
    this.version(1).stores({ establishments: "id" });
  }
}

const legacy = new LocalDatabase();
async function readIdentity() {
  const current = await agenda.establishments.toCollection().first();
  if (current) return current;
  const old = await legacy.establishments.toArray();
  if (!old.length) return undefined;
  return agenda.transaction("rw", agenda.establishments, async () => {
    for (const row of old) {
      if (!(await agenda.establishments.get(row.id)))
        await agenda.establishments.add({
          ...identitySchema.parse(row),
          id: row.id,
        });
    }
    return agenda.establishments.toCollection().first();
  });
}

export const identityRepository = {
  read: readIdentity,
  async save(input: Identity) {
    const identity = identitySchema.parse(input);
    await readIdentity();
    return agenda.transaction("rw", agenda.establishments, async () => {
      const current = await agenda.establishments.toCollection().first();
      const establishment = {
        ...identity,
        id: current?.id ?? crypto.randomUUID(),
      };
      await agenda.establishments.put(establishment);
      return establishment;
    });
  },
};
