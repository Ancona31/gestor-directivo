import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { equipoNuevo, escribirPin } from "./apoyo/entrada";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// El suplente de fuera que se queda en el servicio (1465): su solicitud avisa que ya está aquí, su matrícula repetida
// dice de quién es y, con el turno que se le pone en su ficha, queda como médico de base y es la misma persona. Datos
// ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const PIN = "604827";

for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport });

    test("el suplente de fuera queda como médico de base desde su ficha", async ({
      page,
      browser,
      context,
    }) => {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
      const j = await sembrarJefatura();
      const nombre = `Dra. Suplente Prueba ${j.jefe.split(" ").at(-1)}`;
      const id = randomUUID();
      // Suplió al primero la semana pasada.
      psql(`with p as (insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
              select '${id}', s.unidad_id, s.id, 'medico_base', '${nombre}' from public.servicios s where s.id = '${j.servicioId}' returning *)
            insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera)
              select id, unidad_id, servicio_id, '99001122', true from p`);
      psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
              select m.unidad_id, m.servicio_id, m.personal_id, 'vacaciones', current_date - 7, current_date - 3, '${id}'
                from public.medicos_base m where m.personal_id = '${await idDe(j.servicioId, j.medicos[0])}'`);
      const comoQuedo = () =>
        psql(`select m.de_fuera || ' ' || coalesce(m.turno::text, 'sin turno') || ' ' || m.matricula
                from public.medicos_base m where m.personal_id = '${id}'`);

      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(j.correo);
      await page.getByLabel("Contraseña").fill(j.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);

      // Se registra con el enlace del servicio.
      await page.goto("/configuracion/personas");
      const enlace = page.locator("[data-invitar] [data-enlace-invitacion]");
      await expect(enlace).toBeVisible();
      const codigo = (await enlace.innerText()).replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)?.[1];
      const telefono = await equipoNuevo(browser);
      await telefono.page.goto(`/r/${codigo}`);
      await telefono.page.getByLabel("Nombre completo").fill(nombre);
      await telefono.page.getByRole("radio", { name: /^Médico de base/ }).click();
      await telefono.page.getByLabel("Tu matrícula").fill("99001122");
      await telefono.page.getByRole("button", { name: "Continuar" }).click();
      await escribirPin(telefono.page, PIN);
      await expect(telefono.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
      await escribirPin(telefono.page, PIN);
      await expect(
        telefono.page.getByRole("heading", { name: "Tu solicitud está con Jefatura" }),
      ).toBeVisible();
      await telefono.contexto.close();

      // La bandeja avisa que ya está aquí, y lleva a su ficha.
      await page.reload();
      const aviso = page.locator("[data-bandeja-solicitudes] [data-parecido]:visible");
      await expect(aviso).toContainText(`Tiene la matrícula de ${nombre}`);
      await expect(aviso).toContainText("Es suplente de fuera.");
      await aviso.getByRole("link", { name: "Abrir su ficha" }).click();
      // En computadora, la ficha pasa sola a la lista con ella al lado; la primera queda en la página, escondida.
      await expect(page).toHaveURL(equipo === "teléfono" ? /\/medicos\/[^/?]+$/ : /\?persona=/);
      const ficha = page.locator("[data-ficha-persona]:visible");
      await expect(
        page.getByRole("heading", { name: nombre }).locator("visible=true"),
      ).toBeVisible();
      await expect(ficha.getByText("De fuera, sin acceso").first()).toBeVisible();

      // Su turno: la pregunta dice lo que pasa, y se puede deshacer.
      const ponerTurno = async () => {
        await ficha.getByRole("button", { name: /^Turno laboral/ }).click();
        const pregunta = page.getByRole("dialog", { name: "Turno laboral" });
        await expect(pregunta).toContainText("queda como médico de base");
        await pregunta.getByText("Matutino", { exact: true }).click();
        await expect(page.getByText(`${nombre} quedó como médico de base.`)).toBeVisible();
      };
      await ponerTurno();
      expect(comoQuedo()).toBe("false matutino 99001122");
      await expect(ficha.getByText("De fuera, sin acceso")).toHaveCount(0);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect.poll(comoQuedo).toBe("true sin turno 99001122");
      await expect(ficha.getByText("De fuera, sin acceso").first()).toBeVisible();

      // Su matrícula en la ficha de otro dice de quién es.
      await page.goto(
        `/configuracion/personas/medicos${equipo === "teléfono" ? "/" : "?persona="}${await idDe(j.servicioId, j.medicos[1])}`,
      );
      await ficha.getByRole("button", { name: /^Matrícula/ }).click();
      const pregunta = page.getByRole("dialog", { name: "Matrícula" });
      await pregunta.getByRole("textbox").fill("99001122");
      await pregunta.getByRole("button", { name: "Guardar" }).click();
      await expect(pregunta).toContainText(`Esa matrícula es de ${nombre}, suplente de fuera.`);
      expect(await colisiones(page, "#contenido")).toEqual([]);
      expect(
        psql(`select count(*) from public.personal where nombre_completo = '${nombre}'`),
        "sigue siendo una sola persona",
      ).toBe("1");
    });
  });
