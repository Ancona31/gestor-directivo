# Q2T · Tablero del servicio (dominio y componentes, con datos de muestra)

Rama `q2t-tablero` (desde `origin/quirofano`). Sin migraciones: no toca `supabase/`.
Muestra solo de desarrollo: `/muestra/quirofano`. La excluye de producción el mismo mecanismo que las
demás muestras: `src/lib/demostraciones.ts` + `src/proxy.ts` reescriben `/muestra…` a 404 con
`VERCEL_ENV=production`.

## Decisión del jefe aplicada

El turno nocturno termina **a las 07:00 del día siguiente**. Turnos de fábrica: matutino 08:00–14:00,
vespertino 14:00–20:30 y nocturno 20:30–07:00. Sábado y domingo llevan los mismos tres. Entre 07:00 y
08:00 no hay turno: una cirugía ahí da el aviso «fuera de turno», pero no bloquea. Una cirugía que
empieza en el nocturno pertenece al día en que empezó el turno. Hay pruebas de 06:30–07:30 (se pasa del
turno) y de 07:15 (fuera de turno).

## Dominio puro (`src/lib/dominio/quirofano/`)

Todo en minutos del día quirúrgico. Ninguna función depende de la zona horaria ni de la hora del día.

| Archivo | Funciones (firma abreviada) |
|---|---|
| `dia.ts` | `sumarDias(f,n)`, `sumarMeses(f,n)` (se queda en el último día del mes), `diasEntre(a,b)`, `diaSemana(f)`, `diaSemanaIso(f)`, `esFinDeSemana(f)`, `lunesDe(f)`, `inicioDeMes(f)`, `esFecha(v)`, `fechaDe(a,m,d)`, `fechaLarga`/`fechaDiaMes`/`fechaCorta`/`tituloMes`/`tituloSemana`, `mayuscula` |
| `tiempo.ts` | `TURNOS_DE_FABRICA`, `PREPARACION_DE_FABRICA` (45), `minutoDeHora(h)`, `horaDeMinuto(m)`, `duracionLarga/Corta(min)`, `ventanaDeTurno(h)→Intervalo`, `textoHorario(h)`, `turnoDelMinuto(m,turnos)`, `diaQuirurgico(fechaReloj,minReloj,turnos)→{fecha,minuto}`, `paredDe(fecha,min)`, `minutoAbsoluto(ref,fecha,min)`, `traslapan(a,b)` (intervalo semiabierto `[)`), `primeraEncimada(ocupadas,lugar)`, `huecosLibres({ocupadas,ventana,preparacionMin,minimoMin})`, `primerHueco({…,duracionMin})`, `revisarLugar({ocupadas,lugar,ventana,preparacionMin})→{encima,avisos}` (avisos: `fin_de_turno`, `fuera_de_turno`, `preparacion_antes/despues`), `textoAviso`, `textoAvisoCorto`, `cabeEnTurno({…})`, `NO_ALCANZA` |
| `colas.ts` | `compararPisoSugerido`, `compararExternaSugerido(ctx)`, `ordenarPiso(l,orden)`, `ordenarExterna(l,orden,ctx)`, `esperaDiasHabiles(p,ctx)`, `filtrarIncapacidad(l,{RT,EG})`, `aplicarAcomodo(l,ids)`, `reacomodar(ids,id,ref,despues)`, `tramoEstancia(dias)` |
| `vigencias.ts` | `VIGENCIAS_DE_FABRICA` (VPO 6, VPA 3, laboratorios 3 meses), `venceEl`, `vigenciaPunto`, `vigenciasProtocolo`, `proximaAVencer`, `textoVigencia`, `faltasProtocolo`, `vencenAntesDeLaCirugia` |
| `incapacidad.ts` | `diasDeIncapacidad`, `esProlongada` (más de 100 días), `grupoIncapacidad`, `pildoraIncapacidad→{texto RT/EG, tono rt/eg/prolongada, dias, descripcion}` |
| `nombre-cirugia.ts` | `nombreCirugia({fecha,turno,inicioMin,orden,inicioTurnoMin,salaColegiada,conDiaSemana})`, `ordenEnTurno`, `ordinalFemenino` |
| `sangre.ts` | `TIPOS_SANGRE`, `tipoVisible` («O−», «¿?»), `esRhNegativo`, `textoSangreCorto` («2 · O−»), `textoSangre`, `esTipoSangre`, `paquetesValidos` |
| `festivos.ts` | `domingoDePascua(anio)`, `nEsimoLunes(a,m,n)`, `hayTransmisionDePoder(anio)`, `festivosDeFabrica(anio)`, `festivosEntre(desde,hasta,cambios)` |
| `dias-habiles.ts` | `esDiaHabil`, `diasHabilesEntre(desde,hasta,festivos)`, `sumarDiasHabiles`, `semaforoEspera(dias,umbral)` |
| `tablero/tipos.ts` | Tipos de vista: `SalaTablero`, `CirugiaTablero`, `PacienteCola`, `ColasTablero`, `ContextoTablero`, `MaterialVista`, `LugarSala`, `DatosProgramar`, `ResultadoAccion` |
| `tablero/ocupacion.ts` | `ventanaEnSala`, `tramosDelDia`, `ocupadasDeSala` (incluye el día anterior y el siguiente), `turnoParaMostrar`, `cirugiasDelTurno`, `huecosDelTurno`, `elementosDelTurno`, `estadisticasDia`, `proponerLugares`, `revisarProgramacion`, `evaluarSoltar`, `sePuedeMover`, `nombreDeCirugia`, `DURACIONES_RAPIDAS` |

## Componentes (`src/componentes/quirofano/`)

| Componente | Propiedades |
|---|---|
| `TableroServicio` | `contexto`, `salas`, `cirugias`, `colas`, `acciones {programar, mover, deshacerMover, reacomodar?}`, `fechaInicial`, `vistaInicial?` |
| `BarraCalendario` | `vista`, `alCambiarVista`, `titulo`, `alAnterior/alSiguiente`, `puedeAnterior/puedeSiguiente`, `sinMes`, `alIrASemanaProgramable?`, `nota?` · `useEsTelefono()` (hasta 760 px) |
| `TableroDia` / `TableroSemana` / `TableroMes` / `RenglonColegiada` | `PropsVistaTablero` (`contexto, salas, cirugias, movible, nuevas, alTocarCirugia, alTocarHueco, alVerDia`), más `fecha`/`telefono` o `mes` |
| `TarjetaCirugia` | `cirugia`, `movible`, `nueva?`, `alTocar`. Muestra hora, nombre, diagnóstico y cirugía, con iconos y burbuja: cama, material con su estado, sangre «2 · O−» y «cambió en la colegiada» |
| `ColaPorProgramar` | `colas`, `pestana`, órdenes de piso y de externa, `acomodo`, `filtro` RT/EG, `resaltado`, `alTocarPaciente`… Pestañas Piso · Externa · Suspendidas; «Detenidos» al final de Piso |
| `BurbujaDetalle` | `abierto`, `ancla`, `titulo`, `subtitulo`, `pie`, `alCerrar`, `telefono`. No se cierra al desplazar: sigue a su elemento. Se cierra al tocar fuera, con su botón o con Esc. En el teléfono es una hoja |
| `DetalleCirugia` / `DetallePaciente` | Contenido del detalle. El de paciente lleva «Primeros lugares libres», que abre la hoja |
| `HojaProgramar` | `abierto`, `paciente`, `lugar`, `contexto`, `salas`, `cirugias`, `alCancelar`, `alProgramar`, `guardando`. La duración es obligatoria y se elige de un toque. Si se encima, no deja programar. Lleva línea de tiempo y avisos que no impiden |
| `Desplazable` | Desplazamiento lateral interno. La columna de turnos queda fija. Las barras son delgadas, siguen el tema y solo aparecen al desplazar |
| `useArrastre` | Arrastre con eventos de puntero: con ratón arranca a los 5 px; con el dedo, con pulsación larga de 0.4 s. La copia se ve bajo el puntero. Ilumina los destinos válidos, desplaza solo cerca de los bordes, asienta la copia al soltar y permite reacomodar dentro de la cola |

## Verificación

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run formato:verificar` ✓ · `BASE_REF=origin/develop npm run verificar` ✓ (4/4) · `npm run build` ✓ · `BD_LOCAL=q2t npm run bd:todo` ✓ (sin SQL nuevo).
- `npm run pruebas`: 177 archivos y 1923 pruebas pasan. De ellas, 105 son unitarias nuevas del dominio (`tiempo`, `festivos`, `protocolo`, `colas`, `tablero/ocupacion`).
- e2e nueva `e2e/quirofano-arrastre.spec.ts`: 11/11 en Chromium a 1280 y 390.
- Suite e2e completa con el stack propio `argus-q2t` (puertos 5461x): 561 pasan, 168 se saltan y 26 fallan.
  - 22 de las fallas necesitan WebKit, que no está instalado en el contenedor (`/opt/pw-browsers` no trae `webkit-2359`). Entre ellas está `columnas-tipo-hospital:622`, que también lo pide.
  - Las otras 3 fueron intermitentes y pasan al repetirlas: `acceso-proveedores-jefatura:57`, `acceso-sin-telegram:39` y `ficha-lecturas:53`.
  - Esta rama no modifica ningún archivo existente (solo agrega archivos nuevos).
- Capturas en `docs/capturas/q2t-tablero/` (WebP, 1280 y 390, claro y oscuro), con `CAPTURAS_Q2T=1 npx playwright test e2e/capturas-q2t-tablero.spec.ts`.

## Decisiones mías

- El ancho seguro de columna es de 240 px en Día y 172 px en Semana.
- Mover una cirugía a otro día con el material confirmado lo devuelve a «Solicitado» (solo en la muestra) y avisa.
- No reutilicé `src/componentes/calendario/` (tiene la regla vieja), pero tampoco lo borré.

## Dudas para el orquestador

1. `festivos.ts` y `dias-habiles.ts` están en las rutas que el plan asigna a Q1F, porque el encargo me los pidió. Si Q1F escribe los suyos, hay que fusionarlos (mismas reglas y mismas pruebas).
2. Los tipos de turno y de sangre están en `tiempo.ts` y `sangre.ts`, a la espera del contrato de Q0. Conectarlos a `tipos.ts` es un adaptador pequeño.

## Fuera de alcance

Quedaron fuera, para Q2A, Q3A o el modo colegiado:

- «Mover a…» (minitablero sin arrastrar).
- Desprogramar, Editar y Paquete.
- «Ver en modo colegiado».
- Las lecturas y acciones reales (Q2A).
- La barra de desplazamiento de la página, que es del marco de la app.

## Corrección tras la auditoría: festivos

Manda `quirofano-dia.md` §6, por decisión del jefe.

- **El festivo ya no bloquea.** Se ve marcado («Festivo · Navidad» en Día, Semana y Mes; en Mes conserva sus cuentas y su barra de libre), y sus turnos y huecos aceptan soltar y programar.
- **Al programar o mover hacia un festivo se pide confirmar.** Sale «Es día festivo. ¿Seguro que quieres programar aquí?» con Programar o Cancelar.
- **Dominio.** `revisarProgramacion` devuelve `festivo` en lugar de un bloqueo, y `evaluarSoltar` devuelve `ok` con `festivo`. El «día sin quirófano» es otra cosa, `ContextoTablero.sinQuirofano`, y ese sí bloquea. `proponerLugares` no propone festivos por su cuenta, salvo que se pida ese día.
- **Pruebas.** Hay pruebas unitarias nuevas y una e2e que confirma y cancela.
- **Verificación final** (después de fusionar `origin/quirofano`):
  - lint ✓, tipos ✓, formato ✓, build ✓;
  - vitest: 1925 pruebas pasan;
  - `e2e/quirofano-arrastre.spec.ts`: 12/12;
  - capturas regeneradas.
