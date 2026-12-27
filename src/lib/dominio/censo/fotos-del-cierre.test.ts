import { expect, it } from "vitest";
import { avisoDeDeshecho, nombreDeImagen } from "./fotos-del-cierre";

it("la hoja se llama como el pendiente", () => {
  expect(nombreDeImagen({ tipo: "rx_control", descripcion: " TAC de tobillo " })).toBe(
    "TAC de tobillo",
  );
  expect(nombreDeImagen({ tipo: "ecg", descripcion: null })).toBe("Electrocardiograma");
});

it("si la foto se queda, al deshacer se dice", () => {
  expect(avisoDeDeshecho(false, "Tele de tórax").mensaje).toBe("Tele de tórax");
  expect(avisoDeDeshecho(true, "Tele de tórax").mensaje).toBe("La foto se queda · Tele de tórax");
  expect(avisoDeDeshecho(false).mensaje).toBeUndefined();
});
