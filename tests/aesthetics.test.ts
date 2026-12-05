import { expect, it } from "vitest";
import {
  areas,
  decodePractice,
  encodePractice,
  practiceSuggestions,
} from "../src/aesthetics";

it("preserva segmentos legados e combina sugestões sem cadastrar produtos", () => {
  expect(decodePractice("Esmalteria").selected).toEqual(["unhas"]);
  expect(decodePractice("Atendimento móvel").custom).toBe("Atendimento móvel");
  const segment = encodePractice(
    areas.map(([id]) => id),
    true,
    "Minha área",
  );
  expect(decodePractice(segment).selected).toHaveLength(areas.length);
  const services = practiceSuggestions(segment, "service", [
    "  Lash lifting ".trim(),
    "Serviço próprio",
  ]);
  expect(
    services.filter((name) => name.toLowerCase() === "lash lifting"),
  ).toHaveLength(1);
  expect(services).toContain("Serviço próprio");
  expect(practiceSuggestions(segment, "item")).toContain("Máscara facial");
  expect(
    practiceSuggestions(encodePractice(["facial"], false, ""), "item", [
      "Sérum próprio",
    ]),
  ).toEqual(["Sérum próprio"]);
});
