import { describe, expect, it } from 'vitest'
import { identitySchema } from './identity'

describe('identidade do estabelecimento', () => {
  const input = { name: '  Espaço Aurora  ', owner: '', segment: '', contact: '', theme: 'dark' }
  it('aceita e normaliza um nome livre', () => {
    expect(identitySchema.parse(input).name).toBe('Espaço Aurora')
  })
  it('rejeita nomes em branco', () => {
    expect(identitySchema.safeParse({ ...input, name: '  ' }).success).toBe(false)
  })
})
