"use client";

import { useState, useTransition } from "react";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  FilaLista,
  Lista,
  Menu,
  Modal,
  Notificacion,
  type ElementoMenu,
  useZona,
} from "@/componentes/ui";
import {
  CambiarTambienElEnlace,
  comoQuedoElEnlace,
  enlaceAlQuitar,
  type EnlaceAlQuitar,
} from "@/componentes/quirofano/mesa/oficial/CambiarTambienElEnlace";
import { useVisto } from "@/componentes/ui/useVisto";
import { diaYMes } from "@/lib/acceso/cuando";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { iniciales } from "@/lib/dominio/plantilla";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  altaModerador,
  buscarCandidatos,
  enlaceDeCuentaModerador,
  nombrarModerador,
  quitarModerador,
} from "@/lib/servidor/colegiada";
import { BuscarNombre, type PersonaBuscada } from "../_acceso/BuscarNombre";
import { GrupoAjustes, RenglonCampo } from "../_piso/AjustesDelPendiente";
import { EnlaceNuevo } from "../jefatura/_componentes/EnlaceNuevo";
import type { Moderador } from "./Moderacion";
import { soloLeer } from "@/lib/navegacion/fila";

type Candidato = PersonaBuscada & { servicioId: string; tieneCuenta: boolean };

/** Lo que BuscarNombre espera, desde los candidatos de la base (app.candidatos_a_moderador). */
async function buscar(
  texto: string,
): Promise<{ ok: true; personas: Candidato[] } | { ok: false; error: string }> {
  const r = await soloLeer(buscarCandidatos, texto).catch(
    siFallaLaAccion(() => ({
      ok: false as const,
      error: "No hubo conexión. Vuelve a intentarlo.",
    })),
  );
  if (!r.ok) return r;
  return {
    ok: true,
    personas: r.candidatos.map((c) => ({
      ref: c.personaId,
      nombre: c.nombre,
      grupo: c.grupo,
      detalle: c.tieneCuenta ? c.servicio : `${c.servicio} · sin cuenta todavía`,
      servicioId: c.servicioId,
      tieneCuenta: c.tieneCuenta,
    })),
  };
}

/**
 * Moderadores de la colegiada (plan técnico de Acceso §8): el jefe titular del anfitrión (de
 * fábrica) y los nombrados. Se nombra a un jefe o médico de base del hospital sobre su propia
 * cuenta, o se da de alta a alguien que no usa la app (persona nueva en el anfitrión) con el
 * enlace de un solo uso para instalar su cuenta. Quitar no toca al de fábrica.
 */
export function Moderadores({ moderadores }: { moderadores: Moderador[] }) {
  const [ocupado, iniciar] = useTransition();
  const zona = useZona();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ titulo: string; mensaje?: string } | null>(null);
  const [nombrar, setNombrar] = useState<"buscar" | "alta" | null>(null);
  const [elegido, setElegido] = useState<Candidato | null>(null);
  const [quitar, setQuitar] = useState<(EnlaceAlQuitar & { m: Moderador }) | null>(null);
  const [nombreAlta, setNombreAlta] = useState("");
  // La misma clave mientras se reintente la misma alta: también si la persona quedó y falta su enlace.
  const { clave, guardado, soltarClave } = useVisto("alta", {});
  const [enlace, setEnlace] = useState<{ url: string; nombre: string } | null>(null);

  function pedirEnlace(m: Pick<Moderador, "personaId" | "nombre">) {
    setError(null);
    iniciar(async () => {
      const r = await enlaceDeCuentaModerador(m.personaId).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: noSabemosSi("se creó el enlace") })),
      );
      if (r.ok) setEnlace({ url: r.enlace, nombre: m.nombre });
      else setError(r.error);
    });
  }

  function pedirQuitar(m: Moderador) {
    setError(null);
    iniciar(async () => {
      const enlace = await enlaceAlQuitar();
      setQuitar({ m, ...enlace });
    });
  }

  function acciones(m: Moderador): ElementoMenu[] {
    const lista: ElementoMenu[] = [];
    if (m.conEnlace)
      lista.push({
        etiqueta: "Enlace para su cuenta",
        icono: "compartir",
        alElegir: () => pedirEnlace(m),
      });
    if (!m.deFabrica && m.id)
      lista.push({
        etiqueta: "Quitar moderador",
        icono: "basura",
        destructiva: true,
        alElegir: () => pedirQuitar(m),
      });
    return lista;
  }

  return (
    <>
      <Lista
        titulo="Moderadores"
        pie="Dan de alta a la gente de la colegiada, le dan códigos y la dan de baja. Entran con su cuenta, contraseña y huella."
        accion={
          <Boton
            variante="plano"
            tamano="compacto"
            icono="persona-mas"
            onClick={() => {
              setError(null);
              setNombrar("buscar");
            }}
          >
            Nombrar
          </Boton>
        }
      >
        {moderadores.map((m) => {
          const menu = acciones(m);
          return (
            <FilaLista
              key={m.id ?? m.personaId}
              inicio={<Avatar texto={iniciales(m.nombre)} semilla={m.personaId} />}
              titulo={m.esYo ? `${m.nombre} (tú)` : m.nombre}
              detalle={`${m.servicio} · ${m.deFabrica ? "Jefe del servicio · modera por su cargo" : m.desde ? `desde el ${diaYMes(m.desde, zona)}` : "moderador"}`}
              extremo={
                menu.length ? (
                  <Menu etiqueta={`Acciones para ${m.nombre}`} opciones={menu} />
                ) : undefined
              }
            />
          );
        })}
      </Lista>
      {error && nombrar !== "alta" ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}

      <Modal
        abierto={nombrar !== null}
        alCerrar={() => setNombrar(null)}
        titulo="Nombrar moderador"
        descripcion={
          nombrar === "buscar"
            ? "Un jefe o un médico de base de este hospital. Escribe su nombre o apellido."
            : "Alguien que no usa la app: le das un enlace para que cree su cuenta."
        }
        tamano="chico"
        acciones={
          nombrar === "alta" ? (
            <>
              <Boton
                tamano="grande"
                cargando={ocupado}
                disabled={nombreAlta.trim().length < 3}
                onClick={() =>
                  iniciar(async () => {
                    setError(null);
                    const nombre = nombreAlta.trim();
                    const r = await altaModerador(nombre, clave(nombre)).catch(
                      siFallaLaAccion(() => ({
                        ok: false as const,
                        error: noSabemosSi("se dio de alta"),
                      })),
                    );
                    // Si no quedó, el nombre se conserva y el porqué sale aquí mismo.
                    if (!r.ok) {
                      if ("viejo" in r && r.viejo) soltarClave();
                      return setError(r.error);
                    }
                    setNombrar(null);
                    guardado({});
                    setNombreAlta("");
                    setEnlace({ url: r.enlace, nombre });
                  })
                }
              >
                Dar de alta y crear enlace
              </Boton>
              <Boton variante="plano" tamano="grande" onClick={() => setNombrar("buscar")}>
                Atrás
              </Boton>
            </>
          ) : (
            <Boton
              variante="plano"
              tamano="grande"
              onClick={() => {
                setError(null);
                setNombrar("alta");
              }}
            >
              No usa la app
            </Boton>
          )
        }
      >
        {nombrar === "alta" ? (
          <div className="flex flex-col gap-3 pb-2">
            <GrupoAjustes>
              <RenglonCampo
                etiqueta="Nombre completo"
                autoComplete="off"
                autoFocus
                value={nombreAlta}
                onChange={(e) => setNombreAlta(e.currentTarget.value)}
              />
            </GrupoAjustes>
            {error ? (
              <Aviso tono="error" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
          </div>
        ) : nombrar === "buscar" ? (
          <div className="pb-2">
            <BuscarNombre
              deOtro
              buscar={buscar}
              alElegir={(p) => {
                setNombrar(null);
                setElegido(p as Candidato);
              }}
            />
          </div>
        ) : null}
      </Modal>

      <Alerta
        abierto={elegido !== null}
        alCerrar={() => setElegido(null)}
        titulo={elegido ? `¿Nombrar moderador a ${elegido.nombre}?` : ""}
        mensaje={
          elegido?.tieneCuenta
            ? "Entra con su misma cuenta y verá la colegiada."
            : "Aún no tiene cuenta en la app: pídele a su jefe de servicio que se la cree."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setElegido(null) },
          {
            etiqueta: "Nombrar",
            alElegir: () => {
              const c = elegido;
              setElegido(null);
              if (!c) return;
              iniciar(async () => {
                setError(null);
                const r = await nombrarModerador(c.ref, c.servicioId).catch(
                  siFallaLaAccion(() => ({
                    ok: false as const,
                    error: noSabemosSi("quedó nombrado"),
                  })),
                );
                if (r.ok) setAviso({ titulo: `${c.nombre} ya es moderador.` });
                else setError(r.error);
              });
            },
          },
        ]}
      />

      <Alerta
        abierto={quitar !== null}
        alCerrar={() => setQuitar(null)}
        titulo={quitar ? `¿Quitar a ${quitar.m.nombre}?` : ""}
        mensaje={
          <>
            Deja de moderar la colegiada desde este momento. Si tiene cuenta en su servicio, la
            conserva.
            <CambiarTambienElEnlace
              de={quitar}
              alCambiar={(cambiar) => setQuitar((q) => q && { ...q, cambiar })}
            />
          </>
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(null) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () => {
              const q = quitar;
              setQuitar(null);
              if (!q?.m.id) return;
              const { id, nombre } = q.m;
              const visto = q.cambiar ? q.enlace : null;
              iniciar(async () => {
                setError(null);
                const r = await quitarModerador(id, visto).catch(
                  siFallaLaAccion(() => ({
                    ok: false as const,
                    error: `${noSabemosSi("dejó de moderar")}${visto ? " Revisa también el enlace en Configuración › Colegiada." : ""}`,
                  })),
                );
                if (!r.ok) return setError(r.error);
                // Volver a dar de alta a quien se quitó es otra alta.
                guardado({});
                setAviso({
                  titulo: `${nombre} ya no modera.`,
                  mensaje: visto ? await comoQuedoElEnlace(visto, r.enlace, zona) : undefined,
                });
              });
            },
          },
        ]}
      />

      <EnlaceNuevo
        enlace={enlace?.url ?? null}
        nombre={enlace?.nombre ?? ""}
        titulo={enlace ? `Cuenta de ${enlace.nombre}` : undefined}
        descripcion="Sirve una sola vez y vence en 72 horas. Entrégaselo en persona: con él pone su correo, su contraseña y registra su huella o cara."
        alCerrar={() => setEnlace(null)}
      />
      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso?.titulo ?? ""}
        mensaje={aviso?.mensaje}
        icono="cheque"
        tono="verde"
        duracion={aviso?.mensaje ? 7000 : 2600}
      />
    </>
  );
}
