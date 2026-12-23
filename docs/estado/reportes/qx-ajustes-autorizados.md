# QX · Ajustes autorizados por el jefe (11 dic 2026)

Rama local `qx-ajustes-autorizados` (sin push), desde `origin/quirofano` (`f86b23d`). Migración
**0891**. Stack propio `argus-qx` (API 55810, base 55811), base simple `gestor_qx`. Los tres cambios
los autorizó el jefe (decisiones en `docs/especificacion/quirofano.md`, commit `f2db935` de
`origin/quirofano`, posterior a mi punto de partida: coincide con lo construido).

## Archivos de Piso/Jefatura tocados (lista exacta)

- `src/componentes/navegacion/BarraLateralBloques.tsx`: rama nueva para quien no es jefe (sección por bloque).
- `src/lib/navegacion/bloques.ts` (+ `.test.ts`): solo se AGREGA `seccionesDelPersonal` (nada existente cambia).
- `src/app/(personal)/jefatura/servicio/Servicio.tsx`, `servicio/page.tsx`, `jefatura/acciones.ts`,
  `src/lib/dominio/configuracion.ts`, `src/lib/dominio/jefatura.test.ts`; nuevo `servicio/Servicio.test.tsx`.
- `mas/page.tsx`: **sin tocar**.

## 1. «Quirófano» en la barra lateral del personal

`seccionesDelPersonal(tipo)`: quien no es jefe ve en escritorio una sección por bloque, igual que el
Inicio del jefe (`Seccion` existente, mismos rótulos y mosaicos), con `destinosDe` sin jefatura:
médico de base → Piso + Quirófano (Mi servicio · Solicitar cirugía · Mis solicitudes · Vigencias);
residente y computadora del piso → Piso + Quirófano (Mi servicio). Sin Configuración, sin colegiada,
sin otros bloques. Mientras carga (persona nula) queda como antes. Por URL: `/quirofano/solicitar` y
`/quirofano/mis-solicitudes` redirigen a `/quirofano` a quien no solicita; las vigencias, a quien no
es jefe ni solicita; Configuración ya redirigía; `/colegiada` ya mandaba fuera. Teléfono sin cambio.

## 2. Turnos viejos fuera de Jefatura › Servicio

Se quitan `ConfigQuirofano`, `leerQuirofano`, `quirofanoParaGuardar`, `errorQuirofano`, el caso
`quirofano` de `guardarConfiguracion` y la lista de cuatro renglones; queda la lista «Quirófano» con
un renglón «Configuración del quirófano» → `/quirofano/configuracion`. No se borra nada de
`configuracion_servicio.quirofano`: las vigencias de Q2B (`vigencia_*_meses`,
`espera_semaforo_dias_habiles`) viven ahí y siguen; `app.quirofano_valido` sigue validando las llaves
viejas (no hay lector en la app: el calendario de `componentes/calendario` es de la muestra y usa sus
propios valores). El historial de versiones sigue nombrando «Quirófano».

## 3. Retirar una solicitud de consulta externa (0891)

- `solicitudes_externa` + `retirada_en`, `retirada_por` (llave a `personal (id, servicio_id)`),
  `retiro_motivo` (1–300), los tres juntos; el disparador `fija` impide reescribir o deshacer el retiro.
- `app.fn_retirar_externa(p_cirugia uuid, p_motivo text, p_version integer default null) → jsonb
  {solicitud_id, cirugia_id, retirada_en}` (security definer; `exigir_captura()` en la primera línea;
  todo filtra por servicio y unidad). Quién: jefe/suplente (`es_jefe`) cualquiera; el médico solo la
  suya y activo. Errores: P0002 ajena/no existe, 42501 no es suya, P0001 con fecha (`hint con_fecha`;
  al jefe: «primero desprográmala»), ya retirada o fuera de cola, 22023 sin motivo, 40001 versión.
- Efectos: cirugía `cancelada` (sale de `cola_externa`), material anulado, incapacidad cerrada con el
  motivo (si no, el único «una abierta por paciente y tipo» impediría volver a solicitarlo), acomodo a
  mano anulado. Nada se borra. La huella (0904) y la señal `quirofano:<unidad>` avisan al tablero.
- App: `retirarSolicitudExterna` (acción); `leerMisSolicitudes` lee el retiro de la tabla (RLS L-S);
  «Mis solicitudes» muestra «Retirada el … [por la jefatura] · motivo». Componente
  `RetirarSolicitud` (lista de ajustes en el mismo detalle; motivo de un toque u «Otro»; «Retirar»
  solo con motivo): en el detalle de «Mis solicitudes» y, para el jefe, en el detalle del paciente
  de la cola (`AccionesTablero.retirar`, `DetallePaciente.acciones`).

## Verificación (commit final)

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=2`) | 193 archivos, 2 035 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | en verde (solo el aviso de huecos de siempre) |
| `npm run build` | compila |
| `BD_LOCAL=gestor_qx npm run bd:todo` | 172 de 172 (incluye 891 nueva y 999) |
| `supabase db reset` (argus-qx) + `npm run supabase:probar` | 172 de 172, con Realtime real |
| `npm run tipos:bd` · `tipos:bd:verificar` | `bd.ts` regenerado (solo 0891) y al día |
| `scripts/probar-vaciar.sh` | en verde |
| e2e nuevas/afectadas (barra, retiro, solicitud externa, en Más, navegación, cola externa) | 24 de 26; las 2 restantes (la del residente de Q2B, ajustada a la redirección, y un ingreso del jefe lento en `navegacion-bloques:34`) pasan 7 de 7 al repetirlas |
| e2e completa (`npm run e2e -- --trace off`, `--workers=3`, stack propio) | **561 pasan**, 177 saltadas, 57 fallan: 22 piden WebKit (no instalado) y 35 de Chromium. Repetidas (2 workers): 32 pasan; quedan `acceso-sin-telegram:39`, `columnas-tipo-hospital:622`, `ingreso-ronda2:190` e `impresion-fiable:462/514`, que **fallan igual en `origin/quirofano` limpio** (compilado aparte, mismo stack: 4 fallas, entre ellas una variante de `impresion-fiable` que alterna 1280/390). Una era mía (`quirofano-barra-personal`, el jefe: leía la barra mientras cargaba): corregida con espera, 10 de 10 en mis dos archivos. |

Prueba SQL `891`: dos unidades; la vecina (jefe y médico) no ve ni retira (P0002); otro médico no
(42501); sin motivo/versión vieja no; retiro con huella de A movida y la de B intacta, señal sin datos
del paciente; no dos veces; el retiro no se reescribe; vuelve a solicitarse; con fecha nadie, la
jefatura desprograma y retira (también la de otro médico).

## Decisiones

1. «Su propio botón como el jefe» = el patrón del Inicio del jefe (secciones por bloque en la barra).
2. La computadora del piso (sin persona) ve también Quirófano · Mi servicio, como en «Más» (Q0B).
3. Solo se retira lo `en_cola` sin programación viva; una suspendida no (va por Q3B).
4. Estado `cancelada` + retiro en la solicitud (no hay estado propio); 0891 no redefine nada de 0900–0904
   (corren después): por eso el retiro se lee de la tabla y no de `mis_solicitudes`.
5. Residente por URL en solicitar/mis solicitudes: redirige (antes veía el formulario deshabilitado); e2e de Q2B ajustada.
6. Commits sin `Co-Authored-By` (regla del encargo).

## Dudas

1. ¿Retirar cierra bien la incapacidad? Es lo que permite volver a solicitar sin tocar 0890; si se
   prefiere mantenerla abierta, habría que cambiar `fn_solicitar_externa` para reutilizarla.
2. Indicadores contarán como «cancelada» una solicitud retirada; se distingue por `retirada_en`.
3. Al cargar (persona aún nula) la barra del personal muestra un instante solo el bloque actual.

## No corrido

WebKit (no instalado); `bd-reloj.sh` (las pruebas nuevas no dependen de la hora).
