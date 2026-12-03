import { z } from 'zod'
const backupLimit=48*1024*1024
const encodeBackup=(data:unknown)=>{const text=JSON.stringify(data);if(new TextEncoder().encode(text).length>backupLimit)throw Error('Backup excede o limite.');return text}
const decodeBackup=(text:string):unknown=>JSON.parse(text)

const manifest = z.object({
  version: z.literal(1), businessId: z.uuid(), revision: z.number().int().nonnegative(),
  source: z.uuid(),
})
type Manifest = z.infer<typeof manifest>
const envelope = z.object({ manifest, iv: z.string().regex(/^[0-9a-f]{24}$/), data: z.string() }).strict()
const bytes = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0))
export const protectedBackupLimit = Math.ceil((backupLimit + 16) / 3) * 4 + 1024
const encode = (value: Uint8Array) => {
  let buffer = ''
  for (let i = 0; i < value.length; i += 8192) buffer += String.fromCharCode(...value.subarray(i, i + 8192))
  return btoa(buffer)
}
const hex = (value: Uint8Array) => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('')
const unhex = (value: string) => Uint8Array.from(value.match(/../g) ?? [], part => parseInt(part, 16))
const associatedData = (info: Manifest) => new TextEncoder().encode(JSON.stringify(info))

export const newRecoveryKey = () => hex(crypto.getRandomValues(new Uint8Array(32)))

async function backupKey(recoveryKey: string, usage: KeyUsage) {
  if (!/^[0-9a-f]{64}$/i.test(recoveryKey)) throw new Error('Chave de recuperação inválida.')
  return crypto.subtle.importKey('raw', unhex(recoveryKey), 'AES-GCM', false, [usage])
}

export async function sealBackup(data: unknown, info: Manifest, recoveryKey: string) {
  const checked = manifest.parse(info)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await backupKey(recoveryKey, 'encrypt')
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: associatedData(checked) },
    key, new TextEncoder().encode(await encodeBackup(data)))
  return JSON.stringify({ manifest: checked, iv: hex(iv), data: encode(new Uint8Array(cipher)) })
}

export async function openProtectedBackup(contents: string, expectedBusiness: string, recoveryKey: string) {
  if (contents.length > protectedBackupLimit) {
    throw new Error('O arquivo protegido excede o limite de tamanho.')
  }
  const checked = envelope.parse(JSON.parse(contents))
  if (checked.manifest.businessId !== expectedBusiness) throw new Error('O backup pertence a outro estabelecimento.')
  const key = await backupKey(recoveryKey, 'decrypt')
  const plain = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: unhex(checked.iv), additionalData: associatedData(checked.manifest),
  }, key, bytes(checked.data))
  return { manifest: checked.manifest, data: await decodeBackup(new TextDecoder('utf-8', { fatal: true }).decode(plain)) }
}
