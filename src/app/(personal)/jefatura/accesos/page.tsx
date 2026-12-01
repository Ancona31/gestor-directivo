import type { Metadata } from "next";
import { Suspense } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { detalleResidente } from "@/lib/dominio/guardias";
import { fechaCorta } from "@/lib/dominio/plantilla";
import { cuandoCorto } from "@/lib/dominio/tablero";
import { hora, plural } from "../../_piso/formato";
import { AvisosAcceso } from "../_componentes/AvisosAcceso";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import {
  leerAvisosAcceso,
  leerDispositivos,
  leerPlantilla,
  RUTA_DISPOSITIVOS,
  type PersonaFicha,
} from "../datos";

export const metadata: Metadata = { title: "Accesos · Jefatura · Gestor Directivo" };

/**
 * Accesos (Configuración): quién puede entrar y en qué estado está su acceso: PIN bloqueado (con
 * "Desbloquear" al instante), enlace personal, último uso y fin de rotación. El enlace, el PIN y
 * los dispositivos de cada persona se administran en su ficha de la plantilla; los dispositivos
 * sueltos, en Dispositivos (antes vivían en esta misma dirección).
 */
export default function PaginaAccesos() {
  return (
    <MarcoJefatura activo="/jefatura/accesos">
      <Suspense fallback={<CargandoPantalla titulo="Accesos" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

function estado(p: PersonaFicha, bloqueado: boolean): { texto: string; atencion: boolean } {
  if (bloqueado) return { texto: "PIN bloqueado", atencion: true };
  if (p.dispositivos > 0) return { texto: "Activo", atencion: false };
  if (p.enlace) return { texto: "Sin entrar", atencion: false };
  return { texto: "Sin enlace", atencion: false };
}

async function Contenido() {
  const [{ personas }, dispositivos, accesos] = await Promise.all([
    leerPlantilla(),
    leerDispositivos(),
    leerAvisosAcceso(),
  ]);
  const ahora = new Date();
  const ultimoUso = new Map<string, string>();
  for (const d of dispositivos) {
    if (!d.personaId) continue;
    const previo = ultimoUso.get(d.personaId);
    if (!previo || d.ultimoUso > previo) ultimoUso.set(d.personaId, d.ultimoUso);
  }
  const activos = personas.filter((p) => p.activo && p.tipo !== "jefe");
  const bloqueados = new Set(activos.filter((p) => p.pinBloqueadoHasta).map((p) => p.id));
  const cuando: Record<string, string> = {};
  for (const a of [...accesos.avisos, ...accesos.otros])
    cuando[a.id] = cuandoCorto(a.creado, ahora);
  for (const p of accesos.pinesSinAviso)
    cuando[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;

  return (
    <Pantalla titulo="Accesos" subtitulo="Quién puede entrar y cómo está su acceso">
      <div className="flex flex-col gap-8 pb-8">
        {accesos.total ? (
          <section
            aria-label="Avisos de acceso"
            className="esquina-continua overflow-hidden rounded-grupo bg-superficie py-1.5"
          >
            <AvisosAcceso avisos={accesos.avisos} pines={accesos.pinesSinAviso} cuando={cuando} />
          </section>
        ) : null}

        {accesos.otros.length ? (
          <section
            aria-label="Otros avisos"
            className="esquina-continua overflow-hidden rounded-grupo bg-superficie py-1.5"
          >
            <AvisosAcceso avisos={accesos.otros} pines={[]} cuando={cuando} />
          </section>
        ) : null}

        {activos.length === 0 ? (
          <Lista titulo="Personal">
            <FilaLista
              href="/jefatura/plantilla/alta"
              transicion="presentar"
              icono="persona-mas"
              colorIcono="verde"
              titulo="Dar de alta a alguien"
            />
          </Lista>
        ) : null}

        {(
          [
            [
              "Médicos de base",
              "/jefatura/plantilla",
              activos.filter((p) => p.tipo === "medico_base"),
            ],
            ["Residentes", "/jefatura/residentes", activos.filter((p) => p.tipo === "residente")],
          ] as const
        ).map(([titulo, ruta, lista]) =>
          lista.length ? (
            <Lista
              key={titulo}
              titulo={`${titulo} · ${lista.length}`}
              pie="Toca a alguien para ver su enlace, su PIN y sus dispositivos en su plantilla."
            >
              {lista.map((p) => {
                const e = estado(p, bloqueados.has(p.id));
                const uso = ultimoUso.get(p.id);
                return (
                  <FilaLista
                    key={p.id}
                    href={`${ruta}?persona=${p.id}`}
                    icono={e.atencion ? "candado" : "persona"}
                    colorIcono={e.atencion ? "naranja" : "gris"}
                    titulo={p.nombre}
                    detalle={[
                      p.tipo === "residente"
                        ? detalleResidente(p.grado, p.guardia?.nombre ?? null)
                        : p.matricula
                          ? `Matrícula ${p.matricula}`
                          : null,
                      uso ? `último acceso ${cuandoCorto(uso, ahora)}` : null,
                      p.finRotacion ? `acceso hasta ${fechaCorta(p.finRotacion)}` : null,
                      p.pinBloqueadoHasta
                        ? `bloqueado hasta ${fechaHoraMerida(new Date(p.pinBloqueadoHasta))}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    valor={
                      <span className={e.atencion ? "font-semibold text-naranja-texto" : undefined}>
                        {e.texto}
                      </span>
                    }
                  />
                );
              })}
            </Lista>
          ) : null,
        )}

        <Lista titulo="Dispositivos">
          <FilaLista
            href={RUTA_DISPOSITIVOS}
            icono="telefono"
            colorIcono="gris"
            titulo="Dispositivos con acceso"
            detalle={
              accesos.dispositivosNuevos
                ? `${plural(accesos.dispositivosNuevos, "nuevo", "nuevos")} por revisar`
                : "Cerrar un dispositivo suelto y la computadora del piso"
            }
            valor={String(dispositivos.length)}
          />
        </Lista>
      </div>
    </Pantalla>
  );
}
