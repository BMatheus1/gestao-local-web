import Dexie, {type Table} from 'dexie'
import type {Item,Sale,StockMove} from './inventory'
import type {Bill,Entry,Audit} from './accounts'
import type {Booking,Contact} from './schedule'
import type {Establishment} from './identity'
class AgendaDatabase extends Dexie {
  items!: Table<Item,string>
  moves!: Table<StockMove,string>
  sales!: Table<Sale,string>
  establishments!:Table<Establishment,string>
  entries!: Table<Entry,string>
  bills!: Table<Bill,string>
  audit!: Table<Audit,number>
  bookings!: Table<Booking, number>
  names!: Table<Contact, number>
  constructor() {
    super('gestao-local-agenda')
    this.version(1).stores({ bookings: '++id, workspace', names: '++id, workspace, &[workspace+kind+name]' })
    const legacyTables=['names','bookings','audit'] as const
    this.version(7).stores({
      names:'++id, workspace, &[workspace+kind+name], &globalId',
      bookings:'++id, workspace, &globalId',
      audit:'++id,workspace,&globalId',
    }).upgrade(async tx=>{
      for(const name of legacyTables){
        await tx.table(name).toCollection().modify(row=>{row.globalId??=crypto.randomUUID()})
      }
    })
    this.version(6).stores({register:'id,workspace'})
    this.version(5).stores({recovery:'workspace'})
    this.version(4).stores({establishments:'id'})
    this.version(3).stores({items:'id,workspace',moves:'id,workspace,item',sales:'id,workspace'})
    this.version(2).stores({entries:'id,workspace',bills:'id,workspace',audit:'++id,workspace'})
    for(const name of legacyTables){
      this.table(name).hook('creating',(_id,row)=>{row.globalId??=crypto.randomUUID()})
    }
  }
}
export const agenda = new AgendaDatabase()

