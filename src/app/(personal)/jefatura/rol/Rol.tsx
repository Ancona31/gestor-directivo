"use client";

import { useState } from "react";
import {
  Avatar,
  Boton,
  EstadoVacio,
  FilaLista,
  Insignia,
  Lista,
  Menu,
  Pantalla,
  clasesBoton,
  EnlaceTransicion,
} from "@/componentes/ui";
import {
  agregarAlRol,
  fechaCorta,
  iniciales,
  moverEnRol,
  ordenConLoDeOtros,
  quitarDelRol,
} from "@/lib/dominio/plantilla";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { ordenarRol } from "../acciones";
import type { LugarRol } from "../datos";
import { useCambios } from "../_componentes/useCambios";
import { useChoqueDeCambios } from "../_componentes/useChoqueDeCambios";

/**
 * Rol de médico tratante (reglas confirmadas del 28-nov-2026): un solo rol para el servicio; los
 * ingresos se reparten en orden entre los médicos de base activos del rol; el ausente se salta
 * mientras dure su ausencia y al volver retoma su lugar. Cada movimiento se guarda al instante y
 * se puede deshacer. Si otra persona movió el orden mientras tanto, se enseñan los dos (1324).
 */
export function Rol({
  lugares,
  hoy,
  fotos = {},
}: {
  lugares: LugarRol[];
  hoy: string;
  /** Fotos de perfil vigentes (id → URL firmada), leídas en un lote (0809); sin foto, iniciales. */
  fotos?: Record<string, string>;
}) {
  const servidor = lugares.filter((l) => l.ordenRol !== null).map((l) => l.id);
  // Orden optimista: se pinta de inmediato y el servidor lo confirma (o se regresa al suyo).
  const [optimista, setOptimista] = useState<{ base: string; orden: string[] } | null>(null);
  const llave = servidor.join(",");
  const orden = optimista && optimista.base === llave ? optimista.orden : servidor;
  const anio = Number(hoy.slice(0, 4));
  const porId = new Map(lugares.map((l) => [l.id, l]));
  const { guardar, ocupado, avisos, limpiar } = useCambios();
  const { pedido, deshacer, tarjeta } = useChoqueDeCambios({
    ocupado,
    limpiar,
    escribir: (_dato, ids) =>
      (ids as string[]).map((id) => porId.get(id)?.nombre ?? "?").join(" → "),
  });
  const enRol = orden.map((id) => porId.get(id)).filter((l): l is LugarRol => Boolean(l));
  const fuera = lugares.filter((l) => !orden.includes(l.id));
  const sigue = lugares.find((l) => l.siguiente);

  // Se guarda en el mismo toque: lo visto es el orden que está pintado.
  const aplicar = (nuevo: string[], mensaje: string) => poner(nuevo, congelar({ orden }), mensaje);

  function poner(nuevo: string[], visto: Visto<{ orden: string[] }>, mensaje: string) {
    setOptimista({ base: llave, orden: nuevo });
    guardar(
      ...pedido({
        envio: { nuevo, visto },
        accion: (clave) => ordenarRol(nuevo, { visto, clave }),
        alChocar: (choque) => {
          const otro = vistoTrasChoque(visto, choque);
          const mio = ordenConLoDeOtros(visto.orden, otro.orden, nuevo);
          return {
            titulo: "El rol ya cambió",
            tuyo: mio,
            textoDejar: "Dejar el de ahora",
            textoPoner: "Poner el mío",
            poner: () => poner(mio, otro, mensaje),
          };
        },
        alGuardar: (r) => ({
          mensaje,
          deshacer: deshacer((clave) => {
            setOptimista(null);
            return ordenarRol(r.anterior, { visto: congelar({ orden: nuevo }), clave });
          }, nuevo),
        }),
        alTerminar: (ok) => !ok && setOptimista(null),
      }),
    );
  }

  return (
    <Pantalla
      titulo="Rol"
      subtitulo="Médico tratante de cada ingreso, en orden"
      acciones={
        <EnlaceTransicion
          href="/jefatura/plantilla"
          transicion="avanzar"
          className={clasesBoton({ variante: "vidrio", tamano: "compacto" })}
        >
          Plantilla
        </EnlaceTransicion>
      }
    >
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        <Lista aria-label="Siguiente ingreso">
          <FilaLista
            icono="persona-mas"
            colorIcono="verde"
            titulo={sigue ? sigue.nombre : "Nadie disponible"}
            detalle={
              sigue
                ? "Recibe el siguiente ingreso por rol"
                : "Sin médicos disponibles el ingreso queda sin médico y lo asignas desde el censo"
            }
          />
        </Lista>

        {enRol.length === 0 ? (
          <EstadoVacio
            icono="ordenar"
            titulo="El rol está vacío"
            descripcion="Agrega a los médicos de base que reciben pacientes."
          />
        ) : (
          <Lista
            titulo={`En el rol · ${enRol.length}`}
            pie="Usa las flechas para cambiar el orden. El ausente no recibe pacientes mientras dure su ausencia; al volver retoma su lugar."
          >
            {enRol.map((l, i) => (
              <FilaLista
                key={l.id}
                inicio={<Avatar texto={String(i + 1)} semilla={l.id} />}
                titulo={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{l.nombre}</span>
                    {l.siguiente ? (
                      <Insignia tono="verde" icono="flecha-derecha">
                        Sigue
                      </Insignia>
                    ) : null}
                    {l.ausente ? (
                      <Insignia tono="naranja" icono="calendario">
                        {l.ausenteHasta
                          ? `Ausente hasta el ${fechaCorta(l.ausenteHasta, anio)}`
                          : "Ausente"}
                      </Insignia>
                    ) : null}
                  </span>
                }
                detalle={l.ultimo ? "Recibió el último ingreso" : undefined}
                accesorio={
                  <span className="flex items-center gap-1">
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      icono="chevron-arriba"
                      aria-label={`Subir a ${l.nombre}`}
                      disabled={i === 0 || ocupado}
                      onClick={() =>
                        aplicar(moverEnRol(orden, l.id, -1), `${l.nombre} subió al lugar ${i}.`)
                      }
                    />
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      icono="chevron-abajo"
                      aria-label={`Bajar a ${l.nombre}`}
                      disabled={i === enRol.length - 1 || ocupado}
                      onClick={() =>
                        aplicar(moverEnRol(orden, l.id, 1), `${l.nombre} bajó al lugar ${i + 2}.`)
                      }
                    />
                    <Menu
                      etiqueta={`Más opciones de ${l.nombre}`}
                      claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                      opciones={[
                        {
                          etiqueta: "Sacar del rol",
                          icono: "menos",
                          destructiva: true,
                          alElegir: () =>
                            aplicar(quitarDelRol(orden, l.id), `${l.nombre} salió del rol.`),
                        },
                      ]}
                    />
                  </span>
                }
              />
            ))}
          </Lista>
        )}

        {fuera.length ? (
          <Lista
            titulo="Fuera del rol"
            pie="Médicos de base activos que hoy no reciben pacientes por rol."
          >
            {fuera.map((l) => (
              <FilaLista
                key={l.id}
                inicio={<Avatar texto={iniciales(l.nombre)} semilla={l.id} foto={fotos[l.id]} />}
                titulo={l.nombre}
                accesorio={
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    icono="mas"
                    disabled={ocupado}
                    onClick={() =>
                      aplicar(agregarAlRol(orden, l.id), `${l.nombre} entró al final del rol.`)
                    }
                  >
                    Agregar
                  </Boton>
                }
              />
            ))}
          </Lista>
        ) : null}

        <Lista titulo="Cómo se reparte">
          <FilaLista icono="lista" colorIcono="gris" titulo="Un solo rol para todo el servicio" />
          <FilaLista
            icono="flecha-izquierda"
            colorIcono="gris"
            titulo="El reingreso entra al rol"
            detalle="Como cualquier ingreso; solo se marca «Reingreso»"
          />
          <FilaLista
            icono="calendario"
            colorIcono="gris"
            titulo="Consulta externa conserva a su médico"
            detalle="El que lo mandó programar; no entra al rol"
          />
          <FilaLista
            icono="lapiz"
            colorIcono="gris"
            titulo="Cambiar el médico de un paciente"
            detalle="Desde el censo; el cambio manual no mueve el rol"
          />
        </Lista>
      </div>
      {tarjeta}
    </Pantalla>
  );
}
