// Dos servicios más en el hospital con más internados, con gente, pacientes y pendientes FICTICIOS, y sus
// sesiones en medicion.sesiones (después de las que ya haya). Solo base local. Correr una vez, tras gente.sql.
//   node --experimental-strip-types scripts/rendimiento/carga/sembrar-vecinos.mjs [pacientes por servicio]
import { randomUUID } from "node:crypto";
import * as B from "../comun.mjs";

const nssFicticio = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

const cuantos = Number(process.argv[2] ?? 20);
const A = await B.apoyo();
const principal = B.servicio();
const unidad = B.psql(`select unidad_id from servicios where id = '${principal}'`);
B.psql("alter table medicion.sesiones add column if not exists servicio uuid");
B.psql(`update medicion.sesiones set servicio = '${principal}' where servicio is null`);
for (const [nombre, clave] of [["Cirugía ficticia", "cirugia"], ["Urología ficticia", "urologia"]]) {
  const s = randomUUID();
  const marca = s.slice(0, 4);
  B.psql(`begin;
    insert into servicios (id, unidad_id, nombre, clave) values ('${s}', '${unidad}', '${nombre}', '${clave}-ficticia');
    insert into configuracion_servicio (servicio_id, unidad_id, banderas)
      select '${s}', '${unidad}', banderas from configuracion_servicio where servicio_id = '${principal}';
    commit;`);
  const gente = Array.from({ length: 10 }, (_, i) => ({
    tipo: "residente", nombre: `Residente ${i + 1} ${marca}`, grado: "R2", guardia: "ABCD"[i % 4],
  }));
  A.sembrarPersonas(unidad, s, [{ tipo: "medico_base", nombre: `Dr. Prueba ${marca}`, ordenRol: 1, turno: "matutino" }, ...gente]);
  const d = await A.dispositivoDe(s, gente[0].nombre);
  for (let i = 0; i < cuantos; i++) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(), p_nombre_completo: `Paciente Prueba ${marca} ${String.fromCharCode(65 + i)}`,
      p_via_ingreso: "urgencias", p_nss: nssFicticio(), p_agregado: "1M1980OR", p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto: "Fractura de tobillo, Weber B", p_lado: "izquierdo", p_cama: `${clave[0].toUpperCase()}${100 + i}`,
      p_requiere_protocolo: false, p_comorbilidades: [], p_sin_alergias_conocidas: true, p_anticoagulante: false,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    for (let j = 0; j < 4; j++) {
      const r = await d.schema("app").rpc("fn_crear_pendiente", {
        p_estancia: data.estancia_id, p_tipo: "otro", p_descripcion: `Pendiente ficticio ${j + 1}`, p_datos: { escrito: true }, p_clave: randomUUID(),
      });
      if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    }
  }
  B.psql(`do $$ declare r record; v uuid; k int := (select max(n) from medicion.sesiones); begin
    for r in select p.* from personal p, generate_series(1, 2) g where p.servicio_id = '${s}' and p.tipo = 'residente' order by g, p.id loop
      v := gen_random_uuid(); k := k + 1;
      insert into auth.users (id, is_anonymous, instance_id, aud, role) values (v, true, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
      insert into sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen, recordado)
        values (v, r.servicio_id, r.unidad_id, 'personal', r.id, true, 'codigo', true);
      insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values (v, now(), now())
        on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now();
      insert into medicion.sesiones (n, usuario, sesion, servicio) values (k, v, gen_random_uuid(), r.servicio_id);
    end loop; end $$`);
  console.log(`${nombre}: ${s}`);
}
process.exit(0);
