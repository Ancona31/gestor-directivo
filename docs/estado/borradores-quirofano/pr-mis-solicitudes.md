# «Mis solicitudes» en computadora: la misma tabla, filtros y panel de «Solicitudes»

> Va después de `qx-selector-medico`: sale de esa rama y la incluye. Sin base de datos.

## Qué cambia

Pedido 86, aprobado por Ángel el 26-dic («Aprobar Mis solicitudes»). «Mis solicitudes» del médico usa en la computadora la misma pieza que «Solicitudes» de la jefatura (`Concentrado`), no una copia. Por debajo de 640 sigue la lista en grupos.

- **Computadora (640 o más):** tabla, buscador, filtros, orden y panel de la jefatura, sin el médico y con «Nueva solicitud». Bajo el estado se lee qué estudio venció o qué falta.
- **Panel:** arriba, lo que necesita del médico y la fecha del estudio nuevo; después sus datos, el protocolo, los archivos y «Retirar solicitud».
- **Teléfono:** mismos grupos, ahora con buscador, conteos que filtran, «Filtros y orden» y los filtros puestos con su ✕.
- **Jefatura:** se ve igual. Al cerrar el detalle con teclado, el foco regresa a su renglón.
- Lo que la base no manda se deja fuera, no se supone: si no se leyó el protocolo, lo dice.

**Queda para el PR B (`qx-actualizar-estudios`), porque necesita base:** los botones «Actualizar»; material y sangre; sala e historial; la espera de las programadas y suspendidas y, con ella, la cuenta «con 20 días hábiles o más»; el nombre del catálogo aparte del complemento; y más de 200 solicitudes (hoy, si se llega al tope, la pantalla avisa).

## Cómo se probó

- [x] `npm run lint` · `npm run tipos` · `npm run pruebas` (4386 en verde)
- [x] `npm run build`
- [ ] `npm run e2e` de estas pantallas: **corrida final cortada a la mitad, sin terminar** (ver «Falta»)
- [x] `npm run verificar` · `npm run formato:verificar`
- [x] Revisado a mano en capturas contra la maqueta: 390, 640, 1280 y 1440

**Falta antes de abrirlo**

- Arreglar o explicar la falla de «sin ninguna: lo dice y ofrece mandar la primera» (`e2e/quirofano-mis-solicitudes.spec.ts`), que antes pasaba.
- Ver si «Ver más no pierde el lugar» (`quirofano-solicitudes-cerradas`) falla de verdad: salió en rojo justo al cortar la corrida.
- `quirofano-solicitudes-concentrado` no se ha vuelto a correr desde que se unió el arreglo de `qx-selector-medico`; antes fallaba ahí una prueba de filtros.
- Correr completas las 73 e2e de estas pantallas con una base al día: la usada llega a la 1387 y `develop` ya va en la 1392.
- El aviso de «200 más recientes» no se probó con 200 solicitudes.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Ver el detalle de una solicitud | 1 | 1 |
| Poner la fecha de un estudio vencido (Hoy o Ayer) | 3 | 3 |
| Encontrar las suspendidas, en teléfono | Desplazarse | 1 |
| Encontrar las suspendidas, en computadora | Desplazarse | 2 |

## Lista de RLS (si crea o cambia tablas)

No aplica: no toca tablas, funciones ni permisos.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRWs5cd9RVzFAgmdX45
