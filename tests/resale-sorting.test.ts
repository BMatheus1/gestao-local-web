import { expect, it } from "vitest";
import { compareNames, searchKey, sortedBy, sortedNames } from "../src/sorting";
import { isMerchandiseSale, resaleEnabled } from "../src/resale";
import type { Entity } from "../src/cloud-sync";

const make = (collection: Entity["collection"], body: Entity["body"], id="fixture"): Entity => ({ collection, body, id, revision:1 });

it("ordena nomes em português preservando empates, números e o final reservado a Outros", () => {
  const input = ["Outros","  Zoe ","Área 10","área 2","Área 2","Ágata"];
  expect(sortedNames(input)).toEqual(["Ágata","área 2","Área 2","Área 10","  Zoe ","Outros"]);
  expect(input[0]).toBe("Outros");
  expect(sortedBy([{name:"Érica",id:1},{name:"erica",id:2}], row=>row.name).map(row=>row.id)).toEqual([1,2]);
  expect(compareNames(" AÇÃO ","acao")).toBe(0);
  expect(searchKey("  Maçã ")).toBe("maca");
});
it("considera os dados de revenda anteriores e prefere a decisão explícita do estabelecimento", () => {
  const sale = make("sales",{name:"Balcão"});
  const product = make("items",{price:4500});
  expect(resaleEnabled([])).toBe(false);
  expect(resaleEnabled([sale])).toBe(true);
  expect(resaleEnabled([product])).toBe(true);
  for (const use of ["Equipamento","Consumo interno"]) expect(resaleEnabled([make("items",{use,price:800})])).toBe(false);
  expect(resaleEnabled([make("items",{stockManaged:true,price:2500})])).toBe(false);
  expect(resaleEnabled([sale,make("register",{resale:false},"features")])).toBe(false);
  expect(resaleEnabled([make("register",{resale:true},"features")])).toBe(true);
  for (const row of [make("sales",{contract:{name:"Sessões",type:"package",lines:[]}}), make("sales",{kind:"bookingCredit"}), make("sales",null)]) {
    expect(isMerchandiseSale(row)).toBe(false);
    expect(resaleEnabled([row])).toBe(false);
  }
});
