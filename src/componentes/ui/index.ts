/**
 * Sistema de diseño de Gestor Directivo (lenguaje iOS/iPadOS). Importa desde aquí:
 *   import { Boton, Lista, FilaLista, Hoja } from "@/componentes/ui";
 * Tokens y su documentación: src/app/globals.css.
 */
export { clases, type Tono } from "./clases";
export { Icono, type NombreIcono, type PropsIcono } from "./Icono";
export {
  Boton,
  IndicadorActividad,
  clasesBoton,
  type PropsBoton,
  type VarianteBoton,
  type TamanoBoton,
  type AnchoBoton,
  type FormaBoton,
} from "./Boton";
export { Campo, clasesControl, FilaCampos, type PropsCampo } from "./Campo";
export { Selector, type PropsSelector, type OpcionSelector } from "./Selector";
export { Casilla, type PropsCasilla } from "./Casilla";
export { GrupoOpciones, type PropsGrupoOpciones, type OpcionGrupo } from "./GrupoOpciones";
export {
  ControlSegmentado,
  type PropsControlSegmentado,
  type OpcionSegmento,
} from "./ControlSegmentado";
export { Interruptor, type PropsInterruptor } from "./Interruptor";
export { Stepper, type PropsStepper } from "./Stepper";
export { BarraBusqueda, type PropsBarraBusqueda } from "./BarraBusqueda";
export {
  Lista,
  FilaLista,
  FilaCampo,
  IconoRecuadro,
  type PropsLista,
  type PropsFilaLista,
  type PropsFilaCampo,
  type ColorSistema,
} from "./Lista";
export { Avatar, type PropsAvatar } from "./Avatar";
export {
  Semaforo,
  SimboloSemaforo,
  textosSemaforo,
  type EstadoSemaforo,
  type PropsSemaforo,
} from "./Semaforo";
export { Insignia, type PropsInsignia } from "./Insignia";
export { Burbuja, type PropsBurbuja } from "./Burbuja";
export { BurbujaIcono, type PropsBurbujaIcono } from "./BurbujaIcono";
export { sinPrefijoFalta } from "./burbuja-logica";
export { Tarjeta, type PropsTarjeta } from "./Tarjeta";
export { Hoja, type PropsHoja, type Detente } from "./Hoja";
export { Modal, type PropsModal } from "./Modal";
export { ChoqueDeGuardado, type PropsChoqueDeGuardado } from "./ChoqueDeGuardado";
export { useVisto } from "./useVisto";
export { useZona, ZonaDeLaUnidad } from "./ZonaDeLaUnidad";
export { TarjetaModal, type PropsTarjetaModal } from "./TarjetaModal";
export { Popover, type PropsPopover } from "./Popover";
export { Alerta, type PropsAlerta, type AccionAlerta } from "./Alerta";
export { HojaAcciones, type PropsHojaAcciones, type AccionHoja } from "./HojaAcciones";
export { Menu, type PropsMenu, type OpcionMenu, type ElementoMenu } from "./Menu";
export { Aviso, type PropsAviso, type TonoAviso } from "./Aviso";
export { EstadoVacio, type PropsEstadoVacio } from "./EstadoVacio";
export { Esqueleto, type PropsEsqueleto } from "./Esqueleto";
export { BarraProgreso, type PropsBarraProgreso } from "./BarraProgreso";
export { AlertaClinica, type PropsAlertaClinica, type TipoAlertaClinica } from "./AlertaClinica";
export { Tabla, type ColumnaTabla, type PropsTabla } from "./Tabla";
export {
  ordenarFilas,
  siguienteOrden,
  compararValores,
  alternarColumna,
  type Orden,
  type Direccion,
  type ValorOrdenable,
} from "./tabla-orden";
export { Embudo, type PropsEmbudo } from "./Embudo";
export type { PasoEmbudo, Respuestas, ValorRespuesta, OpcionPaso } from "./embudo-logica";
// Embudo guiado (maqueta aprobada de ingreso): cromo, piezas, motor de navegación y borradores.
export {
  EmbudoGuiado,
  useDentroDeEmbudo,
  type PropsEmbudoGuiado,
  type PosicionEmbudo,
} from "./EmbudoGuiado";
export {
  AlertaEnLinea,
  BloqueRiesgo,
  BotonPie,
  CampoEmbudo,
  CapaProceso,
  CasillaEmbudo,
  CasillasConNinguna,
  CuadroIcono,
  EncabezadoGrupo,
  EstadoResumen,
  EtiquetaNeutra,
  FichaResumen,
  FilaResumen,
  GrupoOpcionesEmbudo,
  GrupoResumen,
  OpcionEmbudo,
  PendientesResumen,
  ListaPortada,
  SegmentosCampo,
  SugerenciasTexto,
  TarjetaEleccion,
  TarjetaLectura,
  TarjetaNota,
  TecladoNumerico,
  aplicarTecla,
  valorDeTexto,
  type JuicioValor,
  type OpcionCasilla,
  type OpcionTarjeta,
  type PropsCampoEmbudo,
  type PropsOpcionEmbudo,
  type TonoCampo,
} from "./EmbudoPiezas";
export {
  avanzar as avanzarFlujo,
  desmarcar as desmarcarPasos,
  editarDesdeResumen,
  estadoFlujoValido,
  iniciarFlujo,
  irA as irAPasoFlujo,
  irAlResumen,
  marcar as marcarPaso,
  pasosRestantes,
  pasosVisibles as pasosVisiblesFlujo,
  posicionEnFlujo,
  resumenDe,
  retroceder as retrocederFlujo,
  siguientePaso,
  type DefinicionFlujo,
  type EstadoFlujo,
  type MarcaPaso,
  type Posicion,
} from "./embudo-flujo";
export {
  DOCE_HORAS,
  VIDA_REANUDAR,
  anotarReanudar,
  olvidarReanudar,
  tomarReanudar,
  guardarBorrador,
  leerBorradores,
  quitarBorrador,
  type Borrador,
} from "./borradores";
export {
  MarcoApp,
  MarcoEscritorio,
  type PropsMarcoApp,
  type DestinoNavegacion,
  type Ambiente,
} from "./MarcoApp";
export { BarraLateral, useTeclaMando, type PropsBarraLateral } from "./BarraLateral";
export { BotonPlegarBarra, alternarBarraLateral, useEstadoBarraLateral } from "./BotonPlegarBarra";
export { BarraPestanas, type PropsBarraPestanas } from "./BarraPestanas";
export { ActivadorToque } from "./ActivadorToque";
export {
  BarraHerramientas,
  BotonHerramienta,
  type PropsBarraHerramientas,
} from "./BarraHerramientas";
export { Inspector, type PropsInspector } from "./Inspector";
export { PantallaEmpujada, type PropsPantallaEmpujada } from "./PantallaEmpujada";
export { TablaDatos, copiarTexto, type ColumnaDatos, type PropsTablaDatos } from "./TablaDatos";
export { Pantalla, BotonBarra, type PropsPantalla } from "./Pantalla";
export {
  ContextoJefatura,
  HuecoDePildora,
  ProveedorMarco,
  useMarco,
  useMarcoCubierto,
  type ContextoMarco,
} from "./contexto-marco";
export { MarcaAutoria, type LugarMarca } from "./MarcaAutoria";
export { ResortePresion } from "./ResortePresion";
export {
  Resorte,
  RESORTES,
  animarResorte,
  estadoResorte,
  proyectar,
  elastico,
  prefiereMenosMovimiento,
  RESORTE_SUAVE,
  RESORTE_HOJA,
  RESORTE_INERCIA,
  type ParametrosResorte,
  type AnimacionResorte,
} from "./resorte";
export {
  EnlaceTransicion,
  RastreadorRuta,
  navegarConTransicion,
  useDestinoPendiente,
  useNavegar,
  type TipoTransicion,
  type PropsEnlaceTransicion,
} from "./navegacion-transicion";
export { Notificacion, type PropsNotificacion } from "./Notificacion";
export {
  Indicador,
  RelojFractura,
  type PropsIndicador,
  type PropsRelojFractura,
  type TonoIndicador,
} from "./Indicadores";
export {
  ListaReordenable,
  type PropsListaReordenable,
  type ElementoReordenable,
} from "./ListaReordenable";
