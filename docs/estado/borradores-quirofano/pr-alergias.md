## Qué cambia

Las tarjetas de Quirófano enseñan las alergias del paciente en una burbuja, con el mismo componente del Censo. Rojo «!» con todas las alergias, naranja «?» si falta interrogarlas, «s/d» si no se pudieron leer y escudo gris si las negó. Nunca dice «no tiene» si no se sabe.

- **Mi servicio:** Día, Semana, Mes de teléfono, «Cirugías» y detalle. En computadora el Mes no la lleva.
- **Colegiada:** en la esquina de la tarjeta; también en el detalle y en la programación oficial en pantalla.
- Mide 18 px (16 en las tarjetas de la mesa en computadora), se toca en 44×44 y no mueve ningún texto. Tocar fuera o Escape solo la cierra. Arrastrar desde ella mueve la tarjeta.
- **Otro servicio:** sin burbuja y sin el dato en el navegador.
- **Quien modera:** no la ve en tarjetas ni en «Cirugías», porque se proyectan; sí en el detalle y la oficial, y solo la de su servicio.
- No va en el enlace público, el QR ni la hoja impresa.

**Para Piso:** `BurbujaIcono` gana la opción `enTarjeta` y `burbuja-logica` la opción `haciaArriba`. Sin ellas, el Censo queda como estaba.

Sin SQL ni migraciones. Se lee con una sola consulta por lectura de pantalla, nunca una por tarjeta. Detalle en `docs/especificacion/quirofano-mi-servicio.md` §2 y `quirofano-colegiada-mesa.md` §13.

**Quedan como hoy, por decidir:** pedir alergias en consulta externa, enseñar a quien modera las de otros servicios y ponerlas en la hoja impresa.

## Cómo se probó

- [x] `npm run lint` · `npm run tipos` · `npm run formato:verificar` · `npm run verificar`: en verde sobre `67a7e5214` (develop hasta el #308).
- [x] `npm run pruebas`: 4384 de 4384, sobre `67a7e5214`.
- [x] e2e sobre `ee0a6e4cd` y `fa875c8da`, antes de la última unión con develop: `quirofano-alergias` 10/10, `mesa-alergias` 8/8 y las vecinas (`censo-burbuja`, `mi-servicio-*`, seis de `mesa-*`, `quirofano-en-vivo-*`, `quirofano-enlace-dia`, `quirofano-publicar`, `tablero-servicio`) en verde.
- [x] Sin SQL propio: no lleva `bd:todo`.

**FALTA antes de abrir el PR**

- [ ] `npm run build` sobre el código final: compiló, pero se detuvo en TypeScript por la pausa. Sobre `ee0a6e4cd` sí terminó bien.
- [ ] Repetir `quirofano-alergias` y `mesa-alergias` con ese build.
- [ ] Unir develop otra vez: ya tiene 2 commits más.
- [ ] Borrar el Supabase de prueba `qx-alergias` (quedó detenido, con sus datos, para retomar).

**No se probó:** iPhone o Android reales, Safari, un lector de pantalla real ni soltar en otro turno con el dedo (con el dedo solo se probó levantar la tarjeta; con ratón sí se movió la cirugía).

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Saber si el paciente tiene alergias, desde el calendario | Salir a su expediente | 0 (se ve el ícono) |
| Leer cuáles son | Salir a su expediente | 1 |

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRWs5cd9RVzFAgmdX45
